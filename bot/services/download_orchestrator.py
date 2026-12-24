"""Unified download execution, Telegram delivery (including Local Bot API), file_id cache & cleanup."""
from __future__ import annotations

import asyncio
import logging
import re
import shutil
import uuid
from collections.abc import Awaitable, Callable
from html import escape
from pathlib import Path
from typing import Any

from aiogram import Bot
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer
from aiogram.types import FSInputFile, InputMediaPhoto, InputMediaVideo
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from bot.common.formatting import fmt_bytes, progress_bar, render_custom_caption
from bot.common.helpers import (
    expand_short_url,
    resolve_bot_username,
)
from bot.common.helpers import (
    telegram_call_with_retry as _telegram_send_with_retry,
)
from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import DownloadContext, DownloadRequest, DownloadResult
from bot.downloaders.media_pipeline import bundle_files_zip, split_oversized_file
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import InstagramSessionManager
from bot.downloaders.userbot_pool import TelegramUserbotPool
from bot.services.admin_notifier import notify_admin_topic
from bot.services.cache import FastCache
from bot.services.cloud_export_service import build_signed_export_url, push_job_to_export_webhook
from bot.services.provider_health import record_provider_failure, record_provider_success
from bot.services.proxy_service import (
    acquire_healthy_proxy,
    is_auth_or_session_error,
    is_ip_block_error,
    report_proxy_outcome,
)
from bot.services.quota_service import refund_job_extra_quota_if_needed, resolve_entitlements
from bot.services.sticker_pack_service import add_sticker_to_user_pack

logger = logging.getLogger(__name__)


def _build_auto_tags(
    platform: str,
    media_type: str | None,
    target_format: str | None,
    duration_sec: int | None,
    *,
    from_cache: bool = False,
) -> list[str]:
    """Generate clean automatic tags for Archive search and filtering."""
    tags: list[str] = []
    if platform:
        tags.append(f"#{platform.lower()}")
    mt = (media_type or "").lower()
    fmt = (target_format or "").lower()
    if mt in ("audio", "voice") or fmt in ("mp3", "m4a", "flac", "voice", "ringtone"):
        tags.append("#music")
    if platform == "podcasts":
        tags.append("#podcast")
    if fmt == "gif" or mt == "animation":
        tags.append("#gif")
    if fmt in ("webm_sticker", "sticker", "sticker_pack") or mt == "sticker":
        tags.append("#sticker")
    if fmt == "vertical_9_16":
        tags.append("#reels")
    if mt == "document":
        tags.append("#doc")
    if duration_sec and duration_sec <= 60:
        tags.append("#short")
    elif duration_sec and duration_sec >= 600:
        tags.append("#long")
    if from_cache:
        tags.append("#cached")
    return tags
_BACKGROUND_TASKS: set[asyncio.Task[None]] = set()


def sanitize_error_for_user(raw_error: str | None) -> str:
    """Return a minimal Error + code label for end users while keeping full details admin-only."""
    raw = (raw_error or "").strip()
    if not raw:
        return "Error"
    low = raw.lower()
    if "sign in to confirm" in low or "not a bot" in low:
        return "Error · Bot Check"
    if "no video could be found" in low or "no media" in low or "no video formats" in low:
        return "Error · No Media"
    if "429" in low or "too many requests" in low or "rate limit" in low:
        return "Error · 429"
    if any(m in low for m in ("http error 403", "403", "forbidden", "cloudflare", "unable to download webpage")):
        return "Error · 403"
    if any(m in low for m in ("login", "cookies", "private", "age-restricted", "confirm your age")):
        return "Error · Auth"
    if any(m in low for m in ("video unavailable", "has been removed", "does not exist", "404")):
        return "Error · 404"
    if "timed out" in low or "timeout" in low:
        return "Error · Timeout"
    if "too large" in low or "larger than max-filesize" in low or "سقف مجاز" in raw or "حجم فایل" in raw:
        return "Error · Size Limit"
    code_match = re.search(r"\bHTTP\s*Error\s*(\d{3})\b|\b([45]\d{2})\b", raw, re.I)
    if code_match:
        code = code_match.group(1) or code_match.group(2)
        return f"Error · {code}"
    return "Error"


def format_download_error(exc: Exception) -> str:
    """Return compact user-safe error summary."""
    return sanitize_error_for_user(str(exc).strip() or exc.__class__.__name__)


async def run_with_resilience[T](
    *,
    session: AsyncSession,
    platform_id: str,
    work_dir: Path,
    user_id: int,
    allow_private_ig: bool,
    allow_pooled_cookies: bool = True,
    allow_restricted_tg: bool = True,
    ctx: DownloadContext,
    operation: Callable[[DownloadContext], Awaitable[T]],
    on_retry: Callable[[int, str], Awaitable[None]] | None = None,
    max_proxy_hops: int = 3,
) -> tuple[T, int | None]:
    """Shared DRY proxy-rotation, multi-platform cookie failover, and TG userbot failover wrapper."""
    from bot.downloaders.session_pool import PLATFORM_COOKIE_DOMAINS

    supports_cookies = platform_id in PLATFORM_COOKIE_DOMAINS
    ig_mgr = InstagramSessionManager(session) if supports_cookies else None
    ub_pool = TelegramUserbotPool(session) if (platform_id == "telegram" and allow_restricted_tg) else None
    ig_session_id: int | None = None
    tg_session_id: int | None = None
    tried_ig_ids: set[int] = set()
    tried_tg_ids: set[int] = set()
    tried_proxies: set[str] = set()

    if ig_mgr is not None and ctx.cookies_file is None:
        auth = await ig_mgr.acquire_for_job(
            work_dir,
            user_id,
            prefer_personal=(allow_private_ig and platform_id == "instagram"),
            platform=platform_id,
            allow_pooled=allow_pooled_cookies,
        )
        if auth is not None:
            ig_session_id = auth.session_id
            ctx.cookies_file = auth.cookies_file
            if auth.proxy_url:
                ctx.proxy_url = auth.proxy_url
            if ig_session_id is not None:
                tried_ig_ids.add(ig_session_id)

    if ub_pool is not None and not ctx.userbot_session_string:
        acquired = await ub_pool.acquire_with_id()
        if acquired is not None:
            tg_session_id, ctx.userbot_session_string = acquired
            tried_tg_ids.add(tg_session_id)

    if not ctx.proxy_url:
        ctx.proxy_url = await acquire_healthy_proxy(session, platform=platform_id)

    proxy_hops = 0
    ig_hops = 0
    max_ig_hops = 3
    while True:
        if ctx.proxy_url:
            tried_proxies.add(ctx.proxy_url)
        try:
            res = await operation(ctx)
            if ctx.proxy_url:
                await report_proxy_outcome(session, ctx.proxy_url, success=True, platform=platform_id)
            return res, ig_session_id
        except Exception as exc:
            err_str = str(exc)

            if ig_mgr is not None and is_auth_or_session_error(err_str) and ig_hops < max_ig_hops:
                if ig_session_id is not None:
                    await ig_mgr.report_failure(ig_session_id, err_str)
                fallback_auth = await ig_mgr.acquire_for_job(
                    work_dir,
                    user_id,
                    prefer_personal=False,
                    exclude_session_ids=tried_ig_ids,
                    platform=platform_id,
                    allow_pooled=allow_pooled_cookies,
                )
                if fallback_auth is not None:
                    ig_session_id = fallback_auth.session_id
                    if ig_session_id is not None:
                        tried_ig_ids.add(ig_session_id)
                    ctx.cookies_file = fallback_auth.cookies_file
                    if fallback_auth.proxy_url:
                        ctx.proxy_url = fallback_auth.proxy_url
                    ig_hops += 1
                    continue

            if ub_pool is not None and tg_session_id is not None and any(
                m in err_str.lower() for m in ("floodwait", "authkey", "revoked", "deactivated", "session")
            ):
                await ub_pool.report_failure(tg_session_id, err_str)
                next_ub = await ub_pool.acquire_with_id(exclude_ids=tried_tg_ids)
                if next_ub is not None:
                    tg_session_id, ctx.userbot_session_string = next_ub
                    tried_tg_ids.add(tg_session_id)
                    continue

            if is_ip_block_error(err_str) and proxy_hops < max_proxy_hops:
                proxy_hops += 1
                if ctx.proxy_url:
                    await report_proxy_outcome(
                        session, ctx.proxy_url, success=False, error_msg=err_str, platform=platform_id
                    )
                next_proxy = await acquire_healthy_proxy(session, exclude_urls=tried_proxies, platform=platform_id)
                if next_proxy and next_proxy not in tried_proxies:
                    ctx.proxy_url = next_proxy
                    if on_retry is not None:
                        await on_retry(15, "rotating_proxy")
                    continue

            if ig_mgr is not None and ig_session_id is not None and is_auth_or_session_error(err_str):
                await ig_mgr.report_failure(ig_session_id, err_str)
            raise


def build_bot_instance() -> Bot:
    """Create aiogram Bot configured for Local Bot API Server or optional HTTP proxy."""
    settings = get_settings()
    if settings.TELEGRAM_LOCAL_API_ENABLED and settings.TELEGRAM_API_URL.strip():
        api_server = TelegramAPIServer.from_base(settings.TELEGRAM_API_URL.strip())
        session = AiohttpSession(api=api_server)
        return Bot(token=settings.BOT_TOKEN, session=session)
    proxy_url = settings.TELEGRAM_PROXY_URL.strip()
    if proxy_url:
        try:
            return Bot(token=settings.BOT_TOKEN, session=AiohttpSession(proxy=proxy_url))
        except RuntimeError as exc:
            logger.warning("Ignoring TELEGRAM_PROXY_URL=%r (%s); falling back to direct connection", proxy_url, exc)
    return Bot(token=settings.BOT_TOKEN)


async def _send_media_with_id(
    bot: Bot,
    chat_id: int,
    media_type: str,
    file_or_id: str | FSInputFile,
    caption: str,
    title: str | None = None,
    performer: str | None = None,
    duration: int | None = None,
    thumb: FSInputFile | None = None,
    protect_content: bool = False,
) -> tuple[str | None, int | None]:
    """Send media via Telegram Bot API and return (telegram_file_id, message_id)."""
    if media_type == "video":
        msg = await bot.send_video(
            chat_id,
            file_or_id,
            caption=caption,
            duration=duration,
            thumbnail=thumb,
            supports_streaming=True,
            protect_content=protect_content,
            parse_mode="HTML",
        )
        return (msg.video.file_id if msg.video else None), msg.message_id
    if media_type == "audio":
        msg = await bot.send_audio(
            chat_id,
            file_or_id,
            caption=caption,
            title=title,
            performer=performer,
            duration=duration,
            thumbnail=thumb,
            protect_content=protect_content,
            parse_mode="HTML",
        )
        return (msg.audio.file_id if msg.audio else None), msg.message_id
    if media_type == "voice":
        msg = await bot.send_voice(
            chat_id,
            file_or_id,
            caption=caption,
            duration=duration,
            protect_content=protect_content,
            parse_mode="HTML",
        )
        return (msg.voice.file_id if msg.voice else None), msg.message_id
    if media_type == "video_note":
        msg = await bot.send_video_note(chat_id, file_or_id, duration=duration, protect_content=protect_content)
        return (msg.video_note.file_id if msg.video_note else None), msg.message_id
    if media_type == "photo":
        msg = await bot.send_photo(chat_id, file_or_id, caption=caption, protect_content=protect_content, parse_mode="HTML")
        return (msg.photo[-1].file_id if msg.photo else None), msg.message_id
    if media_type == "animation":
        msg = await bot.send_animation(chat_id, file_or_id, caption=caption, protect_content=protect_content, parse_mode="HTML")
        fid = (
            (msg.animation.file_id if msg.animation else None)
            or (msg.document.file_id if msg.document else None)
            or (msg.video.file_id if msg.video else None)
        )
        return fid, msg.message_id
    if media_type == "sticker":
        msg = await bot.send_sticker(chat_id, file_or_id, protect_content=protect_content)
        return (msg.sticker.file_id if msg.sticker else None), msg.message_id

    msg = await bot.send_document(chat_id, file_or_id, caption=caption, protect_content=protect_content, parse_mode="HTML")
    return (msg.document.file_id if msg.document else None), msg.message_id


async def send_cached_or_file(
    bot: Bot,
    chat_id: int,
    media_type: str,
    file_or_id: str | FSInputFile,
    caption: str,
    title: str | None = None,
    performer: str | None = None,
    duration: int | None = None,
    thumb: FSInputFile | None = None,
) -> str | None:
    """Send media via Telegram Bot API and return resulting telegram file_id."""
    try:
        fid, _ = await _send_media_with_id(
            bot,
            chat_id,
            media_type,
            file_or_id,
            caption,
            title=title,
            performer=performer,
            duration=duration,
            thumb=thumb,
        )
        return fid
    except Exception:
        if media_type == "animation" and isinstance(file_or_id, str):
            for fallback_type in ("document", "video"):
                try:
                    fid, _ = await _send_media_with_id(
                        bot,
                        chat_id,
                        fallback_type,
                        file_or_id,
                        caption,
                        title=title,
                        performer=performer,
                        duration=duration,
                        thumb=thumb,
                    )
                    return fid
                except Exception:
                    continue
        raise


def schedule_auto_delete_message(
    bot: Bot, chat_id: int, message_id: int | None, delay_seconds: int
) -> asyncio.Task[None] | None:
    """Non-blocking background timer to auto-delete sensitive messages after delay_seconds."""
    if not message_id or delay_seconds <= 0:
        return None

    async def _delete_later() -> None:
        try:
            await asyncio.sleep(delay_seconds)
            await bot.delete_message(chat_id, message_id)
        except Exception:
            pass

    task = asyncio.create_task(_delete_later())
    _BACKGROUND_TASKS.add(task)
    task.add_done_callback(_BACKGROUND_TASKS.discard)
    return task


async def mirror_to_archive_channel(
    bot: Bot,
    media_type: str,
    file_id: str | None,
    platform: str,
    user_id: int,
    title: str,
    size_bytes: int,
    source_url: str,
) -> None:
    """Mirror downloaded media via Telegram file_id to configured Archive Channel/Supergroup."""
    from bot.services.app_settings_service import get_cached_store_settings

    store = get_cached_store_settings()
    archive_ch = store.archive_channel_id or get_settings().ARCHIVE_CHANNEL_ID
    archive_topic = store.archive_topic_id if store.archive_channel_id else get_settings().ARCHIVE_TOPIC_ID
    if not archive_ch or not file_id:
        return
    archive_cap = (
        f"🗄 <b>آرشیو دانلود (#{escape(platform)})</b>\n"
        f"📌 {escape(title[:100])}\n"
        f"👤 کاربر: <code>{user_id}</code> · 💾 {fmt_bytes(size_bytes)}\n"
        f"🔗 <code>{escape(source_url[:180])}</code>"
    )
    kwargs: dict = {"parse_mode": "HTML"}
    if archive_topic:
        kwargs["message_thread_id"] = archive_topic
    try:
        if media_type == "video":
            await bot.send_video(archive_ch, file_id, caption=archive_cap, **kwargs)
        elif media_type == "audio":
            await bot.send_audio(archive_ch, file_id, caption=archive_cap, **kwargs)
        elif media_type == "voice":
            await bot.send_voice(archive_ch, file_id, caption=archive_cap, **kwargs)
        elif media_type == "video_note":
            await bot.send_video_note(archive_ch, file_id, **({"message_thread_id": archive_topic} if archive_topic else {}))
        elif media_type == "photo":
            await bot.send_photo(archive_ch, file_id, caption=archive_cap, **kwargs)
        elif media_type == "animation":
            await bot.send_animation(archive_ch, file_id, caption=archive_cap, **kwargs)
        elif media_type == "sticker":
            await bot.send_sticker(
                archive_ch,
                file_id,
                **({"message_thread_id": archive_topic} if archive_topic else {}),
            )
        else:
            await bot.send_document(archive_ch, file_id, caption=archive_cap, **kwargs)
    except Exception as exc:
        logger.warning("Archive channel mirror failed: %s", exc)


async def _maybe_push_export_webhook(
    session: AsyncSession,
    user_id: int,
    job_uid: str,
    platform: str,
    title: str,
    media_type: str,
    size_bytes: int,
    file_id: str | None,
) -> None:
    if not file_id:
        return
    owner = await UserRepository(session).get_by_telegram_id(user_id)
    user_hook = str((owner.presets_json or {}).get("export_webhook_url") or "").strip() if owner else ""
    from bot.services.access_policy_service import get_access_policy

    policy = await get_access_policy(session)
    global_hook = str(policy.get("global_webhook_url") or "").strip()
    hooks = {h for h in (user_hook, global_hook) if h}
    if hooks:
        payload = {
            "event": "download_completed",
            "job_uid": job_uid,
            "platform": platform,
            "title": title,
            "media_type": media_type,
            "size_bytes": size_bytes,
            "download_url": build_signed_export_url(job_uid),
        }
        for webhook_url in hooks:
            await push_job_to_export_webhook(webhook_url, payload)


async def _auto_forward_if_configured(
    bot: Bot,
    opts: dict,
    user_id: int,
    from_chat_id: int | str,
    sent_msg_id: int | None,
    *,
    is_adult: bool,
    job_uid: str,
) -> None:
    if is_adult or not sent_msg_id:
        return
    fwd_chat = str(opts.get("auto_forward_chat_id") or "").strip()
    if not fwd_chat:
        return
    try:
        from bot.services.channel_publisher_service import verify_channel_post_access

        ok_access, canonical_dest, _ = await verify_channel_post_access(bot, fwd_chat, user_id)
        if ok_access and canonical_dest:
            await bot.copy_message(chat_id=canonical_dest, from_chat_id=from_chat_id, message_id=sent_msg_id)
    except Exception:
        logger.debug("auto_forward skipped for job %s -> %s", job_uid, fwd_chat)


def _merge_job_tags(opts: dict, auto_tags: list[str]) -> list[str]:
    return list(dict.fromkeys([*auto_tags, *list(opts.get("tags") or [])]))


async def _deliver_reused_media(
    *,
    bot: Bot,
    session: AsyncSession,
    dl_repo: DownloadRepository,
    job: Any,
    user_id: int,
    target_chat_id: int | str,
    caption: str,
    telegram_file_id: str,
    media_type: str,
    file_size_bytes: int | None,
    title: str | None,
    publish_cb: Any,
    status_chat_id: int | None,
    status_message_id: int | None,
) -> None:
    """Shared DRY delivery path for MediaCache and In-Flight Deduplication hits."""
    await _telegram_send_with_retry(
        lambda: send_cached_or_file(
            bot,
            target_chat_id,
            media_type,
            telegram_file_id,
            caption=caption,
            title=title,
        )
    )
    await dl_repo.mark_status(
        job,
        "done",
        progress=100,
        telegram_file_id=telegram_file_id,
        media_type=media_type,
        file_size_bytes=file_size_bytes,
    )
    await session.commit()
    await publish_cb(100, "done")
    await _maybe_push_export_webhook(
        session,
        user_id,
        job.job_uid,
        job.platform,
        title or job.title or "Media",
        media_type,
        file_size_bytes,
        telegram_file_id,
    )
    if status_chat_id and status_message_id:
        try:
            await bot.delete_message(status_chat_id, status_message_id)
        except Exception:
            pass


async def execute_download_job(
    job_uid: str,
    session_factory: async_sessionmaker[AsyncSession],
    bot: Bot,
    cache: FastCache | None = None,
    status_chat_id: int | None = None,
    status_message_id: int | None = None,
    strip_caption: bool = False,
) -> None:
    settings = get_settings()
    work_dir = settings.temp_dir_path / f"job_{job_uid}_{uuid.uuid4().hex[:6]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    ig_session_id: int | None = None
    dedup_key: str | None = None
    is_dedup_leader = False

    highest_pct = 0
    last_bot_pct = -1

    async def _publish(pct: int, stage: str) -> None:
        nonlocal highest_pct, last_bot_pct
        if stage == "done":
            emitted_pct = 100
        elif stage == "rotating_proxy":
            emitted_pct = max(highest_pct, int(pct))
        else:
            emitted_pct = max(highest_pct, min(99, int(pct)))
        highest_pct = emitted_pct
        if cache is not None:
            await cache.publish_progress(
                user_id,
                {"job_uid": job_uid, "progress": emitted_pct, "status": stage},
            )
        if status_chat_id and status_message_id and (
            emitted_pct in (10, 35, 70, 95) or emitted_pct - last_bot_pct >= 15
        ):
            last_bot_pct = emitted_pct
            try:
                await bot.edit_message_text(
                    chat_id=status_chat_id,
                    message_id=status_message_id,
                    text=f"⚡ <b>در حال پردازش ({stage})</b>\n<code>{progress_bar(emitted_pct)}</code> {emitted_pct}%",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    try:
        async with session_factory() as session:
            from bot.services.app_settings_service import get_store_settings

            store = await get_store_settings(session)
            dl_repo = DownloadRepository(session)
            job = await dl_repo.get_by_uid(job_uid)
            if job is None or job.status == "cancelled":
                return
            user_id = job.user_telegram_id
            opts = dict(job.options_json or {})
            raw_reply = opts.get("reply_chat_id")
            if isinstance(raw_reply, str) and raw_reply.strip() and not raw_reply.strip().lstrip("-").isdigit():
                target_chat_id: int | str = raw_reply.strip()
            else:
                target_chat_id = int(raw_reply or user_id)
            ent = await resolve_entitlements(session, user_id)
            owner = await UserRepository(session).get_by_telegram_id(user_id)
            user_presets = dict(owner.presets_json or {}) if owner else {}

            is_adult = job.platform == "adult_18"
            bot_uname = await resolve_bot_username(bot)
            caption = render_custom_caption(
                raw_title=job.title or "Media",
                platform=job.platform,
                bot_username=bot_uname,
                presets=user_presets,
                strip_caption=strip_caption,
                remove_footer=ent.remove_watermark_footer,
                is_adult=is_adult,
                auto_delete_seconds=store.adult_auto_delete_seconds,
            )

            # 1. Check MediaCache for instant delivery (never cache 18+ self-destructing items)
            if job.media_id and not is_adult:
                cached = await dl_repo.get_cached_media(
                    job.platform,
                    job.media_id,
                    job.quality,
                    job.target_format,
                )
                if cached is not None:
                    cache_tags = _build_auto_tags(job.platform, cached.media_type, job.target_format, None, from_cache=True)
                    merged_tags = list(dict.fromkeys([*cache_tags, *list(opts.get("tags") or [])]))
                    job.options_json = {**opts, "from_cache": True, "tags": merged_tags}
                    await _deliver_reused_media(
                        bot=bot,
                        session=session,
                        dl_repo=dl_repo,
                        job=job,
                        user_id=user_id,
                        target_chat_id=target_chat_id,
                        caption=caption,
                        telegram_file_id=cached.telegram_file_id,
                        media_type=cached.media_type,
                        file_size_bytes=cached.file_size_bytes,
                        title=cached.title,
                        publish_cb=_publish,
                        status_chat_id=status_chat_id,
                        status_message_id=status_message_id,
                    )
                    return

            # 1b. Normalize known shortlinks so dedup/cache match canonical target URLs
            source_url = await expand_short_url(job.source_url)
            if source_url != job.source_url:
                job.source_url = source_url

            # 1c. In-Flight Deduplication: share active concurrent identical download
            from bot.services.dedup_service import (
                DedupResult,
                build_dedup_key,
                is_dedup_eligible,
                register_inflight_leader,
                resolve_inflight_leader,
                wait_for_inflight_leader,
            )

            if is_dedup_eligible(job.platform, opts):
                dedup_key = build_dedup_key(job.platform, job.source_url, job.quality, job.target_format)
                leader = await dl_repo.find_inflight_duplicate(
                    job.platform,
                    job.source_url,
                    job.quality,
                    job.target_format,
                    exclude_uid=job_uid,
                )
                if leader is not None:
                    await _publish(15, "dedup")
                    shared = await wait_for_inflight_leader(session_factory, leader.job_uid, dedup_key)
                    if shared is not None and shared.telegram_file_id:
                        await _deliver_reused_media(
                            bot=bot,
                            session=session,
                            dl_repo=dl_repo,
                            job=job,
                            user_id=user_id,
                            target_chat_id=target_chat_id,
                            caption=caption,
                            telegram_file_id=shared.telegram_file_id,
                            media_type=shared.media_type,
                            file_size_bytes=shared.file_size_bytes,
                            title=shared.title,
                            publish_cb=_publish,
                            status_chat_id=status_chat_id,
                            status_message_id=status_message_id,
                        )
                        return
                is_dedup_leader = register_inflight_leader(dedup_key)

            provider = get_registry().get(job.platform)
            if provider is None:
                raise RuntimeError(f"پلاگین پلتفرم {job.platform} یافت نشد.")

            ctx = DownloadContext(
                work_dir=work_dir,
                tg_api_id=settings.TG_API_ID,
                tg_api_hash=settings.TG_API_HASH,
            )

            await dl_repo.mark_status(job, "downloading", progress=10)
            await session.commit()

            auto_split_enabled = bool(opts.get("auto_split") or user_presets.get("auto_split"))
            req = DownloadRequest(
                url=job.source_url,
                quality=job.quality,
                target_format=job.target_format,
                trim_start=opts.get("trim_start"),
                trim_end=opts.get("trim_end"),
                compress_mb=opts.get("compress_mb"),
                watermark_text=opts.get("watermark_text"),
                burn_subtitles=bool(opts.get("burn_subtitles", False)),
                subtitle_langs=str(opts.get("subtitle_langs") or "fa,en"),
                audio_fx=opts.get("audio_fx"),
                overlay_logo_path=opts.get("overlay_logo_path"),
                intro_clip_path=opts.get("intro_clip_path"),
                outro_clip_path=opts.get("outro_clip_path"),
                live_duration_sec=opts.get("live_duration_sec"),
                privacy_clean=bool(opts.get("privacy_clean", False)),
                gif_caption=opts.get("gif_caption"),
                max_file_mb=ent.max_file_mb,
                auto_split=auto_split_enabled,
            )

            async def _run_single_download(cur_provider: Any, cur_req: DownloadRequest, cur_ctx: DownloadContext) -> DownloadResult:
                nonlocal ig_session_id
                dl_res, used_ig_id = await run_with_resilience(
                    session=session,
                    platform_id=cur_provider.platform_id,
                    work_dir=cur_ctx.work_dir,
                    user_id=user_id,
                    allow_private_ig=ent.allow_private_ig,
                    allow_pooled_cookies=ent.allow_pooled_cookies,
                    allow_restricted_tg=ent.allow_restricted_tg,
                    ctx=cur_ctx,
                    operation=lambda active_ctx: cur_provider.download(cur_req, active_ctx, _publish),
                    on_retry=_publish,
                )
                ig_session_id = used_ig_id
                return dl_res

            batch_urls: list[str] = list(opts.get("batch_urls") or [])
            if batch_urls and job.target_format == "zip":
                bundled_paths: list[Path] = []
                inner_fmt = str(opts.get("batch_inner_format") or "mp3")
                from bot.services.app_settings_service import get_cached_store_settings

                sleep_req = get_cached_store_settings().ytdlp_sleep_requests
                for idx, item_url in enumerate(batch_urls[:15]):
                    if idx > 0 and sleep_req > 0:
                        await asyncio.sleep(min(sleep_req, 2.0))
                    sub_dir = work_dir / f"item_{idx}"
                    sub_dir.mkdir(parents=True, exist_ok=True)
                    sub_prov = get_registry().match_url(item_url) or provider
                    sub_proxy = await acquire_healthy_proxy(session) or ctx.proxy_url
                    sub_cookies = ctx.cookies_file if sub_prov.platform_id == provider.platform_id else None
                    sub_ctx = DownloadContext(work_dir=sub_dir, cookies_file=sub_cookies, proxy_url=sub_proxy)
                    sub_req = DownloadRequest(
                        url=item_url,
                        quality=job.quality,
                        target_format=inner_fmt,
                        max_file_mb=ent.max_file_mb,
                        privacy_clean=req.privacy_clean,
                    )
                    sub_res = await _run_single_download(sub_prov, sub_req, sub_ctx)
                    bundled_paths.append(sub_res.file_path)
                zip_out = work_dir / "playlist_bundle.zip"
                await asyncio.to_thread(bundle_files_zip, bundled_paths, zip_out)
                result = DownloadResult(file_path=zip_out, media_type="document", title=job.title or "Playlist Bundle")
            else:
                result = await _run_single_download(provider, req, ctx)

            # Handle multi-slide Carousel albums: either bundle as single .zip or send media group
            if result.extra_files and job.target_format == "zip":
                all_files = [result.file_path, *result.extra_files][:25]
                zip_out = work_dir / "album_bundle.zip"
                await asyncio.to_thread(bundle_files_zip, all_files, zip_out)
                result = DownloadResult(file_path=zip_out, media_type="document", title=result.title)
            elif result.extra_files:
                all_files = [result.file_path, *result.extra_files][:10]
                all_types = [result.media_type, *result.extra_media_types][:10]
                media_group = []
                total_size = 0
                for idx, (fpath, mtype) in enumerate(zip(all_files, all_types, strict=False)):
                    total_size += fpath.stat().st_size
                    inp = FSInputFile(str(fpath))
                    item_cap = caption if (idx == 0 and not strip_caption) else None
                    if mtype == "photo":
                        media_group.append(InputMediaPhoto(media=inp, caption=item_cap, parse_mode="HTML"))
                    else:
                        media_group.append(InputMediaVideo(media=inp, caption=item_cap, parse_mode="HTML"))
                await _publish(92, "uploading")
                sent_msgs = await _telegram_send_with_retry(
                    lambda: bot.send_media_group(target_chat_id, media=media_group)
                )
                first_msg = sent_msgs[0]
                first_fid = (
                    first_msg.video.file_id
                    if first_msg.video
                    else first_msg.photo[-1].file_id
                    if first_msg.photo
                    else None
                )
                await dl_repo.mark_status(
                    job,
                    "done",
                    progress=100,
                    telegram_file_id=first_fid,
                    media_type=all_types[0],
                    file_size_bytes=total_size,
                )
                await record_provider_success(session, job.platform, bot=bot)
                await session.commit()
                if is_dedup_leader and dedup_key:
                    resolve_inflight_leader(dedup_key, None)
                await _publish(100, "done")
                await _maybe_push_export_webhook(
                    session,
                    user_id,
                    job_uid,
                    job.platform,
                    result.title,
                    all_types[0],
                    total_size,
                    first_fid,
                )
                if status_chat_id and status_message_id:
                    try:
                        await bot.delete_message(status_chat_id, status_message_id)
                    except Exception:
                        pass
                return

            size_bytes = result.file_path.stat().st_size
            max_bytes = ent.max_file_mb * 1024 * 1024
            if size_bytes > max_bytes:
                auto_split = bool(opts.get("auto_split") or (user_presets.get("auto_split") if "user_presets" in locals() else False))
                if auto_split and not is_adult:
                    await _publish(92, "uploading")
                    part_limit = max(max_bytes - 512 * 1024, 512 * 1024)
                    parts = await asyncio.to_thread(split_oversized_file, result.file_path, work_dir, part_limit)
                    first_fid: str | None = None
                    for p_idx, p_path in enumerate(parts, 1):
                        p_cap = f"{caption}\n📦 پارت {p_idx}/{len(parts)}" if not strip_caption else f"📦 Part {p_idx}/{len(parts)}"
                        pfid, _ = await _telegram_send_with_retry(
                            lambda p=p_path, c=p_cap: _send_media_with_id(
                                bot,
                                target_chat_id,
                                "document",
                                FSInputFile(str(p)),
                                caption=c,
                                protect_content=is_adult,
                            )
                        )
                        if first_fid is None:
                            first_fid = pfid
                    await dl_repo.mark_status(
                        job,
                        "done",
                        progress=100,
                        telegram_file_id=first_fid,
                        media_type="document",
                        file_size_bytes=size_bytes,
                    )
                    await record_provider_success(session, job.platform, bot=bot)
                    await session.commit()
                    if is_dedup_leader and dedup_key:
                        resolve_inflight_leader(dedup_key, None)
                    if not is_adult and first_fid:
                        await mirror_to_archive_channel(
                            bot,
                            "document",
                            first_fid,
                            job.platform,
                            user_id,
                            result.title,
                            size_bytes,
                            job.source_url,
                        )
                    await _publish(100, "done")
                    await _maybe_push_export_webhook(
                        session,
                        user_id,
                        job_uid,
                        job.platform,
                        result.title,
                        "document",
                        size_bytes,
                        first_fid,
                    )
                    if status_chat_id and status_message_id:
                        try:
                            await bot.delete_message(status_chat_id, status_message_id)
                        except Exception:
                            pass
                    return
                raise RuntimeError(
                    f"حجم فایل ({fmt_bytes(size_bytes)}) از سقف پلن شما ({ent.max_file_mb} MB) بیشتر است."
                )

            if result.media_type == "sticker_pack":
                owner = await UserRepository(session).get_by_telegram_id(user_id)
                brand = store.app_name or "MediaPulse"
                owner_label = (owner.full_name or owner.username or brand) if owner else brand
                pack_url = await add_sticker_to_user_pack(
                    bot, user_id, owner_label, result.file_path
                )
                result.media_type = "sticker"
                safe_pack_url = escape(pack_url)
                await bot.send_message(
                    target_chat_id,
                    f"✨ <b>استیکر به پک اختصاصی شما اضافه شد!</b>\n📦 <a href=\"{safe_pack_url}\">{safe_pack_url}</a>",
                    parse_mode="HTML",
                )

            await _publish(92, "uploading")
            thumb_input = FSInputFile(str(result.thumbnail_path)) if result.thumbnail_path and result.thumbnail_path.exists() else None
            file_id, sent_msg_id = await _telegram_send_with_retry(
                lambda: _send_media_with_id(
                    bot,
                    target_chat_id,
                    result.media_type,
                    FSInputFile(str(result.file_path)),
                    caption=caption if (not strip_caption or is_adult) else "",
                    title=result.title,
                    performer=result.performer,
                    duration=result.duration_sec,
                    thumb=thumb_input,
                    protect_content=is_adult,
                )
            )

            if is_adult:
                schedule_auto_delete_message(
                    bot, target_chat_id, sent_msg_id, store.adult_auto_delete_seconds
                )
            elif file_id and job.media_id:
                await dl_repo.upsert_cached_media(
                    platform=job.platform,
                    media_key=job.media_id,
                    quality=job.quality,
                    target_format=job.target_format,
                    media_type=result.media_type,
                    telegram_file_id=file_id,
                    file_size_bytes=size_bytes,
                    title=result.title,
                )

            opts["from_cache"] = False
            if result.duration_sec:
                opts["duration_sec"] = int(result.duration_sec)
            if result.original_size_bytes and result.original_size_bytes > size_bytes:
                opts["original_size_bytes"] = int(result.original_size_bytes)
            auto_tags = _build_auto_tags(
                job.platform,
                result.media_type,
                job.target_format,
                result.duration_sec,
                from_cache=False,
            )
            opts["tags"] = list(dict.fromkeys([*auto_tags, *list(opts.get("tags") or [])]))
            job.options_json = opts
            await dl_repo.mark_status(
                job,
                "done",
                progress=100,
                telegram_file_id=None if is_adult else file_id,
                media_type=result.media_type,
                file_size_bytes=size_bytes,
            )
            await record_provider_success(session, job.platform, bot=bot)
            await session.commit()
            if is_dedup_leader and dedup_key and file_id and not is_adult:
                resolve_inflight_leader(
                    dedup_key,
                    DedupResult(
                        telegram_file_id=file_id,
                        media_type=result.media_type,
                        file_size_bytes=size_bytes,
                        title=result.title,
                    ),
                )
                is_dedup_leader = False
            if not is_adult:
                await _auto_forward_if_configured(
                    bot,
                    opts,
                    user_id,
                    target_chat_id,
                    sent_msg_id,
                    is_adult=is_adult,
                    job_uid=job_uid,
                )
                await mirror_to_archive_channel(
                    bot,
                    result.media_type,
                    file_id,
                    job.platform,
                    user_id,
                    result.title,
                    size_bytes,
                    job.source_url,
                )
            await _publish(100, "done")
            if not is_adult:
                await _maybe_push_export_webhook(
                    session,
                    user_id,
                    job_uid,
                    job.platform,
                    result.title,
                    result.media_type,
                    size_bytes,
                    file_id,
                )
            if status_chat_id and status_message_id:
                try:
                    await bot.delete_message(status_chat_id, status_message_id)
                except Exception:
                    pass

    except (Exception, asyncio.CancelledError) as exc:
        is_cancelled = isinstance(exc, asyncio.CancelledError)
        if is_cancelled:
            logger.warning("Download job %s cancelled/timed out", job_uid)
        else:
            logger.exception("Download job %s failed", job_uid)
        raw_err = "عملیات به دلیل پایان زمان پردازش متوقف شد." if is_cancelled else (str(exc).strip() or exc.__class__.__name__)[:350]
        friendly_err = sanitize_error_for_user(raw_err)
        async with session_factory() as err_session:
            dl_repo = DownloadRepository(err_session)
            job = await dl_repo.get_by_uid(job_uid)
            if job is not None:
                alert_tags: list[str] = []
                if job.platform == "instagram" and ig_session_id is not None:
                    alert_tags.append(f"⚠️ خطا در سشن اینستاگرام #{ig_session_id}")
                if not is_cancelled and is_ip_block_error(raw_err):
                    alert_tags.append(f"🛡 محدودیت IP / ضدربات در {escape(job.platform)}")
                # Avoid double-messaging the admin when ADMIN_CHAT_ID points directly to the same DM
                if alert_tags and settings.ADMIN_CHAT_ID != job.user_telegram_id:
                    await notify_admin_topic(
                        bot,
                        "ADMIN_TOPIC_ALERTS",
                        f"{' · '.join(alert_tags)}\n👤 کاربر: <code>{job.user_telegram_id}</code>\n<code>{escape(raw_err[:300])}</code>",
                    )
                await dl_repo.mark_status(job, "failed", error_message=raw_err)
                await refund_job_extra_quota_if_needed(err_session, job)
                if not is_cancelled:
                    await record_provider_failure(err_session, job.platform, raw_err, bot=bot)
                await err_session.commit()
                if cache is not None:
                    progress_payload: dict[str, Any] = {
                        "job_uid": job_uid,
                        "progress": 0,
                        "status": "failed",
                        "error": friendly_err,
                    }
                    if job.user_telegram_id in settings.ADMIN_IDS:
                        progress_payload["admin_error"] = raw_err
                    await cache.publish_progress(job.user_telegram_id, progress_payload)
                is_miniapp_job = (job.options_json or {}).get("source") == "miniapp"
                if not is_miniapp_job:
                    try:
                        from aiogram.utils.keyboard import InlineKeyboardBuilder

                        err_kb = InlineKeyboardBuilder()
                        err_kb.button(text="🚨 گزارش خرابی سرویس به مدیریت", callback_data=f"outage:report:{job.platform}")
                        user_body = f"❌ <b>خطا در دانلود:</b> <code>{escape(friendly_err)}</code>"
                        if job.user_telegram_id in settings.ADMIN_IDS:
                            user_body += f"\n\n🔧 <b>جزئیات فنی (ادمین):</b>\n<code>{escape(raw_err[:220])}</code>"
                        await bot.send_message(
                            job.user_telegram_id,
                            user_body,
                            reply_markup=err_kb.as_markup(),
                            parse_mode="HTML",
                        )
                    except Exception:
                        pass
        if is_cancelled:
            raise
    finally:
        if is_dedup_leader and dedup_key:
            from bot.services.dedup_service import resolve_inflight_leader

            resolve_inflight_leader(dedup_key, None)
        shutil.rmtree(work_dir, ignore_errors=True)

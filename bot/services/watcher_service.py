"""Auto-watcher, Social-to-Channel Publisher, Moderation Queue, Daily Digest & Channel Bundles service."""
from __future__ import annotations

import logging
import shutil
import uuid
from datetime import timedelta
from html import escape

from aiogram import Bot
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import PendingModerationItem, User, WatchSubscription, utcnow
from bot.downloaders.base import DownloadContext
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import InstagramSessionManager
from bot.handlers.downloader import enqueue_download
from bot.services.access_policy_service import get_access_policy
from bot.services.cloud_export_service import push_job_to_export_webhook
from bot.services.proxy_service import acquire_healthy_proxy
from bot.services.quota_service import resolve_entitlements
from bot.services.social_feed_service import (
    CHANNEL_BUNDLES,
    extract_ig_profile_username,
    fetch_instagram_profile_snapshot,
    fetch_social_feed_items,
    is_social_feed_url,
)
from bot.services.transcription import translate_caption

logger = logging.getLogger(__name__)


async def list_watchers(session: AsyncSession, user_telegram_id: int) -> list[WatchSubscription]:
    res = await session.execute(
        select(WatchSubscription)
        .where(WatchSubscription.user_telegram_id == user_telegram_id, WatchSubscription.is_active.is_(True))
        .order_by(WatchSubscription.created_at.desc())
    )
    return list(res.scalars().all())


async def create_watcher(
    session: AsyncSession,
    user_telegram_id: int,
    source_url: str,
    label: str = "",
    interval_hours: int = 6,
    target_format: str = "original",
    min_duration_sec: int | None = None,
    max_duration_sec: int | None = None,
    keyword_filter: str | None = None,
    target_chat_id: str = "",
    require_moderation: bool = False,
    auto_translate: bool = False,
    digest_mode: bool = False,
    media_only: bool = False,
    exclude_retweets: bool = True,
    ig_watch_posts: bool = True,
    ig_watch_stories: bool = True,
    ig_notify_live: bool = True,
    ig_notify_bio: bool = False,
    ig_notify_only: bool = False,
    ig_custom_alert: str = "",
) -> dict:
    clean_url = source_url.strip()
    feed_kind = is_social_feed_url(clean_url)
    if feed_kind == "instagram_profile":
        uname = extract_ig_profile_username(clean_url)
        if uname:
            clean_url = f"https://www.instagram.com/{uname}/"
            if not label.strip():
                label = f"@{uname}"
    provider = None if feed_kind else get_registry().match_url(clean_url)
    if feed_kind is None and provider is None:
        return {"ok": False, "error": "این لینک (یا پیج توییتر/اینستاگرام/RSS) برای پایش خودکار پشتیبانی نمی‌شود."}

    platform_id = feed_kind or provider.platform_id
    default_label = "Instagram Profile" if feed_kind == "instagram_profile" else ("X/RSS Feed" if feed_kind else provider.display_name)

    ent = await resolve_entitlements(session, user_telegram_id)
    max_watchers = 15 if ent.is_paid else 2
    existing = await list_watchers(session, user_telegram_id)
    if len(existing) >= max_watchers:
        return {
            "ok": False,
            "error": f"سقف واچر فعال برای پلن شما {max_watchers} عدد است.",
        }

    filters: dict = {
        "media_only": bool(media_only),
        "exclude_retweets": bool(exclude_retweets),
        "ig_watch_posts": bool(ig_watch_posts),
        "ig_watch_stories": bool(ig_watch_stories),
        "ig_notify_live": bool(ig_notify_live),
        "ig_notify_bio": bool(ig_notify_bio),
        "ig_notify_only": bool(ig_notify_only),
        "ig_custom_alert": (ig_custom_alert or "").strip()[:140],
    }
    if min_duration_sec is not None and int(min_duration_sec) > 0:
        filters["min_duration_sec"] = int(min_duration_sec)
    if max_duration_sec is not None and int(max_duration_sec) > 0:
        filters["max_duration_sec"] = int(max_duration_sec)
    if keyword_filter and keyword_filter.strip():
        filters["keyword_filter"] = keyword_filter.strip()[:64]

    hours = max(1, min(168, int(interval_hours or 6)))
    watcher = WatchSubscription(
        user_telegram_id=user_telegram_id,
        platform=platform_id,
        source_url=clean_url[:500],
        label=(label.strip() or default_label)[:120],
        interval_hours=hours,
        target_format=(target_format or "original").strip()[:24],
        target_chat_id=(target_chat_id or "").strip()[:64],
        require_moderation=bool(require_moderation),
        auto_translate=bool(auto_translate),
        digest_mode=bool(digest_mode),
        filters_json=filters,
        next_run_at=utcnow() + timedelta(hours=hours),
    )
    session.add(watcher)
    await session.flush()
    return {"ok": True, "watcher": watcher}


def matches_watcher_filters(
    title: str,
    duration_sec: int | None,
    filters: dict | None,
    *,
    has_media: bool = True,
) -> bool:
    """Evaluate keyword, media-only, and duration bounds against candidate watcher feed items."""
    cfg = filters or {}
    if cfg.get("media_only") and not has_media:
        return False
    kw = str(cfg.get("keyword_filter") or "").strip().lower()
    if kw and kw not in (title or "").lower():
        return False
    ex_raw = str(cfg.get("exclude_keywords") or "").strip().lower()
    if ex_raw:
        low_title = (title or "").lower()
        if any(tok.strip() and tok.strip() in low_title for tok in ex_raw.split(",")):
            return False
    min_d = cfg.get("min_duration_sec")
    if min_d is not None and duration_sec is not None and duration_sec < int(min_d):
        return False
    max_d = cfg.get("max_duration_sec")
    if max_d is not None and duration_sec is not None and duration_sec > int(max_d):
        return False
    return True


async def delete_watcher(session: AsyncSession, watcher_id: int, user_telegram_id: int) -> bool:
    res = await session.execute(
        select(WatchSubscription).where(
            WatchSubscription.id == watcher_id,
            WatchSubscription.user_telegram_id == user_telegram_id,
        )
    )
    watcher = res.scalar_one_or_none()
    if watcher is None:
        return False
    await session.delete(watcher)
    await session.flush()
    return True


async def update_watcher_config(
    session: AsyncSession,
    watcher_id: int,
    user_telegram_id: int,
    *,
    interval_hours: int | None = None,
    target_chat_id: str | None = None,
    require_moderation: bool | None = None,
    auto_translate: bool | None = None,
    digest_mode: bool | None = None,
    ig_watch_posts: bool | None = None,
    ig_watch_stories: bool | None = None,
    ig_notify_live: bool | None = None,
    ig_notify_bio: bool | None = None,
    ig_notify_only: bool | None = None,
    ig_custom_alert: str | None = None,
    keyword_filter: str | None = None,
    exclude_keywords: str | None = None,
) -> WatchSubscription | None:
    """Update per-username/per-watcher triggers, notification mode, target channel & custom alert text."""
    watcher = (
        await session.execute(
            select(WatchSubscription).where(
                WatchSubscription.id == watcher_id,
                WatchSubscription.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if watcher is None:
        return None
    if interval_hours is not None:
        watcher.interval_hours = max(1, min(168, int(interval_hours)))
    if target_chat_id is not None:
        watcher.target_chat_id = target_chat_id.strip()[:64]
    if require_moderation is not None:
        watcher.require_moderation = bool(require_moderation)
    if auto_translate is not None:
        watcher.auto_translate = bool(auto_translate)
    if digest_mode is not None:
        watcher.digest_mode = bool(digest_mode)

    filters = dict(watcher.filters_json or {})
    for key, val in (
        ("ig_watch_posts", ig_watch_posts),
        ("ig_watch_stories", ig_watch_stories),
        ("ig_notify_live", ig_notify_live),
        ("ig_notify_bio", ig_notify_bio),
        ("ig_notify_only", ig_notify_only),
    ):
        if val is not None:
            filters[key] = bool(val)
    if ig_custom_alert is not None:
        filters["ig_custom_alert"] = ig_custom_alert.strip()[:140]
    if keyword_filter is not None:
        filters["keyword_filter"] = keyword_filter.strip()[:120]
    if exclude_keywords is not None:
        filters["exclude_keywords"] = exclude_keywords.strip()[:120]
    watcher.filters_json = filters
    await session.flush()
    return watcher


def _resolve_chat_target(raw_target: str, fallback_uid: int) -> int | str:
    clean = (raw_target or "").strip()
    if not clean:
        return fallback_uid
    return int(clean) if clean.lstrip("-").isdigit() else clean


async def _dispatch_social_text_post(
    bot: Bot,
    *,
    target_chat: int | str,
    caption: str,
    media_url: str = "",
) -> None:
    clean_media_path = media_url.split("?", 1)[0].lower() if media_url else ""
    if clean_media_path and any(clean_media_path.endswith(ext) for ext in (".jpg", ".jpeg", ".png", ".webp")):
        await bot.send_photo(target_chat, media_url, caption=caption[:1000], parse_mode="HTML")
    elif clean_media_path and (clean_media_path.endswith(".mp4") or ".mp4" in media_url.lower()):
        await bot.send_video(target_chat, media_url, caption=caption[:1000], parse_mode="HTML")
    else:
        await bot.send_message(target_chat, caption[:4000], parse_mode="HTML", disable_web_page_preview=False)


async def _emit_social_webhooks(
    session: AsyncSession,
    *,
    owner_uid: int,
    watcher: WatchSubscription,
    item_id: str,
    title: str,
    source_url: str,
) -> None:
    payload = {
        "event": "social_capture",
        "watcher_id": watcher.id,
        "platform": watcher.platform,
        "item_id": item_id,
        "title": title,
        "url": source_url,
        "target_chat_id": watcher.target_chat_id,
    }
    user = (await session.execute(select(User).where(User.telegram_id == owner_uid))).scalar_one_or_none()
    user_hook = str((user.presets_json or {}).get("export_webhook_url") or "").strip() if user else ""
    policy = await get_access_policy(session)
    global_hook = str(policy.get("global_webhook_url") or "").strip()
    for hook in {h for h in (user_hook, global_hook) if h}:
        await push_job_to_export_webhook(hook, payload)


async def install_channel_bundle(
    session: AsyncSession,
    user_telegram_id: int,
    bundle_id: str,
    *,
    target_chat_id: str = "",
    auto_translate: bool = False,
    require_moderation: bool = False,
    digest_mode: bool = False,
) -> list[WatchSubscription]:
    bundle = next((b for b in CHANNEL_BUNDLES if b["id"] == bundle_id), None)
    if bundle is None:
        raise ValueError("پکیج انتخاب‌شده یافت نشد.")
    created: list[WatchSubscription] = []
    for feed in bundle["feeds"]:
        res = await create_watcher(
            session,
            user_telegram_id,
            source_url=feed["url"],
            label=feed["label"],
            interval_hours=feed["interval_hours"],
            target_chat_id=target_chat_id,
            auto_translate=auto_translate,
            require_moderation=require_moderation,
            digest_mode=digest_mode,
        )
        if res.get("ok") and res.get("watcher"):
            created.append(res["watcher"])
    return created


async def list_pending_moderation(session: AsyncSession, owner_telegram_id: int) -> list[PendingModerationItem]:
    res = await session.execute(
        select(PendingModerationItem)
        .where(
            PendingModerationItem.owner_telegram_id == owner_telegram_id,
            PendingModerationItem.status == "pending",
        )
        .order_by(PendingModerationItem.created_at.desc())
        .limit(30)
    )
    return list(res.scalars().all())


async def decide_moderation_item(
    session: AsyncSession,
    owner_telegram_id: int,
    mod_id: int,
    *,
    approve: bool,
    bot: Bot | None = None,
) -> bool:
    item = (
        await session.execute(
            select(PendingModerationItem).where(
                PendingModerationItem.id == mod_id,
                PendingModerationItem.owner_telegram_id == owner_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if item is None or item.status != "pending":
        return False

    item.status = "approved" if approve else "rejected"
    await session.flush()

    if approve and bot is not None:
        target = _resolve_chat_target(item.target_chat_id, owner_telegram_id)
        try:
            await _dispatch_social_text_post(bot, target_chat=target, caption=item.caption, media_url=item.media_url)
        except Exception as exc:
            logger.warning("Moderation publish %s failed: %s", mod_id, exc)
            item.status = "pending"
            await session.flush()
            return False
    return True


async def flush_watcher_digests_once(
    session: AsyncSession,
    bot: Bot,
    *,
    watcher_id: int | None = None,
    owner_telegram_id: int | None = None,
) -> int:
    """Publish accumulated daily digest items for watchers with `digest_mode=True`."""
    stmt = select(WatchSubscription).where(
        WatchSubscription.is_active.is_(True),
        WatchSubscription.digest_mode.is_(True),
    )
    if watcher_id is not None:
        stmt = stmt.where(WatchSubscription.id == watcher_id)
    if owner_telegram_id is not None:
        stmt = stmt.where(WatchSubscription.user_telegram_id == owner_telegram_id)
    rows = (await session.execute(stmt)).scalars().all()
    sent = 0
    for w in rows:
        filters = dict(w.filters_json or {})
        pending = list(filters.get("pending_digest") or [])
        if not pending:
            continue
        lines = [f"🗞 <b>خلاصه روزانه ({escape(w.label[:80])})</b>\n"]
        cur_len = len(lines[0])
        for idx, it in enumerate(pending[:15], start=1):
            line = f"{idx}. <a href=\"{escape(str(it['url'])[:300])}\">{escape(str(it['title'])[:120])}</a>"
            if cur_len + len(line) + 1 > 3950:
                break
            lines.append(line)
            cur_len += len(line) + 1
        target = _resolve_chat_target(w.target_chat_id, w.user_telegram_id)
        try:
            await bot.send_message(target, "\n".join(lines), parse_mode="HTML", disable_web_page_preview=True)
            filters["pending_digest"] = []
            w.filters_json = filters
            sent += 1
        except Exception as exc:
            logger.warning("Digest publish for watcher %s failed: %s", w.id, exc)
    await session.flush()
    return sent


async def _process_instagram_profile_watcher(
    session: AsyncSession,
    bot: Bot,
    watcher: WatchSubscription,
    ent,
    work_dir,
) -> int:
    """Handle per-username Instagram Post/Reel, Story, Live & Bio change triggers."""
    username = extract_ig_profile_username(watcher.source_url)
    if not username:
        return 0
    auth = await InstagramSessionManager(session).acquire_for_job(
        work_dir, watcher.user_telegram_id, prefer_personal=ent.allow_private_ig
    )
    proxy_url = auth.proxy_url if auth else await acquire_healthy_proxy(session)
    cookies_file = auth.cookies_file if auth else None

    snap = await fetch_instagram_profile_snapshot(username, cookies_file=cookies_file, proxy_url=proxy_url)
    if not snap:
        return 0

    filters = dict(watcher.filters_json or {})
    target = _resolve_chat_target(watcher.target_chat_id, watcher.user_telegram_id)
    custom_prefix = str(filters.get("ig_custom_alert") or "").strip()
    prefix_line = f"🔔 <b>{escape(custom_prefix)}</b>\n" if custom_prefix else ""
    hits = 0

    # 1) Live Broadcast Notification
    live_id = str(snap.get("live_id") or "")
    if filters.get("ig_notify_live", True) and snap.get("is_live") and live_id and live_id != filters.get("last_live_id"):
        filters["last_live_id"] = live_id
        live_msg = (
            f"{prefix_line}🔴 <b>@{escape(username)} همین الان لایو شد!</b>\n"
            f"👤 {escape(str(snap.get('full_name') or username))}\n"
            f"🔗 <a href=\"{escape(str(snap['live_url']))}\">مشاهده پخش زنده اینستاگرام</a>"
        )
        await bot.send_message(target, live_msg, parse_mode="HTML")
        await _emit_social_webhooks(
            session,
            owner_uid=watcher.user_telegram_id,
            watcher=watcher,
            item_id=live_id,
            title=f"@{username} LIVE",
            source_url=snap["live_url"],
        )
        hits += 1

    # 2) Biography / Profile update notification
    bio_hash = str(snap.get("bio_hash") or "")
    prev_bio_hash = filters.get("last_bio_hash")
    if bio_hash:
        filters["last_bio_hash"] = bio_hash
        if filters.get("ig_notify_bio") and prev_bio_hash and prev_bio_hash != bio_hash:
            await bot.send_message(
                target,
                f"{prefix_line}✏️ <b>تغییر بیوگرافی پروفایل @{escape(username)}</b>\n\n{escape(str(snap.get('biography') or '(خالی)'))}",
                parse_mode="HTML",
            )
            hits += 1

    # 3) Story & Post / Reel monitors (tracked independently per item type)
    candidates: list[tuple[str, str, dict]] = []
    if filters.get("ig_watch_stories", True) and snap.get("latest_story"):
        candidates.append(("story", "last_story_id", snap["latest_story"]))
    if filters.get("ig_watch_posts", True) and snap.get("latest_post"):
        candidates.append(("post", "last_post_id", snap["latest_post"]))

    for kind_label, state_key, item in candidates:
        item_id = str(item.get("id") or "")
        if not item_id or item_id == filters.get(state_key):
            continue
        filters[state_key] = item_id
        raw_title = str(item.get("title") or f"@{username} {kind_label}")
        if not matches_watcher_filters(raw_title, None, filters, has_media=True):
            continue
        rendered = await translate_caption(raw_title, target_lang="fa") if watcher.auto_translate else raw_title
        item_url = str(item.get("url") or watcher.source_url)
        badge = "📸 استوری جدید" if kind_label == "story" else "🎬 پست/ریلز جدید"
        caption = (
            f"{prefix_line}{badge} <b>@{escape(username)}</b>\n\n"
            f"{escape(rendered)}\n\n🔗 <a href=\"{escape(item_url)}\">لینک اینستاگرام</a>"
        )

        await _emit_social_webhooks(
            session,
            owner_uid=watcher.user_telegram_id,
            watcher=watcher,
            item_id=item_id,
            title=rendered[:200],
            source_url=item_url,
        )

        if watcher.require_moderation and watcher.target_chat_id:
            mod = PendingModerationItem(
                watcher_id=watcher.id,
                owner_telegram_id=watcher.user_telegram_id,
                target_chat_id=watcher.target_chat_id,
                platform="instagram",
                item_id=item_id,
                title=rendered[:240],
                caption=caption,
                media_url=str(item.get("media_url") or ""),
                source_url=item_url[:500],
            )
            session.add(mod)
            await session.flush()
            kb = InlineKeyboardBuilder()
            kb.button(text="✅ انتشار در کانال", callback_data=f"mod:approve:{mod.id}")
            kb.button(text="❌ رد", callback_data=f"mod:reject:{mod.id}")
            await bot.send_message(
                watcher.user_telegram_id,
                f"📝 <b>تایید انتشار از @{escape(username)}:</b>\n\n{caption[:3200]}",
                reply_markup=kb.as_markup(),
                parse_mode="HTML",
            )
            hits += 1
        elif filters.get("ig_notify_only"):
            await bot.send_message(target, caption[:4000], parse_mode="HTML")
            hits += 1
        else:
            opts: dict = {}
            if watcher.target_chat_id:
                opts["reply_chat_id"] = target
            await enqueue_download(
                bot=bot,
                session=session,
                user_id=watcher.user_telegram_id,
                platform="instagram",
                url=item_url,
                quality="best",
                target_format=watcher.target_format,
                media_id=item_id,
                title=f"[@{username}] {rendered}"[:120],
                options_json=opts,
                priority=ent.priority_queue,
                enforce_cap=False,
            )
            hits += 1

    watcher.filters_json = filters
    return hits


async def process_due_watchers_once(session: AsyncSession, bot: Bot) -> int:
    """Check due WatchSubscription rows and publish, queue for moderation, collect digest, or enqueue downloads."""
    now = utcnow()
    due_rows = (
        await session.execute(
            select(WatchSubscription)
            .where(WatchSubscription.is_active.is_(True), WatchSubscription.next_run_at <= now)
            .limit(20)
        )
    ).scalars().all()

    triggered = 0
    settings = get_settings()
    registry = get_registry()

    for watcher in due_rows:
        watcher.last_run_at = now
        watcher.next_run_at = now + timedelta(hours=max(1, watcher.interval_hours))

        work_dir = settings.temp_dir_path / f"watch_{watcher.id}_{uuid.uuid4().hex[:6]}"
        work_dir.mkdir(parents=True, exist_ok=True)
        try:
            ent = await resolve_entitlements(session, watcher.user_telegram_id)
            if not ent.can_download:
                continue

            if watcher.platform == "instagram_profile":
                triggered += await _process_instagram_profile_watcher(session, bot, watcher, ent, work_dir)
                continue

            if watcher.platform in ("twitter_profile", "rss_feed", "arxiv_topic"):
                exclude_rt = bool((watcher.filters_json or {}).get("exclude_retweets", True))
                watch_proxy = await acquire_healthy_proxy(session)
                feed_kwargs: dict = {"exclude_retweets": exclude_rt}
                if watch_proxy:
                    feed_kwargs["proxy_url"] = watch_proxy
                _, feed_items = await fetch_social_feed_items(watcher.source_url, **feed_kwargs)
                if not feed_items:
                    continue
                head = feed_items[0]
                latest_id = str(head["id"])
                latest_url = str(head["url"] or watcher.source_url)
                latest_title = str(head["text"] or head["title"])
                latest_dur = None
                media_url = str(head.get("media_url") or "")
                has_media = bool(head.get("has_media"))
                is_social_feed = True
            else:
                provider = registry.get(watcher.platform)
                if provider is None:
                    continue
                ctx = DownloadContext(work_dir=work_dir)
                if provider.platform_id == "instagram":
                    auth = await InstagramSessionManager(session).acquire_for_job(
                        work_dir, watcher.user_telegram_id, prefer_personal=ent.allow_private_ig
                    )
                    if auth:
                        ctx.cookies_file = auth.cookies_file
                        ctx.proxy_url = auth.proxy_url
                if not ctx.proxy_url:
                    ctx.proxy_url = await acquire_healthy_proxy(session)
                meta = await provider.extract(watcher.source_url, ctx)
                latest_id = meta.entries[0].id if meta.entries else meta.media_id
                latest_url = meta.entries[0].url if meta.entries else watcher.source_url
                latest_title = meta.entries[0].title if meta.entries else meta.title
                latest_dur = meta.entries[0].duration_sec if meta.entries else meta.duration_sec
                media_url = ""
                has_media = True
                is_social_feed = False

            if not latest_id or latest_id == watcher.last_seen_id:
                continue
            watcher.last_seen_id = latest_id

            if not matches_watcher_filters(latest_title, latest_dur, watcher.filters_json, has_media=has_media):
                continue

            rendered_title = latest_title
            if watcher.auto_translate:
                rendered_title = await translate_caption(latest_title, target_lang="fa")

            caption = (
                f"📡 <b>{escape(watcher.label)}</b>\n\n"
                f"{escape(rendered_title)}\n\n"
                f"🔗 <a href=\"{escape(latest_url)}\">مشاهده منبع</a>"
            )

            await _emit_social_webhooks(
                session,
                owner_uid=watcher.user_telegram_id,
                watcher=watcher,
                item_id=latest_id,
                title=rendered_title[:200],
                source_url=latest_url,
            )

            if watcher.require_moderation and watcher.target_chat_id:
                mod = PendingModerationItem(
                    watcher_id=watcher.id,
                    owner_telegram_id=watcher.user_telegram_id,
                    target_chat_id=watcher.target_chat_id,
                    platform=watcher.platform,
                    item_id=latest_id,
                    title=rendered_title[:240],
                    caption=caption,
                    media_url=media_url,
                    source_url=latest_url[:500],
                )
                session.add(mod)
                await session.flush()
                kb = InlineKeyboardBuilder()
                kb.button(text="✅ انتشار در کانال", callback_data=f"mod:approve:{mod.id}")
                kb.button(text="❌ رد", callback_data=f"mod:reject:{mod.id}")
                await bot.send_message(
                    watcher.user_telegram_id,
                    f"📝 <b>تایید انتشار در {escape(watcher.target_chat_id)}:</b>\n\n{caption[:3200]}",
                    reply_markup=kb.as_markup(),
                    parse_mode="HTML",
                )
                triggered += 1
                continue

            if watcher.digest_mode and watcher.target_chat_id:
                filters = dict(watcher.filters_json or {})
                pending = list(filters.get("pending_digest") or [])
                pending.append({"id": latest_id, "title": rendered_title[:120], "url": latest_url})
                filters["pending_digest"] = pending[-25:]
                watcher.filters_json = filters
                triggered += 1
                continue

            if is_social_feed:
                target = _resolve_chat_target(watcher.target_chat_id, watcher.user_telegram_id)
                await _dispatch_social_text_post(bot, target_chat=target, caption=caption, media_url=media_url)
                triggered += 1
            else:
                opts: dict = {}
                if watcher.target_chat_id:
                    opts["reply_chat_id"] = _resolve_chat_target(watcher.target_chat_id, watcher.user_telegram_id)
                await enqueue_download(
                    bot=bot,
                    session=session,
                    user_id=watcher.user_telegram_id,
                    platform=watcher.platform,
                    url=latest_url,
                    quality="best",
                    target_format=watcher.target_format,
                    media_id=latest_id,
                    title=f"[Auto] {rendered_title}"[:120],
                    options_json=opts,
                    priority=ent.priority_queue,
                    enforce_cap=False,
                )
                triggered += 1
        except Exception as exc:
            logger.warning("Watcher %s failed: %s", watcher.id, exc)
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)

    await session.flush()
    return triggered

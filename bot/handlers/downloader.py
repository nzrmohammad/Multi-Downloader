"""Chat URL router, quality/format selection sheet, personal IG cookie command, and job enqueueing."""
from __future__ import annotations

import asyncio
import io
import uuid
from html import escape
from typing import Any

from aiogram import Bot, F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.types import (
    CallbackQuery,
    InlineQuery,
    InlineQueryResultArticle,
    InputTextMessageContent,
    Message,
)
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_duration
from bot.common.helpers import expand_short_url, extract_all_urls, extract_first_url
from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import DownloadContext
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import InstagramSessionManager
from bot.locales.texts import t
from bot.services.download_orchestrator import execute_download_job, run_with_resilience
from bot.services.menu import is_channel_member
from bot.services.quota_service import (
    consume_extra_quota_if_needed,
    resolve_entitlements,
    user_quota_lock,
)
from bot.states.wallet import UserIGCookieStates

router = Router(name="downloader")

# Short-lived in-memory token map for callback payloads (callback_data max 64 bytes)
_PENDING_URLS: dict[str, tuple[int, str, str, str | None]] = {}


def _put_pending_url(token: str, value: tuple[int, str, str, str | None]) -> None:
    if len(_PENDING_URLS) >= 2000:
        for stale_key in list(_PENDING_URLS)[:500]:
            _PENDING_URLS.pop(stale_key, None)
    _PENDING_URLS[token] = value


async def _check_platform_gate(
    session: AsyncSession,
    user,
    ent,
    platform_id: str,
) -> str | None:
    """Validate provider availability, adult 18+ restriction, and access policy gate."""
    from bot.services.access_policy_service import evaluate_download_access_gate
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    prov = get_registry().get(platform_id)
    if prov is not None and prov.requires_age_verification:
        if not store.adult_enabled:
            return "⛔ دسترسی به سایت‌های +18 در تنظیمات ربات غیرفعال است."
        if not user.is_age_verified:
            return "🔞 برای استفاده از این سرویس ابتدا باید سن بالای 18 سال را تأیید کنید (/verify_age)."

    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is not None and not cfg.is_enabled:
        return "⚠️ این سرویس موقتاً توسط مدیریت غیرفعال شده است."

    if not ent.is_platform_allowed(platform_id):
        label = prov.display_name if prov is not None else platform_id
        return f"🔒 دانلود از {label} در پلن فعلی شما ({ent.plan_name}) فعال نیست."

    _, gate_err = await evaluate_download_access_gate(session, user.telegram_id, ent)
    return gate_err


class QueueCapError(RuntimeError):
    """Raised when a user reaches their fair-share concurrent download cap."""


async def check_user_queue_cap(
    session: AsyncSession,
    user_id: int,
    priority: bool = False,
    lang: str = "fa",
) -> None:
    settings = get_settings()
    cap = settings.QUEUE_CAP_VIP if priority else settings.QUEUE_CAP_FREE
    active = await DownloadRepository(session).count_user_active_jobs(user_id)
    if active >= cap:
        raise QueueCapError(t(lang, "queue_cap_reached", active=active, cap=cap))


async def enqueue_download(
    bot: Bot,
    session: AsyncSession,
    user_id: int,
    platform: str,
    url: str,
    quality: str,
    target_format: str,
    media_id: str | None = None,
    title: str | None = None,
    thumbnail_url: str | None = None,
    status_chat_id: int | None = None,
    status_message_id: int | None = None,
    strip_caption: bool = False,
    options_json: dict | None = None,
    priority: bool = False,
    enforce_cap: bool = True,
    lang: str = "fa",
    quota_ent: Any = None,
) -> str:
    async with user_quota_lock(user_id):
        if enforce_cap:
            await check_user_queue_cap(session, user_id, priority=priority, lang=lang)
        dl_repo = DownloadRepository(session)
        settings = get_settings()
        if quota_ent is not None and quota_ent.daily_quota > 0:
            fresh_used = await dl_repo.count_today_usage(user_id, settings.TIMEZONE)
            if fresh_used >= quota_ent.daily_quota and quota_ent.extra_quota_balance <= 0:
                raise QueueCapError(t(lang, "quota_exceeded"))
        job_uid = uuid.uuid4().hex[:16]
        opts = dict(options_json or {})
        if quota_ent is not None and await consume_extra_quota_if_needed(session, user_id, quota_ent):
            opts["consumed_extra_quota"] = True
        if priority:
            opts["priority"] = True
        if "tags" not in opts:
            from bot.services.creative_studio import infer_media_tags

            opts["tags"] = infer_media_tags(platform, target_format, title=title)
        await dl_repo.create_job(
            job_uid=job_uid,
            user_telegram_id=user_id,
            platform=platform,
            source_url=url,
            quality=quality,
            target_format=target_format,
            media_id=media_id,
            title=title,
            thumbnail_url=thumbnail_url,
            options_json=opts,
        )
        from bot.services.streak_service import record_daily_activity

        owner = await UserRepository(session).get_by_telegram_id(user_id)
        if owner is not None:
            await record_daily_activity(session, owner, bot=bot)
        await session.commit()

    arq_pool = getattr(bot, "arq_pool", None)
    if arq_pool is not None:
        from datetime import timedelta

        defer = None if priority else timedelta(seconds=1)
        await arq_pool.enqueue_job(
            "process_download_job",
            job_uid,
            status_chat_id,
            status_message_id,
            strip_caption,
            _defer_by=defer,
        )
    else:
        session_factory = getattr(bot, "session_factory", None)
        cache = getattr(bot, "cache", None)
        if session_factory is not None:
            asyncio.create_task(
                execute_download_job(
                    job_uid=job_uid,
                    session_factory=session_factory,
                    bot=bot,
                    cache=cache,
                    status_chat_id=status_chat_id,
                    status_message_id=status_message_id,
                    strip_caption=strip_caption,
                )
            )
    return job_uid


@router.message(Command("music"))
async def cmd_search_music(message: Message) -> None:
    from bot.services.music_search import search_music

    parts = (message.text or "").split(maxsplit=1)
    if len(parts) < 2 or not parts[1].strip():
        await message.reply("🎵 نام آهنگ یا خواننده را بنویسید، مثلاً:\n<code>/music Shadmehr Taghdir</code>", parse_mode="HTML")
        return

    wait_msg = await message.reply("🔎 در حال جستجوی آهنگ...")
    hits = await search_music(parts[1].strip(), limit=5)
    if not hits:
        await wait_msg.edit_text("❌ آهنگی با این عنوان پیدا نشد.")
        return

    kb = InlineKeyboardBuilder()
    lines = ["🎵 <b>نتایج جستجوی موزیک:</b>\n"]
    for idx, h in enumerate(hits, 1):
        dur = fmt_duration(h.duration_sec) if h.duration_sec else ""
        lines.append(f"{idx}. <b>{escape(h.title)}</b> {f'({dur})' if dur else ''}")
        token = uuid.uuid4().hex[:10]
        _put_pending_url(token, (message.from_user.id, "youtube", h.url, h.id))
        kb.button(text=f"⬇️ {idx}. MP3", callback_data=f"dl:{token}:audio:mp3")
    kb.adjust(1)
    await wait_msg.edit_text("\n".join(lines), reply_markup=kb.as_markup(), parse_mode="HTML")


@router.message(Command("watermark"))
async def cmd_watermark(message: Message, session: AsyncSession) -> None:
    parts = (message.text or "").split(maxsplit=1)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(message.from_user.id, message.from_user.username)
    if len(parts) < 2 or not parts[1].strip():
        cur = (user.presets_json or {}).get("watermark_text") or "خاموش"
        await message.reply(
            f"🏷 <b>واترمارک ویدیو (ویژه ادمین کانال‌ها)</b>\n"
            f"وضعیت فعلی: <code>{escape(str(cur))}</code>\n\n"
            "برای تنظیم بنویسید: <code>/watermark @MyChannel</code>\n"
            "برای خاموش کردن: <code>/watermark off</code>",
            parse_mode="HTML",
        )
        return
    val = parts[1].strip()
    if val.lower() in ("off", "none", "clear"):
        await user_repo.update_presets(user, {"watermark_text": ""})
        await message.reply("✅ واترمارک خودکار غیرفعال شد.")
    else:
        await user_repo.update_presets(user, {"watermark_text": val[:40]})
        await message.reply(f"✅ واترمارک روی <code>{escape(val[:40])}</code> تنظیم شد.", parse_mode="HTML")


@router.message(Command("verify_age"))
async def cmd_verify_age(message: Message, session: AsyncSession) -> None:
    from bot.services.age_gate import verify_jalali_age_18_plus

    parts = (message.text or "").split(maxsplit=1)
    if len(parts) < 2 or not parts[1].strip():
        await message.reply(
            "🔞 <b>تایید سن (18+)</b>\n\n"
            "تاریخ تولد شمسی خود را به صورت <code>YYYY/MM/DD</code> ارسال کنید، مثال:\n"
            "<code>/verify_age 1380/04/15</code>",
            parse_mode="HTML",
        )
        return
    ok, formatted, msg = verify_jalali_age_18_plus(parts[1].strip(), get_settings().TIMEZONE)
    if not ok:
        await message.reply(msg)
        return
    user = await UserRepository(session).get_or_create(message.from_user.id, message.from_user.username)
    user.birth_date_jalali = formatted
    user.is_age_verified = True
    await session.flush()
    await message.reply(f"✅ {msg} (<code>{formatted}</code>)", parse_mode="HTML")


@router.callback_query(F.data.startswith("outage:report:"))
async def cb_report_outage(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.provider_health import report_user_outage

    platform_id = call.data.split(":", 2)[2]
    await report_user_outage(session, platform_id, call.from_user.id, note="گزارش مستقیم کاربر در ربات", bot=bot)
    await call.answer("✅ گزارش خرابی به تیم فنی ارسال شد!", show_alert=True)


@router.message(Command("dl"))
async def cmd_group_or_direct_dl(message: Message, bot: Bot, session: AsyncSession) -> None:
    await handle_url_message(message, bot, session)


@router.message(Command("group_config"))
async def cmd_group_config(message: Message, bot: Bot, session: AsyncSession) -> None:
    if message.from_user is None:
        return
    if message.chat.type not in ("group", "supergroup"):
        await message.reply("ℹ️ این دستور باید داخل گروه اجرا شود تا مدیریت گروه به حساب مینی‌اپ شما متصل شود.")
        return
    try:
        member = await bot.get_chat_member(message.chat.id, message.from_user.id)
    except Exception:
        await message.reply("⚠️ امکان بررسی وضعیت مدیریت شما در گروه وجود ندارد. لطفاً دوباره تلاش کنید.")
        return
    if member.status not in ("administrator", "creator"):
        await message.reply("⛔ فقط مدیران گروه می‌توانند تنظیمات گروه را ثبت کنند.")
        return

    from bot.services.group_config_service import upsert_group_config

    cfg = await upsert_group_config(
        session,
        chat_id=message.chat.id,
        owner_telegram_id=message.from_user.id,
    )
    await session.commit()
    await message.reply(
        f"✅ <b>گروه به پنل مدیریت شما متصل شد!</b>\n"
        f"🆔 شناسه گروه: <code>{cfg.chat_id}</code>\n"
        "💡 اکنون می‌توانید از بخش <b>تنظیمات ⇐ اتوماسیون</b> در مینی‌اپ قوانین پلتفرم، سقف حجم و دسترسی VIP گروه را تنظیم کنید.",
        parse_mode="HTML",
    )


@router.message(Command("ig_cookie"))
async def cmd_user_ig_cookie(message: Message, session: AsyncSession, state: FSMContext) -> None:
    ent = await resolve_entitlements(session, message.from_user.id)
    if not ent.allow_private_ig:
        await message.answer("🔒 اتصال کوکی شخصی اینستاگرام ویژه کاربران پلن <b>Pro (VIP)</b> است.", parse_mode="HTML")
        return
    await state.set_state(UserIGCookieStates.waiting_cookie)
    await message.answer(
        "🔐 <b>اتصال کوکی شخصی اینستاگرام</b>\n\n"
        "مقدار <code>sessionid</code> یا فایل <code>cookies.txt</code> خودتان را ارسال کنید تا رمزنگاری‌شده فقط برای دانلود پیج‌های پرایوتی که فالو دارید استفاده شود.\n"
        "(برای لغو /cancel را بفرستید)",
        parse_mode="HTML",
    )


@router.message(UserIGCookieStates.waiting_cookie, F.text)
async def save_user_ig_cookie(message: Message, session: AsyncSession, state: FSMContext) -> None:
    raw = (message.text or "").strip()
    if raw == "/cancel":
        await state.clear()
        await message.answer("لغو شد.")
        return
    await InstagramSessionManager(session).save_user_personal_session(message.from_user.id, raw)
    await state.clear()
    try:
        await message.delete()
    except Exception:
        pass
    await message.answer("✅ کوکی شخصی شما با رمزنگاری امن ذخیره شد!")


async def _enqueue_batch_urls(
    message: Message,
    bot: Bot,
    session: AsyncSession,
    user,
    urls: list[str],
    *,
    is_group: bool = False,
) -> None:
    """Enqueue multiple supported URLs from a chat message or uploaded .txt file."""
    ent = await resolve_entitlements(session, user.telegram_id)
    from bot.services.access_policy_service import evaluate_download_access_gate

    _, gate_err = await evaluate_download_access_gate(session, user.telegram_id, ent)
    if gate_err:
        await message.reply(gate_err)
        return
    presets = dict(user.presets_json or {})
    lang = user.language or "fa"
    queued = 0
    skipped = 0
    cap_hit = False

    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    for item_url in urls:
        if not ent.can_download:
            break
        prov = get_registry().match_url(item_url)
        if prov is None:
            skipped += 1
            continue
        if prov.requires_age_verification and (not store.adult_enabled or not user.is_age_verified):
            skipped += 1
            continue
        cfg = await SessionPoolRepository(session).get_provider(prov.platform_id)
        if cfg is not None and not cfg.is_enabled:
            skipped += 1
            continue
        opts: dict = {}
        if is_group:
            from bot.services.group_config_service import evaluate_group_policy

            g_ok, _g_err, g_meta = await evaluate_group_policy(session, message.chat.id, prov.platform_id, ent)
            if not g_ok:
                skipped += 1
                continue
            opts["reply_chat_id"] = message.chat.id
            if not presets.get("watermark_text") and g_meta.get("admin_tag"):
                opts["watermark_text"] = g_meta["admin_tag"]
        if presets.get("watermark_text"):
            opts["watermark_text"] = presets["watermark_text"]
        try:
            await enqueue_download(
                bot=bot,
                session=session,
                user_id=user.telegram_id,
                platform=prov.platform_id,
                url=item_url,
                quality="best",
                target_format="original",
                media_id=uuid.uuid4().hex[:10],
                title=f"{prov.display_name} Media",
                strip_caption=bool(presets.get("strip_caption", False)),
                options_json=opts,
                priority=ent.priority_queue,
                lang=lang,
                quota_ent=ent,
            )
            queued += 1
        except QueueCapError:
            cap_hit = True
            break

    summary = f"📦 <b>صف دسته‌ای ({queued} لینک) در صف قرار گرفت!</b>"
    if skipped:
        summary += f"\n⚠️ {skipped} لینک نامعتبر یا غیرفعال نادیده گرفته شد."
    if cap_hit:
        summary += "\n⏳ به سقف همزمانی صف رسیدید؛ بقیه لینک‌ها را چند لحظه بعد بفرستید."
    if queued == 0 and not cap_hit:
        summary = "⚠️ هیچ لینک پشتیبانی‌شده یا مجاز با سهمیه فعلی در این پیام یافت نشد."
    await message.reply(summary, parse_mode="HTML")


@router.message(F.chat.type == "private", F.document, F.document.file_name.lower().endswith(".txt"))
async def handle_txt_batch_upload(message: Message, bot: Bot, session: AsyncSession) -> None:
    doc = message.document
    if doc is None or (doc.file_size or 0) > 262_144:
        await message.reply("⚠️ حداکثر حجم مجاز برای فایل متنی لینک‌ها 256 کیلوبایت است.")
        return

    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(
        message.from_user.id,
        message.from_user.username,
        message.from_user.full_name,
    )
    if not await is_channel_member(bot, message.from_user.id, session):
        await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
        return

    buf = io.BytesIO()
    await bot.download(doc, destination=buf)
    text = buf.getvalue().decode("utf-8", errors="replace")
    urls = extract_all_urls(text, limit=15)
    if not urls:
        await message.reply("⚠️ هیچ لینک معتبری داخل فایل متنی پیدا نشد.")
        return
    await _enqueue_batch_urls(message, bot, session, user, urls, is_group=False)


@router.message(F.chat.type == "private", F.text.regexp(r"^@[A-Za-z0-9._]{2,30}$"))
async def handle_ig_username_story_shortcut(message: Message, bot: Bot, session: AsyncSession) -> None:
    username = (message.text or "").strip().lstrip("@")
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(
        message.from_user.id,
        message.from_user.username,
        message.from_user.full_name,
    )
    if not await is_channel_member(bot, message.from_user.id, session):
        await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
        return

    ent = await resolve_entitlements(session, user.telegram_id)
    gate_err = await _check_platform_gate(session, user, ent, "instagram")
    if gate_err:
        await message.reply(gate_err)
        return

    if not ent.can_download:
        await message.reply("⚠️ سهمیه دانلود شما پر شده است.")
        return

    stories_url = f"https://www.instagram.com/stories/{username}/"
    token = uuid.uuid4().hex[:10]
    _put_pending_url(token, (user.telegram_id, "instagram", stories_url, f"ig_stories_{username}"))

    kb = InlineKeyboardBuilder()
    kb.button(text=f"📸 دانلود استوری‌های @{username}", callback_data=f"dl:{token}:best:original")
    kb.button(text="📦 دانلود به‌صورت زیپ (ZIP)", callback_data=f"dl:{token}:best:zip")
    kb.adjust(1)
    await message.reply(
        f"📸 <b>میانبر استوری اینستاگرام</b>\n👤 پیج: <code>@{escape(username)}</code>\n"
        "گزینه مورد نظر را انتخاب کنید:",
        reply_markup=kb.as_markup(),
        parse_mode="HTML",
    )


@router.message(F.text.regexp(r"https?://"))
async def handle_url_message(
    message: Message,
    bot: Bot,
    session: AsyncSession,
    *,
    override_url: str | None = None,
) -> None:
    if message.from_user is None:
        return
    all_urls = [override_url] if override_url else extract_all_urls(message.text, limit=10)
    if not all_urls:
        return
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    if len(all_urls) > 1:
        settings = get_settings()
        is_group = message.chat.type in ("group", "supergroup")
        if is_group and not store.group_mode_enabled:
            return
        user = await UserRepository(session).get_or_create(
            message.from_user.id,
            message.from_user.username,
            message.from_user.full_name,
        )
        if not is_group and not await is_channel_member(bot, message.from_user.id, session):
            await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
            return
        await _enqueue_batch_urls(message, bot, session, user, all_urls, is_group=is_group)
        return

    url = await expand_short_url(all_urls[0])

    settings = get_settings()
    is_group = message.chat.type in ("group", "supergroup")
    if is_group and not store.group_mode_enabled:
        return

    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(
        message.from_user.id,
        message.from_user.username,
        message.from_user.full_name,
    )
    lang = user.language or "fa"

    if not is_group and not await is_channel_member(bot, message.from_user.id, session):
        await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
        return

    provider = get_registry().match_url(url)
    if provider is None:
        if is_group and not (message.text or "").strip().startswith("/dl"):
            return
        await message.reply(t(lang, "unsupported_link"), parse_mode="HTML")
        return

    if provider.requires_age_verification:
        if not store.adult_enabled:
            await message.reply("⛔ دسترسی به سایت‌های +18 در تنظیمات ربات غیرفعال است.")
            return
        if not user.is_age_verified:
            await message.reply(
                "🔞 برای استفاده از این سرویس ابتدا باید سن بالای 18 سال را تأیید کنید:\n"
                "<code>/verify_age 1380/04/15</code>",
                parse_mode="HTML",
            )
            return

    cfg = await SessionPoolRepository(session).get_provider(provider.platform_id)
    if cfg is not None and not cfg.is_enabled:
        await message.reply("⚠️ این سرویس موقتاً توسط مدیریت غیرفعال شده است.")
        return

    ent = await resolve_entitlements(session, user.telegram_id)
    from bot.services.access_policy_service import evaluate_download_access_gate

    _, gate_err = await evaluate_download_access_gate(session, user.telegram_id, ent)
    if gate_err:
        await message.reply(gate_err)
        return

    group_policy_meta: dict = {}
    if is_group:
        from bot.services.group_config_service import evaluate_group_policy

        g_ok, g_err, group_policy_meta = await evaluate_group_policy(
            session, message.chat.id, provider.platform_id, ent
        )
        if not g_ok:
            await message.reply(g_err or "⛔ دانلود در این گروه مجاز نیست.")
            return

    if not ent.can_download:
        kb = InlineKeyboardBuilder()
        kb.button(text="💎 خرید اشتراک", callback_data="menu:plans")
        await message.reply(t(lang, "quota_exceeded"), reply_markup=kb.as_markup(), parse_mode="HTML")
        return

    presets = dict(user.presets_json or {})
    status_msg = await message.reply(t(lang, "analyzing_link"), parse_mode="HTML")

    work_dir = settings.temp_dir_path / f"probe_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        ctx = DownloadContext(
            work_dir=work_dir,
            tg_api_id=settings.TG_API_ID,
            tg_api_hash=settings.TG_API_HASH,
        )
        if not ent.is_platform_allowed(provider.platform_id):
            await status_msg.edit_text(
                f"🔒 دانلود از <b>{provider.display_name}</b> در پلن فعلی شما (<b>{ent.plan_name}</b>) فعال نیست.\n"
                "برای دسترسی به این سرویس، از فروشگاه اشتراک خود را ارتقا دهید.",
                parse_mode="HTML",
            )
            return
        meta, _ = await run_with_resilience(
            session=session,
            platform_id=provider.platform_id,
            work_dir=work_dir,
            user_id=user.telegram_id,
            allow_private_ig=ent.allow_private_ig,
            allow_pooled_cookies=ent.allow_pooled_cookies,
            allow_restricted_tg=ent.allow_restricted_tg,
            ctx=ctx,
            operation=lambda active_ctx: provider.extract(url, active_ctx),
        )
    except Exception:
        meta = None
    finally:
        import shutil

        shutil.rmtree(work_dir, ignore_errors=True)

    media_id = meta.media_id if meta else uuid.uuid4().hex[:10]
    title = meta.title if meta else f"{provider.display_name} Media"
    thumb = meta.thumbnail_url if meta else None

    if is_group or presets.get("auto_best"):
        await status_msg.edit_text("⚡ در حال دانلود با بهترین کیفیت...", parse_mode="HTML")
        opts: dict = {}
        if is_group:
            opts["reply_chat_id"] = message.chat.id
            if not presets.get("watermark_text") and group_policy_meta.get("admin_tag"):
                opts["watermark_text"] = group_policy_meta["admin_tag"]
        if presets.get("watermark_text"):
            opts["watermark_text"] = presets["watermark_text"]
        try:
            await enqueue_download(
                bot=bot,
                session=session,
                user_id=user.telegram_id,
                platform=provider.platform_id,
                url=url,
                quality="best",
                target_format="original",
                media_id=media_id,
                title=title,
                thumbnail_url=thumb,
                status_chat_id=status_msg.chat.id,
                status_message_id=status_msg.message_id,
                strip_caption=bool(presets.get("strip_caption", False)),
                options_json=opts,
                priority=ent.priority_queue,
                lang=lang,
                quota_ent=ent,
            )
            if is_group:
                gq_token = uuid.uuid4().hex[:10]
                _put_pending_url(gq_token, (user.telegram_id, provider.platform_id, url, media_id))
                gq_kb = InlineKeyboardBuilder()
                gq_kb.button(text="🎵 فقط صدا (MP3)", callback_data=f"dl:{gq_token}:audio:mp3")
                gq_kb.button(text="🎙 ویس", callback_data=f"dl:{gq_token}:audio:voice")
                gq_kb.button(text="📩 ارسال به پی‌وی", callback_data=f"gdm:{gq_token}")
                gq_kb.adjust(3)
                await message.reply(
                    "⚡ <b>ابزار سریع گروه:</b>",
                    reply_markup=gq_kb.as_markup(),
                    parse_mode="HTML",
                )
        except QueueCapError as exc:
            await status_msg.edit_text(str(exc), parse_mode="HTML")
        return

    token = uuid.uuid4().hex[:10]
    _put_pending_url(token, (user.telegram_id, provider.platform_id, url, media_id))

    size_map = {q.id: q.filesize_mb for q in (meta.qualities if meta else []) if q.filesize_mb}

    def _sz(qid: str) -> str:
        val = size_map.get(qid)
        return f" ({val} MB)" if val else ""

    kb = InlineKeyboardBuilder()
    if provider.capabilities.supports_video:
        kb.button(text=f"🎬 بهترین کیفیت{_sz('1080p')}", callback_data=f"dl:{token}:best:original")
        kb.button(text=f"📱 720p{_sz('720p')}", callback_data=f"dl:{token}:720p:original")
    if provider.capabilities.supports_audio:
        kb.button(text=f"🎵 MP3 320k{_sz('audio')}", callback_data=f"dl:{token}:audio:mp3")
        kb.button(text="🍏 M4A", callback_data=f"dl:{token}:audio:m4a")
    if "voice" in provider.capabilities.supported_formats:
        kb.button(text="🎙 ویس تلگرام", callback_data=f"dl:{token}:audio:voice")
    if "video_note" in provider.capabilities.supported_formats and provider.capabilities.supports_video:
        kb.button(text="⭕ ویدیو دایره‌ای", callback_data=f"dl:{token}:best:video_note")
    if provider.platform_id == "instagram":
        from bot.services.social_feed_service import extract_ig_profile_username

        ig_uname = extract_ig_profile_username(url)
        if ig_uname:
            kb.button(text="👁 رصد خودکار (پست/استوری/لایو)", callback_data=f"igwatch:{ig_uname}")
    kb.adjust(2)

    dur_str = f" · ⏱ {fmt_duration(meta.duration_sec)}" if (meta and meta.duration_sec) else ""
    card = (
        f"✨ <b>{escape(provider.display_name)}</b>{dur_str}\n"
        f"📌 <b>{escape(title)}</b>\n\n"
        "لطفاً کیفیت یا فرمت خروجی مورد نظر را انتخاب کنید:"
    )
    await status_msg.edit_text(card, reply_markup=kb.as_markup(), parse_mode="HTML")


@router.callback_query(F.data.startswith("gdm:"))
async def group_send_dm_callback(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    token = call.data.split(":", 1)[1]
    entry = _PENDING_URLS.get(token)
    if entry is None:
        await call.answer("⏳ این دکمه منقضی شده است.", show_alert=True)
        return
    owner_id, platform, url, media_id = entry
    if owner_id != call.from_user.id:
        await call.answer("⛔ این درخواست متعلق به شما نیست.", show_alert=True)
        return
    user = await UserRepository(session).get_or_create(call.from_user.id, call.from_user.username)
    ent = await resolve_entitlements(session, call.from_user.id)
    gate_err = await _check_platform_gate(session, user, ent, platform)
    if gate_err:
        await call.answer(gate_err, show_alert=True)
        return
    if not ent.can_download:
        await call.answer("⚠️ سهمیه دانلود شما پر شده است.", show_alert=True)
        return
    _PENDING_URLS.pop(token, None)
    try:
        await enqueue_download(
            bot=bot,
            session=session,
            user_id=call.from_user.id,
            platform=platform,
            url=url,
            quality="best",
            target_format="original",
            media_id=media_id,
            priority=ent.priority_queue,
            lang=user.language or "fa",
            quota_ent=ent,
        )
    except QueueCapError as exc:
        await call.answer(str(exc), show_alert=True)
        return
    await call.answer("📩 فایل به پی‌وی شما ارسال می‌شود!")


@router.callback_query(F.data.startswith("dl:"))
async def pick_quality_callback(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    _, token, quality, target_fmt = call.data.split(":", 3)
    entry = _PENDING_URLS.get(token)
    if entry is None:
        await call.answer("⏳ این دکمه منقضی شده، لینک را دوباره بفرستید.", show_alert=True)
        return

    owner_id, platform, url, media_id = entry
    if owner_id != call.from_user.id:
        await call.answer("⛔ این درخواست متعلق به شما نیست.", show_alert=True)
        return

    user = await UserRepository(session).get_or_create(call.from_user.id, call.from_user.username)
    ent = await resolve_entitlements(session, call.from_user.id)
    gate_err = await _check_platform_gate(session, user, ent, platform)
    if gate_err:
        await call.answer(gate_err, show_alert=True)
        return
    if target_fmt != "original" and not ent.allow_format_convert:
        await call.answer("تبدیل فرمت ویژه کاربران اشتراکی است.", show_alert=True)
        return
    if not ent.can_download:
        await call.answer("سهمیه روزانه شما پر شده است.", show_alert=True)
        return
    if not ent.is_quality_allowed(quality):
        await call.answer(f"کیفیت {quality} مخصوص پلن‌های بالاتر است (سقف فعلی: {ent.max_quality}).", show_alert=True)
        return
    _PENDING_URLS.pop(token, None)

    presets = dict(user.presets_json or {})
    lang = user.language or "fa"

    try:
        await enqueue_download(
            bot=bot,
            session=session,
            user_id=call.from_user.id,
            platform=platform,
            url=url,
            quality=quality,
            target_format=target_fmt,
            media_id=media_id,
            status_chat_id=call.message.chat.id,
            status_message_id=call.message.message_id,
            strip_caption=bool(presets.get("strip_caption", False)),
            options_json={"watermark_text": presets["watermark_text"]} if presets.get("watermark_text") else None,
            priority=ent.priority_queue,
            lang=lang,
            quota_ent=ent,
        )
    except QueueCapError as exc:
        await call.answer(str(exc), show_alert=True)
        return
    await call.message.edit_text("⚡ در صف دانلود قرار گرفت...", parse_mode="HTML")
    await call.answer("🚀 شروع شد!")


@router.inline_query()
async def inline_link_query(query: InlineQuery) -> None:
    url = extract_first_url(query.query)
    if not url:
        return
    provider = get_registry().match_url(url)
    if provider is None:
        return
    result = InlineQueryResultArticle(
        id=uuid.uuid4().hex[:12],
        title=f"دانلود از {provider.display_name}",
        description=url[:80],
        input_message_content=InputTextMessageContent(message_text=url),
    )
    await query.answer([result], cache_time=5, is_personal=True)


@router.callback_query(F.data.regexp(r"^mod:(approve|reject):\d+$"))
async def cb_moderation_decision(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.watcher_service import decide_moderation_item

    parts = (call.data or "").split(":")
    action = parts[1]
    mod_id = int(parts[2])
    ok = await decide_moderation_item(
        session,
        call.from_user.id,
        mod_id,
        approve=(action == "approve"),
        bot=bot,
    )
    await session.commit()
    if not ok:
        await call.answer("⚠️ این آیتم قبلاً بررسی شده یا یافت نشد.", show_alert=True)
        return
    status_txt = "✅ در کانال منتشر شد!" if action == "approve" else "🗑 رد و بایگانی شد."
    await call.answer(status_txt)
    try:
        await call.message.edit_reply_markup(reply_markup=None)
        await call.message.reply(status_txt)
    except Exception:
        pass


@router.callback_query(F.data.regexp(r"^igwatch:[A-Za-z0-9._]{1,30}$"))
async def cb_igwatch_quick_add(call: CallbackQuery, session: AsyncSession) -> None:
    from bot.services.watcher_service import create_watcher

    ig_uname = (call.data or "").split(":", 1)[1]
    res = await create_watcher(
        session,
        call.from_user.id,
        source_url=f"https://www.instagram.com/{ig_uname}/",
        label=f"@{ig_uname}",
        interval_hours=3,
        ig_watch_posts=True,
        ig_watch_stories=True,
        ig_notify_live=True,
    )
    if not res.get("ok"):
        await call.answer(str(res.get("error") or "خطا در ثبت واچر"), show_alert=True)
        return
    await session.commit()
    await call.answer(f"👁 رصد @{ig_uname} (پست + استوری + لایو) فعال شد!", show_alert=True)



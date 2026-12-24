"""Pro AI tools handlers: /shazam song recognition & /transcript Whisper speech-to-text/SRT."""
from __future__ import annotations

import shutil
import uuid
from html import escape

from aiogram import Bot, F, Router
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import BufferedInputFile, Message
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.handlers.downloader import _put_pending_url
from bot.services.audio_recognition import recognize_song
from bot.services.image_tools import extract_text_ocr, remove_image_background
from bot.services.menu import is_channel_member
from bot.services.music_search import search_music
from bot.services.quota_service import resolve_entitlements
from bot.services.transcription import summarize_transcript, transcribe_media

router = Router(name="ai_tools")


class AIToolsStates(StatesGroup):
    waiting_shazam = State()
    waiting_transcript = State()
    waiting_summary = State()
    waiting_ocr = State()
    waiting_removebg = State()


def _extract_media_file_id(msg: Message) -> tuple[str, str] | None:
    if msg.voice:
        return msg.voice.file_id, ".ogg"
    if msg.audio:
        return msg.audio.file_id, ".mp3"
    if msg.video:
        return msg.video.file_id, ".mp4"
    if msg.video_note:
        return msg.video_note.file_id, ".mp4"
    return None


async def _ensure_ai_allowed(session: AsyncSession, message: Message, denied_msg: str) -> bool:
    """Verify current AI entitlement and refresh cached StoreSettings before running AI tools."""
    from bot.services.app_settings_service import get_store_settings

    if message.from_user is None:
        return False
    await get_store_settings(session)
    ent = await resolve_entitlements(session, message.from_user.id)
    if not ent.allow_ai_tools:
        await message.reply(denied_msg, parse_mode="HTML")
        return False
    return True


@router.message(Command("shazam"))
async def cmd_shazam(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 تشخیص آهنگ (Shazam) ویژه کاربران پلن <b>Pro (VIP)</b> است.",
    ):
        return

    replied = message.reply_to_message
    if replied and _extract_media_file_id(replied):
        await _process_shazam(replied, message, bot)
        return

    await state.set_state(AIToolsStates.waiting_shazam)
    await message.reply(
        "🎧 <b>تشخیص هوشمند آهنگ (Shazam)</b>\n\n"
        "یک ویس، فایل صوتی یا ویدیوی کوتاه بفرستید (یا روی یک پیام رسانه‌ای دستور <code>/shazam</code> را ریپلای کنید):",
        parse_mode="HTML",
    )


@router.message(AIToolsStates.waiting_shazam, F.voice | F.audio | F.video | F.video_note)
async def handle_shazam_media(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 تشخیص آهنگ (Shazam) ویژه کاربران پلن <b>Pro (VIP)</b> است.",
    ):
        return
    await _process_shazam(message, message, bot)


async def _process_shazam(media_msg: Message, reply_to: Message, bot: Bot) -> None:
    info = _extract_media_file_id(media_msg)
    if not info:
        return
    file_id, ext = info
    wait = await reply_to.reply("🎵 در حال گوش دادن و شناسایی آهنگ...")
    work_dir = get_settings().temp_dir_path / f"shazam_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        local_path = work_dir / f"sample{ext}"
        await bot.download(file_id, destination=local_path)
        track = await recognize_song(local_path, work_dir)
        if track is None:
            await wait.edit_text("❌ متاسفانه آهنگی با این نمونه صوتی پیدا نشد.")
            return

        dl_url = track.spotify_url or track.apple_music_url
        platform = "spotify" if track.spotify_url else "apple_music" if track.apple_music_url else "youtube"
        if not dl_url:
            hits = await search_music(track.display_title, limit=1)
            if hits:
                dl_url = hits[0].url
                platform = "youtube"

        kb = InlineKeyboardBuilder()
        if dl_url and reply_to.from_user is not None:
            token = uuid.uuid4().hex[:10]
            _put_pending_url(token, (reply_to.from_user.id, platform, dl_url, uuid.uuid4().hex[:8]))
            kb.button(text="⬇️ دانلود نسخه کامل MP3", callback_data=f"dl:{token}:audio:mp3")
        kb.adjust(1)

        text = (
            f"🎶 <b>آهنگ شناسایی شد!</b>\n\n"
            f"🎼 عنوان: <b>{escape(track.title)}</b>\n"
            f"🎤 خواننده: <b>{escape(track.artist or 'نامشخص')}</b>"
        )
        if track.album:
            text += f"\n💿 آلبوم: <i>{escape(track.album)}</i>"
        await wait.edit_text(text, reply_markup=kb.as_markup() if dl_url else None, parse_mode="HTML")
    except Exception as exc:
        await wait.edit_text(f"⚠️ خطا در تشخیص آهنگ:\n<code>{escape(str(exc)[:250])}</code>", parse_mode="HTML")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def _extract_media_duration_sec(msg: Message) -> int:
    for attr in ("voice", "audio", "video", "video_note"):
        obj = getattr(msg, attr, None)
        if obj is not None and getattr(obj, "duration", None):
            return max(1, int(obj.duration))
    return 60


@router.message(Command("transcript"))
async def cmd_transcript(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 تبدیل گفتار به متن و زیرنویس (Whisper) ویژه پلن <b>Pro (VIP)</b> است.",
    ):
        return

    replied = message.reply_to_message
    if replied and _extract_media_file_id(replied):
        await _process_transcript(replied, message, bot, session)
        return

    await state.set_state(AIToolsStates.waiting_transcript)
    await message.reply(
        "📝 <b>تبدیل ویس/ویدیو به متن و فایل زیرنویس (.srt)</b>\n\n"
        "فایل صوتی یا ویدیویی خود را بفرستید (یا روی پیام رسانه‌ای دستور <code>/transcript</code> را ریپلای کنید):",
        parse_mode="HTML",
    )


@router.message(AIToolsStates.waiting_transcript, F.voice | F.audio | F.video | F.video_note)
async def handle_transcript_media(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 تبدیل گفتار به متن و زیرنویس (Whisper) ویژه پلن <b>Pro (VIP)</b> است.",
    ):
        return
    await _process_transcript(message, message, bot, session)


async def _process_transcript(media_msg: Message, reply_to: Message, bot: Bot, session: AsyncSession) -> None:
    from bot.services.ai_usage_service import check_ai_budget, record_ai_usage
    from bot.services.app_settings_service import get_store_settings

    info = _extract_media_file_id(media_msg)
    if not info:
        return
    uid = reply_to.from_user.id if reply_to.from_user else 0
    if uid:
        try:
            await check_ai_budget(session, uid)
        except ValueError as exc:
            await reply_to.reply(f"⚠️ {escape(str(exc))}", parse_mode="HTML")
            return
    file_id, ext = info
    wait = await reply_to.reply("🧠 در حال استخراج متن و زمان‌بندی زیرنویس با Whisper...")
    work_dir = get_settings().temp_dir_path / f"whisper_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        local_path = work_dir / f"input{ext}"
        await bot.download(file_id, destination=local_path)
        res = await transcribe_media(local_path, work_dir)
        if uid:
            store = await get_store_settings(session)
            await record_ai_usage(session, uid, "whisper", store.whisper_model, _extract_media_duration_sec(media_msg))
            await session.commit()
        if not res.text:
            await wait.edit_text("⚠️ گفتاری در این فایل تشخیص داده نشد.")
            return

        preview = res.text[:3500]
        await wait.edit_text(f"📝 <b>متن استخراج‌شده:</b>\n\n{escape(preview)}", parse_mode="HTML")
        if res.srt_content:
            await reply_to.reply_document(
                BufferedInputFile(res.srt_content.encode("utf-8"), filename="subtitles.srt"),
                caption="🎬 فایل زیرنویس استاندارد (SRT)",
            )
    except Exception as exc:
        await wait.edit_text(f"⚠️ خطا در تبدیل گفتار به متن:\n<code>{escape(str(exc)[:250])}</code>", parse_mode="HTML")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.message(Command("summary"))
async def cmd_summary(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 خلاصه‌ساز هوشمند ویدیو/ویس ویژه پلن <b>Pro (VIP)</b> است.",
    ):
        return
    replied = message.reply_to_message
    if replied and _extract_media_file_id(replied):
        await _process_summary(replied, message, bot, session)
        return
    await state.set_state(AIToolsStates.waiting_summary)
    await message.reply(
        "🧠 <b>خلاصه‌ساز هوشمند ویدیو و پادکست</b>\n\n"
        "فایل صوتی یا ویدیویی بفرستید (یا روی آن دستور <code>/summary</code> را ریپلای کنید):",
        parse_mode="HTML",
    )


@router.message(AIToolsStates.waiting_summary, F.voice | F.audio | F.video | F.video_note)
async def handle_summary_media(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 خلاصه‌ساز هوشمند ویدیو/ویس ویژه پلن <b>Pro (VIP)</b> است.",
    ):
        return
    await _process_summary(message, message, bot, session)


async def _process_summary(media_msg: Message, reply_to: Message, bot: Bot, session: AsyncSession) -> None:
    from bot.services.ai_usage_service import check_ai_budget, record_ai_usage
    from bot.services.app_settings_service import get_store_settings

    info = _extract_media_file_id(media_msg)
    if not info:
        return
    uid = reply_to.from_user.id if reply_to.from_user else 0
    if uid:
        try:
            await check_ai_budget(session, uid)
        except ValueError as exc:
            await reply_to.reply(f"⚠️ {escape(str(exc))}", parse_mode="HTML")
            return
    file_id, ext = info
    wait = await reply_to.reply("🧠 در حال پیاده‌سازی و خلاصه‌سازی محتوا...")
    work_dir = get_settings().temp_dir_path / f"sum_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        local_path = work_dir / f"input{ext}"
        await bot.download(file_id, destination=local_path)
        tr = await transcribe_media(local_path, work_dir)
        store = await get_store_settings(session)
        if uid:
            await record_ai_usage(session, uid, "whisper", store.whisper_model, _extract_media_duration_sec(media_msg))
            await session.commit()
        if not tr.text:
            await wait.edit_text("⚠️ گفتاری برای خلاصه‌سازی یافت نشد.")
            return
        summary = await summarize_transcript(tr.text, lang="fa")
        if uid:
            est_tokens = max(120, (len(tr.text) + len(summary)) // 4)
            await record_ai_usage(session, uid, "llm", store.llm_model, est_tokens)
            await session.commit()
        await wait.edit_text(f"✨ <b>خلاصه هوشمند محتوا:</b>\n\n{escape(summary[:3500])}", parse_mode="HTML")
    except Exception as exc:
        await wait.edit_text(f"⚠️ خطا در خلاصه‌سازی:\n<code>{escape(str(exc)[:250])}</code>", parse_mode="HTML")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def _extract_photo_file_id(msg: Message) -> str | None:
    if msg.photo:
        return msg.photo[-1].file_id
    if msg.document and (msg.document.mime_type or "").startswith("image/"):
        return msg.document.file_id
    return None


@router.message(Command("ocr"))
async def cmd_ocr(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 استخراج متن از تصویر (OCR) ویژه اشتراک‌های <b>Pro / VIP</b> است.\nاز /plans تهیه کنید.",
    ):
        return
    if message.chat.type == "private" and not await is_channel_member(bot, message.from_user.id, session):
        await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
        return
    replied = message.reply_to_message
    if replied and _extract_photo_file_id(replied):
        await _process_ocr(replied, message, bot)
        return
    await state.set_state(AIToolsStates.waiting_ocr)
    await message.reply("📝 <b>استخراج متن از تصویر (OCR)</b>\nعکس یا اسکرین‌شات را ارسال کنید:", parse_mode="HTML")


@router.message(AIToolsStates.waiting_ocr, F.photo | F.document)
async def handle_ocr_media(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 استخراج متن از تصویر (OCR) ویژه اشتراک‌های <b>Pro / VIP</b> است.\nاز /plans تهیه کنید.",
    ):
        return
    await _process_ocr(message, message, bot)


async def _process_ocr(photo_msg: Message, reply_to: Message, bot: Bot) -> None:
    fid = _extract_photo_file_id(photo_msg)
    if not fid:
        return
    wait = await reply_to.reply("🔍 در حال استخراج متن...")
    work_dir = get_settings().temp_dir_path / f"ocr_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        img = work_dir / "input.jpg"
        await bot.download(fid, destination=img)
        txt = await extract_text_ocr(img)
        await wait.edit_text(f"📝 <b>متن استخراج‌شده:</b>\n\n<pre>{escape(txt[:3500])}</pre>", parse_mode="HTML")
    except Exception as exc:
        await wait.edit_text(f"⚠️ {escape(str(exc)[:250])}")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.message(Command("removebg"))
async def cmd_removebg(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 حذف پس‌زمینه تصویر ویژه اشتراک‌های <b>Pro / VIP</b> است.\nاز /plans تهیه کنید.",
    ):
        return
    if message.chat.type == "private" and not await is_channel_member(bot, message.from_user.id, session):
        await message.answer("⚠️ ابتدا در کانال‌های رسمی عضو شوید (/start).")
        return
    replied = message.reply_to_message
    if replied and _extract_photo_file_id(replied):
        await _process_removebg(replied, message, bot)
        return
    await state.set_state(AIToolsStates.waiting_removebg)
    await message.reply("✂️ <b>حذف پس‌زمینه تصویر</b>\nعکس خود را ارسال کنید تا فایل PNG شفاف تحویل بگیرید:", parse_mode="HTML")


@router.message(AIToolsStates.waiting_removebg, F.photo | F.document)
async def handle_removebg_media(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    if not await _ensure_ai_allowed(
        session,
        message,
        "🔒 حذف پس‌زمینه تصویر ویژه اشتراک‌های <b>Pro / VIP</b> است.\nاز /plans تهیه کنید.",
    ):
        return
    await _process_removebg(message, message, bot)


async def _process_removebg(photo_msg: Message, reply_to: Message, bot: Bot) -> None:
    fid = _extract_photo_file_id(photo_msg)
    if not fid:
        return
    wait = await reply_to.reply("🎨 در حال حذف پس‌زمینه تصویر...")
    work_dir = get_settings().temp_dir_path / f"rmbg_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        src = work_dir / "input.png"
        out = work_dir / "cutout.png"
        await bot.download(fid, destination=src)
        await remove_image_background(src, out)
        await reply_to.reply_document(BufferedInputFile(out.read_bytes(), filename="transparent.png"), caption="✨ فایل PNG بدون پس‌زمینه")
        await wait.delete()
    except Exception as exc:
        await wait.edit_text(f"⚠️ {escape(str(exc)[:250])}")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.message(Command("stock"))
async def cmd_stock_search(message: Message, session: AsyncSession) -> None:
    """Search configured free stock APIs (Pexels / Unsplash / Pixabay / Freesound)."""
    from bot.services.stock_search_service import search_free_stock

    raw = (message.text or "").split(maxsplit=1)
    query = raw[1].strip() if len(raw) > 1 else ""
    if not query:
        await message.reply("🖼 استفاده: <code>/stock sunset beach</code>", parse_mode="HTML")
        return
    res = await search_free_stock(session, query, limit=5)
    if not res.get("ok"):
        await message.reply(f"⚠️ {escape(str(res.get('error') or 'خطا در جستجو'))}")
        return
    hits = res.get("results") or []
    if not hits:
        await message.reply("نتیجه‌ای یافت نشد.")
        return
    lines = [f"🖼 <b>نتایج استوک برای: {escape(query)}</b>\n"]
    for idx, h in enumerate(hits[:8], 1):
        lines.append(
            f"{idx}. [{escape(str(h['source']).upper())}] "
            f"<a href=\"{escape(str(h['page_url']))}\">{escape(str(h['title'])[:60])}</a>"
        )
    lines.append("\n💡 برای دانلود مستقیم، یکی از لینک‌ها را برای ربات بفرستید.")
    await message.reply("\n".join(lines), parse_mode="HTML", disable_web_page_preview=True)

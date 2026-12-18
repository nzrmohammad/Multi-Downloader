"""Admin bot callbacks: top-up approval/rejection and quick overview."""
from __future__ import annotations

import io
from html import escape

from aiogram import Bot, F, Router
from aiogram.filters import Command
from aiogram.types import BufferedInputFile, CallbackQuery, Message, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_toman
from bot.common.helpers import SEPARATOR
from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.backup_service import (
    build_encrypted_backup_bytes,
    preview_encrypted_backup,
    restore_encrypted_backup,
)
from bot.services.menu import render_menu

router = Router(name="admin")
_PENDING_RESTORE_ZIPS: dict[int, bytes] = {}


async def _has_admin_scope(session: AsyncSession, user_id: int, scope: str | None = None) -> bool:
    from bot.services.app_settings_service import (
        get_store_settings,
        has_admin_permission,
        resolve_admin_role,
    )

    env_ids = get_settings().ADMIN_IDS
    if user_id in env_ids:
        return True
    store = await get_store_settings(session)
    role = resolve_admin_role(user_id, env_admin_ids=env_ids, delegated_roles=store.admin_roles)
    return has_admin_permission(role, scope)


def _is_admin(user_id: int) -> bool:
    return user_id in get_settings().ADMIN_IDS


def _resolve_admin_tma_url() -> str:
    raw = get_settings().WEB_APP_URL.strip()
    if raw.lower().startswith("https://"):
        return f"{raw.rstrip('/')}/admin"
    return ""


@router.callback_query(F.data == "menu:admin")
async def admin_menu(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    if not await _has_admin_scope(session, call.from_user.id, None):
        await call.answer("⛔ دسترسی غیرمجاز", show_alert=True)
        return

    user_repo = UserRepository(session)
    wallet_repo = WalletRepository(session)
    dl_repo = DownloadRepository(session)
    pool_repo = SessionPoolRepository(session)

    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    total_users = await user_repo.count_users()
    pending_topups = await wallet_repo.list_topups(status="pending", limit=50)
    ig_sessions = await pool_repo.list_ig_sessions()
    healthy_ig = sum(1 for s in ig_sessions if s.status == "healthy")
    stats = await dl_repo.platform_stats()
    stats_line = ", ".join(f"{s['platform']}: {s['total']}" for s in stats) or "هنوز دانلودی ثبت نشده"

    kb = InlineKeyboardBuilder()
    admin_tma_url = _resolve_admin_tma_url()
    if admin_tma_url:
        tma_label = "👑 Admin Web Panel" if user.language == "en" else "👑 باز کردن پنل مدیریت"
        kb.button(text=tma_label, web_app=WebAppInfo(url=admin_tma_url))
    kb.button(text="🔙 منوی اصلی", callback_data="nav:main_menu")
    kb.adjust(1)
    await render_menu(
        bot,
        user,
        user_repo,
        f"🛡 <b>پنل سریع مدیریت</b>\n{SEPARATOR}\n"
        f"👥 کل کاربران: <b>{total_users}</b>\n"
        f"💳 فیش‌های در انتظار تایید: <b>{len(pending_topups)}</b>\n"
        f"📸 اکانت‌های سالم اینستاگرام: <b>{healthy_ig} / {len(ig_sessions)}</b>\n"
        f"📊 آمار دانلودها: <code>{stats_line}</code>\n\n"
        "💡 برای مدیریت کامل پلاگین‌ها، افزودن کوکی/پروکسی، مالی و صف‌ها از دکمه <b>پنل مدیریت</b> اختصاصی استفاده کنید.",
        kb.as_markup(),
    )
    await call.answer()


@router.callback_query(F.data.startswith("adm:topup:"))
async def handle_topup_decision(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    if not await _has_admin_scope(session, call.from_user.id, "topups"):
        await call.answer("⛔ دسترسی غیرمجاز", show_alert=True)
        return

    _, _, action, raw_id = call.data.split(":")
    topup_id = int(raw_id)
    wallet_repo = WalletRepository(session)
    topup = await wallet_repo.get_topup(topup_id)
    if topup is None:
        await call.answer("درخواست یافت نشد.", show_alert=True)
        return
    if topup.status != "pending":
        await call.answer(f"قبلاً بررسی شده ({topup.status}).", show_alert=True)
        return

    approved = action == "ok"
    await wallet_repo.resolve_topup(topup, approved=approved, admin_id=call.from_user.id)

    badge = "✅ تایید و واریز شد" if approved else "❌ رد شد"
    try:
        if call.message.caption is not None:
            await call.message.edit_caption(caption=f"{call.message.caption}\n\n{badge} توسط ادمین", parse_mode="HTML")
        elif call.message.text is not None:
            await call.message.edit_text(text=f"{call.message.text}\n\n{badge} توسط ادمین", parse_mode="HTML")
    except Exception:
        pass

    try:
        user_msg = (
            f"✅ <b>شارژ کیف پول شما تایید شد!</b>\n💰 مبلغ: <b>{fmt_toman(topup.amount)} تومان</b>"
            if approved
            else f"❌ <b>درخواست شارژ #{topup.id} رد شد.</b>\nدر صورت نیاز با پشتیبانی در ارتباط باشید."
        )
        await bot.send_message(topup.user_telegram_id, user_msg, parse_mode="HTML")
    except Exception:
        pass

    await call.answer(badge)


@router.message(Command("backup"))
async def cmd_admin_backup(message: Message, session: AsyncSession) -> None:
    if not await _has_admin_scope(session, message.from_user.id, "*"):
        return
    fname, payload = await build_encrypted_backup_bytes(session)
    await message.answer_document(
        BufferedInputFile(payload, filename=fname),
        caption=(
            f"💾 <b>بکاپ رمزنگاری‌شده آماده شد</b>\n"
            f"📦 فایل: <code>{fname}</code>\n"
            "💡 برای بازیابی، همین فایل را با کپشن <code>/restore</code> بفرستید یا در پنل ادمین مینی‌اپ آپلود کنید."
        ),
        parse_mode="HTML",
    )


@router.message(F.chat.type == "private", F.document, F.caption.startswith("/restore"))
async def cmd_admin_restore_zip(message: Message, bot: Bot, session: AsyncSession) -> None:
    if not await _has_admin_scope(session, message.from_user.id, "*") or message.document is None:
        return
    if (message.document.file_size or 0) > 25 * 1024 * 1024:
        await message.reply("⚠️ حداکثر حجم فایل بکاپ ۲۵ مگابایت است.")
        return

    buf = io.BytesIO()
    await bot.download(message.document, destination=buf)
    zip_bytes = buf.getvalue()
    try:
        info = preview_encrypted_backup(zip_bytes)
    except ValueError as exc:
        await message.reply(f"❌ خطا در خواندن بکاپ:\n<code>{escape(str(exc)[:300])}</code>", parse_mode="HTML")
        return

    _PENDING_RESTORE_ZIPS[message.from_user.id] = zip_bytes
    kb = InlineKeyboardBuilder()
    kb.button(text="🔄 بازیابی ادغامی (Merge Safe)", callback_data="adm:restore:merge")
    kb.button(text="⚠️ جایگزینی کامل (Replace)", callback_data="adm:restore:replace")
    kb.button(text="❌ لغو", callback_data="adm:restore:cancel")
    kb.adjust(1)

    counts = info["counts"]
    await message.reply(
        "🔍 <b>پیش‌نمایش بکاپ (Dry-Run تایید شد)</b>\n"
        f"📅 تاریخ: <code>{info['exported_at']}</code>\n"
        f"🔐 چک‌سام SHA-256: {'✅ سالم' if info['checksum_verified'] else '⚠️ قدیمی'}\n"
        f"📊 مجموع رکوردها: <b>{info['total_records']}</b>\n"
        f"👥 کاربران: <b>{counts.get('users', 0)}</b> · 💎 پلن‌ها: <b>{counts.get('plans', 0)}</b> · 📦 سفارش‌ها: <b>{counts.get('orders', 0)}</b>\n\n"
        "حالت بازیابی را انتخاب کنید (قبل از اجرا خودکار یک بکاپ ایمنی گرفته می‌شود):",
        reply_markup=kb.as_markup(),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("adm:restore:"))
async def cb_admin_restore(call: CallbackQuery, session: AsyncSession) -> None:
    if not await _has_admin_scope(session, call.from_user.id, "*"):
        await call.answer("⛔ دسترسی غیرمجاز", show_alert=True)
        return
    mode = call.data.split(":", 2)[2]
    if mode == "cancel":
        _PENDING_RESTORE_ZIPS.pop(call.from_user.id, None)
        await call.message.edit_text("❌ عملیات بازیابی لغو شد.")
        await call.answer()
        return

    zip_bytes = _PENDING_RESTORE_ZIPS.pop(call.from_user.id, None)
    if not zip_bytes:
        await call.answer("⏳ فایل بکاپ منقضی شده؛ دوباره ارسال کنید.", show_alert=True)
        return

    try:
        res = await restore_encrypted_backup(
            session,
            zip_bytes,
            mode=mode,
            admin_id=call.from_user.id,
        )
        await session.commit()
    except Exception as exc:
        await call.message.edit_text(f"❌ <b>خطا در بازیابی:</b>\n<code>{escape(str(exc)[:300])}</code>", parse_mode="HTML")
        await call.answer("خطا", show_alert=True)
        return

    await call.message.edit_text(
        f"✅ <b>بازیابی با موفقیت انجام شد!</b>\n"
        f"⚙️ حالت: <code>{res['mode']}</code>\n"
        f"📊 رکوردهای بازیابی‌شده: <b>{res['total_restored']}</b>\n"
        f"🛡 بکاپ ایمنی قبل از تغییر: <code>{res['safety_backup_name']}</code>",
        parse_mode="HTML",
    )
    await call.answer("✅ انجام شد")

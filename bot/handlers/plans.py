"""Subscription plans, profile/quota summary, and user quick-download presets."""
from __future__ import annotations

from html import escape

from aiogram import Bot, F, Router
from aiogram.types import CallbackQuery
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_toman, format_datetime
from bot.common.helpers import SEPARATOR
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.locales.texts import t
from bot.services.admin_notifier import notify_admin_topic
from bot.services.menu import render_menu
from bot.services.purchase_service import purchase_subscription
from bot.services.quota_service import resolve_entitlements

router = Router(name="plans")


@router.callback_query(F.data == "menu:plans")
async def show_plans(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    user_repo = UserRepository(session)
    sub_repo = SubscriptionRepository(session)
    await sub_repo.ensure_default_plans()
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    plans = await sub_repo.list_plans(active_only=True)
    wallet = await WalletRepository(session).get_wallet(user.telegram_id)

    lines = [
        f"💎 <b>پلن‌های اشتراک</b>\n{SEPARATOR}",
        f"👛 موجودی کیف پول شما: <b>{fmt_toman(wallet.balance)} تومان</b>\n",
    ]
    kb = InlineKeyboardBuilder()
    for p in plans:
        quota_lbl = "نامحدود" if p.daily_quota == 0 else f"{p.daily_quota} دانلود/روز"
        lines.append(
            f"🔹 <b>{escape(p.name_fa)}</b> — <b>{fmt_toman(p.price_toman)} تومان</b> ({p.duration_days} روز)\n"
            f"   • {quota_lbl} · حداکثر کیفیت <code>{p.max_quality}</code> · تا {p.max_file_mb}MB"
        )
        kb.button(
            text=f"🛒 خرید {p.name_fa} ({fmt_toman(p.price_toman)} ت)",
            callback_data=f"plan:buy:{p.id}",
        )
    kb.button(text="👛 شارژ کیف پول", callback_data="menu:wallet")
    kb.button(text=t(user.language, "btn_back"), callback_data="nav:main_menu")
    kb.adjust(1)

    await render_menu(bot, user, user_repo, "\n".join(lines), kb.as_markup())
    await call.answer()


@router.callback_query(F.data.startswith("plan:buy:"))
async def buy_plan(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    lang = user.language or "fa"
    try:
        plan_id = int(call.data.split(":")[2])
    except (IndexError, ValueError):
        await call.answer(t(lang, "plan_invalid_id"), show_alert=True)
        return
    res = await purchase_subscription(session, user.telegram_id, plan_id)
    if not res.ok:
        await session.rollback()
        await call.answer(res.message, show_alert=True)
        return

    await notify_admin_topic(
        bot,
        "ADMIN_TOPIC_ORDERS",
        f"💎 <b>خرید اشتراک جدید (#{res.order_id})</b>\n"
        f"👤 کاربر: <code>{user.telegram_id}</code>\n"
        f"💰 مبلغ: <b>{fmt_toman(res.final_amount)} تومان</b>",
    )
    kb = InlineKeyboardBuilder()
    kb.button(text=t(lang, "btn_view_profile"), callback_data="menu:profile")
    kb.button(text=t(lang, "btn_main_menu"), callback_data="nav:main_menu")
    kb.adjust(1)
    await render_menu(
        bot,
        user,
        user_repo,
        t(
            lang,
            "plan_activated_body",
            message=escape(res.message),
            order_id=res.order_id,
            balance=fmt_toman(res.new_balance),
        ),
        kb.as_markup(),
    )
    await call.answer(t(lang, "plan_activated_toast"))


@router.callback_query(F.data == "menu:profile")
async def show_profile(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    ent = await resolve_entitlements(session, user.telegram_id)
    wallet = await WalletRepository(session).get_wallet(user.telegram_id)

    from bot.common.helpers import resolve_bot_username

    rem = "نامحدود" if ent.remaining_today is None else f"{ent.remaining_today} / {ent.daily_quota}"
    bot_username = (await resolve_bot_username(bot)).lstrip("@")
    ref_link = f"https://t.me/{bot_username}?start=ref_{user.telegram_id}" if bot_username else ""
    text = (
        f"👤 <b>حساب کاربری شما</b>\n{SEPARATOR}\n"
        f"🆔 آیدی: <code>{user.telegram_id}</code>\n"
        f"📱 موبایل: <code>{escape(user.phone_number or 'تأیید نشده')}</code>\n"
        f"💎 پلن فعال: <b>{escape(ent.plan_name)}</b>\n"
        f"📊 سهمیه باقی‌مانده امروز: <b>{rem}</b>\n"
        f"🎬 سقف کیفیت: <code>{ent.max_quality}</code> · سقف حجم: <b>{ent.max_file_mb} MB</b>\n"
        f"👛 موجودی کیف پول: <b>{fmt_toman(wallet.balance)} تومان</b>\n\n"
        f"🤝 <b>لینک دعوت دوستان ({store.referral_commission_percent}٪ پورسانت کیف پول):</b>\n<code>{ref_link}</code>"
    )
    if ent.expires_at:
        from datetime import datetime

        dt = datetime.fromisoformat(ent.expires_at)
        text += f"\n⏳ انقضای اشتراک: <b>{format_datetime(dt, user.language, store.timezone)}</b>"

    kb = InlineKeyboardBuilder()
    kb.button(text="💎 ارتقا / تمدید اشتراک", callback_data="menu:plans")
    kb.button(text=t(user.language, "btn_back"), callback_data="nav:main_menu")
    kb.adjust(1)
    await render_menu(bot, user, user_repo, text, kb.as_markup())
    await call.answer()


@router.callback_query(F.data == "menu:presets")
async def show_presets(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    presets = dict(user.presets_json or {})
    auto_best = bool(presets.get("auto_best", False))
    strip_caption = bool(presets.get("strip_caption", False))

    kb = InlineKeyboardBuilder()
    kb.button(
        text=f"{'✅' if auto_best else '⬜️'} دانلود فوری با بهترین کیفیت (بدون پرسش)",
        callback_data="preset:toggle:auto_best",
    )
    kb.button(
        text=f"{'✅' if strip_caption else '⬜️'} حذف کپشن اصلی پست هنگام ارسال",
        callback_data="preset:toggle:strip_caption",
    )
    kb.button(text=t(user.language, "btn_back"), callback_data="nav:main_menu")
    kb.adjust(1)

    await render_menu(
        bot,
        user,
        user_repo,
        f"⚙️ <b>تنظیمات سریع دانلود (One-Tap Presets)</b>\n{SEPARATOR}\n"
        "با فعال‌سازی دانلود فوری، هر وقت لینک بفرستید ربات بدون پرسیدن کیفیت، مستقیماً بهترین نسخه را برایتان می‌فرستد:",
        kb.as_markup(),
    )
    await call.answer()


@router.callback_query(F.data.startswith("preset:toggle:"))
async def toggle_preset(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    key = call.data.split(":")[2]
    if key not in ("auto_best", "strip_caption"):
        await call.answer()
        return
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    current = bool((user.presets_json or {}).get(key, False))
    await user_repo.update_presets(user, {key: not current})
    await show_presets(call, bot, session)

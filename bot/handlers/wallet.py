"""Wallet balance, Card-to-Card top-up flow with phone verification gate, and ledger."""
from __future__ import annotations

from html import escape

from aiogram import Bot, F, Router
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_toman, format_datetime
from bot.common.helpers import SEPARATOR
from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.locales.texts import t
from bot.services.admin_notifier import notify_admin_topic
from bot.services.bank_bins import lookup_bank_name
from bot.services.bank_sms_parser import normalize_digits
from bot.services.menu import delete_silently, render_menu
from bot.states.wallet import TopupStates

router = Router(name="wallet")
MAX_PENDING_TOPUPS = 3


@router.callback_query(F.data == "menu:wallet")
async def show_wallet(call: CallbackQuery, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    await state.clear()
    user_repo = UserRepository(session)
    wallet_repo = WalletRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    wallet = await wallet_repo.get_wallet(user.telegram_id)
    ledger = await wallet_repo.list_ledger(user.telegram_id, limit=5)

    lines = [
        f"👛 <b>کیف پول من</b>\n{SEPARATOR}",
        f"💰 موجودی فعلی: <b>{fmt_toman(wallet.balance)} تومان</b>",
        f"📱 وضعیت شماره تماس: {'✅ تأیید شده (' + escape(user.phone_number) + ')' if user.phone_number else '❌ تأیید نشده'}",
    ]
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    if ledger:
        lines.append("\n🧾 <b>آخرین تراکنش‌ها:</b>")
        for item in ledger:
            sign = "+" if item.delta >= 0 else ""
            lines.append(
                f"• {sign}{fmt_toman(item.delta)} تومان ({escape(item.note or item.kind)}) · "
                f"<i>{format_datetime(item.created_at, user.language, store.timezone)}</i>"
            )

    kb = InlineKeyboardBuilder()
    if store.card_enabled and store.card_number.strip():
        if not user.phone_number:
            kb.button(text="📱 تایید شماره برای کارت‌به‌کارت", callback_data="auth:verify_phone")
        else:
            kb.button(text="💳 شارژ کارت‌به‌کارت", callback_data="wallet:topup_card")
    if store.stars_enabled:
        kb.button(text="⭐ شارژ با Telegram Stars", callback_data="wallet:stars")
    kb.button(text=t(user.language, "btn_back"), callback_data="nav:main_menu")
    kb.adjust(1)

    await render_menu(bot, user, user_repo, "\n".join(lines), kb.as_markup())
    await call.answer()


@router.callback_query(F.data == "wallet:topup_card")
async def start_card_topup(call: CallbackQuery, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    wallet_repo = WalletRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)

    if store.card_require_phone_verification and not user.phone_number:
        await call.answer("ابتدا باید شماره تماس خود را تأیید کنید.", show_alert=True)
        return
    if not store.card_enabled or not store.card_manual_receipt_enabled or not store.card_number.strip():
        await call.answer("درگاه کارت‌به‌کارت غیرفعال است.", show_alert=True)
        return
    pending_count = await wallet_repo.count_pending_topups(user.telegram_id)
    if pending_count >= MAX_PENDING_TOPUPS:
        await call.answer("حداکثر 3 درخواست شارژ در انتظار بررسی مجاز است.", show_alert=True)
        return

    await state.set_state(TopupStates.waiting_amount)
    kb = InlineKeyboardBuilder()
    presets = [
        p
        for p in (50_000, 100_000, 200_000, 500_000)
        if p >= store.topup_min_amount and (store.topup_max_amount <= 0 or p <= store.topup_max_amount)
    ] or [max(store.topup_min_amount, 50_000)]
    for preset in presets:
        kb.button(text=f"{fmt_toman(preset)} تومان", callback_data=f"wallet:amt:{preset}")
    kb.button(text=t(user.language, "btn_cancel"), callback_data="menu:wallet")
    kb.adjust(2, 2, 1)

    max_line = f"• حداکثر: <b>{fmt_toman(store.topup_max_amount)} تومان</b>" if store.topup_max_amount > 0 else "• حداکثر: <b>نامحدود</b>"
    await render_menu(
        bot,
        user,
        user_repo,
        f"💳 <b>شارژ کیف پول (کارت‌به‌کارت)</b>\n{SEPARATOR}\n"
        f"مبلغ شارژ را انتخاب یا به تومان تایپ کنید:\n"
        f"• حداقل: <b>{fmt_toman(store.topup_min_amount)} تومان</b>\n"
        f"{max_line}",
        kb.as_markup(),
    )
    await call.answer()


async def _show_card_instructions(
    bot: Bot,
    user,
    user_repo: UserRepository,
    amount: int,
    *,
    card_number: str,
    card_holder: str,
) -> None:
    bank = lookup_bank_name(card_number, user.language)
    bank_line = f"🏦 بانک مقصد: <b>{bank}</b>\n" if bank else ""
    kb = InlineKeyboardBuilder()
    kb.button(text=t(user.language, "btn_cancel"), callback_data="menu:wallet")
    await render_menu(
        bot,
        user,
        user_repo,
        f"💳 <b>اطلاعات واریز کارت‌به‌کارت</b>\n{SEPARATOR}\n"
        f"💰 مبلغ قابل واریز: <b>{fmt_toman(amount)} تومان</b>\n"
        f"💳 شماره کارت: <code>{escape(card_number)}</code>\n"
        f"👤 به نام: <b>{escape(card_holder or 'مدیریت')}</b>\n"
        f"{bank_line}\n"
        "📸 پس از واریز، <b>تصویر فیش</b> یا <b>شماره پیگیری/متن رسید</b> را همینجا ارسال کنید:",
        kb.as_markup(),
    )


@router.callback_query(TopupStates.waiting_amount, F.data.startswith("wallet:amt:"))
async def pick_preset_amount(call: CallbackQuery, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    try:
        amount = int(call.data.split(":")[2])
    except (IndexError, ValueError):
        await call.answer("مبلغ نامعتبر است.", show_alert=True)
        return
    if amount < store.topup_min_amount or (store.topup_max_amount > 0 and amount > store.topup_max_amount):
        await call.answer("مبلغ خارج از محدوده مجاز است.", show_alert=True)
        return
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    await state.update_data(amount=amount)
    await state.set_state(TopupStates.waiting_receipt)
    await _show_card_instructions(
        bot,
        user,
        user_repo,
        amount,
        card_number=store.card_number,
        card_holder=store.card_holder,
    )
    await call.answer()


@router.message(TopupStates.waiting_amount)
async def input_custom_amount(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(message.from_user.id, message.from_user.username)
    await delete_silently(bot, message.chat.id, message.message_id)

    raw = normalize_digits((message.text or "").replace(",", "").replace(" ", "").strip())
    if raw.startswith("/"):
        await state.clear()
        return
    if not raw.isdigit():
        await render_menu(
            bot,
            user,
            user_repo,
            "⚠️ لطفاً مبلغ را فقط به صورت عدد (تومان) ارسال کنید یا دکمه لغو را بزنید.",
        )
        return
    amount = int(raw)
    if amount < store.topup_min_amount or (store.topup_max_amount > 0 and amount > store.topup_max_amount):
        max_hint = fmt_toman(store.topup_max_amount) if store.topup_max_amount > 0 else "نامحدود"
        await render_menu(
            bot,
            user,
            user_repo,
            f"⚠️ مبلغ باید بین <b>{fmt_toman(store.topup_min_amount)}</b> تا <b>{max_hint}</b> تومان باشد.",
        )
        return
    await state.update_data(amount=amount)
    await state.set_state(TopupStates.waiting_receipt)
    await _show_card_instructions(
        bot,
        user,
        user_repo,
        amount,
        card_number=store.card_number,
        card_holder=store.card_holder,
    )


@router.message(TopupStates.waiting_receipt, F.photo | F.document | (F.text & ~F.text.startswith("/")))
async def submit_topup_receipt(message: Message, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    data = await state.get_data()
    amount = int(data.get("amount", 0))
    if amount <= 0:
        await state.clear()
        return

    user_repo = UserRepository(session)
    wallet_repo = WalletRepository(session)
    user = await user_repo.get_or_create(message.from_user.id, message.from_user.username)
    if await wallet_repo.count_pending_topups(user.telegram_id) >= MAX_PENDING_TOPUPS:
        await state.clear()
        await render_menu(bot, user, user_repo, "⚠️ حداکثر 3 درخواست شارژ در انتظار بررسی مجاز است.")
        return

    receipt_file_id = None
    tracking_code = None
    if message.photo:
        receipt_file_id = message.photo[-1].file_id
    elif message.document:
        receipt_file_id = message.document.file_id
    elif message.text:
        tracking_code = message.text.strip()[:64]

    topup = await wallet_repo.create_topup(
        telegram_id=user.telegram_id,
        amount=amount,
        method="card_manual",
        receipt_file_id=receipt_file_id,
        tracking_code=tracking_code,
    )
    await state.clear()

    admin_kb = InlineKeyboardBuilder()
    admin_kb.button(text="✅ تایید و شارژ", callback_data=f"adm:topup:ok:{topup.id}")
    admin_kb.button(text="❌ رد فیش", callback_data=f"adm:topup:no:{topup.id}")
    admin_kb.adjust(2)

    uname = f"@{escape(user.username)}" if user.username else f"<code>{user.telegram_id}</code>"
    admin_text = (
        f"💳 <b>درخواست شارژ جدید #{topup.id}</b>\n{SEPARATOR}\n"
        f"👤 کاربر: {uname} (<code>{user.telegram_id}</code>)\n"
        f"📱 موبایل: <code>{escape(user.phone_number or '—')}</code>\n"
        f"💰 مبلغ: <b>{fmt_toman(amount)} تومان</b>\n"
        f"🧾 کد/توضیح: <code>{escape(tracking_code or 'تصویر فیش')}</code>"
    )
    from bot.services.app_settings_service import resolve_topic_id

    if receipt_file_id and get_settings().ADMIN_CHAT_ID:
        kwargs: dict = {"caption": admin_text, "parse_mode": "HTML", "reply_markup": admin_kb.as_markup()}
        topic_id = await resolve_topic_id(session, "ADMIN_TOPIC_TOPUPS")
        if topic_id:
            kwargs["message_thread_id"] = topic_id
        try:
            if message.photo:
                await bot.send_photo(get_settings().ADMIN_CHAT_ID, receipt_file_id, **kwargs)
            else:
                await bot.send_document(get_settings().ADMIN_CHAT_ID, receipt_file_id, **kwargs)
        except Exception:
            await notify_admin_topic(bot, "ADMIN_TOPIC_TOPUPS", admin_text, admin_kb.as_markup())
    else:
        await notify_admin_topic(bot, "ADMIN_TOPIC_TOPUPS", admin_text, admin_kb.as_markup())

    kb = InlineKeyboardBuilder()
    kb.button(text="👛 بازگشت به کیف پول", callback_data="menu:wallet")
    await render_menu(
        bot,
        user,
        user_repo,
        f"✅ <b>درخواست شارژ #{topup.id} ثبت شد!</b>\n"
        f"مبلغ <b>{fmt_toman(amount)} تومان</b> پس از بررسی توسط مدیریت به کیف پول شما اضافه خواهد شد.",
        kb.as_markup(),
    )

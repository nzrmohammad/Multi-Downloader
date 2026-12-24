"""Telegram Stars (XTR) payment handler & Mini App invoice link generator."""
from __future__ import annotations

from aiogram import Bot, F, Router
from aiogram.types import CallbackQuery, LabeledPrice, Message, PreCheckoutQuery
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_toman
from bot.config import get_settings
from bot.db.models import WalletLedger
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.locales.texts import t
from bot.services.admin_notifier import notify_admin_topic
from bot.services.menu import render_menu

router = Router(name="payment_stars")


async def create_stars_invoice_link(
    bot: Bot,
    telegram_id: int,
    stars_amount: int,
    *,
    stars_rate_toman: int | None = None,
    app_name: str | None = None,
    lang: str = "fa",
) -> str:
    """Create a Telegram Stars (XTR) invoice link usable inside Telegram Mini App openInvoice()."""
    settings = get_settings()
    rate = stars_rate_toman if stars_rate_toman is not None else settings.STARS_RATE_TOMAN
    brand = app_name or settings.APP_NAME
    toman_credit = stars_amount * rate
    return await bot.create_invoice_link(
        title=t(lang, "stars_invoice_title", app_name=brand),
        description=t(lang, "stars_invoice_desc", toman=f"{toman_credit:,}", stars=stars_amount),
        payload=f"stars_topup:{telegram_id}:{stars_amount}",
        provider_token="",
        currency="XTR",
        prices=[LabeledPrice(label=f"{stars_amount} Telegram Stars", amount=stars_amount)],
    )


@router.callback_query(F.data == "wallet:stars")
async def show_stars_options(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    lang = user.language or "fa"
    store = await get_store_settings(session)
    if not store.stars_enabled or store.stars_rate_toman <= 0:
        await call.answer(t(lang, "stars_disabled"), show_alert=True)
        return
    kb = InlineKeyboardBuilder()
    for stars in (50, 100, 250, 500):
        toman = stars * store.stars_rate_toman
        kb.button(
            text=t(lang, "stars_option_btn", stars=stars, toman=fmt_toman(toman)),
            callback_data=f"stars:buy:{stars}",
        )
    kb.button(text=t(lang, "btn_back"), callback_data="menu:wallet")
    kb.adjust(1)
    await render_menu(
        bot,
        user,
        user_repo,
        t(lang, "stars_menu_title", rate=fmt_toman(store.stars_rate_toman)),
        kb.as_markup(),
    )
    await call.answer()


@router.callback_query(F.data.startswith("stars:buy:"))
async def send_stars_invoice(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    user = await UserRepository(session).get_by_telegram_id(call.from_user.id)
    lang = (user.language if user else None) or "fa"
    store = await get_store_settings(session)
    if not store.stars_enabled or store.stars_rate_toman <= 0:
        await call.answer(t(lang, "stars_disabled"), show_alert=True)
        return
    try:
        stars = int(call.data.split(":")[2])
    except (IndexError, ValueError):
        await call.answer(t(lang, "stars_invalid_amount"), show_alert=True)
        return
    if stars <= 0 or stars > 100_000:
        await call.answer(t(lang, "stars_invalid_amount"), show_alert=True)
        return
    toman_credit = stars * store.stars_rate_toman
    await bot.send_invoice(
        chat_id=call.from_user.id,
        title=t(lang, "stars_invoice_title", app_name=store.app_name),
        description=t(lang, "stars_invoice_desc", toman=f"{toman_credit:,}", stars=stars),
        payload=f"stars_topup:{call.from_user.id}:{stars}",
        provider_token="",
        currency="XTR",
        prices=[LabeledPrice(label=f"{stars} Stars", amount=stars)],
    )
    await call.answer()


@router.pre_checkout_query()
async def stars_pre_checkout(query: PreCheckoutQuery, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    if not store.stars_enabled or store.stars_rate_toman <= 0 or query.currency != "XTR" or int(query.total_amount or 0) <= 0:
        user = await UserRepository(session).get_by_telegram_id(query.from_user.id) if query.from_user else None
        lang = (user.language if user else None) or "fa"
        await query.answer(ok=False, error_message=t(lang, "stars_precheckout_err"))
        return
    await query.answer(ok=True)


@router.message(F.successful_payment)
async def stars_successful_payment(message: Message, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    payment = message.successful_payment
    if not payment or payment.currency != "XTR" or int(payment.total_amount or 0) <= 0:
        return
    store = await get_store_settings(session)
    charge_id = (payment.telegram_payment_charge_id or "").strip()
    if charge_id:
        existing = (
            await session.execute(
                select(WalletLedger.id).where(WalletLedger.kind == "stars", WalletLedger.reference == charge_id)
            )
        ).scalar_one_or_none()
        if existing is not None:
            return

    parts = (payment.invoice_payload or "").split(":")
    stars = int(payment.total_amount)
    target_uid = message.from_user.id if message.from_user else (
        int(parts[1]) if len(parts) >= 2 and parts[1].isdigit() else 0
    )
    if target_uid <= 0 or store.stars_rate_toman <= 0:
        return
    toman_credit = stars * store.stars_rate_toman

    from bot.services.app_settings_service import apply_wallet_topup_bonus

    wallet = await WalletRepository(session).adjust_balance(
        target_uid,
        toman_credit,
        kind="stars",
        reference=payment.telegram_payment_charge_id,
        note=f"شارژ با {stars} Telegram Stars",
    )
    await apply_wallet_topup_bonus(
        session,
        target_uid,
        toman_credit,
        charge_id or f"stars:{target_uid}",
    )
    await session.commit()

    user = await UserRepository(session).get_by_telegram_id(target_uid)
    lang = (user.language if user else None) or "fa"
    await message.answer(
        t(lang, "stars_paid", toman=fmt_toman(toman_credit), balance=fmt_toman(wallet.balance)),
        parse_mode="HTML",
    )
    await notify_admin_topic(
        bot,
        "ADMIN_TOPIC_TOPUPS",
        f"⭐ <b>شارژ Telegram Stars</b>\n"
        f"👤 کاربر: <code>{target_uid}</code>\n"
        f"⭐ مقدار: <b>{stars} Stars</b> ({fmt_toman(toman_credit)} تومان)",
    )

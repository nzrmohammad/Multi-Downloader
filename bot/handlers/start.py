"""/start, Join-Gate verification, navigation, and phone contact verification."""
from __future__ import annotations

import base64
import html

from aiogram import Bot, F, Router
from aiogram.filters import Command, CommandStart
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message, ReplyKeyboardRemove
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.helpers import format_channel_link
from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.keyboards.inline import main_menu_keyboard, verify_phone_reply_keyboard
from bot.locales.texts import t
from bot.services.menu import get_unjoined_channels, render_menu

router = Router(name="start")


def _is_bot_admin(user_id: int, store) -> bool:
    from bot.services.app_settings_service import resolve_admin_role

    return (
        resolve_admin_role(
            user_id,
            env_admin_ids=get_settings().ADMIN_IDS,
            delegated_roles=store.admin_roles,
        )
        is not None
    )


def _join_gate_keyboard(
    lang: str,
    channels: list[dict] | None = None,
    *,
    fallback_channel: str | None = None,
) -> InlineKeyboardBuilder:
    kb = InlineKeyboardBuilder()
    items = channels or []
    if not items:
        url = format_channel_link(fallback_channel if fallback_channel is not None else get_settings().REQUIRED_CHANNEL)
        if url:
            kb.button(text=t(lang, "btn_join_channel"), url=url)
    else:
        for ch in items:
            url = ch.get("invite_link") or format_channel_link(str(ch.get("chat_id") or ""))
            if url:
                title = str(ch.get("title") or ch.get("chat_id") or t(lang, "btn_join_channel"))
                kb.button(text=f"📢 {title}", url=url)
    kb.button(text=t(lang, "btn_check_join"), callback_data="gate:check")
    kb.adjust(1)
    return kb


@router.message(CommandStart())
async def cmd_start(
    message: Message,
    bot: Bot,
    session: AsyncSession,
    state: FSMContext,
) -> None:
    await state.clear()
    settings = get_settings()
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(
        telegram_id=message.from_user.id,
        username=message.from_user.username,
        full_name=message.from_user.full_name,
        default_lang=settings.DEFAULT_LANGUAGE,
    )
    from bot.services.streak_service import record_daily_activity

    await record_daily_activity(session, user, bot=bot)
    lang = user.language or "fa"

    parts = (message.text or "").split(maxsplit=1)
    if len(parts) > 1:
        param = parts[1].strip()
        if param.startswith("ref_"):
            ref_raw = param.removeprefix("ref_")
            if ref_raw.isdigit():
                from bot.services.referral_service import apply_referral_signup

                await apply_referral_signup(session, user, int(ref_raw), bot=bot)
        elif param.startswith("cmp_"):
            from bot.services.finance_ops_service import record_campaign_visit

            await record_campaign_visit(session, param.removeprefix("cmp_"))
        elif param == "verify_phone":
            await message.answer(
                t(lang, "phone_prompt"),
                reply_markup=verify_phone_reply_keyboard(lang),
                parse_mode="HTML",
            )
            return
        elif param.startswith("pay_"):
            pay_code = param.removeprefix("pay_").strip().upper()
            kb_pay = InlineKeyboardBuilder()
            kb_pay.button(text="💳 پرداخت اشتراکی از کیف پول", callback_data=f"paylink:confirm:{pay_code}")
            kb_pay.button(text="🏠 منوی اصلی", callback_data="nav:main_menu")
            kb_pay.adjust(1)
            await message.answer(
                f"🤝 <b>درخواست پرداخت اشتراکی</b>\nکد لینک: <code>{pay_code}</code>\n\n"
                "با زدن دکمه زیر هزینه اشتراک دوست شما از کیف پولتان کسر و فعال می‌شود:",
                reply_markup=kb_pay.as_markup(),
                parse_mode="HTML",
            )
            return
        elif param.startswith("gift_"):
            gift_code = param.removeprefix("gift_").strip().upper()
            from bot.services.user_gift_service import claim_user_gift

            claim_res = await claim_user_gift(session, user, gift_code)
            await session.commit()
            if claim_res.get("ok"):
                note_part = f"\n💌 پیام: <i>{html.escape(str(claim_res['note']))}</i>" if claim_res.get("note") else ""
                await message.answer(
                    f"<b>{claim_res.get('message', '🎁 هدیه دریافت شد!')}</b>{note_part}",
                    parse_mode="HTML",
                )
            else:
                await message.answer(f"⚠️ {claim_res.get('error')}")
            return
        elif param.startswith("drop_"):
            drop_code = param.removeprefix("drop_").strip().upper()
            from bot.services.gift_drop_service import claim_gift_drop

            claim_res = await claim_gift_drop(session, user, drop_code)
            await session.commit()
            if claim_res.get("ok"):
                await message.answer(
                    f"🎁 <b>هدیه شما با موفقیت دریافت شد!</b>\n"
                    f"⚡ جایزه: <b>+{claim_res['downloads_added']} دانلود اضافه</b>",
                    parse_mode="HTML",
                )
            else:
                await message.answer(f"⚠️ {claim_res.get('error')}")
            return
        elif param.startswith("dl_"):
            b64_raw = param.removeprefix("dl_").strip()
            try:
                padded = b64_raw + "=" * (-len(b64_raw) % 4)
                decoded_url = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
                if decoded_url.startswith(("http://", "https://")):
                    from bot.handlers.downloader import handle_url_message

                    await handle_url_message(message, bot, session, override_url=decoded_url)
                    return
            except Exception:
                pass

    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    unjoined = await get_unjoined_channels(bot, message.from_user.id, session)
    if unjoined:
        await message.answer(
            t(lang, "join_gate_title"),
            reply_markup=_join_gate_keyboard(lang, unjoined, fallback_channel=store.join_gate_channel).as_markup(),
            parse_mode="HTML",
        )
        return

    is_admin = _is_bot_admin(message.from_user.id, store)
    # Reset menu message id on explicit /start so the menu appears at bottom of chat
    await user_repo.set_menu_message_id(user, None)
    await render_menu(
        bot,
        user,
        user_repo,
        t(lang, "welcome", app_name=store.app_name),
        main_menu_keyboard(lang, is_admin),
    )


@router.callback_query(F.data == "gate:check")
async def check_join_gate(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    lang = user.language or "fa"

    unjoined = await get_unjoined_channels(bot, call.from_user.id, session)
    if unjoined:
        await call.answer(t(lang, "join_gate_not_joined"), show_alert=True)
        return

    is_admin = _is_bot_admin(call.from_user.id, store)
    await user_repo.set_menu_message_id(user, call.message.message_id)
    await render_menu(
        bot,
        user,
        user_repo,
        t(lang, "welcome", app_name=store.app_name),
        main_menu_keyboard(lang, is_admin),
    )
    await call.answer("✅")


@router.message(Command("webcode"))
async def cmd_webcode(message: Message, bot: Bot, session: AsyncSession) -> None:
    from bot.web.auth import issue_web_otp_code

    user = await UserRepository(session).get_or_create(
        message.from_user.id, message.from_user.username, message.from_user.full_name
    )
    cache = getattr(bot, "cache", None)
    code = await issue_web_otp_code(
        cache,
        {
            "id": user.telegram_id,
            "username": user.username,
            "first_name": message.from_user.first_name or "",
            "last_name": message.from_user.last_name or "",
        },
    )
    lang = user.language or "fa"
    msg = (
        f"🌐 <b>کد ورود به نسخه وب (PWA):</b>\n\n"
        f"<code>{code}</code>\n\n"
        f"⏳ اعتبار: 5 دقیقه · لینک وب: {get_settings().WEB_APP_URL or 'پنل وب'}"
        if lang == "fa"
        else f"🌐 <b>Web / PWA Login Code:</b>\n\n<code>{code}</code>\n\n⏳ Valid for 5 minutes."
    )
    await message.reply(msg, parse_mode="HTML")


@router.message(Command("lang"))
async def cmd_toggle_language(message: Message, bot: Bot, session: AsyncSession) -> None:
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(message.from_user.id, message.from_user.username)
    next_lang = "en" if (user.language or "fa") == "fa" else "fa"
    await user_repo.set_language(user, next_lang)
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    is_admin = _is_bot_admin(message.from_user.id, store)
    await user_repo.set_menu_message_id(user, None)
    await render_menu(
        bot,
        user,
        user_repo,
        f"{t(next_lang, 'lang_switched')}\n\n{t(next_lang, 'welcome', app_name=store.app_name)}",
        main_menu_keyboard(next_lang, is_admin),
    )


@router.callback_query(F.data == "lang:toggle")
async def cb_toggle_language(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    next_lang = "en" if (user.language or "fa") == "fa" else "fa"
    await user_repo.set_language(user, next_lang)
    is_admin = _is_bot_admin(call.from_user.id, store)
    await render_menu(
        bot,
        user,
        user_repo,
        t(next_lang, "welcome", app_name=store.app_name),
        main_menu_keyboard(next_lang, is_admin),
    )
    await call.answer(t(next_lang, "lang_switched"))


@router.callback_query(F.data == "nav:main_menu")
async def nav_main_menu(call: CallbackQuery, bot: Bot, session: AsyncSession, state: FSMContext) -> None:
    from bot.services.app_settings_service import get_store_settings

    await state.clear()
    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(call.from_user.id, call.from_user.username)
    lang = user.language or "fa"
    is_admin = _is_bot_admin(call.from_user.id, store)
    await render_menu(
        bot,
        user,
        user_repo,
        t(lang, "welcome", app_name=store.app_name),
        main_menu_keyboard(lang, is_admin),
    )
    await call.answer()


@router.callback_query(F.data == "auth:verify_phone")
async def prompt_verify_phone(call: CallbackQuery, session: AsyncSession) -> None:
    user = await UserRepository(session).get_or_create(call.from_user.id, call.from_user.username)
    lang = user.language or "fa"
    await call.message.answer(
        t(lang, "phone_prompt"),
        reply_markup=verify_phone_reply_keyboard(lang),
        parse_mode="HTML",
    )
    await call.answer()


@router.message(F.contact)
async def handle_user_contact(message: Message, session: AsyncSession) -> None:
    """Anti-fraud phone verification matching Remnabot's contact ownership + Iran +98 rules."""
    from bot.services.app_settings_service import get_store_settings

    if not message.contact:
        return
    store = await get_store_settings(session)
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(
        message.from_user.id,
        message.from_user.username,
        message.from_user.full_name,
    )
    lang = user.language or "fa"

    if message.contact.user_id != message.from_user.id:
        await message.answer(
            t(lang, "phone_mismatch"),
            reply_markup=ReplyKeyboardRemove(),
            parse_mode="HTML",
        )
        return

    phone = (message.contact.phone_number or "").strip()
    if phone and not phone.startswith("+"):
        phone = "+" + phone

    if store.card_phone_iran_only:
        clean = phone.lstrip("+")
        if not (clean.startswith("98") or clean.startswith("09")):
            await message.answer(
                t(lang, "phone_iran_only"),
                reply_markup=ReplyKeyboardRemove(),
                parse_mode="HTML",
            )
            return

    user.phone_number = phone
    user.is_verified = True
    try:
        await session.flush()
    except IntegrityError:
        await session.rollback()
        await message.answer(
            t(lang, "phone_duplicate"),
            reply_markup=ReplyKeyboardRemove(),
            parse_mode="HTML",
        )
        return

    await message.answer(
        t(lang, "phone_verified", phone=phone),
        reply_markup=ReplyKeyboardRemove(),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("paylink:confirm:"))
async def confirm_shared_paylink(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    from bot.services.engagement_service import settle_shared_payment_link

    code = call.data.split(":", 2)[2]
    res = await settle_shared_payment_link(session, code, call.from_user.id)
    if not res.get("ok"):
        await call.answer(str(res.get("error") or "خطا"), show_alert=True)
        return
    await call.message.edit_text(
        f"✅ <b>پرداخت اشتراکی انجام شد!</b>\n"
        f"💎 پلن: <b>{res['plan_name']}</b>\n"
        f"💰 مبلغ: <b>{res['amount']:,} تومان</b>\n"
        f"👛 موجودی جدید شما: <b>{res['new_balance']:,} تومان</b>",
        parse_mode="HTML",
    )
    try:
        await bot.send_message(
            res["creator_telegram_id"],
            f"🎉 دوست شما لینک پرداخت اشتراکی را پرداخت کرد و پلن <b>{res['plan_name']}</b> برایتان فعال شد!",
            parse_mode="HTML",
        )
    except Exception:
        pass
    await call.answer("✅ پرداخت شد!")


@router.message(Command("my_stats"))
async def cmd_my_stats(message: Message, session: AsyncSession) -> None:
    import asyncio
    import shutil
    import uuid

    from aiogram.types import FSInputFile

    from bot.common.formatting import fmt_bytes
    from bot.services.achievements_service import render_wrapped_stats_card
    from bot.services.app_settings_service import get_store_settings
    from bot.services.reports_service import compute_user_report

    settings = get_settings()
    store = await get_store_settings(session)
    user = await UserRepository(session).get_or_create(
        message.from_user.id, message.from_user.username, message.from_user.full_name
    )
    report = await compute_user_report(session, user.telegram_id, days=30)
    work_dir = settings.temp_dir_path / f"stats_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        out_png = work_dir / "wrapped.png"
        label = user.username or user.full_name or str(user.telegram_id)
        await asyncio.to_thread(render_wrapped_stats_card, label, store.app_name, report, out_png)
        earned = [f"{b['icon']} {b['title_fa']}" for b in report["badges"] if b["earned"]]
        badges_txt = " · ".join(earned) if earned else "هنوز نشانی باز نشده"
        await message.answer_photo(
            FSInputFile(str(out_png)),
            caption=(
                f"📊 <b>گزارش عملکرد 30 روزه شما</b>\n"
                f"⬇️ کل دانلودهای موفق: <b>{report['completed_downloads']}</b>\n"
                f"💾 ترافیک مصرفی: <b>{fmt_bytes(report['total_bytes'])}</b>\n"
                f"🔥 بهترین زنجیره روزانه: <b>{report['streak_best']} روز</b>\n"
                f"🏆 نشان‌ها: {badges_txt}"
            ),
            parse_mode="HTML",
        )
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@router.callback_query(F.data == "maint:notify")
async def cb_maint_notify(call: CallbackQuery, session: AsyncSession) -> None:
    from bot.services.access_policy_service import subscribe_maintenance_notify

    await subscribe_maintenance_notify(session, call.from_user.id)
    await session.commit()
    await call.answer("🔔 ثبت شد! پس از پایان تعمیرات فوراً به شما اطلاع می‌دهیم.", show_alert=True)


@router.callback_query(F.data == "waitlist:join")
async def cb_waitlist_join(call: CallbackQuery, session: AsyncSession) -> None:
    from bot.services.access_policy_service import request_waitlist_entry

    await UserRepository(session).get_or_create(
        call.from_user.id, call.from_user.username, call.from_user.full_name
    )
    req = await request_waitlist_entry(session, call.from_user.id)
    await session.commit()
    if req.status == "approved":
        await call.answer("✅ حساب شما از قبل تایید شده است! /start را بزنید.", show_alert=True)
    else:
        await call.answer("📋 درخواست شما در صف انتظار ادمین ثبت شد.", show_alert=True)


@router.message(F.chat.type == "private", F.text.regexp(r"(?i)^INV-[A-F0-9]{6}$"))
async def handle_invite_code_redeem(message: Message, session: AsyncSession) -> None:
    from bot.services.access_policy_service import redeem_access_invite_code

    await UserRepository(session).get_or_create(
        message.from_user.id, message.from_user.username, message.from_user.full_name
    )
    res = await redeem_access_invite_code(session, message.from_user.id, message.text or "")
    await session.commit()
    if not res.get("ok"):
        await message.reply(f"⚠️ {res.get('error')}")
        return
    await message.reply("🎉 <b>کد دعوت تایید شد!</b>\nاکنون دستور /start را بزنید و از ربات استفاده کنید.", parse_mode="HTML")


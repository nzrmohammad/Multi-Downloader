"""Referral hub handler (/referral and menu:referral)."""
from __future__ import annotations

from urllib.parse import quote

from aiogram import Bot, F, Router
from aiogram.filters import Command
from aiogram.types import CallbackQuery, Message
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_toman
from bot.db.repositories.user_repo import UserRepository
from bot.locales.texts import t
from bot.services.menu import render_menu
from bot.services.referral_service import get_referral_summary, redeem_gift_code

router = Router(name="referral")


async def _render_referral_card(bot: Bot, session: AsyncSession, user_id: int) -> tuple[str, InlineKeyboardBuilder]:
    user_repo = UserRepository(session)
    user = await user_repo.get_or_create(user_id)
    lang = user.language or "fa"
    me_bot = await bot.me()
    summary = await get_referral_summary(session, user_id, me_bot.username or "")
    text = t(
        lang,
        "referral_card",
        bonus_dl=summary["bonus_downloads_per_invite"],
        pct=summary["commission_percent"],
        invited=summary["invited_count"],
        earned=fmt_toman(summary["commission_earned_toman"]),
        link=summary["invite_link"],
    )
    share_txt = quote("🚀 با این ربات سریع از اینستاگرام، یوتیوب، اسپاتیفای و تلگرام دانلود کن!" if lang == "fa" else "🚀 Fast multi-platform downloader bot!")
    share_url = f"https://t.me/share/url?url={quote(summary['invite_link'])}&text={share_txt}"

    kb = InlineKeyboardBuilder()
    kb.button(text="📤 اشتراک‌گذاری با دوستان" if lang == "fa" else "📤 Share Invite Link", url=share_url)
    kb.button(text=t(lang, "btn_back"), callback_data="nav:main_menu")
    kb.adjust(1)
    return text, kb


@router.callback_query(F.data == "menu:referral")
async def cb_referral(call: CallbackQuery, bot: Bot, session: AsyncSession) -> None:
    user = await UserRepository(session).get_or_create(call.from_user.id, call.from_user.username)
    text, kb = await _render_referral_card(bot, session, user.telegram_id)
    await render_menu(bot, user, UserRepository(session), text, kb.as_markup())
    await call.answer()


@router.message(Command("referral"))
async def cmd_referral(message: Message, bot: Bot, session: AsyncSession) -> None:
    text, kb = await _render_referral_card(bot, session, message.from_user.id)
    await message.reply(text, reply_markup=kb.as_markup(), parse_mode="HTML")


@router.message(Command("gift"))
async def cmd_gift(message: Message, session: AsyncSession) -> None:
    parts = (message.text or "").split(maxsplit=1)
    if len(parts) < 2 or not parts[1].strip():
        await message.reply("🎁 فرمت صحیح: <code>/gift CODE</code>", parse_mode="HTML")
        return
    res = await redeem_gift_code(session, message.from_user.id, parts[1].strip())
    if not res.get("ok"):
        await message.reply(f"⚠️ {res.get('error')}")
        return
    await message.reply(res["message"])

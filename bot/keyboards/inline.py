"""Inline and reply keyboards for the Telegram Bot."""
from __future__ import annotations

from aiogram.types import InlineKeyboardMarkup, KeyboardButton, ReplyKeyboardMarkup, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder

from bot.config import get_settings
from bot.locales.texts import t


def main_menu_keyboard(lang: str = "fa", is_admin: bool = False) -> InlineKeyboardMarkup:
    settings = get_settings()
    kb = InlineKeyboardBuilder()
    if settings.WEB_APP_URL.strip().lower().startswith("https://"):
        kb.button(
            text=t(lang, "btn_open_app"),
            web_app=WebAppInfo(url=settings.WEB_APP_URL.strip()),
        )
    kb.button(text=t(lang, "btn_plans"), callback_data="menu:plans")
    kb.button(text=t(lang, "btn_wallet"), callback_data="menu:wallet")
    kb.button(text=t(lang, "btn_profile"), callback_data="menu:profile")
    kb.button(text=t(lang, "btn_presets"), callback_data="menu:presets")
    kb.button(text=t(lang, "btn_referral"), callback_data="menu:referral")
    kb.button(text=t(lang, "btn_language"), callback_data="lang:toggle")
    if is_admin:
        kb.button(text=t(lang, "btn_admin"), callback_data="menu:admin")

    if settings.WEB_APP_URL.strip().lower().startswith("https://"):
        kb.adjust(1, 2, 2, 2, 1)
    else:
        kb.adjust(2, 2, 2, 1)
    return kb.as_markup()


def back_keyboard(lang: str = "fa", target: str = "nav:main_menu") -> InlineKeyboardMarkup:
    kb = InlineKeyboardBuilder()
    kb.button(text=t(lang, "btn_back"), callback_data=target)
    return kb.as_markup()


def verify_phone_reply_keyboard(lang: str = "fa") -> ReplyKeyboardMarkup:
    return ReplyKeyboardMarkup(
        keyboard=[[KeyboardButton(text=t(lang, "btn_share_contact"), request_contact=True)]],
        resize_keyboard=True,
        one_time_keyboard=True,
    )

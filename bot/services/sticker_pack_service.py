"""Real Telegram Auto Sticker Pack creator/appender using Bot API sticker sets."""
from __future__ import annotations

import logging
from pathlib import Path

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import FSInputFile, InputSticker

from bot.common.helpers import resolve_bot_username
from bot.services.app_settings_service import get_cached_store_settings

logger = logging.getLogger(__name__)


def build_user_pack_name(user_id: int, bot_username: str) -> str:
    clean_bot = bot_username.lstrip("@").strip() or "mediapulse_bot"
    # Telegram requires pack names to start with a letter, <= 64 chars, and end with _by_<bot_username>
    suffix = f"_by_{clean_bot}"
    prefix = f"mp{user_id}"
    max_prefix = max(4, 64 - len(suffix))
    return f"{prefix[:max_prefix]}{suffix}"


async def add_sticker_to_user_pack(
    bot: Bot,
    user_id: int,
    user_label: str,
    sticker_path: Path,
    emoji: str = "✨",
) -> str:
    """Append a VP9 WEBM video sticker to the user's pack (or create a new set if missing)."""
    bot_uname = (await resolve_bot_username(bot)) or "mediapulse_bot"
    pack_name = build_user_pack_name(user_id, bot_uname)
    app_name = get_cached_store_settings().app_name or "MediaPulse"
    pack_title = f"{user_label or app_name} Stickers · {app_name}"[:64]

    sticker_input = InputSticker(
        sticker=FSInputFile(str(sticker_path)),
        format="video",
        emoji_list=[emoji],
    )
    try:
        await bot.add_sticker_to_set(
            user_id=user_id,
            name=pack_name,
            sticker=sticker_input,
        )
    except TelegramAPIError:
        await bot.create_new_sticker_set(
            user_id=user_id,
            name=pack_name,
            title=pack_title,
            stickers=[sticker_input],
        )

    return f"https://t.me/addstickers/{pack_name}"

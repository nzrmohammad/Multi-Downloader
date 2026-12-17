"""Single-message clean menu renderer and multi-channel sponsor join-gate helper."""
from __future__ import annotations

import contextlib
import uuid

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardMarkup
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.helpers import format_channel_link
from bot.config import get_settings
from bot.db.models import AppSetting, User
from bot.db.repositories.user_repo import UserRepository

SPONSOR_SETTING_KEY = "sponsor_channels"


async def render_menu(
    bot: Bot,
    user: User,
    user_repo: UserRepository,
    text: str,
    reply_markup: InlineKeyboardMarkup | None = None,
) -> int:
    """Edit existing bot menu message or send a new one cleanly."""
    if user.menu_message_id:
        try:
            await bot.edit_message_text(
                chat_id=user.telegram_id,
                message_id=user.menu_message_id,
                text=text,
                reply_markup=reply_markup,
                parse_mode="HTML",
            )
            return user.menu_message_id
        except TelegramAPIError:
            pass

    msg = await bot.send_message(
        chat_id=user.telegram_id,
        text=text,
        reply_markup=reply_markup,
        parse_mode="HTML",
    )
    await user_repo.set_menu_message_id(user, msg.message_id)
    return msg.message_id


async def get_sponsor_channels(session: AsyncSession) -> list[dict]:
    """Return configured multi-force-join sponsor channels."""
    row = (await session.execute(select(AppSetting).where(AppSetting.key == SPONSOR_SETTING_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value_json, dict):
        return []
    return list(row.value_json.get("channels") or [])


async def save_sponsor_channels(session: AsyncSession, channels: list[dict]) -> None:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == SPONSOR_SETTING_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=SPONSOR_SETTING_KEY, value_json={"channels": channels}))
    else:
        row.value_json = {"channels": channels}
    await session.flush()


async def add_sponsor_channel(
    session: AsyncSession,
    title: str,
    chat_id: str,
    invite_link: str = "",
) -> dict:
    channels = await get_sponsor_channels(session)
    clean_chat = chat_id.strip()
    link = invite_link.strip() or (format_channel_link(clean_chat) or "")
    item = {
        "id": uuid.uuid4().hex[:8],
        "title": title.strip()[:60] or clean_chat,
        "chat_id": clean_chat,
        "invite_link": link,
        "joins_verified": 0,
    }
    channels.append(item)
    await save_sponsor_channels(session, channels)
    return item


async def delete_sponsor_channel(session: AsyncSession, sponsor_id: str) -> bool:
    channels = await get_sponsor_channels(session)
    filtered = [c for c in channels if c.get("id") != sponsor_id]
    if len(filtered) == len(channels):
        return False
    await save_sponsor_channels(session, filtered)
    return True


async def get_unjoined_channels(
    bot: Bot,
    user_id: int,
    session: AsyncSession | None = None,
) -> list[dict]:
    """Return required + sponsor channels that the user has not joined yet."""
    settings = get_settings()
    if user_id in settings.ADMIN_IDS:
        return []

    targets: list[dict] = []
    req = settings.REQUIRED_CHANNEL.strip()
    if session is not None:
        from bot.services.app_settings_service import get_store_settings

        store = await get_store_settings(session)
        req = store.join_gate_channel.strip() if store.join_gate_enabled else ""
    if req:
        targets.append(
            {
                "id": "primary",
                "title": req,
                "chat_id": req,
                "invite_link": format_channel_link(req) or "",
            }
        )
    if session is not None:
        for ch in await get_sponsor_channels(session):
            if ch.get("chat_id"):
                targets.append(ch)

    unjoined: list[dict] = []
    for ch in targets:
        try:
            member = await bot.get_chat_member(chat_id=ch["chat_id"], user_id=user_id)
            if member.status not in ("member", "administrator", "creator"):
                unjoined.append(ch)
        except TelegramAPIError:
            # Skip misconfigured channel / missing bot admin rights so users aren't locked out
            continue
    return unjoined


async def is_channel_member(bot: Bot, user_id: int, session: AsyncSession | None = None) -> bool:
    """Verify if user joined REQUIRED_CHANNEL and all configured sponsor channels."""
    return len(await get_unjoined_channels(bot, user_id, session)) == 0


async def delete_silently(bot: Bot, chat_id: int, message_id: int) -> None:
    with contextlib.suppress(TelegramAPIError):
        await bot.delete_message(chat_id=chat_id, message_id=message_id)

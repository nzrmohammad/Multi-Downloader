"""Channel post router for Auto-Forward & Re-Brand Channel Bridge."""

from __future__ import annotations

from aiogram import Bot, Router
from aiogram.types import Message
from sqlalchemy.ext.asyncio import AsyncSession

from bot.services.channel_bridge_service import process_incoming_channel_post

router = Router(name="channel_bridge")


@router.channel_post()
async def handle_channel_post(message: Message, bot: Bot, session: AsyncSession) -> None:
    forwarded = await process_incoming_channel_post(message, bot, session)
    if forwarded:
        await session.commit()

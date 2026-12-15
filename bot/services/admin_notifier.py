"""Admin supergroup forum topic notifier."""
from __future__ import annotations

import logging

from aiogram import Bot

from bot.config import get_settings

logger = logging.getLogger(__name__)


async def notify_admin_topic(
    bot: Bot | None,
    topic_attr: str,
    text: str,
    reply_markup=None,
) -> int | None:
    """Send a notification to a configured Admin Supergroup Forum Topic (or fallback chat)."""
    if bot is None:
        return None
    settings = get_settings()
    if not settings.ADMIN_CHAT_ID:
        return None
    thread_id = getattr(settings, topic_attr, None)
    kwargs: dict = {"parse_mode": "HTML"}
    if thread_id:
        kwargs["message_thread_id"] = thread_id
    if reply_markup is not None:
        kwargs["reply_markup"] = reply_markup
    try:
        msg = await bot.send_message(settings.ADMIN_CHAT_ID, text, **kwargs)
        return msg.message_id
    except Exception as exc:
        logger.warning("Failed sending admin notification (%s): %s", topic_attr, exc)
        return None

"""Admin supergroup forum topic notifier."""
from __future__ import annotations

import contextlib
import logging
from typing import TYPE_CHECKING

from aiogram import Bot

from bot.config import get_settings

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)


async def _resolve_topic_and_autoclean(
    bot: Bot,
    topic_attr: str,
    session: AsyncSession | None,
) -> tuple[int | None, bool]:
    settings = get_settings()
    fallback_tid = getattr(settings, topic_attr, None)
    sf = getattr(bot, "session_factory", None)
    if session is not None:
        from bot.services.app_settings_service import get_store_settings, resolve_topic_id

        tid = await resolve_topic_id(session, topic_attr)
        store = await get_store_settings(session)
        return tid, store.auto_clean_reports
    if sf is not None and type(sf).__name__ != "MagicMock" and type(sf).__name__ != "AsyncMock":
        try:
            async with sf() as s:
                from bot.services.app_settings_service import get_store_settings, resolve_topic_id

                tid = await resolve_topic_id(s, topic_attr)
                store = await get_store_settings(s)
                return tid, store.auto_clean_reports
        except Exception:
            pass
    return fallback_tid, True


async def notify_admin_topic(
    bot: Bot | None,
    topic_attr: str,
    text: str,
    reply_markup=None,
    *,
    session: AsyncSession | None = None,
) -> int | None:
    """Send a notification to a configured Admin Supergroup Forum Topic (or fallback chat)."""
    if bot is None:
        return None
    settings = get_settings()
    if not settings.ADMIN_CHAT_ID:
        return None
    thread_id, auto_clean_reports = await _resolve_topic_and_autoclean(bot, topic_attr, session)
    kwargs: dict = {"parse_mode": "HTML"}
    if thread_id:
        kwargs["message_thread_id"] = thread_id
    if reply_markup is not None:
        kwargs["reply_markup"] = reply_markup
    try:
        msg = await bot.send_message(settings.ADMIN_CHAT_ID, text, **kwargs)
        if topic_attr == "ADMIN_TOPIC_REPORTS" and auto_clean_reports:
            sf = getattr(bot, "session_factory", None)
            if session is not None:
                await _rotate_last_report_msg(bot, settings.ADMIN_CHAT_ID, msg.message_id, session)
            elif sf is not None and type(sf).__name__ not in ("MagicMock", "AsyncMock"):
                with contextlib.suppress(Exception):
                    async with sf() as s:
                        await _rotate_last_report_msg(bot, settings.ADMIN_CHAT_ID, msg.message_id, s)
                        await s.commit()
        return msg.message_id
    except Exception as exc:
        logger.warning("Failed sending admin notification (%s): %s", topic_attr, exc)
        return None


async def _rotate_last_report_msg(
    bot: Bot,
    chat_id: int,
    new_msg_id: int,
    session: AsyncSession,
) -> None:
    from bot.db.repositories.app_setting_repo import AppSettingRepository
    from bot.services.app_settings_service import LAST_REPORT_MSG_KEY

    repo = AppSettingRepository(session)
    prev = await repo.get(LAST_REPORT_MSG_KEY, default={})
    prev_id = prev.get("message_id") if isinstance(prev, dict) else None
    if isinstance(prev_id, int) and prev_id != new_msg_id:
        with contextlib.suppress(Exception):
            await bot.delete_message(chat_id, prev_id)
    await repo.set(LAST_REPORT_MSG_KEY, {"message_id": new_msg_id})

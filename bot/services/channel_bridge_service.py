"""Auto-Forward & Re-Brand Channel Bridge service."""

from __future__ import annotations

import asyncio
import logging

from aiogram import Bot
from aiogram.types import Message
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import render_custom_caption
from bot.common.helpers import resolve_bot_username
from bot.db.models import ChannelBridgeRule

logger = logging.getLogger(__name__)
_DELAYED_TASKS: set[asyncio.Task[object]] = set()


def _on_delayed_bridge_done(task: asyncio.Task[object]) -> None:
    _DELAYED_TASKS.discard(task)
    if not task.cancelled():
        exc = task.exception()
        if exc is not None:
            logger.warning("Delayed bridge copy failed: %s", exc)


async def list_bridges(session: AsyncSession, user_telegram_id: int) -> list[ChannelBridgeRule]:
    res = await session.execute(
        select(ChannelBridgeRule)
        .where(ChannelBridgeRule.user_telegram_id == user_telegram_id)
        .order_by(ChannelBridgeRule.created_at.desc())
    )
    return list(res.scalars().all())


async def create_bridge(
    session: AsyncSession,
    user_telegram_id: int,
    *,
    source_chat_id: str,
    target_chat_id: str,
    caption_template: str = "",
    strip_links: bool = True,
    delay_minutes: int = 0,
) -> ChannelBridgeRule:
    src = (source_chat_id or "").strip()
    dst = (target_chat_id or "").strip()
    if not src or not dst:
        raise ValueError("کانال مبدا و مقصد الزامی هستند.")
    if src.lower() == dst.lower():
        raise ValueError("کانال مبدا و مقصد نمی‌توانند یکسان باشند.")

    rule = ChannelBridgeRule(
        user_telegram_id=user_telegram_id,
        source_chat_id=src[:64],
        target_chat_id=dst[:64],
        caption_template=(caption_template or "").strip(),
        strip_links=bool(strip_links),
        delay_minutes=max(0, min(1440, int(delay_minutes or 0))),
    )
    session.add(rule)
    await session.flush()
    return rule


async def toggle_bridge(session: AsyncSession, user_telegram_id: int, bridge_id: int) -> bool | None:
    row = (
        await session.execute(
            select(ChannelBridgeRule).where(
                ChannelBridgeRule.id == bridge_id,
                ChannelBridgeRule.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return None
    row.is_active = not row.is_active
    await session.flush()
    return row.is_active


async def delete_bridge(session: AsyncSession, user_telegram_id: int, bridge_id: int) -> bool:
    row = (
        await session.execute(
            select(ChannelBridgeRule).where(
                ChannelBridgeRule.id == bridge_id,
                ChannelBridgeRule.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return False
    await session.delete(row)
    await session.flush()
    return True


async def _send_bridge_copy(
    bot: Bot,
    *,
    target: int | str,
    message: Message,
    new_caption: str,
    raw_caption: str,
    delay_seconds: int = 0,
) -> None:
    if delay_seconds > 0:
        await asyncio.sleep(delay_seconds)
    if message.text and not (message.photo or message.video or message.document or message.audio):
        await bot.send_message(target, new_caption or raw_caption, parse_mode="HTML")
    else:
        await bot.copy_message(
            chat_id=target,
            from_chat_id=message.chat.id,
            message_id=message.message_id,
            caption=new_caption,
            parse_mode="HTML",
        )


async def process_incoming_channel_post(
    message: Message,
    bot: Bot,
    session: AsyncSession,
) -> int:
    """Re-brand and forward matching channel_post messages to configured target channels."""
    candidates = [str(message.chat.id)]
    if message.chat.username:
        candidates.append(f"@{message.chat.username}")
        candidates.append(f"@{message.chat.username.lower()}")

    rules = (
        await session.execute(
            select(ChannelBridgeRule).where(
                ChannelBridgeRule.is_active.is_(True),
                ChannelBridgeRule.source_chat_id.in_(candidates),
            )
        )
    ).scalars().all()
    if not rules:
        return 0

    raw_caption = message.caption or message.text or ""
    bot_uname = await resolve_bot_username(bot)

    forwarded = 0
    for rule in rules:
        new_caption = render_custom_caption(
            raw_title=raw_caption,
            platform="telegram",
            bot_username=bot_uname,
            presets={
                "strip_source_links": rule.strip_links,
                "caption_template": rule.caption_template,
            },
            remove_footer=True,
        )
        try:
            target: int | str = int(rule.target_chat_id) if rule.target_chat_id.lstrip("-").isdigit() else rule.target_chat_id
            delay_sec = max(0, int(rule.delay_minutes or 0)) * 60
            if delay_sec > 0:
                task = asyncio.create_task(
                    _send_bridge_copy(
                        bot,
                        target=target,
                        message=message,
                        new_caption=new_caption,
                        raw_caption=raw_caption,
                        delay_seconds=delay_sec,
                    )
                )
                _DELAYED_TASKS.add(task)
                task.add_done_callback(_on_delayed_bridge_done)
            else:
                await _send_bridge_copy(
                    bot,
                    target=target,
                    message=message,
                    new_caption=new_caption,
                    raw_caption=raw_caption,
                )
            rule.forwarded_count += 1
            forwarded += 1
        except Exception as exc:
            logger.warning("Channel bridge %s failed forwarding to %s: %s", rule.id, rule.target_chat_id, exc)
    await session.flush()
    return forwarded

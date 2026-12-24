"""Auto-Forward & Re-Brand Channel Bridge service."""

from __future__ import annotations

import logging
from datetime import timedelta

from aiogram import Bot
from aiogram.types import Message
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import render_custom_caption
from bot.common.helpers import resolve_bot_username
from bot.db.models import ChannelBridgeRule, ScheduledPost, utcnow

logger = logging.getLogger(__name__)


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
) -> None:
    is_text_only = bool(message.text and not (message.photo or message.video or message.document or message.audio))
    if is_text_only:
        await bot.send_message(target, (new_caption or raw_caption)[:4096], parse_mode="HTML")
    else:
        await bot.copy_message(
            chat_id=target,
            from_chat_id=message.chat.id,
            message_id=message.message_id,
            caption=(new_caption or "")[:1024],
            parse_mode="HTML",
        )


async def process_incoming_channel_post(
    message: Message,
    bot: Bot,
    session: AsyncSession,
) -> int:
    """Re-brand and forward matching channel_post messages (delayed posts persist in ScheduledPost)."""
    candidates = [str(message.chat.id).lower()]
    if message.chat.username:
        candidates.append(f"@{message.chat.username.lower()}")

    rules = (
        await session.execute(
            select(ChannelBridgeRule).where(
                ChannelBridgeRule.is_active.is_(True),
                func.lower(ChannelBridgeRule.source_chat_id).in_(candidates),
            )
        )
    ).scalars().all()
    if not rules:
        return 0

    raw_caption = message.caption or message.text or ""
    is_text_only = bool(message.text and not (message.photo or message.video or message.document or message.audio))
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
            delay_min = max(0, int(rule.delay_minutes or 0))
            if delay_min > 0:
                ref_uid = (
                    f"brgt:{message.chat.id}:{message.message_id}"
                    if is_text_only
                    else f"brg:{message.chat.id}:{message.message_id}"
                )
                session.add(
                    ScheduledPost(
                        user_telegram_id=rule.user_telegram_id,
                        target_chat_id=str(rule.target_chat_id)[:64],
                        job_uid=ref_uid[:64],
                        caption=(new_caption or raw_caption)[:4096 if is_text_only else 1024],
                        publish_at=utcnow() + timedelta(minutes=delay_min),
                        status="pending",
                    )
                )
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

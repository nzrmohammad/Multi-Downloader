"""Scheduled channel publishing service for prepared downloads."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from html import escape

from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import ScheduledPost, utcnow
from bot.db.repositories.download_repo import DownloadRepository
from bot.services.download_orchestrator import send_cached_or_file

logger = logging.getLogger(__name__)


async def schedule_channel_post(
    session: AsyncSession,
    user_telegram_id: int,
    target_chat_id: str,
    job_uid: str,
    delay_minutes: int = 30,
    publish_at: datetime | None = None,
    caption: str = "",
) -> dict:
    clean_chat = target_chat_id.strip()
    if not clean_chat or not (clean_chat.startswith("@") or clean_chat.lstrip("-").isdigit()):
        return {"ok": False, "error": "آیدی کانال مقصد نامعتبر است (مثال: @mychannel یا -100...)."}

    job = await DownloadRepository(session).get_by_uid(job_uid)
    if job is None or job.user_telegram_id != user_telegram_id or not job.telegram_file_id:
        return {"ok": False, "error": "فایل کش‌شده برای این آیتم یافت نشد."}

    when = publish_at or (utcnow() + timedelta(minutes=max(1, min(10080, delay_minutes))))
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)

    post = ScheduledPost(
        user_telegram_id=user_telegram_id,
        target_chat_id=clean_chat[:64],
        job_uid=job_uid,
        caption=caption.strip()[:1000] or f"✨ <b>{escape(job.title or 'Media')}</b>",
        publish_at=when,
        status="pending",
    )
    session.add(post)
    await session.flush()
    return {"ok": True, "post": post}


async def list_scheduled_posts(session: AsyncSession, user_telegram_id: int) -> list[ScheduledPost]:
    res = await session.execute(
        select(ScheduledPost)
        .where(ScheduledPost.user_telegram_id == user_telegram_id)
        .order_by(ScheduledPost.publish_at.asc())
        .limit(20)
    )
    return list(res.scalars().all())


async def cancel_scheduled_post(session: AsyncSession, post_id: int, user_telegram_id: int) -> bool:
    row = (
        await session.execute(
            select(ScheduledPost).where(
                ScheduledPost.id == post_id,
                ScheduledPost.user_telegram_id == user_telegram_id,
                ScheduledPost.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return False
    await session.delete(row)
    await session.flush()
    return True


async def process_due_scheduled_posts_once(session: AsyncSession, bot: Bot) -> int:
    """Publish pending scheduled posts whose publish_at has arrived."""
    now = utcnow()
    rows = (
        await session.execute(
            select(ScheduledPost)
            .where(ScheduledPost.status == "pending", ScheduledPost.publish_at <= now)
            .order_by(ScheduledPost.publish_at.asc())
            .limit(20)
        )
    ).scalars().all()

    published = 0
    dl_repo = DownloadRepository(session)
    for post in rows:
        try:
            job = await dl_repo.get_by_uid(post.job_uid)
            if job is None or not job.telegram_file_id or not job.media_type:
                post.status = "failed"
                post.error_message = "Media file unavailable"
                continue
            target: str | int = int(post.target_chat_id) if post.target_chat_id.lstrip("-").isdigit() else post.target_chat_id
            await send_cached_or_file(
                bot,
                target,  # type: ignore[arg-type]
                job.media_type,
                job.telegram_file_id,
                caption=post.caption,
                title=job.title,
            )
            post.status = "published"
            published += 1
        except Exception as exc:
            logger.warning("Scheduled post %s failed: %s", post.id, exc)
            post.status = "failed"
            post.error_message = str(exc)[:250]

    await session.flush()
    return published

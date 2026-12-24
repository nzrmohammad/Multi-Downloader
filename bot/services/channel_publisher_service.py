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


async def verify_channel_post_access(
    bot: Bot,
    target_chat_id: str,
    user_telegram_id: int,
) -> tuple[bool, str, str | None]:
    """Verify target channel/group exists, bot can post, and caller is admin/creator."""
    clean_chat = target_chat_id.strip()
    if not clean_chat or not (clean_chat.startswith("@") or clean_chat.lstrip("-").isdigit()):
        return False, "", "آیدی کانال مقصد نامعتبر است (مثال: @mychannel یا -100...)."

    chat_ref: str | int = int(clean_chat) if clean_chat.lstrip("-").isdigit() else clean_chat
    try:
        chat = await bot.get_chat(chat_ref)
    except Exception:
        return False, "", "کانال یا گروه یافت نشد. مطمئن شوید آیدی درست است و ربات به آن دسترسی دارد."

    if chat.type not in ("channel", "group", "supergroup"):
        return False, "", "مقصد زمان‌بندی باید یک کانال یا گروه باشد."

    try:
        bot_me = await bot.get_me()
        bot_member = await bot.get_chat_member(chat.id, bot_me.id)
    except Exception:
        return False, "", "امکان بررسی دسترسی ربات در این کانال وجود ندارد. ربات را ادمین کانال کنید."

    if chat.type == "channel":
        if bot_member.status != "administrator" or not bool(getattr(bot_member, "can_post_messages", False)):
            return False, "", "ربات باید در این کانال ادمین باشد و دسترسی ارسال پیام داشته باشد."
    else:
        if bot_member.status in ("left", "kicked"):
            return False, "", "ربات عضو این گروه نیست. ابتدا ربات را اضافه کنید."
        if bot_member.status == "restricted" and not bool(getattr(bot_member, "can_send_messages", False)):
            return False, "", "ربات در این گروه دسترسی ارسال پیام ندارد."

    try:
        user_member = await bot.get_chat_member(chat.id, user_telegram_id)
    except Exception:
        return False, "", "امکان تایید مدیریت شما در این کانال/گروه وجود ندارد."

    if user_member.status not in ("creator", "administrator"):
        return False, "", "فقط ادمین‌ها یا سازنده کانال/گروه می‌توانند پست زمان‌بندی کنند."

    canonical = f"@{chat.username}" if getattr(chat, "username", None) else str(chat.id)
    return True, canonical, None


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
    """Atomically claim and publish pending scheduled posts & persistent delayed bridge posts."""
    from sqlalchemy import update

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
        claim = await session.execute(
            update(ScheduledPost)
            .where(ScheduledPost.id == post.id, ScheduledPost.status == "pending")
            .values(status="publishing")
        )
        if claim.rowcount != 1:
            continue
        try:
            target: str | int = int(post.target_chat_id) if post.target_chat_id.lstrip("-").isdigit() else post.target_chat_id
            if post.job_uid.startswith("brgt:"):
                await bot.send_message(target, (post.caption or "")[:4096], parse_mode="HTML")
                post.status = "published"
                published += 1
                continue
            if post.job_uid.startswith("brg:"):
                parts = post.job_uid.split(":", 2)
                if len(parts) != 3:
                    post.status = "failed"
                    post.error_message = "Invalid bridge reference"
                    continue
                from_chat_id = int(parts[1])
                message_id = int(parts[2])
                await bot.copy_message(
                    chat_id=target,
                    from_chat_id=from_chat_id,
                    message_id=message_id,
                    caption=(post.caption or "")[:1024],
                    parse_mode="HTML",
                )
                post.status = "published"
                published += 1
                continue

            job = await dl_repo.get_by_uid(post.job_uid)
            if job is None or not job.telegram_file_id or not job.media_type:
                post.status = "failed"
                post.error_message = "Media file unavailable"
                continue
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

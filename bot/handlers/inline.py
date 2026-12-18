"""Telegram Inline Mode (@bot_username <query>) for instant cached media & link cards."""
from __future__ import annotations

import hashlib
from html import escape

from aiogram import Router
from aiogram.types import (
    InlineQuery,
    InlineQueryResultArticle,
    InlineQueryResultCachedAudio,
    InlineQueryResultCachedDocument,
    InlineQueryResultCachedVideo,
    InputTextMessageContent,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from bot.common.formatting import fmt_bytes
from bot.db.models import MediaCache
from bot.downloaders.registry import get_registry

router = Router(name="inline")


def _result_id(prefix: str, key: str) -> str:
    digest = hashlib.sha1(key.encode("utf-8"), usedforsecurity=False).hexdigest()[:16]
    return f"{prefix}_{digest}"


@router.inline_query()
async def handle_inline_query(
    inline_query: InlineQuery,
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    q = (inline_query.query or "").strip()
    results: list = []

    if q.startswith(("http://", "https://")):
        prov = get_registry().match_url(q)
        if prov is not None and prov.platform_id != "adult":
            results.append(
                InlineQueryResultArticle(
                    id=_result_id("lnk", q),
                    title=f"دانلود از {prov.display_name}",
                    description=q[:120],
                    input_message_content=InputTextMessageContent(
                        message_text=f"⬇️ <b>آماده دانلود ({escape(prov.display_name)})</b>\n{escape(q)}",
                        parse_mode="HTML",
                    ),
                )
            )

    async with session_factory() as session:
        stmt = (
            select(MediaCache)
            .where(MediaCache.platform != "adult")
            .order_by(MediaCache.id.desc())
            .limit(10)
        )
        if q and not q.startswith(("http://", "https://")):
            stmt = (
                select(MediaCache)
                .where(MediaCache.platform != "adult", MediaCache.title.ilike(f"%{q[:64]}%"))
                .order_by(MediaCache.id.desc())
                .limit(10)
            )
        rows = (await session.execute(stmt)).scalars().all()

    for item in rows:
        title = (item.title or item.platform.upper())[:80]
        caption = f"⚡ <b>{escape(title)}</b>\n#{escape(item.platform)} - {fmt_bytes(item.file_size_bytes)}"
        rid = _result_id("mc", f"{item.id}:{item.telegram_file_id}")
        if item.media_type == "audio":
            results.append(
                InlineQueryResultCachedAudio(
                    id=rid,
                    audio_file_id=item.telegram_file_id,
                    caption=caption,
                    parse_mode="HTML",
                )
            )
        elif item.media_type == "video":
            results.append(
                InlineQueryResultCachedVideo(
                    id=rid,
                    video_file_id=item.telegram_file_id,
                    title=title,
                    description=f"{item.platform.upper()} - {fmt_bytes(item.file_size_bytes)}",
                    caption=caption,
                    parse_mode="HTML",
                )
            )
        elif item.media_type == "document":
            results.append(
                InlineQueryResultCachedDocument(
                    id=rid,
                    document_file_id=item.telegram_file_id,
                    title=title,
                    description=f"{item.platform.upper()} - {fmt_bytes(item.file_size_bytes)}",
                    caption=caption,
                    parse_mode="HTML",
                )
            )

    if not results:
        results.append(
            InlineQueryResultArticle(
                id="mp_hint",
                title="MediaPulse — جستجو یا ارسال لینک",
                description="نام فایل کش‌شده یا یک لینک پشتیبانی‌شده را بنویسید.",
                input_message_content=InputTextMessageContent(
                    message_text="برای دانلود سریع لینک خود را برای ربات ارسال کنید.",
                ),
            )
        )

    await inline_query.answer(results[:15], cache_time=30, is_personal=False)

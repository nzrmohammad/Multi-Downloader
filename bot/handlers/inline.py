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
from bot.locales.texts import t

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
    raw_lc = ((inline_query.from_user.language_code if inline_query.from_user else None) or "fa").lower()
    lang = "en" if raw_lc.startswith("en") else "fa"
    results: list = []

    if q.lower().startswith("stock "):
        stock_q = q[6:].strip()
        if stock_q:
            from bot.services.stock_search_service import search_free_stock

            async with session_factory() as session:
                stock_res = await search_free_stock(session, stock_q, limit=6)
            for idx, hit in enumerate((stock_res.get("results") or [])[:10]):
                results.append(
                    InlineQueryResultArticle(
                        id=_result_id("stk", f"{idx}:{hit['page_url']}"),
                        title=f"[{hit['source'].upper()}] {hit['title'][:64]}",
                        description=f"{hit['kind']} • {hit.get('author') or ''}",
                        thumbnail_url=hit.get("preview_url") or None,
                        input_message_content=InputTextMessageContent(
                            message_text=(
                                f"🖼 <b>{escape(hit['title'][:80])}</b>\n"
                                f"{escape(hit['source'].upper())} • {escape(hit.get('author') or '')}\n"
                                f"{escape(hit['page_url'])}"
                            ),
                            parse_mode="HTML",
                        ),
                    )
                )
            if not results and not stock_res.get("ok"):
                unconf_msg = t(lang, "inline_stock_unconfigured_msg")
                results.append(
                    InlineQueryResultArticle(
                        id="stk_unconfigured",
                        title=t(lang, "inline_stock_unconfigured_title"),
                        description=str(stock_res.get("error") or unconf_msg),
                        input_message_content=InputTextMessageContent(message_text=unconf_msg),
                    )
                )
            await inline_query.answer(results[:20], cache_time=30, is_personal=False)
            return

    if q.startswith(("http://", "https://")):
        prov = get_registry().match_url(q)
        if prov is not None and prov.platform_id not in ("adult", "adult_18"):
            results.append(
                InlineQueryResultArticle(
                    id=_result_id("lnk", q),
                    title=t(lang, "inline_link_title", provider=prov.display_name),
                    description=q[:120],
                    input_message_content=InputTextMessageContent(
                        message_text=t(lang, "inline_link_msg", provider=escape(prov.display_name), url=escape(q)),
                        parse_mode="HTML",
                    ),
                )
            )

    async with session_factory() as session:
        stmt = (
            select(MediaCache)
            .where(MediaCache.platform.notin_(("adult", "adult_18")))
            .order_by(MediaCache.id.desc())
            .limit(10)
        )
        if q and not q.startswith(("http://", "https://")):
            stmt = (
                select(MediaCache)
                .where(
                    MediaCache.platform.notin_(("adult", "adult_18")),
                    MediaCache.title.ilike(f"%{q[:64]}%"),
                )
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
        from bot.config import get_settings

        app_name = get_settings().APP_NAME
        results.append(
            InlineQueryResultArticle(
                id="mp_hint",
                title=t(lang, "inline_hint_title", app_name=app_name),
                description=t(lang, "inline_hint_desc"),
                input_message_content=InputTextMessageContent(
                    message_text=t(lang, "inline_hint_msg"),
                ),
            )
        )

    await inline_query.answer(results[:15], cache_time=30, is_personal=False)

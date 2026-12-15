"""In-flight download deduplication coordinator (single-worker asyncio Future + cross-worker DB wait)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from bot.db.repositories.download_repo import DownloadRepository

_CUSTOM_OPT_KEYS = (
    "trim_start",
    "trim_end",
    "watermark_text",
    "overlay_logo_path",
    "intro_clip_path",
    "outro_clip_path",
    "burn_subtitles",
    "compress_mb",
    "audio_fx",
    "batch_urls",
)


@dataclass
class DedupResult:
    telegram_file_id: str
    media_type: str
    file_size_bytes: int | None
    title: str | None


_INFLIGHT_FUTURES: dict[str, asyncio.Future[DedupResult | None]] = {}


def is_dedup_eligible(platform: str, opts: dict[str, Any] | None) -> bool:
    """Return True if this job is safe to share with concurrent identical requests."""
    if platform == "adult_18":
        return False
    data = opts or {}
    return not any(bool(data.get(k)) for k in _CUSTOM_OPT_KEYS)


def build_dedup_key(platform: str, source_url: str, quality: str, target_format: str) -> str:
    return f"{platform}|{source_url.strip()}|{quality}|{target_format}"


def register_inflight_leader(key: str) -> bool:
    """Register current task as the in-flight leader if none exists for this key."""
    existing = _INFLIGHT_FUTURES.get(key)
    if existing is not None and not existing.done():
        return False
    loop = asyncio.get_running_loop()
    _INFLIGHT_FUTURES[key] = loop.create_future()
    return True


def resolve_inflight_leader(key: str, result: DedupResult | None) -> None:
    """Notify all same-process waiting jobs that the leader completed (or failed with None)."""
    fut = _INFLIGHT_FUTURES.pop(key, None)
    if fut is not None and not fut.done():
        fut.set_result(result)


async def wait_for_inflight_leader(
    session_factory: async_sessionmaker[AsyncSession],
    leader_uid: str,
    key: str,
    *,
    timeout_sec: float = 90.0,
) -> DedupResult | None:
    """Wait for a concurrent in-flight download leader (in-memory first, DB fallback)."""
    fut = _INFLIGHT_FUTURES.get(key)
    if fut is not None:
        try:
            res = await asyncio.wait_for(asyncio.shield(fut), timeout=timeout_sec)
            if res is not None:
                return res
        except TimeoutError:
            return None
        except Exception:
            return None

    # Cross-worker DB polling fallback
    deadline = asyncio.get_running_loop().time() + timeout_sec
    while asyncio.get_running_loop().time() < deadline:
        async with session_factory() as session:
            leader = await DownloadRepository(session).get_by_uid(leader_uid)
            if leader is None or leader.status in ("failed", "cancelled"):
                return None
            if leader.status == "done" and leader.telegram_file_id:
                return DedupResult(
                    telegram_file_id=leader.telegram_file_id,
                    media_type=leader.media_type or "document",
                    file_size_bytes=leader.file_size_bytes,
                    title=leader.title,
                )
        await asyncio.sleep(0.75)
    return None

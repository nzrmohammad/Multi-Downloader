"""ARQ background worker for offloading heavy media downloads and FFmpeg jobs."""
from __future__ import annotations

import asyncio
import shutil
import time

from arq import cron
from arq.connections import RedisSettings
from redis.asyncio import from_url as redis_from_url

from bot.config import get_settings
from bot.db.base import create_engine_and_session
from bot.services.cache import FastCache
from bot.services.download_orchestrator import build_bot_instance, execute_download_job


async def startup(ctx: dict) -> None:
    settings = get_settings()
    engine, session_factory = create_engine_and_session(settings.DATABASE_URL)
    redis_client = redis_from_url(settings.REDIS_URL, decode_responses=True) if settings.REDIS_URL else None
    ctx["engine"] = engine
    ctx["session_factory"] = session_factory
    ctx["bot"] = build_bot_instance()
    ctx["cache"] = FastCache(redis_client)


async def shutdown(ctx: dict) -> None:
    if "bot" in ctx:
        await ctx["bot"].session.close()
    cache = ctx.get("cache")
    if cache is not None and getattr(cache, "redis", None) is not None:
        await cache.redis.aclose()
    if "engine" in ctx:
        await ctx["engine"].dispose()


async def process_download_job(
    ctx: dict,
    job_uid: str,
    status_chat_id: int | None = None,
    status_message_id: int | None = None,
    strip_caption: bool = False,
) -> None:
    await execute_download_job(
        job_uid=job_uid,
        session_factory=ctx["session_factory"],
        bot=ctx["bot"],
        cache=ctx["cache"],
        status_chat_id=status_chat_id,
        status_message_id=status_message_id,
        strip_caption=strip_caption,
    )


async def cleanup_stale_temp_dirs(ctx: dict) -> None:
    temp_dir = get_settings().temp_dir_path
    cutoff = time.time() - 3600  # delete temp dirs older than 1 hour

    def _prune() -> None:
        if not temp_dir.exists():
            return
        for entry in temp_dir.iterdir():
            if entry.is_dir() and entry.stat().st_mtime < cutoff:
                shutil.rmtree(entry, ignore_errors=True)

    await asyncio.to_thread(_prune)


class WorkerSettings:
    functions = [process_download_job]
    cron_jobs = [
        cron(cleanup_stale_temp_dirs, minute={0, 30}),
    ]
    on_startup = startup
    on_shutdown = shutdown
    max_jobs = get_settings().MAX_CONCURRENT_JOBS
    job_timeout = 900
    redis_settings = RedisSettings.from_dsn(get_settings().REDIS_URL or "redis://localhost:6379/0")

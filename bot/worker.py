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
    from bot.services.app_settings_service import refresh_cached_store_settings_from_redis

    await refresh_cached_store_settings_from_redis(redis_client)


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
    from bot.services.app_settings_service import refresh_cached_store_settings_from_redis

    cache = ctx.get("cache")
    await refresh_cached_store_settings_from_redis(getattr(cache, "redis", None))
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


async def dispatch_deferred_happy_hour_jobs(ctx: dict) -> None:
    """Release downloads deferred until Happy Hour once the window opens or defer_until arrives."""
    from datetime import UTC, datetime

    from sqlalchemy import select

    from bot.db.models import DownloadJob
    from bot.services.quota_service import get_happy_hour_config, is_happy_hour_active

    sf = ctx["session_factory"]
    now = datetime.now(UTC)
    due_uids: list[str] = []
    async with sf() as session:
        hh_cfg = await get_happy_hour_config(session)
        hh_open = is_happy_hour_active(hh_cfg, now=now)
        rows = (
            await session.execute(
                select(DownloadJob)
                .where(DownloadJob.status == "deferred")
                .order_by(DownloadJob.created_at.asc())
                .limit(20)
            )
        ).scalars().all()
        for job in rows:
            opts = job.options_json or {}
            defer_until_raw = opts.get("defer_until")
            if opts.get("off_peak"):
                due = False
            else:
                due = hh_open
            if not due and isinstance(defer_until_raw, str):
                try:
                    parsed_dt = datetime.fromisoformat(defer_until_raw)
                    if parsed_dt.tzinfo is None:
                        parsed_dt = parsed_dt.replace(tzinfo=UTC)
                    due = parsed_dt <= now
                except (ValueError, TypeError):
                    due = False
            if due:
                due_uids.append(job.job_uid)

    import logging as _logging

    for uid in due_uids:
        try:
            async with sf() as session:
                job = (
                    await session.execute(
                        select(DownloadJob).where(DownloadJob.job_uid == uid, DownloadJob.status == "deferred")
                    )
                ).scalar_one_or_none()
                if job is None:
                    continue
                job.status = "queued"
                await session.commit()
            await execute_download_job(
                job_uid=uid,
                session_factory=sf,
                bot=ctx["bot"],
                cache=ctx["cache"],
            )
        except Exception as exc:
            _logging.getLogger(__name__).warning("Deferred job %s failed: %s", uid, exc)


async def send_weekly_digests(ctx: dict) -> None:
    """Send Weekly Wrapped HTML digest to recently active users."""
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import distinct, select

    from bot.db.models import DownloadJob, User
    from bot.services.quota_service import is_in_quiet_hours
    from bot.services.reports_service import build_weekly_user_digest_html

    sf = ctx["session_factory"]
    bot = ctx["bot"]
    since = datetime.now(UTC) - timedelta(days=7)
    digests_to_send: list[tuple[int, str]] = []
    async with sf() as session:
        user_ids = (
            await session.execute(
                select(distinct(DownloadJob.user_telegram_id))
                .where(DownloadJob.status == "done", DownloadJob.created_at >= since)
                .limit(500)
            )
        ).scalars().all()
        for uid in user_ids:
            try:
                user = (
                    await session.execute(select(User).where(User.telegram_id == int(uid)))
                ).scalar_one_or_none()
                if user is not None and is_in_quiet_hours(user.presets_json):
                    continue
                digest_html = await build_weekly_user_digest_html(
                    session,
                    int(uid),
                    lang=(user.language or "fa") if user is not None else "fa",
                )
                digests_to_send.append((int(uid), digest_html))
            except Exception:
                continue

    for uid, digest_html in digests_to_send:
        try:
            await bot.send_message(uid, digest_html, parse_mode="HTML")
        except Exception:
            continue


async def run_pool_expiry_alerts(ctx: dict) -> None:
    """Proactively check Instagram cookies and proxy nodes for impending failures."""
    from bot.services.provider_health import check_pool_expiry_alerts

    async with ctx["session_factory"]() as session:
        await check_pool_expiry_alerts(session, bot=ctx["bot"])


async def run_wallet_auto_renew(ctx: dict) -> None:
    """Auto-renew subscriptions expiring within 24h for opted-in users."""
    from bot.services.retention_service import run_wallet_auto_renew_once

    async with ctx["session_factory"]() as session:
        count = await run_wallet_auto_renew_once(session, bot=ctx["bot"])
        if count > 0:
            await session.commit()


class WorkerSettings:
    functions = [process_download_job]
    cron_jobs = [
        cron(cleanup_stale_temp_dirs, minute={0, 30}),
        cron(dispatch_deferred_happy_hour_jobs, minute={0, 15, 30, 45}),
        cron(run_pool_expiry_alerts, hour={0, 6, 12, 18}, minute=5),
        cron(run_wallet_auto_renew, hour={3, 15}, minute=10),
        cron(send_weekly_digests, weekday=4, hour=18, minute=0),
    ]
    on_startup = startup
    on_shutdown = shutdown
    max_jobs = get_settings().MAX_CONCURRENT_JOBS
    job_timeout = 900
    redis_settings = RedisSettings.from_dsn(get_settings().REDIS_URL or "redis://localhost:6379/0")

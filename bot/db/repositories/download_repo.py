"""Download jobs, daily quota counting, and Telegram file_id cache repository."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import DownloadJob, MediaCache, utcnow

_ACTIVE_STATUSES = ("queued", "downloading", "extracting", "converting", "uploading")


class DownloadRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create_job(
        self,
        job_uid: str,
        user_telegram_id: int,
        platform: str,
        source_url: str,
        quality: str = "best",
        target_format: str = "original",
        media_id: str | None = None,
        title: str | None = None,
        thumbnail_url: str | None = None,
        options_json: dict | None = None,
    ) -> DownloadJob:
        job = DownloadJob(
            job_uid=job_uid,
            user_telegram_id=user_telegram_id,
            platform=platform,
            source_url=source_url,
            quality=quality,
            target_format=target_format,
            media_id=media_id,
            title=title,
            thumbnail_url=thumbnail_url,
            options_json=options_json or {},
            status="queued",
            progress=0,
        )
        self.session.add(job)
        await self.session.flush()
        return job

    async def get_by_uid(self, job_uid: str) -> DownloadJob | None:
        res = await self.session.execute(select(DownloadJob).where(DownloadJob.job_uid == job_uid))
        return res.scalar_one_or_none()

    async def list_user_jobs(
        self,
        telegram_id: int,
        limit: int = 30,
        platform: str | None = None,
    ) -> list[DownloadJob]:
        stmt = (
            select(DownloadJob)
            .where(DownloadJob.user_telegram_id == telegram_id)
            .order_by(DownloadJob.created_at.desc())
            .limit(limit)
        )
        if platform:
            stmt = stmt.where(DownloadJob.platform == platform)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def search_user_jobs(
        self,
        telegram_id: int,
        query: str,
        *,
        platform: str | None = None,
        limit: int = 40,
    ) -> list[DownloadJob]:
        """Full-text-style multi-token search over title, URL, platform, and options_json (tags/transcript/caption)."""
        from sqlalchemy import Text, cast, or_

        tokens = [tok.strip() for tok in (query or "").split() if tok.strip()][:6]
        stmt = (
            select(DownloadJob)
            .where(DownloadJob.user_telegram_id == telegram_id)
            .order_by(DownloadJob.created_at.desc())
            .limit(max(1, min(100, int(limit))))
        )
        if platform:
            stmt = stmt.where(DownloadJob.platform == platform)
        if tokens:
            opts_text = cast(DownloadJob.options_json, Text)
            for tok in tokens:
                escaped = tok.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
                pattern = f"%{escaped}%"
                stmt = stmt.where(
                    or_(
                        DownloadJob.title.ilike(pattern, escape="\\"),
                        DownloadJob.source_url.ilike(pattern, escape="\\"),
                        DownloadJob.platform.ilike(pattern, escape="\\"),
                        DownloadJob.media_type.ilike(pattern, escape="\\"),
                        opts_text.ilike(pattern, escape="\\"),
                    )
                )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def count_today_usage(self, telegram_id: int, tz_name: str = "Asia/Tehran") -> int:
        tz = ZoneInfo(tz_name)
        local_now = datetime.now(tz)
        local_start = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
        utc_start = local_start.astimezone(timezone.utc)
        res = await self.session.execute(
            select(func.count(DownloadJob.id)).where(
                DownloadJob.user_telegram_id == telegram_id,
                DownloadJob.created_at >= utc_start,
                DownloadJob.status.notin_(("failed", "cancelled")),
            )
        )
        return int(res.scalar_one() or 0)

    async def get_cached_media(
        self,
        platform: str,
        media_key: str,
        quality: str,
        target_format: str,
        *,
        increment_hits: bool = True,
    ) -> MediaCache | None:
        res = await self.session.execute(
            select(MediaCache).where(
                MediaCache.platform == platform,
                MediaCache.media_key == media_key,
                MediaCache.quality == quality,
                MediaCache.target_format == target_format,
            )
        )
        row = res.scalar_one_or_none()
        if row is not None and increment_hits:
            row.hits += 1
            await self.session.flush()
        return row

    async def upsert_cached_media(
        self,
        platform: str,
        media_key: str,
        quality: str,
        target_format: str,
        media_type: str,
        telegram_file_id: str,
        file_size_bytes: int = 0,
        title: str | None = None,
    ) -> MediaCache:
        existing = await self.get_cached_media(
            platform, media_key, quality, target_format, increment_hits=False
        )
        if existing is not None:
            existing.telegram_file_id = telegram_file_id
            existing.file_size_bytes = file_size_bytes
            existing.media_type = media_type
            if title:
                existing.title = title
            await self.session.flush()
            return existing
        row = MediaCache(
            platform=platform,
            media_key=media_key,
            quality=quality,
            target_format=target_format,
            media_type=media_type,
            telegram_file_id=telegram_file_id,
            file_size_bytes=file_size_bytes,
            title=title,
        )
        self.session.add(row)
        await self.session.flush()
        return row

    async def platform_stats(self) -> list[dict]:
        res = await self.session.execute(
            select(
                DownloadJob.platform,
                func.count(DownloadJob.id).label("total"),
            ).group_by(DownloadJob.platform)
        )
        return [{"platform": r[0], "total": int(r[1])} for r in res.all()]

    async def mark_status(
        self,
        job: DownloadJob,
        status: str,
        progress: int | None = None,
        error_message: str | None = None,
        telegram_file_id: str | None = None,
        media_type: str | None = None,
        file_size_bytes: int | None = None,
    ) -> None:
        job.status = status
        if progress is not None:
            job.progress = progress
        if error_message is not None:
            job.error_message = error_message[:500]
        if telegram_file_id is not None:
            job.telegram_file_id = telegram_file_id
        if media_type is not None:
            job.media_type = media_type
        if file_size_bytes is not None:
            job.file_size_bytes = file_size_bytes
        if status in ("done", "failed", "cancelled"):
            job.completed_at = utcnow()
        await self.session.flush()

    async def count_active_jobs(self) -> int:
        res = await self.session.execute(
            select(func.count(DownloadJob.id)).where(DownloadJob.status.in_(_ACTIVE_STATUSES))
        )
        return int(res.scalar_one() or 0)

    async def count_user_active_jobs(self, user_telegram_id: int) -> int:
        res = await self.session.execute(
            select(func.count(DownloadJob.id)).where(
                DownloadJob.user_telegram_id == user_telegram_id,
                DownloadJob.status.in_(_ACTIVE_STATUSES),
            )
        )
        return int(res.scalar_one() or 0)

    async def find_inflight_duplicate(
        self,
        platform: str,
        source_url: str,
        quality: str,
        target_format: str,
        exclude_uid: str,
    ) -> DownloadJob | None:
        """Find an older active job with identical target parameters for in-flight deduplication."""
        if platform == "adult_18":
            return None
        since = utcnow() - timedelta(minutes=30)
        res = await self.session.execute(
            select(DownloadJob)
            .where(
                DownloadJob.platform == platform,
                DownloadJob.source_url == source_url,
                DownloadJob.quality == quality,
                DownloadJob.target_format == target_format,
                DownloadJob.job_uid != exclude_uid,
                DownloadJob.status.in_(_ACTIVE_STATUSES),
                DownloadJob.created_at >= since,
            )
            .order_by(DownloadJob.created_at.asc())
            .limit(10)
        )
        for cand in res.scalars().all():
            opts = cand.options_json or {}
            if not any(
                bool(opts.get(k))
                for k in (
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
            ):
                return cand
        return None

    async def get_queue_positions(self) -> dict[str, int]:
        res = await self.session.execute(
            select(DownloadJob.job_uid)
            .where(DownloadJob.status.in_(_ACTIVE_STATUSES))
            .order_by(DownloadJob.created_at.asc())
        )
        return {uid: idx for idx, (uid,) in enumerate(res.all(), 1)}

    async def cancel_job(self, job_uid: str, user_telegram_id: int) -> bool:
        job = await self.get_by_uid(job_uid)
        if job is None or job.user_telegram_id != user_telegram_id:
            return False
        if job.status in ("done", "failed", "cancelled"):
            return False
        await self.mark_status(job, "cancelled", error_message="لغو شده توسط کاربر")
        return True

    async def get_trending_media(self, days: int = 7, limit: int = 8) -> list[dict]:
        """Return anonymous top downloaded titles/URLs across all users in recent days."""
        since = utcnow() - timedelta(days=days)
        res = await self.session.execute(
            select(
                DownloadJob.platform,
                DownloadJob.source_url,
                DownloadJob.title,
                DownloadJob.thumbnail_url,
                func.count(DownloadJob.id).label("cnt"),
            )
            .where(
                DownloadJob.status == "done",
                DownloadJob.created_at >= since,
                DownloadJob.title.is_not(None),
            )
            .group_by(DownloadJob.platform, DownloadJob.source_url, DownloadJob.title, DownloadJob.thumbnail_url)
            .order_by(func.count(DownloadJob.id).desc())
            .limit(limit)
        )
        return [
            {
                "platform": plat,
                "source_url": url,
                "title": title,
                "thumbnail_url": thumb,
                "count": int(cnt),
            }
            for plat, url, title, thumb, cnt in res.all()
        ]

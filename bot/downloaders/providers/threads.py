"""Threads (Meta) video & photo post downloader plugin."""
from __future__ import annotations

import re

from bot.downloaders.base import (
    BaseDownloader,
    DownloadContext,
    DownloadRequest,
    DownloadResult,
    MediaMetadata,
    ProgressCallback,
    ProviderCapabilities,
    QualityOption,
)
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.providers.direct_file import build_safe_http_client, stream_url_to_file
from bot.downloaders.ytdlp_helper import (
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    fetch_og_metadata,
    run_ytdlp_pipeline,
)
from bot.services.app_settings_service import get_cached_store_settings

_THREADS_ID_RE = re.compile(r"/post/([A-Za-z0-9_-]+)", re.IGNORECASE)


class ThreadsDownloader(BaseDownloader):
    platform_id = "threads"
    display_name = "Threads"
    accent_color = "#8B5CF6"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?threads\.(?:net|com)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "voice", "video_note", "webm_sticker", "gif"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _THREADS_ID_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = "Threads Post"
        thumb = None
        author = ""
        duration = None
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
            author = str(info.get("uploader") or "")
            duration = int(info.get("duration") or 0) or None
            sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        except Exception:
            try:
                og_title, og_thumb, _ = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
                if og_title:
                    title = og_title[:140]
                if og_thumb:
                    thumb = og_thumb
            except Exception:
                pass
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            author=author,
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(id="best", label="بهترین کیفیت", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=bool(exact_flags.get("best"))),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=bool(exact_flags.get("audio"))),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec="bestaudio/best" if audio_only else "bestvideo+bestaudio/best[ext=mp4]/best",
                default_title="Threads Video",
            )
        except Exception:
            og_title, og_thumb, og_video = await fetch_og_metadata(req.url, proxy_url=ctx.proxy_url)
            media_url = og_video if (not audio_only and og_video) else (og_thumb if not audio_only else og_video)
            if not media_url:
                raise
            is_vid = bool(og_video and media_url == og_video)
            raw_path = ctx.work_dir / f"threads_fallback.{'mp4' if is_vid else 'jpg'}"
            cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
            async with build_safe_http_client(timeout=30.0, proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(
                    client,
                    media_url,
                    raw_path,
                    max_bytes=max(1, cap_mb) * 1024 * 1024,
                    reject_html=True,
                )
            title = (og_title or "Threads Media")[:120]
            final_path, media_type = await convert_media(
                raw_path,
                req.target_format,
                ctx.work_dir,
                title=title,
                trim_start=req.trim_start,
                trim_end=req.trim_end,
                compress_mb=req.compress_mb,
                watermark_text=req.watermark_text,
                privacy_clean=req.privacy_clean,
            )
            await progress(95, "uploading")
            return DownloadResult(file_path=final_path, media_type=media_type, title=title)

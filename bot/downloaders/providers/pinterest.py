"""Pinterest image & video pin downloader plugin."""
from __future__ import annotations

import re

import httpx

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

_PIN_ID_RE = re.compile(r"/pin/(\d+)", re.IGNORECASE)


class PinterestDownloader(BaseDownloader):
    platform_id = "pinterest"
    display_name = "Pinterest"
    accent_color = "#E60023"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?(?:[a-z]{2}\.)?pinterest\.(?:com|de|fr|co\.uk)/pin/", re.IGNORECASE),
        re.compile(r"(?:https?://)?pin\.it/[A-Za-z0-9]+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _PIN_ID_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = "Pinterest Pin"
        thumb = None
        duration = None
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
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
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(id="best", label="کیفیت اصلی (ویدیو / تصویر HD)", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=bool(exact_flags.get("best"))),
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
                format_spec="bestaudio/best" if audio_only else "bestvideo+bestaudio/best",
                default_title="Pinterest Video",
            )
        except Exception as exc:
            if audio_only:
                raise RuntimeError("استخراج صدا از این پین امکان‌پذیر نبود (احتمالاً پین تصویری است).") from exc

            og_title: str | None = None
            og_thumb: str | None = None
            og_video: str | None = None
            try:
                og_title, og_thumb, og_video = await fetch_og_metadata(req.url, proxy_url=ctx.proxy_url)
            except Exception:
                pass
            meta = req.metadata or await self.extract(req.url, ctx)
            media_url = og_video or og_thumb or meta.thumbnail_url
            if not media_url:
                raise RuntimeError("رسانه‌ای در این پین یافت نشد.") from exc

            is_vid = bool(og_video and media_url == og_video)
            raw_path = ctx.work_dir / f"{meta.media_id}.{'mp4' if is_vid else 'jpg'}"
            cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
            max_bytes = max(1, cap_mb) * 1024 * 1024
            async with build_safe_http_client(timeout=httpx.Timeout(30.0, connect=10.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, media_url, raw_path, max_bytes=max_bytes, reject_html=True)

            final_title = (og_title or meta.title)[:120]
            if is_vid or req.target_format not in ("original", ""):
                final_path, media_type = await convert_media(
                    raw_path,
                    req.target_format,
                    ctx.work_dir,
                    title=final_title,
                    trim_start=req.trim_start,
                    trim_end=req.trim_end,
                    compress_mb=req.compress_mb,
                    watermark_text=req.watermark_text,
                    privacy_clean=req.privacy_clean,
                )
                await progress(95, "uploading")
                return DownloadResult(file_path=final_path, media_type=media_type, title=final_title)

            await progress(95, "uploading")
            return DownloadResult(file_path=raw_path, media_type="photo", title=final_title)

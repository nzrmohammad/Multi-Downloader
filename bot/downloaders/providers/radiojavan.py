"""RadioJavan MP3, podcast & music video downloader plugin."""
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
from bot.downloaders.ytdlp_helper import fetch_og_metadata, run_ytdlp_pipeline

_RJ_RE = re.compile(
    r"(?:https?://)?(?:www\.)?(?:radiojavan\.com|rj\.app)/(?:mp3s/mp3|podcasts/podcast|videos/video|song|m|v)/([A-Za-z0-9\-_]+)",
    re.IGNORECASE,
)


class RadioJavanDownloader(BaseDownloader):
    platform_id = "radiojavan"
    display_name = "RadioJavan"
    accent_color = "#D946EF"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?(?:radiojavan\.com|rj\.app)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("mp3", "m4a", "flac", "voice", "mp4", "thumbnail"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        from bot.downloaders.ytdlp_helper import estimate_audio_format_sizes, extract_ytdlp_info

        m = _RJ_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = media_id.replace("-", " ").title()
        thumb = None
        duration: int | None = None
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            if info.get("title"):
                title = str(info["title"])[:120]
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
        except Exception:
            try:
                og_title, og_thumb, _ = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
                if og_title:
                    title = og_title.split("|")[0].strip()[:120] or title
                if og_thumb:
                    thumb = og_thumb
            except Exception:
                pass

        audio_sizes = estimate_audio_format_sizes(duration)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3", filesize_mb=audio_sizes["mp3"]),
                QualityOption(id="m4a", label="M4A AAC", ext="m4a", filesize_mb=audio_sizes["m4a"]),
                QualityOption(id="best", label="ویدیو (در صورت موزیک‌ویدیو)", ext="mp4"),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        meta = req.metadata or await self.extract(req.url, ctx)
        if req.target_format == "original":
            req.target_format = "mp3" if req.quality in ("mp3", "audio") else "mp4" if "/video" in req.url else "mp3"
        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec="bestaudio/best" if req.target_format in ("mp3", "m4a", "flac", "voice") else "best",
                default_title=meta.title,
                title_override=meta.title,
                thumb_override=meta.thumbnail_url,
            )
        except Exception:
            is_audio = req.target_format in ("mp3", "m4a", "flac", "voice")
            return await run_ytdlp_pipeline(
                f"ytsearch1:{meta.title} audio" if is_audio else f"ytsearch1:{meta.title}",
                req,
                ctx,
                progress,
                format_spec="bestaudio/best" if is_audio else "best",
                default_title=meta.title,
                title_override=meta.title,
                thumb_override=meta.thumbnail_url,
            )

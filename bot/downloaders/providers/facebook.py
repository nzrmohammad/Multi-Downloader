"""Facebook Reels & Watch video downloader plugin."""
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
from bot.downloaders.ytdlp_helper import (
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    fetch_og_metadata,
    run_ytdlp_pipeline,
)


class FacebookDownloader(BaseDownloader):
    platform_id = "facebook"
    display_name = "Facebook"
    accent_color = "#1877F2"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.watch)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        title = "Facebook Video"
        thumb = None
        author = ""
        duration = None
        media_id = str(abs(hash(url)))
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            media_id = str(info.get("id") or media_id)
            title = str(info.get("title") or title)[:140]
            author = str(info.get("uploader") or "")
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
            sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        except Exception:
            try:
                og_title, og_thumb, _ = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
                if og_title:
                    title = og_title[:140]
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
                QualityOption(id="best", label="بهترین کیفیت HD", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=bool(exact_flags.get("best"))),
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
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best" if audio_only else "bestvideo+bestaudio/best[ext=mp4]/best",
            default_title="Facebook Video",
        )

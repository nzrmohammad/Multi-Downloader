"""SoundCloud downloader plugin."""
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
    run_ytdlp_pipeline,
)


class SoundCloudDownloader(BaseDownloader):
    platform_id = "soundcloud"
    display_name = "SoundCloud"
    accent_color = "#FF5500"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|m\.|on\.)?soundcloud\.com/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("mp3", "m4a", "flac", "voice"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        media_id = str(info.get("id") or abs(hash(url)))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "SoundCloud Track")[:140],
            source_url=url,
            author=str(info.get("uploader") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
                QualityOption(id="m4a", label="M4A AAC", ext="m4a", filesize_mb=sizes.get("m4a"), is_exact_size=exact_flags["m4a"]),
                QualityOption(id="flac", label="FLAC", ext="flac", filesize_mb=sizes.get("flac"), is_exact_size=exact_flags["flac"]),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if req.target_format == "original":
            req.target_format = req.quality if req.quality in ("mp3", "m4a", "flac", "voice") else "mp3"
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best",
            default_title="SoundCloud Track",
        )

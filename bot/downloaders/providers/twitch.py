"""Twitch Clips & VOD video downloader plugin."""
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


class TwitchDownloader(BaseDownloader):
    platform_id = "twitch"
    display_name = "Twitch"
    accent_color = "#9146FF"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|clips\.)?twitch\.tv/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "webm_sticker", "gif", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=str(info.get("id") or abs(hash(url))),
            title=str(info.get("title") or "Twitch Clip")[:140],
            source_url=url,
            author=str(info.get("uploader") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="1080p", label="1080p60 Source", ext="mp4", filesize_mb=sizes.get("1080p"), is_exact_size=exact_flags["1080p"]),
                QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=exact_flags["720p"]),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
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
        fmt = "bestaudio/best" if audio_only else ("best[height<=720]/best" if req.quality == "720p" else "bestvideo+bestaudio/best")
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=fmt,
            default_title="Twitch Clip",
        )

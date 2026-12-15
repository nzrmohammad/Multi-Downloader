"""Twitter / X downloader plugin."""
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
from bot.downloaders.ytdlp_helper import extract_ytdlp_info, run_ytdlp_pipeline

_X_ID_RE = re.compile(r"/status/(\d+)", re.IGNORECASE)


class TwitterDownloader(BaseDownloader):
    platform_id = "twitter"
    display_name = "Twitter / X"
    accent_color = "#1DA1F2"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|mobile\.)?(?:twitter\.com|x\.com)/[^/]+/status/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?t\.co/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, cookies_file=ctx.cookies_file, proxy_url=ctx.proxy_url)
        m = _X_ID_RE.search(url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "X / Twitter Video")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("uploader_id") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="best", label="بهترین کیفیت (1080p)", ext="mp4"),
                QualityOption(id="720p", label="720p HD", ext="mp4"),
                QualityOption(id="480p", label="480p سبک", ext="mp4"),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3"),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if req.quality == "720p":
            fmt = "best[height<=720]/best"
        elif req.quality == "480p":
            fmt = "best[height<=480]/best"
        elif req.quality == "audio" or req.target_format in ("mp3", "m4a", "flac", "voice"):
            fmt = "bestaudio/best"
            if req.target_format == "original":
                req.target_format = "mp3"
        else:
            fmt = "bestvideo+bestaudio/best"

        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=fmt,
            default_title="X Media",
            use_cookies=True,
        )

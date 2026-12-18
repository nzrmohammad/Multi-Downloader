"""TikTok downloader plugin (watermark-free video + audio extraction)."""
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

_TT_ID_RE = re.compile(r"/video/(\d+)", re.IGNORECASE)


class TikTokDownloader(BaseDownloader):
    platform_id = "tiktok"
    display_name = "TikTok"
    accent_color = "#FE2C55"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|vm\.|vt\.)?tiktok\.com/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        m = _TT_ID_RE.search(url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "TikTok Video")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("creator") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="best", label="بدون واترمارک (HD)", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=exact_flags["best"]),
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
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best" if audio_only else "bestvideo+bestaudio/best[ext=mp4]/best",
            default_title="TikTok Video",
        )

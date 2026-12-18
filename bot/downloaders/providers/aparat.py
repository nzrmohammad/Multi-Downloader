"""Aparat video downloader plugin."""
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

_APARAT_ID_RE = re.compile(r"aparat\.com/v/([A-Za-z0-9]+)", re.IGNORECASE)


class AparatDownloader(BaseDownloader):
    platform_id = "aparat"
    display_name = "Aparat"
    accent_color = "#ED145B"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?aparat\.com/v/[A-Za-z0-9]+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note", "webm_sticker", "gif", "thumbnail"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        m = _APARAT_ID_RE.search(url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "Aparat Video")[:140],
            source_url=url,
            author=str(info.get("uploader") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="1080p", label="1080p Full HD", ext="mp4", filesize_mb=sizes.get("1080p"), is_exact_size=exact_flags["1080p"]),
                QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=exact_flags["720p"]),
                QualityOption(id="480p", label="480p", ext="mp4", filesize_mb=sizes.get("480p"), is_exact_size=exact_flags["480p"]),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        q_map = {
            "1080p": "best[height<=1080]/best",
            "720p": "best[height<=720]/best",
            "480p": "best[height<=480]/best",
        }
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best" if audio_only else q_map.get(req.quality, "best"),
            default_title="Aparat Video",
        )

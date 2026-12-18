"""YouTube & YouTube Shorts downloader plugin (up to 4K + audio + trim/compress)."""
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

_YT_ID_RE = re.compile(r"(?:v=|shorts/|youtu\.be/)([A-Za-z0-9_-]{11})", re.IGNORECASE)


class YouTubeDownloader(BaseDownloader):
    platform_id = "youtube"
    display_name = "YouTube"
    accent_color = "#FF0000"
    supported_patterns = (
        re.compile(
            r"(?:https?://)?(?:www\.|m\.)?(?<!music\.)youtube\.com/(?:watch\?v=|shorts/|live/|playlist\?list=)",
            re.IGNORECASE,
        ),
        re.compile(r"(?:https?://)?youtu\.be/[A-Za-z0-9_-]{6,}", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "flac", "voice", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        m = _YT_ID_RE.search(url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "YouTube Video")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("channel") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="4k", label="4K Ultra HD", ext="mp4", filesize_mb=sizes.get("4k"), is_exact_size=exact_flags["4k"]),
                QualityOption(id="1080p", label="1080p Full HD", ext="mp4", filesize_mb=sizes.get("1080p"), is_exact_size=exact_flags["1080p"]),
                QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=exact_flags["720p"]),
                QualityOption(id="360p", label="360p اقتصادی", ext="mp4", filesize_mb=sizes.get("360p"), is_exact_size=exact_flags["360p"]),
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
            "4k": "bestvideo[height<=2160]+bestaudio/best[height<=2160]/best",
            "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
            "360p": "best[height<=360]/bestvideo[height<=360]+bestaudio/best",
            "best": "bestvideo+bestaudio/best",
        }
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "flac", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        fmt = "bestaudio/best" if audio_only else q_map.get(req.quality, "bestvideo+bestaudio/best")

        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=fmt,
            default_title="YouTube Video",
        )

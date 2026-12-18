"""Educational, Academy & Video Course downloader plugin (Vimeo, TED, Coursera, Udemy previews, Khan Academy, Dailymotion, Bilibili)."""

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


class AcademyEduDownloader(BaseDownloader):
    platform_id = "academy_edu"
    display_name = "Academy & Courses"
    accent_color = "#0ea5e9"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?(?:vimeo\.com|player\.vimeo\.com)/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?ted\.com/talks/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?coursera\.org/(?:learn|lecture)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?udemy\.com/course/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?khanacademy\.org/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?(?:dailymotion\.com|dai\.ly)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?bilibili\.com/video/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        media_id = str(info.get("id") or abs(hash(url)))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "Educational Lecture")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("channel") or "Academy"),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="1080p", label="1080p HD", ext="mp4", filesize_mb=sizes.get("1080p"), is_exact_size=exact_flags["1080p"]),
                QualityOption(id="720p", label="720p Standard", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=exact_flags["720p"]),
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
            "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
            "best": "bestvideo+bestaudio/best",
        }
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        fmt = "bestaudio/best" if audio_only else q_map.get(req.quality, "bestvideo+bestaudio/best")

        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=fmt,
            default_title="Educational Lecture",
        )

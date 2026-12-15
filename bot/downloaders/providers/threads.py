"""Threads (Meta) video & photo post downloader plugin."""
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

_THREADS_ID_RE = re.compile(r"/post/([A-Za-z0-9_-]+)", re.IGNORECASE)


class ThreadsDownloader(BaseDownloader):
    platform_id = "threads"
    display_name = "Threads"
    accent_color = "#8B5CF6"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?threads\.(?:net|com)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "voice", "video_note", "webm_sticker", "gif"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _THREADS_ID_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = "Threads Post"
        thumb = None
        author = ""
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
            author = str(info.get("uploader") or "")
        except Exception:
            pass
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            author=author,
            thumbnail_url=thumb,
            qualities=[
                QualityOption(id="best", label="بهترین کیفیت", ext="mp4"),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3"),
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
            format_spec="bestaudio/best" if audio_only else "bestvideo+bestaudio/best",
            default_title="Threads Video",
        )

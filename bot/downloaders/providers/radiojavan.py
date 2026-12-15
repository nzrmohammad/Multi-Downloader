"""RadioJavan MP3, podcast & music video downloader plugin."""
from __future__ import annotations

import html
import re

import httpx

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
from bot.downloaders.ytdlp_helper import run_ytdlp_pipeline

_RJ_RE = re.compile(
    r"(?:https?://)?(?:www\.)?(?:radiojavan\.com|rj\.app)/(?:mp3s/mp3|podcasts/podcast|videos/video|song|m|v)/([A-Za-z0-9\-_]+)",
    re.IGNORECASE,
)
_OG_TITLE_RE = re.compile(r'<meta\s+property="og:title"\s+content="([^"]+)"', re.IGNORECASE)
_OG_IMG_RE = re.compile(r'<meta\s+property="og:image"\s+content="([^"]+)"', re.IGNORECASE)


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
        m = _RJ_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = media_id.replace("-", " ").title()
        thumb = None
        try:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
                r = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
                tm = _OG_TITLE_RE.search(r.text)
                im = _OG_IMG_RE.search(r.text)
                if tm:
                    title = html.unescape(tm.group(1)).split("|")[0].strip()[:120]
                if im:
                    thumb = html.unescape(im.group(1))
        except Exception:
            pass

        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            qualities=[
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3"),
                QualityOption(id="m4a", label="M4A AAC", ext="m4a"),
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
            return await run_ytdlp_pipeline(
                f"ytsearch1:{meta.title} audio",
                req,
                ctx,
                progress,
                format_spec="bestaudio/best",
                default_title=meta.title,
                title_override=meta.title,
                thumb_override=meta.thumbnail_url,
            )

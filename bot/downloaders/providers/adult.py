"""Age-gated 18+ media downloader plugin (disabled by default via ADULT_ENABLED=false)."""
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


class AdultMediaDownloader(BaseDownloader):
    platform_id = "adult_18"
    display_name = "18+ Media (Age-Gated)"
    accent_color = "#DC2626"
    requires_age_verification = True
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?pornhub(?:premium)?\.com/(?:view_video\.php|embed/)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xvideos\.(?:com|es)/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xnxx\.com/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xhamster\d*\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?spankbang\.com/[^/]+/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?redtube\.com/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?youporn\.com/watch/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?eporner\.com/(?:video-|hd-porn/)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?txxx\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?hqporner\.com/hdporn/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?beeg\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?youjizz\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?tube8\.com/(?:porn-video|embed)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?motherless\.com/[A-Z0-9]+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=True,
        supported_formats=("original", "mp4", "mp3", "gif"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        info = await extract_ytdlp_info(url, cookies_file=ctx.cookies_file, proxy_url=ctx.proxy_url)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=str(info.get("id") or abs(hash(url))),
            title=str(info.get("title") or "18+ Video")[:140],
            source_url=url,
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            requires_auth=True,
            qualities=[
                QualityOption(id="1080p", label="1080p HD", ext="mp4"),
                QualityOption(id="720p", label="720p HD", ext="mp4"),
                QualityOption(id="480p", label="480p", ext="mp4"),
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
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=q_map.get(req.quality, "best[height<=720]/best"),
            default_title="18+ Video",
            use_cookies=bool(ctx.cookies_file),
        )

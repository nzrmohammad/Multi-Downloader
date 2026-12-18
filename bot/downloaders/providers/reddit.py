"""Reddit video, GIF & media post downloader plugin."""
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

_REDDIT_ID_RE = re.compile(r"/comments/([a-z0-9]+)", re.IGNORECASE)


class RedditDownloader(BaseDownloader):
    platform_id = "reddit"
    display_name = "Reddit"
    accent_color = "#FF4500"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|old\.|v\.)?(?:reddit\.com|redd\.it)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "gif", "webm_sticker", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _REDDIT_ID_RE.search(url)
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        except Exception:
            info = await self._extract_reddit_json(url, proxy_url=ctx.proxy_url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "Reddit Post")[:140],
            source_url=url,
            author=str(info.get("uploader") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=[
                QualityOption(id="best", label="بهترین کیفیت", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=exact_flags["best"]),
                QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=exact_flags["720p"]),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
            ],
        )

    @staticmethod
    async def _extract_reddit_json(url: str, *, proxy_url: str | None = None) -> dict:
        from urllib.parse import urlparse, urlunparse

        from bot.downloaders.providers.direct_file import build_safe_http_client

        parsed = urlparse(url)
        clean_path = parsed.path.rstrip("/")
        if not clean_path.endswith(".json"):
            clean_path = f"{clean_path}.json"
        json_url = urlunparse(parsed._replace(path=clean_path, query="raw_json=1"))
        try:
            async with build_safe_http_client(
                timeout=10.0,
                proxy_url=proxy_url,
                headers={"User-Agent": "MediaPulseBot/1.0"},
            ) as client:
                resp = await client.get(json_url)
                if resp.status_code != 200:
                    return {}
                data = resp.json()
                post = data[0]["data"]["children"][0]["data"]
                thumb = post.get("thumbnail")
                return {
                    "id": post.get("id"),
                    "title": post.get("title"),
                    "uploader": post.get("author"),
                    "thumbnail": thumb if isinstance(thumb, str) and thumb.startswith("http") else None,
                }
        except Exception:
            return {}

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        fmt = (
            "bestaudio/best"
            if audio_only
            else (
                "bestvideo[height<=720]+bestaudio/best[height<=720]/best"
                if req.quality == "720p"
                else "bestvideo+bestaudio/best"
            )
        )
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec=fmt,
            default_title="Reddit Video",
        )

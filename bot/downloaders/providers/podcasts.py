"""Podcasts downloader plugin (Castbox, Apple Podcasts, Overcast & Pocket Casts)."""
from __future__ import annotations

import html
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
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.providers.direct_file import build_safe_http_client, stream_url_to_file
from bot.downloaders.ytdlp_helper import (
    download_thumbnail,
    estimate_audio_format_sizes,
    extract_ytdlp_info,
    probe_url_size_mb,
    run_ytdlp_pipeline,
)

_OG_TITLE_RE = re.compile(r'<meta\s+(?:property|name)="og:title"\s+content="([^"]+)"', re.IGNORECASE)
_OG_IMG_RE = re.compile(r'<meta\s+(?:property|name)="og:image"\s+content="([^"]+)"', re.IGNORECASE)
_MP3_HREF_RE = re.compile(r'https?://[^\s"\'<>]+\.(?:mp3|m4a)(?:\?[^\s"\'<>]*)?', re.IGNORECASE)


class PodcastDownloader(BaseDownloader):
    platform_id = "podcasts"
    display_name = "Podcasts"
    accent_color = "#F97316"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?castbox\.fm/", re.IGNORECASE),
        re.compile(r"(?:https?://)?podcasts\.apple\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:pca\.st|overcast\.fm|open\.spotify\.com/episode)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("mp3", "m4a", "voice", "thumbnail"),
    )

    @staticmethod
    async def _scrape_episode(url: str, proxy_url: str | None = None) -> tuple[str, str | None, str | None]:
        async with build_safe_http_client(timeout=15.0, proxy_url=proxy_url) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
            body = resp.text
        tm = _OG_TITLE_RE.search(body)
        im = _OG_IMG_RE.search(body)
        am = _MP3_HREF_RE.search(body)
        title = html.unescape(tm.group(1))[:140] if tm else "Podcast Episode"
        thumb = html.unescape(im.group(1)) if im else None
        audio_url = html.unescape(am.group(0)) if am else None
        return title, thumb, audio_url

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        title = "Podcast Episode"
        thumb = None
        duration = None
        media_id = str(abs(hash(url)))
        exact_mp3_mb: float | None = None
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
            media_id = str(info.get("id") or media_id)
            direct_url = info.get("url")
            if isinstance(direct_url, str) and direct_url.startswith("http"):
                exact_mp3_mb = await probe_url_size_mb(direct_url, proxy_url=ctx.proxy_url, timeout=6.0)
        except Exception:
            try:
                title, thumb, audio_url = await self._scrape_episode(url, proxy_url=ctx.proxy_url)
                if audio_url:
                    exact_mp3_mb = await probe_url_size_mb(audio_url, proxy_url=ctx.proxy_url, timeout=6.0)
            except Exception:
                pass

        audio_sizes = estimate_audio_format_sizes(duration)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(
                    id="mp3",
                    label="فایل صوتی MP3 + کاور",
                    ext="mp3",
                    filesize_mb=exact_mp3_mb if exact_mp3_mb is not None else audio_sizes["mp3"],
                    is_exact_size=exact_mp3_mb is not None,
                ),
                QualityOption(id="m4a", label="M4A سبک", ext="m4a", filesize_mb=audio_sizes["m4a"]),
                QualityOption(id="voice", label="ویس تلگرام", ext="ogg", filesize_mb=audio_sizes["voice"]),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if req.target_format == "original":
            req.target_format = req.quality if req.quality in ("mp3", "m4a", "voice") else "mp3"
        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec="bestaudio/best",
                default_title="Podcast Episode",
            )
        except Exception:
            await progress(25, "downloading")
            title, thumb, audio_url = await self._scrape_episode(req.url, proxy_url=ctx.proxy_url)
            if not audio_url:
                raise RuntimeError("فایل صوتی مستقیم این اپیزود قابل استخراج نبود.") from None
            raw_path = ctx.work_dir / "episode_raw.mp3"
            max_bytes = max(50, int(req.max_file_mb or 500)) * 1024 * 1024
            async with build_safe_http_client(timeout=60.0, proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, audio_url, raw_path, max_bytes=max_bytes)
            cover = await download_thumbnail(thumb, ctx.work_dir / "cover.jpg", proxy_url=ctx.proxy_url)
            final_path, media_type = await convert_media(
                raw_path,
                req.target_format,
                ctx.work_dir,
                title=title,
                cover_path=cover,
                trim_start=req.trim_start,
                trim_end=req.trim_end,
                privacy_clean=req.privacy_clean,
            )
            await progress(95, "uploading")
            return DownloadResult(file_path=final_path, media_type=media_type, title=title, thumbnail_path=cover)

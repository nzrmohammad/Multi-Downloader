"""Free audio, SFX, icons & vector motion plugin (Freesound, Jamendo, Iconify, SVG Repo, LottieFiles)."""
from __future__ import annotations

import asyncio
import hashlib
import re
from pathlib import Path
from urllib.parse import urlparse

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
from bot.downloaders.providers.direct_file import (
    build_safe_http_client,
    is_safe_public_url,
    sanitize_filename,
    stream_url_to_file,
)
from bot.downloaders.ytdlp_helper import fetch_og_metadata, run_ytdlp_pipeline
from bot.services.app_settings_service import get_cached_store_settings

_ICONIFY_RE = re.compile(
    r"(?:https?://)?(?:icon-sets\.iconify\.design|api\.iconify\.design)/([a-z0-9-]+)/([a-z0-9-]+)(?:\.svg)?",
    re.IGNORECASE,
)
_AUDIO_HOSTS = ("freesound.org", "jamendo.com")


def _detect_creative_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    for key, label in (
        ("freesound.org", "Freesound"),
        ("jamendo.com", "Jamendo"),
        ("iconify.design", "Iconify"),
        ("svgrepo.com", "SVG Repo"),
        ("lottiefiles.com", "LottieFiles"),
    ):
        if key in host:
            return label
    return "Creative Asset"


class CreativeAssetsDownloader(BaseDownloader):
    platform_id = "creative_assets"
    display_name = "Creative Assets"
    accent_color = "#8B5CF6"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?freesound\.org/people/[^/]+/sounds/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?jamendo\.com/track/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:icon-sets\.iconify\.design|api\.iconify\.design)/[a-z0-9-]+/[a-z0-9-]+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?svgrepo\.com/svg/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:app\.)?lottiefiles\.com/(?:animations?|free-animation)/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp3", "m4a", "mp4", "gif"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_creative_brand(url)
        m_icon = _ICONIFY_RE.match(url.strip())
        if m_icon:
            prefix, name = m_icon.group(1), m_icon.group(2)
            return MediaMetadata(
                platform=self.platform_id,
                media_id=f"{prefix}_{name}",
                title=f"{prefix}:{name} (SVG)",
                source_url=url,
                author="Iconify",
                qualities=[QualityOption(id="best", label="فایل برداری SVG", ext="svg")],
                extra={"direct_url": f"https://api.iconify.design/{prefix}/{name}.svg"},
            )

        og_title, og_image, og_video = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
        is_audio = any(h in url.lower() for h in _AUDIO_HOSTS)
        if is_audio:
            ext = "mp3"
        elif "svgrepo.com" in url.lower():
            ext = "png" if (og_image and og_image.lower().split("?", 1)[0].endswith(".png")) else "svg"
        else:
            ext = "mp4"
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=(og_title or f"{brand} Asset")[:140],
            source_url=url,
            author=brand,
            thumbnail_url=og_image,
            qualities=[QualityOption(id="best", label=f"فایل اصلی ({brand})", ext=ext)],
            extra={"direct_url": og_video or og_image or ""},
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
        max_bytes = max(1, cap_mb) * 1024 * 1024
        brand = _detect_creative_brand(req.url)

        m_icon = _ICONIFY_RE.match(req.url.strip())
        if m_icon:
            prefix, name = m_icon.group(1), m_icon.group(2)
            svg_url = f"https://api.iconify.design/{prefix}/{name}.svg"
            dest = ctx.work_dir / sanitize_filename(f"{prefix}_{name}.svg", fallback="icon.svg")
            await progress(30, "downloading")
            async with build_safe_http_client(timeout=httpx.Timeout(20.0, connect=8.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, svg_url, dest, max_bytes=min(max_bytes, 5 * 1024 * 1024), reject_html=False)
            return DownloadResult(file_path=dest, media_type="document", title=f"{prefix}:{name}.svg")

        if any(h in req.url.lower() for h in _AUDIO_HOSTS):
            if req.target_format == "original":
                req.target_format = "mp3"
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec="bestaudio/best",
                default_title=f"{brand} Audio",
            )

        og_title, og_image, og_video = await fetch_og_metadata(req.url, proxy_url=ctx.proxy_url)
        direct_url = og_video or og_image
        if direct_url and await asyncio.to_thread(is_safe_public_url, direct_url):
            ext = Path(urlparse(direct_url).path).suffix.lower() or (".mp4" if og_video else ".png")
            dest = ctx.work_dir / sanitize_filename(f"{og_title or brand}{ext}", fallback=f"asset{ext}")
            await progress(25, "downloading")
            async with build_safe_http_client(timeout=httpx.Timeout(30.0, connect=8.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, direct_url, dest, max_bytes=max_bytes, reject_html=True)
            is_vid = ext in (".mp4", ".webm", ".mov")
            return DownloadResult(file_path=dest, media_type="video" if is_vid else "document", title=(og_title or brand)[:120])

        return await run_ytdlp_pipeline(req.url, req, ctx, progress, format_spec="best", default_title=f"{brand} Asset")

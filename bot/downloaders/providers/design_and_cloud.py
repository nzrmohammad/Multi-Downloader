"""Design showcase, public cloud share & code snippet downloader plugin.

Supports: Dribbble, Behance, ArtStation, DeviantArt, Google Drive (public),
Dropbox (public), GitHub Gist/Raw, and Pastebin.
"""
from __future__ import annotations

import asyncio
import hashlib
import re
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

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

_GDRIVE_ID_RE = re.compile(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?id=)([A-Za-z0-9_-]{10,})", re.IGNORECASE)
_PASTEBIN_RE = re.compile(r"(?:https?://)?(?:www\.)?pastebin\.com/(?!raw/)([A-Za-z0-9]{6,12})", re.IGNORECASE)
_GIST_RE = re.compile(r"(?:https?://)?gist\.github\.com/([^/]+)/([a-f0-9]+)", re.IGNORECASE)


def _detect_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    for key, label in (
        ("dribbble.com", "Dribbble"),
        ("behance.net", "Behance"),
        ("artstation.com", "ArtStation"),
        ("deviantart.com", "DeviantArt"),
        ("drive.google.com", "Google Drive"),
        ("dropbox.com", "Dropbox"),
        ("gist.github.com", "GitHub Gist"),
        ("raw.githubusercontent.com", "GitHub Raw"),
        ("pastebin.com", "Pastebin"),
    ):
        if key in host:
            return label
    return "Design & Cloud"


def _rewrite_public_download_url(url: str) -> tuple[str | None, str]:
    """Rewrite public share links (Drive, Dropbox, Pastebin, Gist Raw) to direct download URLs."""
    clean = url.strip()
    m_gd = _GDRIVE_ID_RE.search(clean)
    if m_gd:
        gid = m_gd.group(1)
        return f"https://drive.google.com/uc?export=download&id={gid}", f"gdrive_{gid}"
    if "drive.google.com" in clean.lower():
        qs = parse_qs(urlparse(clean).query)
        gid = (qs.get("id") or [""])[0]
        if gid:
            return f"https://drive.google.com/uc?export=download&id={gid}", f"gdrive_{gid}"
    if "dropbox.com" in clean.lower():
        parsed = urlparse(clean)
        qs = parse_qs(parsed.query, keep_blank_values=True)
        qs["dl"] = ["1"]
        rebuilt = urlunparse(parsed._replace(query=urlencode(qs, doseq=True)))
        return rebuilt, sanitize_filename(Path(parsed.path).name, fallback="dropbox_file")
    m_pb = _PASTEBIN_RE.match(clean)
    if m_pb:
        pid = m_pb.group(1)
        return f"https://pastebin.com/raw/{pid}", f"pastebin_{pid}.txt"
    m_gist = _GIST_RE.match(clean)
    if m_gist:
        user, gist_id = m_gist.group(1), m_gist.group(2)
        return f"https://gist.githubusercontent.com/{user}/{gist_id}/raw", f"gist_{gist_id[:10]}.txt"
    if "raw.githubusercontent.com" in clean.lower():
        return clean, sanitize_filename(Path(urlparse(clean).path).name, fallback="raw_file.txt")
    return None, ""


class DesignAndCloudDownloader(BaseDownloader):
    platform_id = "design_cloud"
    display_name = "Design & Cloud"
    accent_color = "#EC4899"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?dribbble\.com/shots/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?behance\.net/gallery/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?artstation\.com/artwork/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?deviantart\.com/[^/]+/art/", re.IGNORECASE),
        re.compile(r"(?:https?://)?drive\.google\.com/(?:file/d/|open\?id=|uc\?id=)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?dropbox\.com/(?:s|scl/fi)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?gist\.github\.com/[^/]+/[a-f0-9]+", re.IGNORECASE),
        re.compile(r"(?:https?://)?raw\.githubusercontent\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?pastebin\.com/(?:raw/)?[A-Za-z0-9]{6,12}", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=False,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "thumbnail"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_brand(url)
        direct_url, fallback_name = _rewrite_public_download_url(url)
        if direct_url:
            ext = Path(fallback_name).suffix.lstrip(".") or "bin"
            return MediaMetadata(
                platform=self.platform_id,
                media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
                title=fallback_name[:140],
                source_url=url,
                author=brand,
                qualities=[QualityOption(id="best", label=f"فایل اصلی ({brand})", ext=ext)],
                extra={"direct_url": direct_url},
            )
        og_title, og_image, og_video = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
        ext = "mp4" if og_video else "jpg"
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=(og_title or f"{brand} Showcase")[:140],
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
        brand = _detect_brand(req.url)
        rewritten, fallback_name = _rewrite_public_download_url(req.url)

        if rewritten:
            if not await asyncio.to_thread(is_safe_public_url, rewritten):
                raise ValueError("آدرس فایل ناامن یا مسدود است.")
            await progress(25, "downloading")
            is_text = fallback_name.endswith(".txt")
            dest = ctx.work_dir / sanitize_filename(fallback_name, fallback="cloud_file.bin")
            async with build_safe_http_client(
                timeout=httpx.Timeout(60.0, connect=10.0),
                proxy_url=ctx.proxy_url,
                headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"},
            ) as client:
                await stream_url_to_file(
                    client,
                    rewritten,
                    dest,
                    max_bytes=max_bytes,
                    reject_html=not is_text,
                )
            ext = dest.suffix.lower()
            if ext in (".mp4", ".webm", ".mov", ".mkv"):
                mtype = "video"
            elif ext in (".mp3", ".m4a", ".ogg", ".wav"):
                mtype = "audio"
            elif ext in (".jpg", ".jpeg", ".png", ".webp"):
                mtype = "photo"
            else:
                mtype = "document"
            return DownloadResult(file_path=dest, media_type=mtype, title=dest.name)

        og_title, og_image, og_video = await fetch_og_metadata(req.url, proxy_url=ctx.proxy_url)
        target = og_video or og_image
        if target and await asyncio.to_thread(is_safe_public_url, target):
            await progress(25, "downloading")
            is_vid = bool(og_video) or target.lower().split("?", 1)[0].endswith((".mp4", ".webm"))
            ext = Path(urlparse(target).path).suffix.lower() or (".mp4" if is_vid else ".jpg")
            dest = ctx.work_dir / sanitize_filename(f"{og_title or brand}{ext}", fallback=f"design{ext}")
            async with build_safe_http_client(timeout=httpx.Timeout(40.0, connect=10.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, target, dest, max_bytes=max_bytes, reject_html=True)
            return DownloadResult(
                file_path=dest,
                media_type="video" if is_vid else "photo",
                title=(og_title or brand)[:120],
            )
        return await run_ytdlp_pipeline(req.url, req, ctx, progress, format_spec="best", default_title=brand)

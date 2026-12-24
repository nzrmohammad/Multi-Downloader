"""Direct HTTP/HTTPS file download provider (MP4, MP3, PDF, ZIP, APK, Images) with SSRF guard."""
from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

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
from bot.downloaders.media_pipeline import convert_media
from bot.services.app_settings_service import get_cached_store_settings

_EXT_TO_TYPE = {
    ".mp4": "video",
    ".mkv": "video",
    ".webm": "video",
    ".mov": "video",
    ".avi": "video",
    ".mp3": "audio",
    ".m4a": "audio",
    ".flac": "audio",
    ".wav": "audio",
    ".ogg": "audio",
    ".aac": "audio",
    ".jpg": "photo",
    ".jpeg": "photo",
    ".png": "photo",
    ".webp": "photo",
}


_CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")


def _is_blocked_ip(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
        or (isinstance(ip_obj, ipaddress.IPv4Address) and ip_obj in _CGNAT_NET)
    )


def is_safe_public_url(url: str) -> bool:
    """Reject non-HTTP(S) schemes and private/loopback/link-local/CGNAT hosts to prevent SSRF."""
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0") or host.endswith((".local", ".internal", ".localhost")):  # nosec B104
        return False
    try:
        if _is_blocked_ip(ipaddress.ip_address(host)):
            return False
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None)
            if not infos:
                return False
            for info in infos:
                addr = info[4][0]
                if _is_blocked_ip(ipaddress.ip_address(addr.split("%")[0])):
                    return False
        except OSError:
            return False
    return True


async def _assert_safe_redirect_target(request: httpx.Request) -> None:
    """Block SSRF on every outgoing request hop, including HTTP redirects."""
    if not await asyncio.to_thread(is_safe_public_url, str(request.url)):
        raise ValueError("ریدایرکت به آدرس شبکه داخلی یا غیرمجاز مسدود شد.")


def build_safe_http_client(
    *,
    timeout: float | httpx.Timeout = 15.0,
    proxy_url: str | None = None,
    follow_redirects: bool = True,
    headers: dict[str, str] | None = None,
) -> httpx.AsyncClient:
    """Create an httpx.AsyncClient guarded against SSRF across all redirects."""
    kwargs: dict[str, Any] = {
        "timeout": timeout,
        "follow_redirects": follow_redirects,
        "event_hooks": {"request": [_assert_safe_redirect_target]},
    }
    if proxy_url:
        kwargs["proxy"] = proxy_url
    if headers:
        kwargs["headers"] = headers
    return httpx.AsyncClient(**kwargs)


def sanitize_filename(name: str | None, fallback: str = "download.bin", max_len: int = 100) -> str:
    """Sanitize an untrusted filename from URL paths to prevent traversal or shell-unsafe chars."""
    cleaned = Path(unquote(name or "")).name
    if not cleaned:
        return fallback
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", cleaned).lstrip(".")[:max_len]
    return safe or fallback


def _filename_from_url(url: str, fallback: str = "download.bin") -> str:
    path_part = unquote(urlparse(url).path or "")
    name = Path(path_part).name
    if not name or "." not in name:
        return fallback
    return sanitize_filename(name, fallback=fallback)


async def stream_url_to_file(
    client: httpx.AsyncClient,
    url: str,
    dest: Path,
    *,
    max_bytes: int,
    headers: dict[str, str] | None = None,
    reject_html: bool = False,
    on_progress: Callable[[int, int], Awaitable[None]] | None = None,
) -> Path:
    """Stream an HTTP response to `dest` while enforcing byte caps and optional content-type checks."""
    downloaded = 0
    async with client.stream("GET", url, follow_redirects=True, headers=headers) as resp:
        resp.raise_for_status()
        if reject_html:
            ctype = (resp.headers.get("content-type") or "").lower()
            if "text/html" in ctype or "application/xhtml+xml" in ctype:
                raise RuntimeError("سرور به‌جای فایل، صفحه وب (HTML/Paywall) برگرداند.")
        raw_cl = resp.headers.get("content-length")
        total = int(raw_cl) if (raw_cl and raw_cl.isdigit()) else 0
        if total and total > max_bytes:
            raise RuntimeError("حجم فایل از سقف مجاز بیشتر است.")
        with dest.open("wb") as fh:
            async for chunk in resp.aiter_bytes(chunk_size=131072):
                if not chunk:
                    continue
                downloaded += len(chunk)
                if downloaded > max_bytes:
                    raise RuntimeError("حجم فایل از سقف مجاز بیشتر است.")
                fh.write(chunk)
                if on_progress is not None and total > 0:
                    await on_progress(downloaded, total)
    return dest


class DirectFileDownloader(BaseDownloader):
    platform_id = "direct_file"
    display_name = "Direct Link"
    accent_color = "#0EA5E9"
    is_fallback = True
    supported_patterns = (
        re.compile(
            r"^https?://[^\s]+\.(?:mp4|mkv|webm|mov|avi|mp3|m4a|flac|wav|ogg|aac|pdf|zip|rar|7z|apk|jpg|jpeg|png|webp)(?:\?.*)?$",
            re.I,
        ),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "webm_sticker", "gif", "pdf"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        if not await asyncio.to_thread(is_safe_public_url, url):
            raise ValueError("آدرس مجاز نیست (دسترسی به شبکه داخلی مسدود است).")

        fname = _filename_from_url(url)
        from bot.downloaders.ytdlp_helper import probe_url_size_mb

        size_mb = await probe_url_size_mb(url, proxy_url=ctx.proxy_url, timeout=10.0)

        ext = Path(fname).suffix.lstrip(".").lower() or "bin"
        return MediaMetadata(
            platform=self.platform_id,
            media_id=fname[:64],
            title=fname,
            source_url=url,
            author=urlparse(url).hostname or "",
            qualities=[
                QualityOption(
                    id="best",
                    label="فایل اصلی",
                    ext=ext,
                    filesize_mb=size_mb,
                    is_exact_size=size_mb is not None,
                )
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if not await asyncio.to_thread(is_safe_public_url, req.url):
            raise RuntimeError("آدرس نامعتبر یا غیرمجاز است.")

        await progress(10, "downloading")
        fname = _filename_from_url(req.url)
        raw_path = ctx.work_dir / fname
        cap_mb = req.max_file_mb if (req.max_file_mb and req.max_file_mb > 0 and not req.compress_mb and not req.auto_split) else max(50, get_cached_store_settings().free_max_file_mb) * 20
        max_bytes = cap_mb * 1024 * 1024

        async def _on_chunk(downloaded: int, total: int) -> None:
            pct = min(80, max(12, int((downloaded / total) * 80)))
            await progress(pct, "downloading")

        async with build_safe_http_client(timeout=180.0, proxy_url=ctx.proxy_url) as client:
            await stream_url_to_file(
                client,
                req.url,
                raw_path,
                max_bytes=max_bytes,
                on_progress=_on_chunk,
            )

        fmt = (req.target_format or "original").lower().strip()
        ext = raw_path.suffix.lower()
        if fmt == "original" and ext not in _EXT_TO_TYPE:
            if req.privacy_clean:
                from bot.downloaders.media_pipeline import strip_media_metadata

                raw_path = await strip_media_metadata(raw_path, ctx.work_dir)
            await progress(95, "uploading")
            return DownloadResult(file_path=raw_path, media_type="document", title=fname)

        await progress(85, "converting")
        final_path, media_type = await convert_media(
            raw_path,
            fmt,
            ctx.work_dir,
            title=fname,
            trim_start=req.trim_start,
            trim_end=req.trim_end,
            compress_mb=req.compress_mb,
            watermark_text=req.watermark_text,
            audio_fx=req.audio_fx,
            overlay_logo_path=Path(req.overlay_logo_path) if req.overlay_logo_path else None,
            intro_clip_path=Path(req.intro_clip_path) if req.intro_clip_path else None,
            outro_clip_path=Path(req.outro_clip_path) if req.outro_clip_path else None,
            privacy_clean=req.privacy_clean,
        )
        await progress(95, "uploading")
        return DownloadResult(file_path=final_path, media_type=media_type, title=fname)

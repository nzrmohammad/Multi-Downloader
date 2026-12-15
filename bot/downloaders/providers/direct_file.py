"""Direct HTTP/HTTPS file download provider (MP4, MP3, PDF, ZIP, APK, Images) with SSRF guard."""
from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from pathlib import Path
from urllib.parse import unquote, urlparse

import httpx

from bot.config import get_settings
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


def is_safe_public_url(url: str) -> bool:
    """Reject non-HTTP(S) schemes and private/loopback/link-local hosts to prevent SSRF."""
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
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
            return False
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos:
                addr = info[4][0]
                ip_obj = ipaddress.ip_address(addr.split("%")[0])
                if (
                    ip_obj.is_private
                    or ip_obj.is_loopback
                    or ip_obj.is_link_local
                    or ip_obj.is_multicast
                    or ip_obj.is_reserved
                ):
                    return False
        except OSError:
            return True
    return True


async def _assert_safe_redirect_target(request: httpx.Request) -> None:
    """Block SSRF on every outgoing request hop, including HTTP redirects."""
    if not await asyncio.to_thread(is_safe_public_url, str(request.url)):
        raise ValueError("ریدایرکت به آدرس شبکه داخلی یا غیرمجاز مسدود شد.")


def _filename_from_url(url: str, fallback: str = "download.bin") -> str:
    path_part = unquote(urlparse(url).path or "")
    name = Path(path_part).name
    if not name or "." not in name:
        return fallback
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", name)[:100]
    return safe or fallback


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
        size_mb: float | None = None
        try:
            async with httpx.AsyncClient(
                timeout=10.0,
                follow_redirects=True,
                event_hooks={"request": [_assert_safe_redirect_target]},
            ) as client:
                head = await client.head(url)
                cl = head.headers.get("content-length")
                if cl and cl.isdigit():
                    size_mb = round(int(cl) / (1024 * 1024), 2)
        except Exception:
            pass

        ext = Path(fname).suffix.lstrip(".").lower() or "bin"
        return MediaMetadata(
            platform=self.platform_id,
            media_id=fname[:64],
            title=fname,
            source_url=url,
            author=urlparse(url).hostname or "",
            qualities=[QualityOption(id="best", label="فایل اصلی", ext=ext, filesize_mb=size_mb)],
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
        max_bytes = max(50, get_settings().FREE_MAX_FILE_MB) * 20 * 1024 * 1024  # hard worker safety cap 1GB+

        downloaded = 0
        async with httpx.AsyncClient(
            timeout=180.0,
            follow_redirects=True,
            event_hooks={"request": [_assert_safe_redirect_target]},
        ) as client:
            async with client.stream("GET", req.url) as resp:
                resp.raise_for_status()
                total = int(resp.headers.get("content-length") or 0)
                with raw_path.open("wb") as fh:
                    async for chunk in resp.aiter_bytes(chunk_size=131072):
                        downloaded += len(chunk)
                        if downloaded > max_bytes:
                            raise RuntimeError("حجم فایل مستقیم از سقف مجاز سرور بیشتر است.")
                        fh.write(chunk)
                        if total > 0:
                            pct = min(80, max(12, int((downloaded / total) * 80)))
                            await progress(pct, "downloading")

        fmt = (req.target_format or "original").lower().strip()
        ext = raw_path.suffix.lower()
        if fmt == "original" and ext not in _EXT_TO_TYPE:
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
        )
        await progress(95, "uploading")
        return DownloadResult(file_path=final_path, media_type=media_type, title=fname)

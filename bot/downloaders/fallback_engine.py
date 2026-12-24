"""Fallback download engines when yt-dlp fails or hits platform blocks."""

from __future__ import annotations

import asyncio
import logging
import re
from pathlib import Path
from typing import Any

import httpx

from bot.downloaders.providers.direct_file import stream_url_to_file
from bot.downloaders.ytdlp_helper import is_youtube_url

logger = logging.getLogger(__name__)
MAX_FALLBACK_BYTES = 2 * 1024 * 1024 * 1024  # 2 GiB safety cap

_YT_ID_RE = re.compile(r"(?:v=|youtu\.be/|shorts/|live/|embed/)([A-Za-z0-9_-]{11})")


def _extract_youtube_id(url: str) -> str | None:
    m = _YT_ID_RE.search(url)
    return m.group(1) if m else None


def _split_instance_urls(raw: str | None) -> list[str]:
    """Parse comma-separated fallback API URLs cleanly."""
    return [part.strip() for part in (raw or "").split(",") if part.strip()]


def _quality_num(quality: str) -> str:
    digits = "".join(ch for ch in (quality or "") if ch.isdigit())
    if digits in {"2160", "1440", "1080", "720", "480", "360"}:
        return digits
    return "720"


async def _stream_to_file(
    client: httpx.AsyncClient,
    media_url: str,
    dest: Path,
    *,
    max_bytes: int = MAX_FALLBACK_BYTES,
) -> Path:
    return await stream_url_to_file(client, media_url, dest, max_bytes=max_bytes)


async def _try_cobalt(
    client: httpx.AsyncClient,
    cobalt_url: str,
    target_url: str,
    work_dir: Path,
    quality: str,
    target_format: str,
) -> tuple[Path, dict[str, Any]] | None:
    is_audio = target_format in {"mp3", "m4a", "ogg", "opus", "wav", "flac"}
    payload = {
        "url": target_url,
        "videoQuality": _quality_num(quality),
        "downloadMode": "audio" if is_audio else "auto",
    }
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    resp = await client.post(cobalt_url.rstrip("/"), json=payload, headers=headers)
    if resp.status_code >= 400:
        return None
    data = resp.json()
    stream_url = data.get("url")
    if not stream_url and isinstance(data.get("picker"), list) and data["picker"]:
        stream_url = data["picker"][0].get("url")
    if not stream_url:
        return None
    ext = "m4a" if is_audio else "mp4"
    filename = str(data.get("filename") or f"fallback_cobalt.{ext}")
    safe_ext = Path(filename).suffix.lstrip(".") or ext
    out_path = work_dir / f"fallback_cobalt.{safe_ext}"
    await _stream_to_file(client, stream_url, out_path)
    return out_path, {
        "title": Path(filename).stem,
        "uploader": "Cobalt Fallback",
        "thumbnail": None,
        "duration": None,
        "_fallback_provider": "cobalt",
    }


async def _try_piped(
    client: httpx.AsyncClient,
    piped_url: str,
    target_url: str,
    work_dir: Path,
    quality: str,
    target_format: str,
) -> tuple[Path, dict[str, Any]] | None:
    vid = _extract_youtube_id(target_url)
    if not vid:
        return None
    resp = await client.get(f"{piped_url.rstrip('/')}/streams/{vid}")
    if resp.status_code >= 400:
        return None
    data = resp.json()
    is_audio = target_format in {"mp3", "m4a", "ogg", "opus", "wav", "flac"}

    stream_url: str | None = None
    ext = "mp4"
    if is_audio:
        audios = [s for s in (data.get("audioStreams") or []) if s.get("url")]
        audios.sort(key=lambda s: int(s.get("bitrate") or 0), reverse=True)
        if audios:
            stream_url = audios[0]["url"]
            ext = "m4a"
    if not stream_url:
        # Prefer progressive muxed video streams first so FFmpeg/delivery works cleanly
        desired_h = int(_quality_num(quality))
        videos = [
            s
            for s in (data.get("videoStreams") or [])
            if s.get("url") and not s.get("videoOnly", False)
        ]
        if not videos:
            videos = [s for s in (data.get("videoStreams") or []) if s.get("url")]
        if videos:
            videos.sort(
                key=lambda s: abs(int(s.get("height") or 720) - desired_h),
            )
            stream_url = videos[0]["url"]
            ext = "mp4"
    if not stream_url:
        return None

    out_path = work_dir / f"fallback_piped.{ext}"
    await _stream_to_file(client, stream_url, out_path)
    return out_path, {
        "title": data.get("title") or "YouTube Media",
        "uploader": data.get("uploader") or "",
        "thumbnail": data.get("thumbnailUrl"),
        "duration": data.get("duration"),
        "_fallback_provider": "piped",
    }


async def fetch_via_fallback(
    url: str,
    work_dir: Path,
    *,
    quality: str = "720p",
    target_format: str = "mp4",
    proxy_url: str | None = None,
) -> tuple[Path, dict[str, Any]] | None:
    """Attempt external API failover (Cobalt -> Piped for YouTube) across configured instances."""
    from bot.services.app_settings_service import get_cached_store_settings

    store = get_cached_store_settings()
    cobalt_urls = _split_instance_urls(store.cobalt_api_url)
    piped_urls = _split_instance_urls(store.piped_api_url) if is_youtube_url(url) else []
    if not cobalt_urls and not piped_urls:
        return None

    from urllib.parse import urlsplit

    trusted_origins = {
        (urlsplit(u).scheme, urlsplit(u).netloc.lower())
        for u in (*cobalt_urls, *piped_urls)
        if urlsplit(u).scheme in ("http", "https") and urlsplit(u).netloc
    }

    async def _guard_external_only(request: httpx.Request) -> None:
        if (request.url.scheme, request.url.netloc.lower()) in trusted_origins:
            return
        from bot.downloaders.providers.direct_file import is_safe_public_url

        if not await asyncio.to_thread(is_safe_public_url, str(request.url)):
            raise ValueError("ریدایرکت به آدرس شبکه داخلی یا غیرمجاز مسدود شد.")

    client_kwargs: dict[str, Any] = {
        "timeout": httpx.Timeout(45.0, connect=10.0),
        "follow_redirects": True,
        "event_hooks": {"request": [_guard_external_only]},
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url

    async with httpx.AsyncClient(**client_kwargs) as client:
        for cobalt_url in cobalt_urls:
            try:
                res = await _try_cobalt(client, cobalt_url, url, work_dir, quality, target_format)
                if res is not None:
                    logger.info("Fallback download succeeded via Cobalt (%s) for %s", cobalt_url, url)
                    return res
            except Exception as exc:
                logger.warning("Cobalt fallback (%s) failed for %s: %s", cobalt_url, url, exc)

        for piped_url in piped_urls:
            try:
                res = await _try_piped(client, piped_url, url, work_dir, quality, target_format)
                if res is not None:
                    logger.info("Fallback download succeeded via Piped (%s) for %s", piped_url, url)
                    return res
            except Exception as exc:
                logger.warning("Piped fallback (%s) failed for %s: %s", piped_url, url, exc)

    return None

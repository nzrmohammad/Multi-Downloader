"""Fallback download engines when yt-dlp fails or hits platform blocks."""

from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from bot.config import get_settings
from bot.downloaders.providers.direct_file import _assert_safe_redirect_target

logger = logging.getLogger(__name__)
MAX_FALLBACK_BYTES = 2 * 1024 * 1024 * 1024  # 2 GiB safety cap

_YT_ID_RE = re.compile(r"(?:v=|youtu\.be/|shorts/|live/|embed/)([A-Za-z0-9_-]{11})")


def _extract_youtube_id(url: str) -> str | None:
    m = _YT_ID_RE.search(url)
    return m.group(1) if m else None


def _is_youtube_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return any(h in host for h in ("youtube.com", "youtu.be", "music.youtube.com"))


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
    written = 0
    async with client.stream("GET", media_url, follow_redirects=True) as resp:
        resp.raise_for_status()
        with dest.open("wb") as fh:
            async for chunk in resp.aiter_bytes(chunk_size=128 * 1024):
                if chunk:
                    written += len(chunk)
                    if written > max_bytes:
                        raise RuntimeError("Fallback file exceeds server safety size cap")
                    fh.write(chunk)
    return dest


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
    """Attempt external API failover (Cobalt -> Piped for YouTube) when yt-dlp fails."""
    settings = get_settings()
    cobalt_url = (settings.COBALT_API_URL or "").strip()
    piped_url = (settings.PIPED_API_URL or "").strip()
    if not cobalt_url and not (piped_url and _is_youtube_url(url)):
        return None

    client_kwargs: dict[str, Any] = {
        "timeout": httpx.Timeout(45.0, connect=10.0),
        "event_hooks": {"request": [_assert_safe_redirect_target]},
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url

    async with httpx.AsyncClient(**client_kwargs) as client:
        if cobalt_url:
            try:
                res = await _try_cobalt(client, cobalt_url, url, work_dir, quality, target_format)
                if res is not None:
                    logger.info("Fallback download succeeded via Cobalt for %s", url)
                    return res
            except Exception as exc:
                logger.warning("Cobalt fallback failed for %s: %s", url, exc)

        if piped_url and _is_youtube_url(url):
            try:
                res = await _try_piped(client, piped_url, url, work_dir, quality, target_format)
                if res is not None:
                    logger.info("Fallback download succeeded via Piped for %s", url)
                    return res
            except Exception as exc:
                logger.warning("Piped fallback failed for %s: %s", url, exc)

    return None

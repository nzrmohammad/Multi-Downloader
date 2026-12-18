"""Shazam-like audio & video song recognition service (AudD API + optional shazamio fallback)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path

import httpx


@dataclass(slots=True)
class RecognizedTrack:
    title: str
    artist: str
    album: str = ""
    spotify_url: str | None = None
    apple_music_url: str | None = None
    cover_url: str | None = None

    @property
    def display_title(self) -> str:
        return f"{self.artist} - {self.title}" if self.artist else self.title


async def extract_audio_snippet(input_path: Path, work_dir: Path, seconds: int = 12) -> Path:
    """Extract a small mono MP3 clip from any audio/video file for recognition."""
    out = work_dir / f"{input_path.stem}_clip.mp3"
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_path),
        "-t",
        str(seconds),
        "-vn",
        "-ac",
        "1",
        "-b:a",
        "96k",
        str(out),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    _, stderr = await proc.communicate()
    if proc.returncode != 0 or not out.exists():
        raise RuntimeError(f"FFmpeg clip extraction failed: {stderr.decode(errors='replace').strip()}")
    return out


async def recognize_song(media_path: Path, work_dir: Path) -> RecognizedTrack | None:
    """Identify a song from an audio/video file using AudD API or optional shazamio."""
    from bot.services.app_settings_service import get_cached_store_settings

    audd_token = get_cached_store_settings().audd_api_token.strip()
    clip = media_path
    if media_path.suffix.lower() not in (".mp3", ".ogg", ".wav"):
        clip = await extract_audio_snippet(media_path, work_dir)

    # 1. AudD REST API (when configured)
    if audd_token:
        async with httpx.AsyncClient(timeout=25.0) as client:
            with clip.open("rb") as fh:
                resp = await client.post(
                    "https://api.audd.io/",
                    data={"api_token": audd_token, "return": "apple_music,spotify"},
                    files={"file": (clip.name, fh, "audio/mpeg")},
                )
            resp.raise_for_status()
            payload = resp.json()
        res = payload.get("result")
        if res:
            sp = res.get("spotify") or {}
            am = res.get("apple_music") or {}
            sp_url = (sp.get("external_urls") or {}).get("spotify")
            am_url = am.get("url")
            cover = None
            images = ((sp.get("album") or {}).get("images")) or []
            if images:
                cover = images[0].get("url")
            return RecognizedTrack(
                title=str(res.get("title") or "Unknown"),
                artist=str(res.get("artist") or ""),
                album=str(res.get("album") or ""),
                spotify_url=sp_url,
                apple_music_url=am_url,
                cover_url=cover,
            )
        return None

    # 2. Optional shazamio fallback if installed
    try:
        from shazamio import Shazam  # type: ignore[import-not-found]

        shazam = Shazam()
        out = await shazam.recognize(str(clip))
        track = (out or {}).get("track")
        if track:
            images = track.get("images") or {}
            return RecognizedTrack(
                title=str(track.get("title") or "Unknown"),
                artist=str(track.get("subtitle") or ""),
                cover_url=images.get("coverarthq") or images.get("coverart"),
            )
        return None
    except ImportError:
        raise RuntimeError(
            "برای تشخیص آهنگ، توکن AudD را در تنظیمات پنل ادمین وارد کنید یا پکیج shazamio را نصب نمایید."
        ) from None

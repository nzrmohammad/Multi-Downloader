"""Base contract for modular downloader plugins."""
from __future__ import annotations

import re
from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ProgressCallback = Callable[[int, str], Awaitable[None]]


@dataclass(slots=True)
class ProviderCapabilities:
    supports_video: bool = True
    supports_audio: bool = True
    supports_playlist: bool = False
    supports_auth_options: bool = False
    supported_formats: tuple[str, ...] = (
        "original",
        "mp4",
        "mp3",
        "m4a",
        "voice",
        "video_note",
        "webm_sticker",
        "sticker_pack",
        "gif",
        "storyboard",
        "thumbnail",
        "pdf",
        "zip",
    )


@dataclass(slots=True)
class QualityOption:
    id: str
    label: str
    ext: str = "mp4"
    filesize_mb: float | None = None
    is_exact_size: bool = False


@dataclass(slots=True)
class PlaylistEntry:
    id: str
    title: str
    url: str
    duration_sec: int | None = None
    thumbnail_url: str | None = None


@dataclass(slots=True)
class MediaMetadata:
    platform: str
    media_id: str
    title: str
    source_url: str
    author: str = ""
    thumbnail_url: str | None = None
    duration_sec: int | None = None
    qualities: list[QualityOption] = field(default_factory=list)
    is_playlist: bool = False
    requires_auth: bool = False
    entries: list[PlaylistEntry] = field(default_factory=list)
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class DownloadContext:
    work_dir: Path
    cookies_file: Path | None = None
    proxy_url: str | None = None
    userbot_session_string: str | None = None
    tg_api_id: int | None = None
    tg_api_hash: str = ""
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class DownloadRequest:
    url: str
    quality: str = "best"
    target_format: str = "original"
    metadata: MediaMetadata | None = None
    trim_start: int | None = None
    trim_end: int | None = None
    compress_mb: int | None = None
    watermark_text: str | None = None
    burn_subtitles: bool = False
    subtitle_langs: str = "fa,en"
    audio_fx: str | None = None
    overlay_logo_path: str | None = None
    intro_clip_path: str | None = None
    outro_clip_path: str | None = None
    live_duration_sec: int | None = None
    privacy_clean: bool = False
    gif_caption: str | None = None
    max_file_mb: int | None = None
    auto_split: bool = False


@dataclass(slots=True)
class DownloadResult:
    file_path: Path
    media_type: str  # video, audio, photo, voice, video_note, document
    title: str
    duration_sec: int | None = None
    width: int | None = None
    height: int | None = None
    thumbnail_path: Path | None = None
    extra_files: list[Path] = field(default_factory=list)
    extra_media_types: list[str] = field(default_factory=list)
    performer: str | None = None
    original_size_bytes: int | None = None


class BaseDownloader(ABC):
    """All downloader providers inherit from this class and drop into bot/downloaders/providers/."""

    platform_id: str = ""
    display_name: str = ""
    accent_color: str = "#6366f1"
    requires_age_verification: bool = False
    is_fallback: bool = False
    supported_patterns: tuple[re.Pattern[str], ...] = ()
    capabilities: ProviderCapabilities = ProviderCapabilities()

    @classmethod
    def matches(cls, url: str) -> bool:
        clean = (url or "").strip()
        if not clean:
            return False
        return any(p.match(clean) for p in cls.supported_patterns)

    @abstractmethod
    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        """Inspect URL and return title, thumbnail, duration, and quality choices."""

    @abstractmethod
    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        """Download media into ctx.work_dir and report progress."""

"""YouTube Music dedicated downloader plugin (music.youtube.com)."""
from __future__ import annotations

import re

from bot.downloaders.base import (
    BaseDownloader,
    DownloadContext,
    DownloadRequest,
    DownloadResult,
    MediaMetadata,
    PlaylistEntry,
    ProgressCallback,
    ProviderCapabilities,
    QualityOption,
)
from bot.downloaders.ytdlp_helper import (
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    run_ytdlp_pipeline,
)

_YTM_ID_RE = re.compile(r"(?:v=|list=)([A-Za-z0-9_-]+)", re.IGNORECASE)


class YouTubeMusicDownloader(BaseDownloader):
    platform_id = "ytmusic"
    display_name = "YT Music"
    accent_color = "#FF0033"
    supported_patterns = (
        re.compile(r"(?:https?://)?music\.youtube\.com/(?:watch\?v=|playlist\?list=|browse/)", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=True,
        supports_playlist=True,
        supports_auth_options=False,
        supported_formats=("mp3", "m4a", "flac", "voice", "thumbnail"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        is_pl = "playlist?" in url.lower()
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url, allow_playlist=is_pl)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        m = _YTM_ID_RE.search(url)
        media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
        entries: list[PlaylistEntry] = []
        for row in (info.get("entries") or [])[:25]:
            vid = row.get("id")
            if not vid:
                continue
            entries.append(
                PlaylistEntry(
                    id=str(vid),
                    title=str(row.get("title") or "Track")[:120],
                    url=f"https://music.youtube.com/watch?v={vid}",
                    duration_sec=int(row.get("duration") or 0) or None,
                    thumbnail_url=row.get("thumbnail"),
                )
            )
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(info.get("title") or "YT Music Track")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("artist") or ""),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            is_playlist=len(entries) > 1,
            entries=entries,
            qualities=[
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
                QualityOption(id="m4a", label="M4A AAC 256kbps", ext="m4a", filesize_mb=sizes.get("m4a"), is_exact_size=exact_flags["m4a"]),
                QualityOption(id="flac", label="FLAC Lossless", ext="flac", filesize_mb=sizes.get("flac"), is_exact_size=exact_flags["flac"]),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if req.target_format == "original":
            req.target_format = req.quality if req.quality in ("mp3", "m4a", "flac", "voice") else "mp3"
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best",
            default_title="YT Music Track",
        )

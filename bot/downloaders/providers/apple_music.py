"""Apple Music downloader plugin: iTunes Lookup/OG metadata + Hi-Res audio matching + cover tagging."""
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
from bot.downloaders.providers.direct_file import build_safe_http_client
from bot.downloaders.ytdlp_helper import (
    estimate_audio_format_sizes,
    fetch_og_metadata,
    run_ytdlp_pipeline,
)

_APPLE_RE = re.compile(
    r"(?:https?://)?music\.apple\.com/[a-z]{2}/(album|song|playlist)/[^/]+/([A-Za-z0-9.\-]+)(?:\?i=(\d+))?",
    re.IGNORECASE,
)


async def _lookup_apple_music(
    url: str,
    *,
    proxy_url: str | None = None,
) -> tuple[str, str, str | None, list[PlaylistEntry]]:
    m = _APPLE_RE.search(url)
    kind = m.group(1).lower() if m else "song"
    track_id = m.group(3) or (m.group(2) if m and m.group(2).isdigit() else None)
    if track_id:
        try:
            async with build_safe_http_client(timeout=12.0, proxy_url=proxy_url) as client:
                params = {"id": track_id}
                if kind == "album" and not m.group(3):
                    params["entity"] = "song"
                r = await client.get("https://itunes.apple.com/lookup", params=params)
                data = r.json()
                results = data.get("results") or []
                if results:
                    item = results[0]
                    title = item.get("trackName") or item.get("collectionName") or "Apple Music Track"
                    artist = item.get("artistName") or ""
                    art = item.get("artworkUrl100")
                    if art:
                        art = art.replace("100x100bb", "1000x1000bb")
                    entries: list[PlaylistEntry] = []
                    for row in results:
                        if row.get("wrapperType") == "track" and row.get("trackId"):
                            t_id = str(row["trackId"])
                            t_name = f"{row.get('artistName', artist)} - {row.get('trackName', '')}".strip(" -")
                            entries.append(
                                PlaylistEntry(
                                    id=t_id,
                                    title=t_name[:120],
                                    url=str(row.get("trackViewUrl") or f"{url}?i={t_id}"),
                                    duration_sec=int((row.get("trackTimeMillis") or 0) / 1000) or None,
                                    thumbnail_url=art,
                                )
                            )
                    return title, artist, art, entries
        except Exception:
            pass

    og_title, og_thumb, _ = await fetch_og_metadata(url, proxy_url=proxy_url)
    return og_title or "Apple Music Track", "", og_thumb, []


class AppleMusicDownloader(BaseDownloader):
    platform_id = "apple_music"
    display_name = "Apple Music"
    accent_color = "#FA243C"
    supported_patterns = (_APPLE_RE,)
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=True,
        supports_playlist=True,
        supports_auth_options=False,
        supported_formats=("m4a", "mp3", "flac", "voice"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _APPLE_RE.search(url)
        media_id = (m.group(3) or m.group(2)) if m else str(abs(hash(url)))
        title, artist, thumb, entries = await _lookup_apple_music(url, proxy_url=ctx.proxy_url)
        full_title = f"{artist} - {title}" if artist else title
        duration_sec = entries[0].duration_sec if len(entries) == 1 else None
        audio_sizes = estimate_audio_format_sizes(duration_sec)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=str(media_id),
            title=full_title,
            source_url=url,
            author=artist,
            thumbnail_url=thumb,
            duration_sec=duration_sec,
            is_playlist=len(entries) > 1,
            entries=entries,
            qualities=[
                QualityOption(id="m4a", label="M4A AAC (استاندارد اپل)", ext="m4a", filesize_mb=audio_sizes["m4a"]),
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3", filesize_mb=audio_sizes["mp3"]),
                QualityOption(id="flac", label="FLAC Lossless", ext="flac", filesize_mb=audio_sizes["flac"]),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        meta = req.metadata or await self.extract(req.url, ctx)
        if req.target_format == "original":
            req.target_format = req.quality if req.quality in ("mp3", "m4a", "flac", "voice") else "m4a"
        artist = meta.author
        track_title = meta.title.removeprefix(f"{artist} - ") if artist else meta.title

        return await run_ytdlp_pipeline(
            f"ytsearch1:{meta.title} audio",
            req,
            ctx,
            progress,
            format_spec="bestaudio/best",
            default_title=track_title,
            title_override=track_title,
            artist_override=artist,
            thumb_override=meta.thumbnail_url,
        )

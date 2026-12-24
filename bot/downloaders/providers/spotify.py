"""Spotify downloader plugin: oEmbed/metadata extraction + Hi-Res audio matching + ID3 cover tagging."""
from __future__ import annotations

import html
import re

import httpx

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
from bot.downloaders.ytdlp_helper import estimate_audio_format_sizes, run_ytdlp_pipeline

_SPOTIFY_RE = re.compile(
    r"(?:https?://)?open\.spotify\.com/(?:intl-[a-z]+/)?(track|album|playlist)/([A-Za-z0-9]+)",
    re.IGNORECASE,
)
_TRACK_LINK_RE = re.compile(r'https://open\.spotify\.com/track/([A-Za-z0-9]+)"[^>]*>([^<]+)<', re.IGNORECASE)


def _make_spotify_client(proxy_url: str | None = None) -> httpx.AsyncClient:
    from bot.downloaders.providers.direct_file import build_safe_http_client

    return build_safe_http_client(
        timeout=httpx.Timeout(15.0, connect=8.0),
        proxy_url=proxy_url,
        headers={"User-Agent": "Mozilla/5.0"},
    )


async def _fetch_spotify_oembed(url: str, proxy_url: str | None = None) -> dict:
    async with _make_spotify_client(proxy_url) as client:
        resp = await client.get("https://open.spotify.com/oembed", params={"url": url})
        resp.raise_for_status()
        return resp.json()


async def _fetch_spotify_playlist_entries(url: str, limit: int = 25, proxy_url: str | None = None) -> list[PlaylistEntry]:
    try:
        async with _make_spotify_client(proxy_url) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            seen: set[str] = set()
            entries: list[PlaylistEntry] = []
            for tid, raw_name in _TRACK_LINK_RE.findall(resp.text):
                if tid in seen:
                    continue
                seen.add(tid)
                entries.append(
                    PlaylistEntry(
                        id=tid,
                        title=html.unescape(raw_name).strip()[:120],
                        url=f"https://open.spotify.com/track/{tid}",
                    )
                )
                if len(entries) >= limit:
                    break
            return entries
    except Exception:
        return []


async def _fetch_spotify_duration_sec(title: str, proxy_url: str | None = None) -> int | None:
    """Resolve approximate track duration via public iTunes Search API when Spotify oEmbed omits it."""
    if not title or title == "Spotify Track":
        return None
    try:
        async with _make_spotify_client(proxy_url) as client:
            resp = await client.get(
                "https://itunes.apple.com/search",
                params={"term": title, "media": "music", "limit": 1},
            )
            results = (resp.json() or {}).get("results") or []
            if results and results[0].get("trackTimeMillis"):
                return int(results[0]["trackTimeMillis"] / 1000) or None
    except Exception:
        return None
    return None


class SpotifyDownloader(BaseDownloader):
    platform_id = "spotify"
    display_name = "Spotify"
    accent_color = "#1DB954"
    supported_patterns = (_SPOTIFY_RE,)
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=True,
        supports_playlist=True,
        supports_auth_options=False,
        supported_formats=("mp3", "m4a", "flac", "voice"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _SPOTIFY_RE.search(url)
        kind = m.group(1).lower() if m else "track"
        media_id = m.group(2) if m else str(abs(hash(url)))
        meta = await _fetch_spotify_oembed(url, proxy_url=ctx.proxy_url)
        title = str(meta.get("title") or "Spotify Track")
        thumb = meta.get("thumbnail_url")
        entries = await _fetch_spotify_playlist_entries(url, proxy_url=ctx.proxy_url) if kind in ("album", "playlist") else []
        duration_sec = None if entries else await _fetch_spotify_duration_sec(title, proxy_url=ctx.proxy_url)
        audio_sizes = estimate_audio_format_sizes(duration_sec)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            duration_sec=duration_sec,
            is_playlist=kind in ("album", "playlist"),
            entries=entries,
            qualities=[
                QualityOption(id="mp3", label="MP3 320kbps + کاور", ext="mp3", filesize_mb=audio_sizes["mp3"]),
                QualityOption(id="m4a", label="M4A AAC 256kbps + کاور", ext="m4a", filesize_mb=audio_sizes["m4a"]),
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
            req.target_format = req.quality if req.quality in ("mp3", "m4a", "flac", "voice") else "mp3"
        artist = ""
        track_title = meta.title
        if " - " in meta.title:
            artist, track_title = [p.strip() for p in meta.title.split(" - ", 1)]

        try:
            return await run_ytdlp_pipeline(
                f"ytsearch1:{meta.title} official audio",
                req,
                ctx,
                progress,
                format_spec="bestaudio/best",
                default_title=track_title,
                title_override=track_title,
                artist_override=artist,
                thumb_override=meta.thumbnail_url,
            )
        except Exception:
            return await run_ytdlp_pipeline(
                f"ytsearch1:{meta.title}",
                req,
                ctx,
                progress,
                format_spec="bestaudio/best",
                default_title=track_title,
                title_override=track_title,
                artist_override=artist,
                thumb_override=meta.thumbnail_url,
            )

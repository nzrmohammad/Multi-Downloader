"""Open archives, slides, GitHub Releases & direct RSS podcast feed downloader plugin."""
from __future__ import annotations

import asyncio
import hashlib
import html
import re
from pathlib import Path
from urllib.parse import quote, urlparse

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

_GH_RELEASE_TAG_RE = re.compile(
    r"(?:https?://)?(?:www\.)?github\.com/([^/]+)/([^/]+)/releases/tag/([^/?#]+)",
    re.IGNORECASE,
)
_ENCLOSURE_RE = re.compile(r'<enclosure[^>]+url=["\']([^"\']+)["\']', re.IGNORECASE)
_RSS_TITLE_RE = re.compile(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", re.IGNORECASE | re.DOTALL)


def _detect_archive_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    for key, label in (
        ("github.com", "GitHub Release"),
        ("archive.org", "Archive.org"),
        ("slideshare.net", "SlideShare"),
        ("speakerdeck.com", "SpeakerDeck"),
    ):
        if key in host:
            return label
    return "RSS Podcast"


async def _fetch_github_release_assets(owner: str, repo: str, tag: str, proxy_url: str | None) -> tuple[str, list[dict]]:
    async with build_safe_http_client(
        timeout=httpx.Timeout(15.0, connect=8.0),
        proxy_url=proxy_url,
        headers={"Accept": "application/vnd.github+json", "User-Agent": "MediaPulseBot"},
    ) as client:
        resp = await client.get(
            f"https://api.github.com/repos/{quote(owner, safe='')}/{quote(repo, safe='')}/releases/tags/{quote(tag, safe='')}"
        )
        resp.raise_for_status()
        data = resp.json()
    title = str(data.get("name") or f"{repo} {tag}")
    assets = [a for a in (data.get("assets") or []) if isinstance(a, dict) and a.get("browser_download_url")]
    return title, assets


async def _fetch_rss_limited(url: str, proxy_url: str | None, max_bytes: int = 262_144) -> str:
    async with build_safe_http_client(timeout=httpx.Timeout(15.0, connect=8.0), proxy_url=proxy_url) as client:
        async with client.stream("GET", url) as resp:
            resp.raise_for_status()
            chunks: list[bytes] = []
            total = 0
            async for ch in resp.aiter_bytes():
                total += len(ch)
                chunks.append(ch)
                if total >= max_bytes:
                    break
            return b"".join(chunks)[:max_bytes].decode(resp.encoding or "utf-8", errors="ignore")


class OpenArchivesDownloader(BaseDownloader):
    platform_id = "open_archives"
    display_name = "Archives & Slides"
    accent_color = "#0EA5E9"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?github\.com/[^/]+/[^/]+/releases/(?:download|tag)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?archive\.org/(?:details|download)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?slideshare\.net/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?speakerdeck\.com/", re.IGNORECASE),
        re.compile(r"^https?://[^\s]+\.(?:rss|xml)(?:\?.*)?$", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp3", "mp4"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_archive_brand(url)
        m_gh = _GH_RELEASE_TAG_RE.match(url.strip())
        if m_gh:
            owner, repo, tag = m_gh.group(1), m_gh.group(2), m_gh.group(3)
            title, assets = await _fetch_github_release_assets(owner, repo, tag, ctx.proxy_url)
            qualities = [
                QualityOption(
                    id=str(idx),
                    label=str(a.get("name") or f"Asset {idx + 1}")[:48],
                    ext=Path(str(a.get("name") or "")).suffix.lstrip(".") or "bin",
                    filesize_mb=round(int(a.get("size") or 0) / (1024 * 1024), 2) if a.get("size") else None,
                    is_exact_size=bool(a.get("size")),
                )
                for idx, a in enumerate(assets[:8])
            ]
            return MediaMetadata(
                platform=self.platform_id,
                media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
                title=title[:140],
                source_url=url,
                author=f"{owner}/{repo}",
                qualities=qualities or [QualityOption(id="best", label="Release Archive", ext="zip")],
                extra={"assets": [str(a["browser_download_url"]) for a in assets[:8]]},
            )

        if url.lower().split("?", 1)[0].endswith((".rss", ".xml")):
            body = await _fetch_rss_limited(url, ctx.proxy_url)
            encl = _ENCLOSURE_RE.search(body)
            title_m = _RSS_TITLE_RE.search(body)
            title = html.unescape(title_m.group(1).strip()) if title_m else "RSS Podcast Episode"
            media_url = html.unescape(encl.group(1).strip()) if encl else ""
            return MediaMetadata(
                platform=self.platform_id,
                media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
                title=title[:140],
                source_url=url,
                author="RSS Feed",
                qualities=[QualityOption(id="best", label="آخرین اپیزود (RSS)", ext="mp3")],
                extra={"direct_url": media_url},
            )

        if "/releases/download/" in url.lower():
            fname = sanitize_filename(Path(urlparse(url).path).name, fallback="release.bin")
            return MediaMetadata(
                platform=self.platform_id,
                media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
                title=fname,
                source_url=url,
                author="GitHub Release",
                qualities=[QualityOption(id="best", label=fname[:48], ext=Path(fname).suffix.lstrip(".") or "bin")],
            )

        og_title, og_image, _ = await fetch_og_metadata(url, proxy_url=ctx.proxy_url)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=(og_title or brand)[:140],
            source_url=url,
            author=brand,
            thumbnail_url=og_image,
            qualities=[QualityOption(id="best", label=f"فایل اصلی ({brand})", ext="mp4" if "archive.org" in url.lower() else "pdf")],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
        max_bytes = max(1, cap_mb) * 1024 * 1024
        target_url: str | None = None
        title = _detect_archive_brand(req.url)

        m_gh = _GH_RELEASE_TAG_RE.match(req.url.strip())
        if m_gh:
            owner, repo, tag = m_gh.group(1), m_gh.group(2), m_gh.group(3)
            title, assets = await _fetch_github_release_assets(owner, repo, tag, ctx.proxy_url)
            if not assets:
                raise ValueError("فایل قابل دانلودی در این Release یافت نشد.")
            idx = int(req.quality) if req.quality.isdigit() and int(req.quality) < len(assets) else 0
            target_url = str(assets[idx]["browser_download_url"])
            title = str(assets[idx].get("name") or title)
        elif "/releases/download/" in req.url.lower():
            target_url = req.url
            title = sanitize_filename(Path(urlparse(req.url).path).name, fallback="release.bin")
        elif req.url.lower().split("?", 1)[0].endswith((".rss", ".xml")):
            body = await _fetch_rss_limited(req.url, ctx.proxy_url)
            encl = _ENCLOSURE_RE.search(body)
            if not encl:
                raise ValueError("فایل رسانه‌ای (enclosure) در این فید RSS یافت نشد.")
            target_url = html.unescape(encl.group(1).strip())
            title_m = _RSS_TITLE_RE.search(body)
            if title_m:
                title = html.unescape(title_m.group(1).strip())[:120]

        if target_url:
            if not await asyncio.to_thread(is_safe_public_url, target_url):
                raise ValueError("آدرس فایل ناامن یا مسدود است.")
            await progress(25, "downloading")
            ext = Path(urlparse(target_url).path).suffix.lower() or ".bin"
            fname = sanitize_filename(title if title.lower().endswith(ext) else f"{title}{ext}", fallback=f"archive{ext}")
            dest = ctx.work_dir / fname
            async with build_safe_http_client(timeout=httpx.Timeout(60.0, connect=10.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, target_url, dest, max_bytes=max_bytes, reject_html=True)
            mtype = "audio" if ext in (".mp3", ".m4a", ".ogg", ".wav") else "document"
            return DownloadResult(file_path=dest, media_type=mtype, title=title)

        return await run_ytdlp_pipeline(req.url, req, ctx, progress, format_spec="best", default_title=title)

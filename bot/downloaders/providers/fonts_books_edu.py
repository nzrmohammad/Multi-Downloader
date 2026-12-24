"""Google Fonts, Project Gutenberg books, MIT OpenCourseWare & PeerTube plugin."""
from __future__ import annotations

import asyncio
import hashlib
import re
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
from bot.downloaders.ytdlp_helper import run_ytdlp_pipeline
from bot.services.app_settings_service import get_cached_store_settings

_GFONT_RE = re.compile(r"(?:https?://)?fonts\.google\.com/specimen/([^/?#]+)", re.IGNORECASE)
_GUTENBERG_RE = re.compile(r"(?:https?://)?(?:www\.)?gutenberg\.org/ebooks/(\d+)", re.IGNORECASE)
_CSS_FONT_URL_RE = re.compile(r"url\((https://fonts\.gstatic\.com/[^)]+\.(?:ttf|woff2))\)", re.IGNORECASE)


def _detect_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    if "fonts.google.com" in host:
        return "Google Fonts"
    if "gutenberg.org" in host:
        return "Project Gutenberg"
    if "ocw.mit.edu" in host:
        return "MIT OCW"
    return "PeerTube"


async def _resolve_google_font(family: str, proxy_url: str | None) -> tuple[str | None, str]:
    clean_name = family.replace("+", " ").strip()
    css_url = f"https://fonts.googleapis.com/css2?family={quote(clean_name)}&display=swap"
    async with build_safe_http_client(
        timeout=httpx.Timeout(15.0, connect=6.0),
        proxy_url=proxy_url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
    ) as client:
        resp = await client.get(css_url)
        if resp.status_code >= 400:
            return None, clean_name
        m = _CSS_FONT_URL_RE.search(resp.text)
        return (m.group(1) if m else None), clean_name


class FontsBooksEduDownloader(BaseDownloader):
    platform_id = "fonts_books"
    display_name = "Fonts & Open Edu"
    accent_color = "#14B8A6"
    supported_patterns = (
        re.compile(r"(?:https?://)?fonts\.google\.com/specimen/[^/?#]+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?gutenberg\.org/ebooks/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?ocw\.mit\.edu/courses/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:framatube\.org|tilvids\.com|peertube\.[a-z0-9.-]+)/w/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=False,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_brand(url)
        m_gf = _GFONT_RE.match(url.strip())
        if m_gf:
            font_url, fam = await _resolve_google_font(m_gf.group(1), ctx.proxy_url)
            ext = "ttf" if (font_url and font_url.endswith(".ttf")) else "woff2"
            return MediaMetadata(
                platform=self.platform_id,
                media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
                title=f"Font: {fam}",
                source_url=url,
                author="Google Fonts",
                qualities=[QualityOption(id="best", label=f"فایل فونت ({ext.upper()})", ext=ext)],
                extra={"direct_url": font_url or ""},
            )
        m_gb = _GUTENBERG_RE.match(url.strip())
        if m_gb:
            book_id = m_gb.group(1)
            return MediaMetadata(
                platform=self.platform_id,
                media_id=f"gb_{book_id}",
                title=f"Gutenberg Book #{book_id}",
                source_url=url,
                author="Project Gutenberg",
                qualities=[
                    QualityOption(id="epub", label="کتاب الکترونیک EPUB", ext="epub"),
                    QualityOption(id="txt", label="متن ساده TXT", ext="txt"),
                ],
            )
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=f"{brand} Media",
            source_url=url,
            author=brand,
            qualities=[QualityOption(id="best", label=f"کیفیت اصلی ({brand})", ext="mp4")],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
        max_bytes = max(1, cap_mb) * 1024 * 1024

        m_gf = _GFONT_RE.match(req.url.strip())
        if m_gf:
            font_url, fam = await _resolve_google_font(m_gf.group(1), ctx.proxy_url)
            if not font_url or not await asyncio.to_thread(is_safe_public_url, font_url):
                raise ValueError("فایل فونت قابل دریافت نبود.")
            ext = ".ttf" if font_url.endswith(".ttf") else ".woff2"
            dest = ctx.work_dir / sanitize_filename(f"{fam}{ext}", fallback=f"font{ext}")
            await progress(30, "downloading")
            async with build_safe_http_client(timeout=httpx.Timeout(20.0, connect=8.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, font_url, dest, max_bytes=min(max_bytes, 20 * 1024 * 1024), reject_html=True)
            return DownloadResult(file_path=dest, media_type="document", title=f"{fam}{ext}")

        m_gb = _GUTENBERG_RE.match(req.url.strip())
        if m_gb:
            book_id = m_gb.group(1)
            want_txt = req.quality == "txt"
            book_url = (
                f"https://www.gutenberg.org/cache/epub/{book_id}/pg{book_id}.txt"
                if want_txt
                else f"https://www.gutenberg.org/ebooks/{book_id}.epub.noimages"
            )
            ext = ".txt" if want_txt else ".epub"
            dest = ctx.work_dir / f"gutenberg_{book_id}{ext}"
            await progress(30, "downloading")
            async with build_safe_http_client(timeout=httpx.Timeout(30.0, connect=8.0), proxy_url=ctx.proxy_url) as client:
                await stream_url_to_file(client, book_url, dest, max_bytes=max_bytes, reject_html=not want_txt)
            return DownloadResult(file_path=dest, media_type="document", title=f"Gutenberg #{book_id}{ext}")

        return await run_ytdlp_pipeline(req.url, req, ctx, progress, format_spec="best", default_title=_detect_brand(req.url))

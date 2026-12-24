"""Free, legal stock photo & video downloader plugin (Pexels, Unsplash, Pixabay, Coverr, Mixkit, Wikimedia, NASA)."""
from __future__ import annotations

import asyncio
import hashlib
import mimetypes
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
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.providers.direct_file import (
    build_safe_http_client,
    is_safe_public_url,
    sanitize_filename,
    stream_url_to_file,
)
from bot.downloaders.ytdlp_helper import fetch_og_metadata, run_ytdlp_pipeline
from bot.services.app_settings_service import get_cached_store_settings

_NASA_ID_RE = re.compile(r"images\.nasa\.gov/details/([^/?#]+)", re.IGNORECASE)
_WIKI_FILE_RE = re.compile(r"commons\.wikimedia\.org/wiki/(File:[^?#]+)", re.IGNORECASE)
_VIDEO_EXTS = (".mp4", ".webm", ".mov", ".m3u8")


def _detect_stock_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    for key, label in (
        ("pexels.com", "Pexels"),
        ("unsplash.com", "Unsplash"),
        ("pixabay.com", "Pixabay"),
        ("coverr.co", "Coverr"),
        ("mixkit.co", "Mixkit"),
        ("wikimedia.org", "Wikimedia"),
        ("nasa.gov", "NASA"),
    ):
        if key in host:
            return label
    return "Free Stock"


def _ext_from_url_or_type(url: str, fallback: str = ".jpg") -> str:
    path_ext = Path(urlparse(url).path).suffix.lower()
    if path_ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm", ".mov"):
        return path_ext
    guessed = mimetypes.guess_extension(mimetypes.guess_type(url)[0] or "")
    return guessed or fallback


async def _resolve_nasa_asset(url: str, proxy_url: str | None) -> tuple[str | None, str | None]:
    m = _NASA_ID_RE.search(url)
    if not m:
        return None, None
    nasa_id = m.group(1)
    async with build_safe_http_client(timeout=httpx.Timeout(15.0, connect=6.0), proxy_url=proxy_url) as client:
        resp = await client.get(f"https://images-api.nasa.gov/asset/{quote(nasa_id)}")
        if resp.status_code >= 400:
            return None, None
    try:
        items = (resp.json().get("collection") or {}).get("items") or []
    except Exception:
        return None, None
    hrefs = [str(it.get("href") or "") for it in items if isinstance(it, dict) and it.get("href")]
    for ext in (".mp4", "~orig.jpg", "~large.jpg", ".jpg", ".png"):
        for h in hrefs:
            if h.lower().endswith(ext):
                return h, f"nasa_{nasa_id}"
    return (hrefs[0], f"nasa_{nasa_id}") if hrefs else (None, None)


async def _resolve_wikimedia_asset(url: str, proxy_url: str | None) -> tuple[str | None, str | None]:
    m = _WIKI_FILE_RE.search(url)
    if not m:
        return None, None
    title = m.group(1)
    async with build_safe_http_client(
        timeout=httpx.Timeout(15.0, connect=6.0),
        proxy_url=proxy_url,
        headers={"User-Agent": f"{get_cached_store_settings().app_name or 'MediaPulse'}Bot/1.0"},
    ) as client:
        resp = await client.get(
            "https://commons.wikimedia.org/w/api.php",
            params={"action": "query", "titles": title, "prop": "imageinfo", "iiprop": "url|mime", "format": "json"},
        )
        if resp.status_code >= 400:
            return None, None
    try:
        pages = ((resp.json().get("query") or {}).get("pages")) or {}
    except Exception:
        return None, None
    for page in pages.values():
        infos = page.get("imageinfo") or []
        if infos and infos[0].get("url"):
            return str(infos[0]["url"]), str(page.get("title") or title)
    return None, None


async def _resolve_official_stock_api(url: str, proxy_url: str | None) -> tuple[str | None, str | None, str | None]:
    """Use configured Pexels / Unsplash / Pixabay official API keys when available."""
    store = get_cached_store_settings()
    low = url.lower()

    if "pexels.com" in low and store.pexels_api_key.strip():
        m_id = re.search(r"(\d+)/?(?:[?#]|$)", url)
        if m_id:
            item_id = m_id.group(1)
            is_vid = "/video/" in low
            endpoint = f"https://api.pexels.com/videos/videos/{item_id}" if is_vid else f"https://api.pexels.com/v1/photos/{item_id}"
            async with build_safe_http_client(
                timeout=httpx.Timeout(12.0, connect=6.0),
                proxy_url=proxy_url,
                headers={"Authorization": store.pexels_api_key.strip()},
            ) as client:
                r = await client.get(endpoint)
                if r.status_code == 200:
                    data = r.json()
                    if is_vid:
                        files = sorted(data.get("video_files") or [], key=lambda x: int(x.get("width") or 0), reverse=True)
                        link = files[0].get("link") if files else None
                        return str(link) if link else None, f"Pexels Video #{item_id}", data.get("image")
                    src = data.get("src") or {}
                    return src.get("original") or src.get("large2x"), data.get("alt") or f"Pexels #{item_id}", src.get("medium")

    if "unsplash.com/photos/" in low and store.unsplash_api_key.strip():
        slug = url.rstrip("/").split("/")[-1].split("?", 1)[0]
        photo_id = slug.split("-")[-1]
        if photo_id:
            async with build_safe_http_client(
                timeout=httpx.Timeout(12.0, connect=6.0),
                proxy_url=proxy_url,
                headers={"Authorization": f"Client-ID {store.unsplash_api_key.strip()}"},
            ) as client:
                r = await client.get(f"https://api.unsplash.com/photos/{quote(photo_id)}")
                if r.status_code == 200:
                    data = r.json()
                    urls = data.get("urls") or {}
                    return urls.get("full") or urls.get("regular"), data.get("alt_description") or f"Unsplash #{photo_id}", urls.get("small")

    if "pixabay.com/" in low and store.pixabay_api_key.strip():
        m_id = re.search(r"-(\d+)/?(?:[?#]|$)", url)
        if m_id:
            item_id = m_id.group(1)
            is_vid = "/videos/" in low
            endpoint = "https://pixabay.com/api/videos/" if is_vid else "https://pixabay.com/api/"
            async with build_safe_http_client(timeout=httpx.Timeout(12.0, connect=6.0), proxy_url=proxy_url) as client:
                r = await client.get(endpoint, params={"key": store.pixabay_api_key.strip(), "id": item_id})
                if r.status_code == 200:
                    hits = r.json().get("hits") or []
                    if hits:
                        h = hits[0]
                        if is_vid:
                            vids = h.get("videos") or {}
                            best_v = (vids.get("large") or vids.get("medium") or {}).get("url")
                            thumb_v = (vids.get("small") or vids.get("tiny") or {}).get("thumbnail")
                            return best_v, str(h.get("tags") or f"Pixabay Video #{item_id}")[:120], thumb_v
                        return h.get("largeImageURL") or h.get("webformatURL"), str(h.get("tags") or f"Pixabay #{item_id}")[:120], h.get("webformatURL")
    return None, None, None


class FreeStockDownloader(BaseDownloader):
    platform_id = "free_stock"
    display_name = "Free Stock"
    accent_color = "#10B981"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?pexels\.com/(?:photo|video)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?unsplash\.com/photos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?pixabay\.com/(?:photos|videos|illustrations|vectors)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?coverr\.co/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?mixkit\.co/free-stock-(?:video|music)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?commons\.wikimedia\.org/wiki/File:", re.IGNORECASE),
        re.compile(r"(?:https?://)?images\.nasa\.gov/details/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "gif", "thumbnail"),
    )

    async def _resolve_direct(self, url: str, proxy_url: str | None) -> tuple[str | None, str, str | None]:
        brand = _detect_stock_brand(url)
        if "nasa.gov" in url.lower():
            asset_url, title = await _resolve_nasa_asset(url, proxy_url)
            if asset_url:
                return asset_url, title or brand, asset_url if not asset_url.lower().endswith(_VIDEO_EXTS) else None
        if "wikimedia.org" in url.lower():
            asset_url, title = await _resolve_wikimedia_asset(url, proxy_url)
            if asset_url:
                return asset_url, title or brand, asset_url if not asset_url.lower().endswith(_VIDEO_EXTS) else None
        try:
            api_url, api_title, api_thumb = await _resolve_official_stock_api(url, proxy_url)
            if api_url:
                return api_url, (api_title or f"{brand} Media")[:140], api_thumb
        except Exception as exc:
            import logging

            logging.getLogger(__name__).debug("Stock API resolve fallback for %s: %s", brand, exc)
        og_title, og_image, og_video = await fetch_og_metadata(url, proxy_url=proxy_url)
        target = og_video or og_image
        return target, (og_title or f"{brand} Media")[:140], og_image

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_stock_brand(url)
        target, title, thumb = await self._resolve_direct(url, ctx.proxy_url)
        is_video = bool(
            (target and target.lower().split("?", 1)[0].endswith(_VIDEO_EXTS))
            or "/video" in url.lower()
        )
        ext = "mp4" if is_video else _ext_from_url_or_type(target or "", ".jpg").lstrip(".")
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=title,
            source_url=url,
            author=brand,
            thumbnail_url=thumb,
            qualities=[QualityOption(id="best", label=f"کیفیت اصلی ({brand})", ext=ext)],
            extra={"direct_url": target or ""},
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
        max_bytes = max(1, cap_mb) * 1024 * 1024
        target, title, _ = await self._resolve_direct(req.url, ctx.proxy_url)

        if target and await asyncio.to_thread(is_safe_public_url, target):
            clean_path = target.lower().split("?", 1)[0]
            if clean_path.endswith(".m3u8"):
                return await run_ytdlp_pipeline(target, req, ctx, progress, format_spec="best", default_title=title)

            await progress(25, "downloading")
            is_vid = clean_path.endswith((".mp4", ".webm", ".mov"))
            ext = _ext_from_url_or_type(target, ".mp4" if is_vid else ".jpg")
            fname = sanitize_filename(f"{title}{ext}", fallback=f"stock{ext}", max_len=80)
            dest = ctx.work_dir / fname
            async with build_safe_http_client(
                timeout=httpx.Timeout(45.0, connect=10.0),
                proxy_url=ctx.proxy_url,
                headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"},
            ) as client:
                await stream_url_to_file(client, target, dest, max_bytes=max_bytes, reject_html=True)
            await progress(85, "converting")
            if is_vid and req.target_format not in ("original", ""):
                out_path, mtype = await convert_media(dest, req.target_format, ctx.work_dir, privacy_clean=req.privacy_clean)
                return DownloadResult(file_path=out_path, media_type=mtype, title=title)
            return DownloadResult(file_path=dest, media_type="video" if is_vid else "photo", title=title)

        return await run_ytdlp_pipeline(req.url, req, ctx, progress, format_spec="best", default_title=title)

"""Pinterest image & video pin downloader plugin."""
from __future__ import annotations

import html
import re
from pathlib import Path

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
from bot.downloaders.ytdlp_helper import download_with_ytdlp, extract_ytdlp_info

_PIN_ID_RE = re.compile(r"/pin/(\d+)", re.IGNORECASE)
_OG_IMAGE_RE = re.compile(r'<meta\s+(?:property|name)="og:image"\s+content="([^"]+)"', re.IGNORECASE)
_OG_TITLE_RE = re.compile(r'<meta\s+(?:property|name)="og:title"\s+content="([^"]+)"', re.IGNORECASE)


class PinterestDownloader(BaseDownloader):
    platform_id = "pinterest"
    display_name = "Pinterest"
    accent_color = "#E60023"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:[a-z]{2}\.)?pinterest\.(?:com|de|fr|co\.uk)/pin/", re.IGNORECASE),
        re.compile(r"(?:https?://)?pin\.it/[A-Za-z0-9]+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "video_note"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _PIN_ID_RE.search(url)
        media_id = m.group(1) if m else str(abs(hash(url)))
        title = "Pinterest Pin"
        thumb = None
        try:
            info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
        except Exception:
            async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
                r = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
                tm = _OG_TITLE_RE.search(r.text)
                im = _OG_IMAGE_RE.search(r.text)
                if tm:
                    title = html.unescape(tm.group(1))[:140]
                if im:
                    thumb = html.unescape(im.group(1))

        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            qualities=[
                QualityOption(id="best", label="کیفیت اصلی (ویدیو / تصویر HD)", ext="mp4"),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3"),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        await progress(15, "extracting")
        try:
            raw_path, info = await download_with_ytdlp(
                req.url,
                ctx.work_dir,
                format_spec="bestvideo+bestaudio/best",
                proxy_url=ctx.proxy_url,
                progress_cb=progress,
            )
            title = str(info.get("title") or "Pinterest Video")[:120]
            final_path, media_type = await convert_media(
                raw_path,
                req.target_format,
                ctx.work_dir,
                title=title,
                trim_start=req.trim_start,
                trim_end=req.trim_end,
                compress_mb=req.compress_mb,
            )
            return DownloadResult(file_path=final_path, media_type=media_type, title=title)
        except Exception as exc:
            # Fallback to high-res image pin download
            meta = req.metadata or await self.extract(req.url, ctx)
            if not meta.thumbnail_url:
                raise RuntimeError("رسانه‌ای در این پین یافت نشد.") from exc
            img_path = ctx.work_dir / f"{meta.media_id}.jpg"
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                resp = await client.get(meta.thumbnail_url)
                resp.raise_for_status()
                Path(img_path).write_bytes(resp.content)
            await progress(95, "uploading")
            return DownloadResult(file_path=img_path, media_type="photo", title=meta.title)

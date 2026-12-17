"""Twitter / X downloader plugin."""
from __future__ import annotations

import re
from typing import Any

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
from bot.downloaders.fallback_engine import _stream_to_file
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.providers.direct_file import _assert_safe_redirect_target
from bot.downloaders.ytdlp_helper import download_thumbnail, extract_ytdlp_info, run_ytdlp_pipeline

_X_ID_RE = re.compile(r"/status/(\d+)", re.IGNORECASE)


async def _fetch_fxtwitter(url: str, proxy_url: str | None = None) -> dict[str, Any] | None:
    """Fallback public FxTwitter API extractor when yt-dlp X guest-token extraction fails."""
    m = _X_ID_RE.search(url)
    if not m:
        return None
    api_url = f"https://api.fxtwitter.com/i/status/{m.group(1)}"
    kwargs: dict[str, Any] = {
        "timeout": httpx.Timeout(20.0, connect=8.0),
        "follow_redirects": True,
        "event_hooks": {"request": [_assert_safe_redirect_target]},
    }
    if proxy_url:
        kwargs["proxy"] = proxy_url
    try:
        async with httpx.AsyncClient(**kwargs) as client:
            resp = await client.get(api_url, headers={"Accept": "application/json"})
            if resp.status_code != 200:
                return None
            payload = resp.json()
            tweet = payload.get("tweet")
            return tweet if isinstance(tweet, dict) else None
    except Exception:
        return None


class TwitterDownloader(BaseDownloader):
    platform_id = "twitter"
    display_name = "Twitter / X"
    accent_color = "#1DA1F2"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.|mobile\.)?(?:twitter\.com|x\.com)/[^/]+/status/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?t\.co/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "gif", "mp3", "m4a", "voice", "video_note", "webm_sticker"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _X_ID_RE.search(url)
        try:
            info = await extract_ytdlp_info(url, cookies_file=ctx.cookies_file, proxy_url=ctx.proxy_url)
            media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
            title = str(info.get("title") or "X / Twitter Video")[:140]
            author = str(info.get("uploader") or info.get("uploader_id") or "")
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
        except Exception as exc:
            tweet = await _fetch_fxtwitter(url, ctx.proxy_url)
            if tweet is None:
                raise exc
            media = tweet.get("media") or {}
            videos = media.get("videos") or []
            photos = media.get("photos") or []
            media_id = str(tweet.get("id") or (m.group(1) if m else abs(hash(url))))
            author_obj = tweet.get("author") or {}
            author = str(author_obj.get("screen_name") or author_obj.get("name") or "")
            title = str(tweet.get("text") or f"X Media ({author or media_id})")[:140]
            thumb = (videos[0].get("thumbnail_url") if videos else None) or (photos[0].get("url") if photos else None)
            duration = int(videos[0].get("duration") or 0) or None if videos else None

        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            author=author,
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(id="best", label="بهترین کیفیت (1080p)", ext="mp4"),
                QualityOption(id="720p", label="720p HD", ext="mp4"),
                QualityOption(id="480p", label="480p سبک", ext="mp4"),
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3"),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if req.quality == "720p":
            fmt = "best[height<=720]/bestvideo[height<=720]+bestaudio/best"
        elif req.quality == "480p":
            fmt = "best[height<=480]/bestvideo[height<=480]+bestaudio/best"
        elif req.quality == "audio" or req.target_format in ("mp3", "m4a", "flac", "voice"):
            fmt = "bestaudio/best"
            if req.target_format == "original":
                req.target_format = "mp3"
        else:
            fmt = "bestvideo+bestaudio/best[ext=mp4]/best"

        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec=fmt,
                default_title="X Media",
                use_cookies=True,
            )
        except Exception as exc:
            tweet = await _fetch_fxtwitter(req.url, ctx.proxy_url)
            if tweet is None:
                raise exc
            media = tweet.get("media") or {}
            videos = media.get("videos") or []
            photos = media.get("photos") or []
            media_url = (videos[0].get("url") if videos else None) or (photos[0].get("url") if photos else None)
            if not media_url:
                raise exc
            ext = "mp4" if videos else "jpg"
            raw_path = ctx.work_dir / f"fxtwitter.{ext}"
            kwargs: dict[str, Any] = {
                "timeout": httpx.Timeout(45.0, connect=10.0),
                "event_hooks": {"request": [_assert_safe_redirect_target]},
            }
            if ctx.proxy_url:
                kwargs["proxy"] = ctx.proxy_url
            async with httpx.AsyncClient(**kwargs) as client:
                await _stream_to_file(client, media_url, raw_path)
            author_obj = tweet.get("author") or {}
            author = str(author_obj.get("screen_name") or author_obj.get("name") or "")
            title = str(tweet.get("text") or "X Media")[:120]
            thumb_url = (videos[0].get("thumbnail_url") if videos else None) or (photos[0].get("url") if photos else None)
            cover = await download_thumbnail(thumb_url, ctx.work_dir / "cover.jpg", proxy_url=ctx.proxy_url)
            final_path, media_type = await convert_media(
                raw_path,
                req.target_format,
                ctx.work_dir,
                title=title,
                artist=author,
                cover_path=cover,
                trim_start=req.trim_start,
                trim_end=req.trim_end,
                compress_mb=req.compress_mb,
                watermark_text=req.watermark_text,
                audio_fx=req.audio_fx,
                privacy_clean=req.privacy_clean,
                gif_caption=req.gif_caption,
            )
            await progress(95, "uploading")
            return DownloadResult(
                file_path=final_path,
                media_type=media_type,
                title=title,
                duration_sec=(int(videos[0].get("duration") or 0) or None) if videos else None,
                thumbnail_path=cover,
                performer=author or None,
            )

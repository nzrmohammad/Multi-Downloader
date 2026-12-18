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
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.providers.direct_file import build_safe_http_client, stream_url_to_file
from bot.downloaders.ytdlp_helper import (
    download_thumbnail,
    estimate_quality_sizes,
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    probe_url_size_mb,
    run_ytdlp_pipeline,
)
from bot.services.app_settings_service import get_cached_store_settings

_X_ID_RE = re.compile(r"/status/(\d+)", re.IGNORECASE)


def _normalize_fx_tweet(tweet: dict[str, Any]) -> dict[str, Any] | None:
    media = tweet.get("media") or {}
    videos = list(media.get("videos") or [])
    photos = list(media.get("photos") or [])
    if not videos and not photos:
        quote = tweet.get("quote") or {}
        q_media = quote.get("media") or {}
        videos = list(q_media.get("videos") or [])
        photos = list(q_media.get("photos") or [])
    if not videos and not photos:
        return None
    author_obj = tweet.get("author") or {}
    return {
        "id": str(tweet.get("id") or ""),
        "text": str(tweet.get("text") or ""),
        "author": str(author_obj.get("screen_name") or author_obj.get("name") or ""),
        "videos": [{"url": v.get("url"), "thumbnail_url": v.get("thumbnail_url"), "duration": v.get("duration")} for v in videos if v.get("url")],
        "photos": [{"url": p.get("url")} for p in photos if p.get("url")],
    }


async def _fetch_fxtwitter(url: str, proxy_url: str | None = None) -> dict[str, Any] | None:
    """Fallback public FxTwitter -> VxTwitter API extractor for X/Twitter media (including NSFW/GIF/Quote)."""
    m = _X_ID_RE.search(url)
    if not m:
        return None
    status_id = m.group(1)
    async with build_safe_http_client(
        timeout=httpx.Timeout(18.0, connect=8.0),
        proxy_url=proxy_url,
        headers={"Accept": "application/json", "User-Agent": "MediaPulseBot/1.0"},
    ) as client:
        try:
            resp = await client.get(f"https://api.fxtwitter.com/i/status/{status_id}")
            if resp.status_code == 200:
                tweet = (resp.json() or {}).get("tweet")
                if isinstance(tweet, dict):
                    norm = _normalize_fx_tweet(tweet)
                    if norm:
                        return norm
        except Exception:
            pass

        try:
            resp = await client.get(f"https://api.vxtwitter.com/i/status/{status_id}")
            if resp.status_code == 200:
                data = resp.json() or {}
                ext = data.get("media_extended") or []
                videos = [
                    {
                        "url": item.get("url"),
                        "thumbnail_url": item.get("thumbnail_url"),
                        "duration": item.get("duration_millis", 0) / 1000 if item.get("duration_millis") else None,
                    }
                    for item in ext
                    if item.get("type") in ("video", "gif") and item.get("url")
                ]
                photos = [{"url": item.get("url")} for item in ext if item.get("type") == "image" and item.get("url")]
                if videos or photos:
                    return {
                        "id": str(data.get("tweetID") or status_id),
                        "text": str(data.get("text") or ""),
                        "author": str(data.get("user_screen_name") or data.get("user_name") or ""),
                        "videos": videos,
                        "photos": photos,
                    }
        except Exception:
            pass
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
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(url, cookies_file=ctx.cookies_file, proxy_url=ctx.proxy_url)
            media_id = str(info.get("id") or (m.group(1) if m else abs(hash(url))))
            title = str(info.get("title") or "X / Twitter Video")[:140]
            author = str(info.get("uploader") or info.get("uploader_id") or "")
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
            sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        except Exception as exc:
            tweet = await _fetch_fxtwitter(url, ctx.proxy_url)
            if tweet is None:
                raise exc
            videos = tweet.get("videos") or []
            photos = tweet.get("photos") or []
            media_id = str(tweet.get("id") or (m.group(1) if m else abs(hash(url))))
            author = str(tweet.get("author") or "")
            title = str(tweet.get("text") or f"X Media ({author or media_id})")[:140]
            thumb = (videos[0].get("thumbnail_url") if videos else None) or (photos[0].get("url") if photos else None)
            duration = int(videos[0].get("duration") or 0) or None if videos else None
            direct_url = (videos[0].get("url") if videos else None) or (photos[0].get("url") if photos else None)
            exact_mb = await probe_url_size_mb(direct_url, proxy_url=ctx.proxy_url)
            if exact_mb is not None:
                sizes = {"best": exact_mb, "1080p": exact_mb, "720p": round(exact_mb * 0.65, 2), "480p": round(exact_mb * 0.4, 2)}
                exact_flags = {"best": True, "1080p": True}
                if duration:
                    sizes["audio"] = estimate_quality_sizes({"duration": duration}).get("audio")
            elif duration:
                sizes = estimate_quality_sizes({"duration": duration})

        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            author=author,
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=[
                QualityOption(
                    id="best",
                    label="1080p",
                    ext="mp4",
                    filesize_mb=sizes.get("best") or sizes.get("1080p"),
                    is_exact_size=bool(exact_flags.get("best") or exact_flags.get("1080p")),
                ),
                QualityOption(
                    id="720p",
                    label="720p HD",
                    ext="mp4",
                    filesize_mb=sizes.get("720p"),
                    is_exact_size=bool(exact_flags.get("720p")),
                ),
                QualityOption(
                    id="480p",
                    label="480p سبک",
                    ext="mp4",
                    filesize_mb=sizes.get("480p"),
                    is_exact_size=bool(exact_flags.get("480p")),
                ),
                QualityOption(
                    id="audio",
                    label="فقط صدا (MP3)",
                    ext="mp3",
                    filesize_mb=sizes.get("audio"),
                    is_exact_size=bool(exact_flags.get("audio")),
                ),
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
            videos = tweet.get("videos") or []
            photos = tweet.get("photos") or []
            media_url = (videos[0].get("url") if videos else None) or (photos[0].get("url") if photos else None)
            if not media_url:
                raise exc
            ext = "mp4" if videos else "jpg"
            raw_path = ctx.work_dir / f"fxtwitter.{ext}"
            cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
            async with build_safe_http_client(
                timeout=httpx.Timeout(45.0, connect=10.0),
                proxy_url=ctx.proxy_url,
            ) as client:
                await stream_url_to_file(
                    client,
                    media_url,
                    raw_path,
                    max_bytes=max(1, cap_mb) * 1024 * 1024,
                )
            author = str(tweet.get("author") or "")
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

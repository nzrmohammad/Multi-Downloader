"""Extended video, audio & social platforms powered by yt-dlp (DRY single plugin)."""
from __future__ import annotations

import hashlib
import re
from urllib.parse import urlparse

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
from bot.downloaders.ytdlp_helper import (
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    run_ytdlp_pipeline,
)

_AUDIO_ONLY_HOSTS = ("bandcamp.com", "mixcloud.com", "audiomack.com")
_BRAND_MAP: tuple[tuple[str, str], ...] = (
    ("kick.com", "Kick"),
    ("rumble.com", "Rumble"),
    ("odysee.com", "Odysee"),
    ("bitchute.com", "BitChute"),
    ("bandcamp.com", "Bandcamp"),
    ("mixcloud.com", "Mixcloud"),
    ("audiomack.com", "Audiomack"),
    ("vkvideo.ru", "VK Video"),
    ("vk.com", "VK Video"),
    ("rutube.ru", "Rutube"),
    ("ok.ru", "OK.ru"),
    ("imgur.com", "Imgur"),
    ("giphy.com", "Giphy"),
    ("tenor.com", "Tenor"),
    ("streamable.com", "Streamable"),
    ("bsky.app", "Bluesky"),
    ("tumblr.com", "Tumblr"),
    ("linkedin.com", "LinkedIn"),
    ("namasha.com", "Namasha"),
    ("tamasha.com", "Tamasha"),
)


def _detect_brand(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    for key, label in _BRAND_MAP:
        if key in host:
            return label
    return "Social Video"


class SocialVideoExtraDownloader(BaseDownloader):
    platform_id = "social_video_extra"
    display_name = "Video & Social"
    accent_color = "#F43F5E"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?kick\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?rumble\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?odysee\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?bitchute\.com/video/", re.IGNORECASE),
        re.compile(r"(?:https?://)?[a-z0-9-]+\.bandcamp\.com/(?:track|album)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?mixcloud\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?audiomack\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.|m\.)?(?:vk\.com/video|vkvideo\.ru/)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?rutube\.ru/video/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.|m\.)?ok\.ru/video/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.|i\.)?imgur\.com/(?:gallery/|a/)?(?!search\b|about\b|tos\b|upload\b|register\b|signin\b|privacy\b|blog\b)[A-Za-z0-9]{5,}", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.|media\.)?giphy\.com/(?:gifs|media|clips)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?tenor\.com/view/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?streamable\.com/[A-Za-z0-9]+", re.IGNORECASE),
        re.compile(r"(?:https?://)?bsky\.app/profile/[^/]+/post/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?(?:[a-z0-9-]+\.)?tumblr\.com/post/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/(?:posts|feed/update)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?namasha\.com/v/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:www\.)?tamasha\.com/v/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=True,
        supports_auth_options=False,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "gif", "thumbnail"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        brand = _detect_brand(url)
        info = await extract_ytdlp_info(url, proxy_url=ctx.proxy_url)
        sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        host = (urlparse(url).hostname or "").lower()
        is_audio = any(h in host for h in _AUDIO_ONLY_HOSTS)
        if is_audio:
            qualities = [
                QualityOption(id="audio", label="صوت (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"]),
            ]
        else:
            heights = {int(f["height"]) for f in (info.get("formats") or []) if isinstance(f, dict) and f.get("height")}
            qualities = []
            for label_id, h_num, label_txt in (
                ("1080p", 1080, "1080p Full HD"),
                ("720p", 720, "720p HD"),
                ("480p", 480, "480p"),
            ):
                if not heights or any(h >= h_num - 40 for h in heights):
                    qualities.append(
                        QualityOption(
                            id=label_id,
                            label=label_txt,
                            ext="mp4",
                            filesize_mb=sizes.get(label_id),
                            is_exact_size=exact_flags[label_id],
                        )
                    )
            if not qualities:
                qualities.append(QualityOption(id="best", label="بهترین کیفیت موجود", ext="mp4"))
            qualities.append(
                QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=exact_flags["audio"])
            )
        return MediaMetadata(
            platform=self.platform_id,
            media_id=str(info.get("id") or hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:14]),
            title=str(info.get("title") or f"{brand} Media")[:140],
            source_url=url,
            author=str(info.get("uploader") or info.get("creator") or brand),
            thumbnail_url=info.get("thumbnail"),
            duration_sec=int(info.get("duration") or 0) or None,
            qualities=qualities,
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        host = (urlparse(req.url).hostname or "").lower()
        is_audio_site = any(h in host for h in _AUDIO_ONLY_HOSTS)
        audio_only = is_audio_site or req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        q_map = {
            "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
            "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]/best",
        }
        return await run_ytdlp_pipeline(
            req.url,
            req,
            ctx,
            progress,
            format_spec="bestaudio/best" if audio_only else q_map.get(req.quality, "best"),
            default_title=f"{_detect_brand(req.url)} Media",
        )

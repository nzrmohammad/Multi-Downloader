"""Instagram downloader plugin supporting Reels, Posts, Stories, Highlights & Private Auth Pool."""
from __future__ import annotations

import asyncio
import re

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
    download_carousel_ytdlp,
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    run_ytdlp_pipeline,
)
from bot.services.proxy_service import is_auth_or_session_error, is_ip_block_error

_IG_STORY_OR_HIGHLIGHT_RE = re.compile(r"instagram\.com/(stories|s)/", re.IGNORECASE)
_IG_SHORTCODE_RE = re.compile(r"instagram\.com/(?:p|reel|reels|tv|stories/[^/]+)/([A-Za-z0-9_-]+)", re.IGNORECASE)


class InstagramDownloader(BaseDownloader):
    platform_id = "instagram"
    display_name = "Instagram"
    accent_color = "#E1306C"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?instagram\.com/(?:p|reel|reels|tv|stories|s)/", re.IGNORECASE),
        re.compile(
            r"(?:https?://)?(?:www\.)?instagram\.com/(?!p/|reel/|reels/|tv/|stories/|s/|explore/|accounts/|direct/|live/)[A-Za-z0-9._]{1,30}/?(?:\?.*)?$",
            re.IGNORECASE,
        ),
        re.compile(r"(?:https?://)?(?:www\.)?instagr\.am/", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=True,
        supports_auth_options=True,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note", "webm_sticker", "gif", "thumbnail", "pdf"),
    )

    @staticmethod
    def _extract_id(url: str) -> str:
        m = _IG_SHORTCODE_RE.search(url)
        return m.group(1) if m else str(abs(hash(url)) % 10**10)

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        requires_auth = bool(_IG_STORY_OR_HIGHLIGHT_RE.search(url))
        is_carousel = False
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(
                url,
                cookies_file=ctx.cookies_file,
                proxy_url=ctx.proxy_url,
                allow_playlist=True,
            )
            entries = info.get("entries") or []
            is_carousel = len(entries) > 1
            first = entries[0] if entries else info
            title = info.get("title") or first.get("title") or first.get("description") or "Instagram Media"
            thumb = info.get("thumbnail") or first.get("thumbnail")
            duration = int(first.get("duration") or 0) or None
            author = info.get("uploader") or first.get("uploader") or ""
            media_id = str(info.get("id") or self._extract_id(url))
            sizes, exact_flags = estimate_quality_sizes_with_meta(first)
        except Exception as exc:
            if is_ip_block_error(str(exc)) or is_auth_or_session_error(str(exc)):
                raise
            requires_auth = True
            title = "Instagram Media"
            thumb = None
            duration = None
            author = ""
            media_id = self._extract_id(url)

        qualities = [
            QualityOption(id="best", label="بهترین کیفیت اصلی", ext="mp4", filesize_mb=sizes.get("best"), is_exact_size=bool(exact_flags.get("best"))),
            QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=bool(exact_flags.get("720p"))),
            QualityOption(id="audio", label="فقط صدا (MP3)", ext="mp3", filesize_mb=sizes.get("audio"), is_exact_size=bool(exact_flags.get("audio"))),
        ]
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=str(title)[:140],
            source_url=url,
            author=str(author),
            thumbnail_url=thumb,
            duration_sec=duration,
            qualities=qualities,
            is_playlist=is_carousel,
            requires_auth=requires_auth,
            extra={"is_carousel": is_carousel},
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        await progress(10, "extracting")
        fmt_spec = (
            "bestvideo[height<=720]+bestaudio/best[height<=720]/best"
            if req.quality == "720p"
            else "bestvideo+bestaudio/best"
        )
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "flac", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"

        # Multi-slide Carousel support (original MediaGroup or combined PDF)
        if req.target_format in ("original", "pdf") and not audio_only:
            try:
                files, info = await download_carousel_ytdlp(
                    req.url,
                    ctx.work_dir,
                    cookies_file=ctx.cookies_file,
                    proxy_url=ctx.proxy_url,
                )
                if req.target_format == "pdf" and files:
                    from bot.downloaders.media_pipeline import images_to_pdf

                    pdf_path = await asyncio.to_thread(images_to_pdf, files, ctx.work_dir / "carousel.pdf")
                    await progress(95, "uploading")
                    return DownloadResult(file_path=pdf_path, media_type="document", title="Instagram Album PDF")
                if len(files) > 1:
                    if req.privacy_clean:
                        from bot.downloaders.media_pipeline import strip_media_metadata

                        files = [await strip_media_metadata(f, ctx.work_dir) for f in files]
                    title = str(info.get("title") or "Instagram Carousel")[:120]
                    types = [
                        "photo" if f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp") else "video"
                        for f in files
                    ]
                    await progress(95, "uploading")
                    return DownloadResult(
                        file_path=files[0],
                        media_type=types[0],
                        title=title,
                        extra_files=files[1:],
                        extra_media_types=types[1:],
                    )
            except Exception as car_exc:
                if is_ip_block_error(str(car_exc)) or is_auth_or_session_error(str(car_exc)):
                    raise

        target_fmt = "bestaudio/best" if audio_only else fmt_spec
        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec=target_fmt,
                default_title="Instagram Media",
                use_cookies=True,
            )
        except Exception:
            # Public posts/reels can still succeed anonymously if pool cookies are flagged/stale
            is_public_url = not _IG_STORY_OR_HIGHLIGHT_RE.search(req.url)
            if is_public_url and ctx.cookies_file is not None:
                anon_ctx = DownloadContext(
                    work_dir=ctx.work_dir,
                    cookies_file=None,
                    proxy_url=ctx.proxy_url,
                )
                return await run_ytdlp_pipeline(
                    req.url,
                    req,
                    anon_ctx,
                    progress,
                    format_spec=target_fmt,
                    default_title="Instagram Media",
                    use_cookies=False,
                )
            raise

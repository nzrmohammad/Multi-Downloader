"""Age-gated 18+ media downloader plugin (disabled by default via ADULT_ENABLED=false)."""
from __future__ import annotations

import asyncio
import html
import importlib.util
import json
import re
from urllib.parse import parse_qs, urljoin, urlparse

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
    stream_url_to_file,
)
from bot.downloaders.ytdlp_helper import (
    cleanup_partial_files,
    download_thumbnail,
    estimate_quality_sizes_with_meta,
    extract_ytdlp_info,
    run_ytdlp_pipeline,
)
from bot.services.app_settings_service import get_cached_store_settings

_AGE_BYPASS_COOKIES = {
    "age_verified": "1",
    "accessAgeDisclaimerPH": "1",
    "platform": "pc",
    "over18": "1",
}

_STREAM_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r'html5player\.setVideoUrlHigh\(["\']([^"\']+)["\']\)', re.I),
    re.compile(r'html5player\.setVideoHLS\(["\']([^"\']+)["\']\)', re.I),
    re.compile(r'html5player\.setVideoUrlLow\(["\']([^"\']+)["\']\)', re.I),
    re.compile(r'"contentUrl"\s*:\s*"([^"]+)"', re.I),
    re.compile(r'"videoUrl"\s*:\s*"([^"]+)"', re.I),
    re.compile(r'<meta\s+(?:property|name)=["\']og:video(?::secure_url|:url)?["\']\s+content=["\']([^"\']+)["\']', re.I),
    re.compile(r'<source[^>]+src=["\']([^"\']+\.(?:mp4|webm|m3u8)[^"\']*)["\']', re.I),
    re.compile(r'https?://[^\s"\'<>\\]+\.(?:mp4|m3u8)(?:\?[^\s"\'<>\\]*)?', re.I),
)


_PH_VIEWKEY_RE = re.compile(r"pornhub(?:premium)?\.com/(?:view_video\.php\?[^#]*viewkey=|embed/)([A-Za-z0-9]+)", re.I)
_FLASHVARS_RE = re.compile(r"var\s+flashvars_\d+\s*=\s*(\{.*?\});", re.S)


def _adult_probe_urls(url: str) -> list[str]:
    urls: list[str] = []
    ph_m = _PH_VIEWKEY_RE.search(url)
    if ph_m:
        # Pornhub /embed/{viewkey} avoids main page HTML bot checks and exposes flashvars JSON
        urls.append(f"https://www.pornhub.com/embed/{ph_m.group(1)}")
    if url not in urls:
        urls.append(url)
    return urls


async def _fetch_adult_page_html(target_url: str, *, proxy_url: str | None = None) -> str:
    origin = f"{urlparse(target_url).scheme}://{urlparse(target_url).netloc}/"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
        ),
        "Referer": origin,
        "Accept-Language": "en-US,en;q=0.9",
    }
    if not await asyncio.to_thread(is_safe_public_url, target_url):
        raise ValueError("آدرس صفحه عمومی یا مجاز نیست.")
    if importlib.util.find_spec("curl_cffi") is not None:
        try:
            from curl_cffi import requests as cffi_req

            def _get() -> str:
                kw: dict = {
                    "timeout": 20,
                    "impersonate": "chrome",
                    "headers": headers,
                    "cookies": _AGE_BYPASS_COOKIES,
                    "allow_redirects": False,
                }
                if proxy_url:
                    kw["proxies"] = {"http": proxy_url, "https": proxy_url}
                r = cffi_req.get(target_url, **kw)
                if 300 <= r.status_code < 400:
                    raise ValueError("redirect")
                r.raise_for_status()
                return r.text

            return await asyncio.to_thread(_get)
        except Exception:
            pass

    async with build_safe_http_client(
        timeout=httpx.Timeout(20.0, connect=8.0),
        proxy_url=proxy_url,
        headers=headers,
    ) as client:
        resp = await client.get(target_url, cookies=_AGE_BYPASS_COOKIES)
        resp.raise_for_status()
        return resp.text


async def _extract_adult_html_data(
    url: str,
    *,
    proxy_url: str | None = None,
) -> tuple[str | None, str | None, list[str]]:
    """Fallback HTML/embed/flashvars/JSON-LD scraper for 18+ pages when yt-dlp fails."""
    body = ""
    fetched_url = url
    last_exc: Exception | None = None
    for probe_url in _adult_probe_urls(url):
        try:
            body = await _fetch_adult_page_html(probe_url, proxy_url=proxy_url)
            fetched_url = probe_url
            if body:
                break
        except Exception as exc:
            last_exc = exc
            continue
    if not body and last_exc is not None:
        raise last_exc

    def _meta(tag: str) -> str | None:
        m = re.search(rf'<meta\s+(?:property|name)=["\']{tag}["\']\s+content=["\']([^"\']+)["\']', body, re.I)
        return html.unescape(m.group(1)).strip() if m else None

    title = _meta("og:title")
    thumb = _meta("og:image")
    candidates: list[str] = []
    seen: set[str] = set()

    def _push_candidate(raw_val: str | None) -> None:
        if not raw_val:
            return
        cleaned = html.unescape(str(raw_val)).replace(r"\/", "/").strip()
        if not cleaned:
            return
        resolved = urljoin(fetched_url, cleaned)
        if resolved not in seen:
            seen.add(resolved)
            candidates.append(resolved)

    fv_match = _FLASHVARS_RE.search(body)
    if fv_match:
        try:
            fv = json.loads(fv_match.group(1))
            title = title or fv.get("video_title")
            thumb = thumb or fv.get("image_url")
            raw_defs = [d for d in (fv.get("mediaDefinitions") or []) if isinstance(d, dict) and d.get("videoUrl")]
            resolved_defs: list[dict] = []
            for item in raw_defs:
                vurl = str(item.get("videoUrl") or "")
                gm_url = urljoin(fetched_url, vurl)
                if "get_media" in vurl and await asyncio.to_thread(is_safe_public_url, gm_url):
                    try:
                        gm_body = await _fetch_adult_page_html(gm_url, proxy_url=proxy_url)
                        gm_list = json.loads(gm_body)
                        if isinstance(gm_list, list):
                            resolved_defs.extend(g for g in gm_list if isinstance(g, dict) and g.get("videoUrl"))
                            continue
                    except Exception:
                        pass
                resolved_defs.append(item)
            defs = sorted(
                resolved_defs,
                key=lambda d: int(d.get("quality") or 0) if str(d.get("quality") or "").isdigit() else 0,
                reverse=True,
            )
            for item in defs:
                _push_candidate(item.get("videoUrl"))
        except Exception:
            pass

    if not title:
        tm = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
        title = html.unescape(tm.group(1)).strip() if tm else None

    for pat in _STREAM_PATTERNS:
        for match in pat.finditer(body):
            raw = match.group(1) if pat.groups else match.group(0)
            _push_candidate(raw)
    return title, thumb, candidates


def _fallback_adult_label(url: str) -> tuple[str, str]:
    parsed = urlparse(url)
    host = (parsed.hostname or "adult").removeprefix("www.").split(".")[0].title()
    qs_vk = parse_qs(parsed.query).get("viewkey")
    suffix = qs_vk[0] if qs_vk else (parsed.path.strip("/").split("/")[-1][:18] or "video")
    return suffix, f"{host} ({suffix})"


class AdultMediaDownloader(BaseDownloader):
    platform_id = "adult_18"
    display_name = "+18 Media"
    accent_color = "#DC2626"
    requires_age_verification = True
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?pornhub(?:premium)?\.com/(?:view_video\.php|embed/)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xvideos\.(?:com|es)/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xnxx\.com/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?xhamster\d*\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?spankbang\.com/[^/]+/video", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?redtube\.com/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?youporn\.com/watch/\d+", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?eporner\.com/(?:video-|hd-porn/)", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?txxx\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?hqporner\.com/hdporn/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?beeg\.com/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?youjizz\.com/videos/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?tube8\.com/(?:porn-video|embed)/", re.IGNORECASE),
        re.compile(r"(?:https?://)?(?:[a-z0-9-]+\.)?motherless\.com/[A-Z0-9]+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=True,
        supported_formats=("original", "mp4", "mp3", "gif"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        fallback_id, fallback_title = _fallback_adult_label(url)
        title = fallback_title
        thumb: str | None = None
        duration: int | None = None
        media_id = fallback_id
        sizes: dict[str, float | None] = {}
        exact_flags: dict[str, bool] = {}
        try:
            info = await extract_ytdlp_info(url, cookies_file=ctx.cookies_file, proxy_url=ctx.proxy_url)
            media_id = str(info.get("id") or media_id)
            title = str(info.get("title") or title)[:140]
            thumb = info.get("thumbnail")
            duration = int(info.get("duration") or 0) or None
            sizes, exact_flags = estimate_quality_sizes_with_meta(info)
        except Exception:
            try:
                og_title, og_thumb, _ = await _extract_adult_html_data(url, proxy_url=ctx.proxy_url)
                if og_title:
                    title = og_title[:140]
                if og_thumb:
                    thumb = og_thumb
            except Exception:
                pass
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            thumbnail_url=thumb,
            duration_sec=duration,
            requires_auth=True,
            qualities=[
                QualityOption(id="1080p", label="1080p HD", ext="mp4", filesize_mb=sizes.get("1080p"), is_exact_size=bool(exact_flags.get("1080p"))),
                QualityOption(id="720p", label="720p HD", ext="mp4", filesize_mb=sizes.get("720p"), is_exact_size=bool(exact_flags.get("720p"))),
                QualityOption(id="480p", label="480p", ext="mp4", filesize_mb=sizes.get("480p"), is_exact_size=bool(exact_flags.get("480p"))),
            ],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        audio_only = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice")
        if audio_only and req.target_format == "original":
            req.target_format = "mp3"
        q_map = {
            "1080p": "bestvideo[height<=1080]+bestaudio/best[height<=1080]/best",
            "720p": "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
            "480p": "bestvideo[height<=480]+bestaudio/best[height<=480]/best",
        }
        fmt_spec = "bestaudio/best" if audio_only else q_map.get(req.quality, "bestvideo[height<=720]+bestaudio/best[height<=720]/best")
        try:
            return await run_ytdlp_pipeline(
                req.url,
                req,
                ctx,
                progress,
                format_spec=fmt_spec,
                default_title="+18 Video",
                use_cookies=bool(ctx.cookies_file),
            )
        except Exception as primary_exc:
            cleanup_partial_files(ctx.work_dir)
            if "سقف پلن" in str(primary_exc):
                raise
            try:
                og_title, og_thumb, candidates = await _extract_adult_html_data(req.url, proxy_url=ctx.proxy_url)
            except Exception:
                raise primary_exc from None
            if not candidates:
                raise primary_exc

            cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
            max_bytes = max(1, cap_mb) * 1024 * 1024
            final_title = (og_title or "18+ Video")[:120]

            for stream_url in candidates[:4]:
                try:
                    if ".m3u8" in stream_url.lower():
                        return await run_ytdlp_pipeline(
                            stream_url,
                            req,
                            ctx,
                            progress,
                            format_spec="best/bestvideo+bestaudio",
                            default_title=final_title,
                            title_override=final_title,
                            thumb_override=og_thumb,
                            use_cookies=False,
                        )
                    ext = "webm" if ".webm" in stream_url.lower() else "mp4"
                    raw_path = ctx.work_dir / f"adult_fallback.{ext}"
                    last_pct = 15

                    async def _stream_progress(dl_bytes: int, tot_bytes: int) -> None:
                        nonlocal last_pct
                        if tot_bytes > 0:
                            pct = max(last_pct, min(80, 15 + int((dl_bytes / tot_bytes) * 65)))
                        else:
                            pct = min(76, last_pct + 3)
                        if pct >= last_pct + 3:
                            last_pct = pct
                            await progress(pct, "downloading")

                    async with build_safe_http_client(
                        timeout=httpx.Timeout(60.0, connect=10.0),
                        proxy_url=ctx.proxy_url,
                        headers={"Referer": req.url, "User-Agent": "Mozilla/5.0"},
                    ) as client:
                        await stream_url_to_file(
                            client,
                            stream_url,
                            raw_path,
                            max_bytes=max_bytes,
                            reject_html=True,
                            on_progress=_stream_progress,
                        )
                    await progress(84, "converting")
                    cover = await download_thumbnail(og_thumb, ctx.work_dir / "cover.jpg", proxy_url=ctx.proxy_url)
                    final_path, media_type = await convert_media(
                        raw_path,
                        req.target_format,
                        ctx.work_dir,
                        title=final_title,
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
                        title=final_title,
                        thumbnail_path=cover,
                    )
                except Exception:
                    cleanup_partial_files(ctx.work_dir)
                    continue
            raise primary_exc

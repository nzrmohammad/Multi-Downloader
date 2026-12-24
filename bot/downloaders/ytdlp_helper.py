"""Shared async yt-dlp extraction and download helper."""
from __future__ import annotations

import asyncio
import html
import importlib.util
import random
import re
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import yt_dlp

from bot.config import get_settings
from bot.downloaders.base import (
    DownloadContext,
    DownloadRequest,
    DownloadResult,
    ProgressCallback,
)
from bot.downloaders.media_pipeline import _run_ffmpeg, convert_media

_DESKTOP_USER_AGENTS: tuple[str, ...] = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
)


_IGNORED_WORK_SUFFIXES = (".txt", ".part", ".ytdl")
_OG_TAG_RE_FMT = r'<meta\s+(?:property|name)=["\']og:{tag}["\']\s+content=["\']([^"\']+)["\']'


def cleanup_partial_files(work_dir: Path) -> None:
    """Remove leftover incomplete yt-dlp fragments (.part / .ytdl) before fallback or retry."""
    if not work_dir.exists():
        return
    for pattern in ("*.part", "*.ytdl"):
        for leftover in work_dir.glob(pattern):
            leftover.unlink(missing_ok=True)


async def fetch_og_metadata(
    url: str,
    *,
    proxy_url: str | None = None,
) -> tuple[str | None, str | None, str | None]:
    """Fetch OpenGraph (title, image_url, video_url) safely as a light scrape fallback."""
    from bot.downloaders.providers.direct_file import build_safe_http_client

    async with build_safe_http_client(
        timeout=12.0,
        proxy_url=proxy_url,
        headers={"User-Agent": random.choice(_DESKTOP_USER_AGENTS)},  # nosec B311
    ) as client:
        resp = await client.get(url)
        body = resp.text

    def _og(tag: str) -> str | None:
        m = re.search(_OG_TAG_RE_FMT.format(tag=tag), body, re.IGNORECASE)
        if not m:
            return None
        return html.unescape(m.group(1)).strip() or None

    return _og("title"), _og("image"), _og("video")


def is_youtube_url(url: str) -> bool:
    """Return True when url targets YouTube or YouTube Music."""
    host = (urlparse(url).hostname or "").lower()
    return any(h in host for h in ("youtube.com", "youtu.be", "music.youtube.com"))


def _resolve_youtube_cookies(target_url: str, cookies_file: Path | None) -> Path | None:
    """Use configured YOUTUBE_COOKIES_FILE for YouTube URLs when no provider cookie is passed."""
    if cookies_file is not None or not is_youtube_url(target_url):
        return cookies_file
    yt_cookie_cfg = get_settings().YOUTUBE_COOKIES_FILE.strip()
    if yt_cookie_cfg:
        yt_path = Path(yt_cookie_cfg)
        if yt_path.exists():
            return yt_path
    return None


def _exp_http_backoff(n: int) -> float:
    return min(8.0, 1.5**n)


def _exp_fragment_backoff(n: int) -> float:
    return min(6.0, 1.2**n)


def _build_ytdlp_base_opts(
    *,
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
    allow_playlist: bool = False,
    target_url: str = "",
    max_filesize_bytes: int | None = None,
) -> dict[str, Any]:
    """Build hardened, rate-limit-friendly yt-dlp base options shared across extract/download paths."""
    resolved_cookies = _resolve_youtube_cookies(target_url, cookies_file) if target_url else cookies_file
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": not allow_playlist,
        "socket_timeout": 30,
        "retries": 5,
        "extractor_retries": 5,
        "fragment_retries": 10,
        "retry_sleep_functions": {
            "http": _exp_http_backoff,
            "fragment": _exp_fragment_backoff,
        },
        "http_headers": {
            "User-Agent": random.choice(_DESKTOP_USER_AGENTS),  # nosec B311
            "Accept-Language": "en-US,en;q=0.9",
        },
    }
    from bot.services.app_settings_service import get_cached_store_settings

    sleep_req = get_cached_store_settings().ytdlp_sleep_requests
    if sleep_req > 0:
        opts["sleep_interval_requests"] = sleep_req
    if resolved_cookies and resolved_cookies.exists():
        opts["cookiefile"] = str(resolved_cookies)
    if proxy_url:
        opts["proxy"] = proxy_url
    else:
        # Force IPv4 when connecting directly to prevent datacenter IPv6 rate-limits
        opts["source_address"] = "0.0.0.0"  # nosec B104
    if target_url and is_youtube_url(target_url):
        clients = ["web", "ios"] if (resolved_cookies and resolved_cookies.exists()) else ["android_vr", "ios", "web"]
        opts["extractor_args"] = {"youtube": {"player_client": clients}}
    if max_filesize_bytes and max_filesize_bytes > 0:
        opts["max_filesize"] = max_filesize_bytes
    if importlib.util.find_spec("curl_cffi") is not None:
        try:
            from yt_dlp.networking.impersonate import ImpersonateTarget

            opts["impersonate"] = ImpersonateTarget("chrome")
        except Exception:
            pass
    return opts


async def extract_ytdlp_info(
    url: str,
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
    allow_playlist: bool = False,
) -> dict[str, Any]:
    opts = _build_ytdlp_base_opts(
        cookies_file=cookies_file,
        proxy_url=proxy_url,
        allow_playlist=allow_playlist,
        target_url=url,
    )
    opts["skip_download"] = True

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return info or {}

    return await asyncio.to_thread(_run)


def _bytes_to_mb(num_bytes: float) -> float:
    mb = max(0.0, float(num_bytes) / (1024 * 1024))
    return round(mb, 2) if mb < 1.0 else round(mb, 1)


async def probe_url_size_mb(
    url: str | None,
    *,
    proxy_url: str | None = None,
    timeout: float = 8.0,
) -> float | None:
    """Safely probe a direct media URL for exact Content-Length / Content-Range size in MB."""
    if not url or not url.startswith(("http://", "https://")):
        return None
    from bot.downloaders.providers.direct_file import build_safe_http_client

    try:
        async with build_safe_http_client(timeout=timeout, proxy_url=proxy_url) as client:
            head = await client.head(url)
            cl = head.headers.get("content-length")
            if cl and cl.isdigit() and int(cl) > 0:
                return _bytes_to_mb(int(cl))
            # Fallback for CDNs that omit Content-Length on HEAD
            async with client.stream("GET", url, headers={"Range": "bytes=0-0"}) as resp:
                cr = resp.headers.get("content-range") or ""
                m = re.search(r"/(\d+)\s*$", cr)
                if m and int(m.group(1)) > 0:
                    return _bytes_to_mb(int(m.group(1)))
                rcl = resp.headers.get("content-length")
                if resp.status_code == 200 and rcl and rcl.isdigit() and int(rcl) > 0:
                    return _bytes_to_mb(int(rcl))
    except Exception:
        return None
    return None


def _estimate_format_bytes(fmt: dict[str, Any], dur: float) -> tuple[float | None, bool]:
    """Return (byte_size, is_exact) for a single yt-dlp format entry."""
    raw_exact = fmt.get("filesize")
    if raw_exact and float(raw_exact) > 0:
        return float(raw_exact), True
    raw_approx = fmt.get("filesize_approx")
    if raw_approx and float(raw_approx) > 0:
        return float(raw_approx), False
    if dur > 0:
        tbr = fmt.get("tbr")
        if tbr and float(tbr) > 0:
            return (dur * float(tbr) * 1000.0) / 8.0, False
        vbr = float(fmt.get("vbr") or 0)
        abr = float(fmt.get("abr") or 0)
        if vbr + abr > 0:
            return (dur * (vbr + abr) * 1000.0) / 8.0, False
    return None, False


def estimate_audio_format_sizes(duration_sec: int | float | None) -> dict[str, float | None]:
    """Estimate output sizes for audio-only targets from real track duration."""
    dur = float(duration_sec or 0)
    if dur <= 0:
        return {"mp3": None, "m4a": None, "flac": None, "voice": None}
    return {
        "mp3": _bytes_to_mb((dur * 320_000.0) / 8.0),
        "m4a": _bytes_to_mb((dur * 256_000.0) / 8.0),
        "flac": _bytes_to_mb((dur * 850_000.0) / 8.0),
        "voice": _bytes_to_mb((dur * 64_000.0) / 8.0),
    }


def estimate_quality_sizes_with_meta(
    info: dict[str, Any],
) -> tuple[dict[str, float | None], dict[str, bool]]:
    """Return (sizes_mb_map, is_exact_map) from yt-dlp exact sizes, bitrates, or duration fallback."""
    dur = float(info.get("duration") or 0)
    muxed_buckets: dict[int, tuple[float, bool]] = {}
    video_only_buckets: dict[int, tuple[float, bool]] = {}
    audio_entry: tuple[float, bool] | None = None

    for fmt in info.get("formats") or []:
        if not isinstance(fmt, dict):
            continue
        est_bytes, is_exact = _estimate_format_bytes(fmt, dur)
        if not est_bytes:
            continue
        height = fmt.get("height")
        vcodec = fmt.get("vcodec") or "none"
        acodec = fmt.get("acodec") or "none"
        if vcodec == "none" and acodec != "none":
            if audio_entry is None or est_bytes > audio_entry[0]:
                audio_entry = (est_bytes, is_exact)
        elif height:
            h = int(height)
            if acodec != "none":
                prev = muxed_buckets.get(h)
                if prev is None or est_bytes > prev[0]:
                    muxed_buckets[h] = (est_bytes, is_exact)
            else:
                prev = video_only_buckets.get(h)
                if prev is None or est_bytes > prev[0]:
                    video_only_buckets[h] = (est_bytes, is_exact)

    top_exact = info.get("filesize")
    top_approx = info.get("filesize_approx")
    if (top_exact or top_approx) and not muxed_buckets and not video_only_buckets:
        raw_top = float(top_exact or top_approx or 0)
        is_top_exact = bool(top_exact and float(top_exact) > 0)
        if raw_top > 0:
            top_mb = _bytes_to_mb(raw_top)
            aud_sizes = estimate_audio_format_sizes(dur)
            return (
                {
                    "4k": top_mb,
                    "1080p": top_mb,
                    "720p": top_mb,
                    "480p": top_mb,
                    "360p": top_mb,
                    "best": top_mb,
                    "audio": aud_sizes["mp3"] or top_mb,
                    "m4a": aud_sizes["m4a"] or top_mb,
                    "flac": aud_sizes["flac"],
                },
                {
                    "4k": is_top_exact,
                    "1080p": is_top_exact,
                    "720p": is_top_exact,
                    "480p": is_top_exact,
                    "360p": is_top_exact,
                    "best": is_top_exact,
                    "audio": False,
                    "m4a": False,
                    "flac": False,
                },
            )

    eff_audio_bytes = audio_entry[0] if audio_entry is not None else ((dur * 128_000.0) / 8.0 if dur > 0 else 0.0)
    eff_audio_exact = audio_entry[1] if audio_entry is not None else False
    audio_mb = (
        _bytes_to_mb(audio_entry[0])
        if audio_entry is not None
        else (_bytes_to_mb((dur * 192_000.0) / 8.0) if dur > 0 else None)
    )
    all_heights = set(muxed_buckets) | set(video_only_buckets)

    def _combined(h: int) -> tuple[float, bool]:
        candidates: list[tuple[float, bool]] = []
        if h in muxed_buckets:
            candidates.append(muxed_buckets[h])
        if h in video_only_buckets:
            v_b, v_ex = video_only_buckets[h]
            candidates.append((v_b + eff_audio_bytes, v_ex and eff_audio_exact))
        return max(candidates, key=lambda pair: pair[0])

    def _pick(target_h: int, fallback_kbps: float) -> tuple[float | None, bool]:
        near = [h for h in all_heights if abs(h - target_h) <= 160]
        if near:
            best_h = min(near, key=lambda h: abs(h - target_h))
            b, ex = _combined(best_h)
            return _bytes_to_mb(b), ex
        lower = [h for h in all_heights if h <= target_h]
        if lower:
            best_h = max(lower)
            b, ex = _combined(best_h)
            return _bytes_to_mb(b), ex
        if dur > 0:
            return _bytes_to_mb((dur * fallback_kbps * 1000.0) / 8.0), False
        return None, False

    s4k, e4k = _pick(2160, 12000.0)
    s1080, e1080 = _pick(1080, 4200.0)
    s720, e720 = _pick(720, 2100.0)
    s480, e480 = _pick(480, 1100.0)
    s360, e360 = _pick(360, 750.0)
    if all_heights:
        bb, be = _combined(max(all_heights))
        sbest, ebest = _bytes_to_mb(bb), be
    else:
        sbest, ebest = s1080, e1080

    m4a_mb = _bytes_to_mb(audio_entry[0]) if audio_entry is not None else (_bytes_to_mb((dur * 160_000.0) / 8.0) if dur > 0 else None)
    m4a_ex = audio_entry[1] if audio_entry is not None else False
    flac_mb = _bytes_to_mb((dur * 850_000.0) / 8.0) if dur > 0 else None
    return (
        {
            "4k": s4k,
            "1080p": s1080,
            "720p": s720,
            "480p": s480,
            "360p": s360,
            "best": sbest,
            "audio": audio_mb,
            "m4a": m4a_mb,
            "flac": flac_mb,
        },
        {
            "4k": e4k,
            "1080p": e1080,
            "720p": e720,
            "480p": e480,
            "360p": e360,
            "best": ebest,
            "audio": eff_audio_exact,
            "m4a": m4a_ex,
            "flac": False,
        },
    )


def estimate_quality_sizes(info: dict[str, Any]) -> dict[str, float | None]:
    """Estimate MB sizes for quality presets from yt-dlp exact sizes, bitrates, or duration fallback."""
    sizes, _ = estimate_quality_sizes_with_meta(info)
    return sizes


async def download_carousel_ytdlp(
    url: str,
    work_dir: Path,
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
) -> tuple[list[Path], dict[str, Any]]:
    """Download all slides of a multi-item post/carousel into work_dir."""
    opts = _build_ytdlp_base_opts(
        cookies_file=cookies_file,
        proxy_url=proxy_url,
        allow_playlist=True,
        target_url=url,
    )
    opts["outtmpl"] = str(work_dir / "%(autonumber)03d_%(id)s.%(ext)s")
    opts["format"] = "bestvideo+bestaudio/best"
    opts["merge_output_format"] = "mp4"
    opts["ignoreerrors"] = "only_download"

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            return ydl.extract_info(url, download=True) or {}

    info = await asyncio.to_thread(_run)
    files = sorted(
        [
            p
            for p in work_dir.iterdir()
            if p.is_file() and p.suffix.lower() not in _IGNORED_WORK_SUFFIXES and p.name != "cover.jpg"
        ],
        key=lambda p: p.name,
    )
    return files, info


async def download_with_ytdlp(
    target: str,
    work_dir: Path,
    format_spec: str = "bestvideo+bestaudio/best",
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
    progress_cb: ProgressCallback | None = None,
    extract_audio_fmt: str | None = None,
    live_duration_sec: int | None = None,
    max_filesize_bytes: int | None = None,
) -> tuple[Path, dict[str, Any]]:
    loop = asyncio.get_running_loop()
    last_pct = 12
    last_emit_ts = 0.0

    def _hook(d: dict[str, Any]) -> None:
        nonlocal last_pct, last_emit_ts
        status = d.get("status")
        now = time.monotonic()
        if status == "downloading":
            total_exact = d.get("total_bytes") or 0
            total = total_exact or d.get("total_bytes_estimate") or 0
            downloaded = d.get("downloaded_bytes") or 0
            if max_filesize_bytes and max_filesize_bytes > 0 and not extract_audio_fmt:
                if total_exact > max_filesize_bytes or downloaded > max_filesize_bytes:
                    limit_mb = max(1, max_filesize_bytes // (1024 * 1024))
                    raise RuntimeError(f"حجم فایل از سقف پلن شما ({limit_mb} MB) بیشتر است.") from None
            if progress_cb is None:
                return
            frag_count = d.get("fragment_count") or 0
            frag_idx = d.get("fragment_index") or 0
            if total > 0:
                ratio = min(1.0, max(0.0, downloaded / total))
                raw_pct = 12 + int(ratio * 68)
            elif frag_count > 0 and frag_idx > 0:
                ratio = min(1.0, max(0.0, frag_idx / frag_count))
                raw_pct = 12 + int(ratio * 68)
            else:
                raw_pct = min(76, last_pct + 2)
            pct = max(last_pct, min(80, raw_pct))
            if pct >= last_pct + 2 or (now - last_emit_ts) >= 0.45:
                last_pct = pct
                last_emit_ts = now
                asyncio.run_coroutine_threadsafe(progress_cb(pct, "downloading"), loop)
        elif status == "finished":
            if progress_cb is None:
                return
            if last_pct < 82:
                last_pct = 82
                last_emit_ts = now
                asyncio.run_coroutine_threadsafe(progress_cb(82, "converting"), loop)

    out_tmpl = str(work_dir / "%(id)s.%(ext)s")
    opts = _build_ytdlp_base_opts(
        cookies_file=cookies_file,
        proxy_url=proxy_url,
        allow_playlist=False,
        target_url=target,
        max_filesize_bytes=max_filesize_bytes,
    )
    opts["outtmpl"] = out_tmpl
    opts["format"] = format_spec
    opts["merge_output_format"] = "mp4"
    opts["progress_hooks"] = [_hook]
    if live_duration_sec and live_duration_sec > 0:
        capped = min(3600, max(10, int(live_duration_sec)))
        opts["external_downloader_args"] = {"ffmpeg_i": ["-t", str(capped)]}
    if extract_audio_fmt:
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": extract_audio_fmt,
                "preferredquality": "320",
            }
        ]

    def _run() -> tuple[str, dict[str, Any]]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(target, download=True)
            filename = ydl.prepare_filename(info)
            if extract_audio_fmt:
                filename = str(Path(filename).with_suffix(f".{extract_audio_fmt}"))
            elif not Path(filename).exists():
                mp4_cand = Path(filename).with_suffix(".mp4")
                if mp4_cand.exists():
                    filename = str(mp4_cand)
            return filename, (info or {})

    filepath, info = await asyncio.to_thread(_run)
    path = Path(filepath)
    if not path.exists():
        cleanup_partial_files(work_dir)
        # Fallback: pick newest complete media file in work_dir
        candidates = sorted(
            [p for p in work_dir.iterdir() if p.is_file() and p.suffix.lower() not in _IGNORED_WORK_SUFFIXES],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        if not candidates:
            if max_filesize_bytes and max_filesize_bytes > 0:
                limit_mb = max(1, max_filesize_bytes // (1024 * 1024))
                raise RuntimeError(f"حجم فایل از سقف پلن شما ({limit_mb} MB) بیشتر است.") from None
            raise FileNotFoundError("Downloaded file not found in work directory")
        path = candidates[0]
    return path, info


async def download_thumbnail(
    url: str | None,
    dest_path: Path,
    proxy_url: str | None = None,
) -> Path | None:
    if not url:
        return None
    from bot.downloaders.providers.direct_file import build_safe_http_client

    try:
        async with build_safe_http_client(timeout=15.0, proxy_url=proxy_url) as client:
            resp = await client.get(url)
            if resp.status_code == 200 and resp.content and len(resp.content) <= 15 * 1024 * 1024:
                dest_path.write_bytes(resp.content)
                return dest_path
    except Exception:
        return None
    return None


_SRT_CUE_RE = re.compile(
    r"(\d+\s*\r?\n\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}\r?\n)([\s\S]*?)(?=\r?\n\r?\n|\Z)"
)


def merge_dual_srt(primary_srt: str, secondary_srt: str | None = None) -> str:
    """Combine primary and optional secondary SRT tracks cue-by-cue for dual-language subtitles."""
    if not secondary_srt or not secondary_srt.strip():
        return primary_srt.strip()
    primary_cues = _SRT_CUE_RE.findall(primary_srt)
    secondary_cues = _SRT_CUE_RE.findall(secondary_srt)
    if not primary_cues:
        return secondary_srt.strip()
    if not secondary_cues:
        return primary_srt.strip()

    merged_blocks: list[str] = []
    for idx, (header, p_txt) in enumerate(primary_cues):
        p_clean = p_txt.strip()
        s_clean = secondary_cues[idx][1].strip() if idx < len(secondary_cues) else ""
        combined = f"{p_clean}\n{s_clean}" if (s_clean and s_clean != p_clean) else p_clean
        merged_blocks.append(f"{header}{combined}")
    return "\n\n".join(merged_blocks)


async def fetch_subtitles_srt(
    target_url: str,
    work_dir: Path,
    langs: str = "fa,en",
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
    raw_media_path: Path | None = None,
) -> Path | None:
    """Fetch platform SRT/VTT subtitles (with optional dual-lang merge) or fall back to Whisper."""
    lang_list = [x.strip() for x in langs.split(",") if x.strip()] or ["fa", "en"]
    opts = _build_ytdlp_base_opts(
        cookies_file=cookies_file,
        proxy_url=proxy_url,
        allow_playlist=False,
        target_url=target_url,
    )
    opts.update({
        "skip_download": True,
        "writesubtitles": True,
        "writeautomaticsub": True,
        "subtitleslangs": lang_list,
        "subtitlesformat": "srt/vtt/best",
        "outtmpl": str(work_dir / "sub_%(id)s.%(ext)s"),
    })

    def _run() -> None:
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                ydl.extract_info(target_url, download=True)
        except Exception:
            pass

    await asyncio.to_thread(_run)

    # Convert any VTT subtitles into SRT cleanly using shared FFmpeg helper
    for vtt in sorted(work_dir.glob("sub_*.vtt")):
        srt_target = vtt.with_suffix(".srt")
        if not srt_target.exists():
            try:
                await _run_ffmpeg(["-i", str(vtt), str(srt_target)])
            except Exception:
                pass

    srt_files = sorted(work_dir.glob("sub_*.srt"))
    if srt_files:
        # Sort by preferred language order if present in filename
        ordered: list[Path] = []
        for pref in lang_list:
            for p in srt_files:
                if f".{pref}." in p.name and p not in ordered:
                    ordered.append(p)
        for p in srt_files:
            if p not in ordered:
                ordered.append(p)

        primary = ordered[0].read_text(encoding="utf-8", errors="replace")
        secondary = ordered[1].read_text(encoding="utf-8", errors="replace") if len(ordered) > 1 else None
        out_srt = work_dir / "burned_subtitles.srt"
        out_srt.write_text(merge_dual_srt(primary, secondary), encoding="utf-8")
        return out_srt

    # Whisper fallback when platform lacks captions and API key is configured
    from bot.services.app_settings_service import get_cached_store_settings

    if raw_media_path and raw_media_path.exists() and get_cached_store_settings().whisper_api_key.strip():
        try:
            from bot.services.transcription import transcribe_media

            tr = await transcribe_media(raw_media_path, work_dir, language=lang_list[0] if len(lang_list) == 1 else None)
            if tr.srt_content.strip():
                out_srt = work_dir / "burned_subtitles.srt"
                out_srt.write_text(tr.srt_content, encoding="utf-8")
                return out_srt
        except Exception:
            pass
    return None


async def run_ytdlp_pipeline(
    target_url: str,
    req: DownloadRequest,
    ctx: DownloadContext,
    progress: ProgressCallback,
    *,
    format_spec: str,
    default_title: str,
    title_override: str | None = None,
    artist_override: str | None = None,
    thumb_override: str | None = None,
    use_cookies: bool = False,
) -> DownloadResult:
    """Shared DRY download -> thumbnail -> optional subtitles -> FFmpeg convert -> DownloadResult pipeline."""
    from bot.downloaders.fallback_engine import fetch_via_fallback

    await progress(12, "extracting")
    cookies = _resolve_youtube_cookies(target_url, ctx.cookies_file if use_cookies else None)
    is_audio_target = req.quality == "audio" or req.target_format in ("mp3", "m4a", "voice", "flac")
    has_trim = req.trim_start is not None or req.trim_end is not None
    max_filesize_bytes: int | None = None
    if (
        req.max_file_mb
        and req.max_file_mb > 0
        and not req.compress_mb
        and not req.auto_split
        and not is_audio_target
        and not has_trim
    ):
        max_filesize_bytes = int(req.max_file_mb) * 1024 * 1024

    try:
        raw_path, info = await download_with_ytdlp(
            target_url,
            ctx.work_dir,
            format_spec=format_spec,
            cookies_file=cookies,
            proxy_url=ctx.proxy_url,
            progress_cb=progress,
            live_duration_sec=req.live_duration_sec,
            max_filesize_bytes=max_filesize_bytes,
        )
    except Exception as ytdlp_exc:
        cleanup_partial_files(ctx.work_dir)
        if "سقف پلن" in str(ytdlp_exc):
            raise
        fallback_res = await fetch_via_fallback(
            target_url,
            ctx.work_dir,
            quality=req.quality,
            target_format=req.target_format,
            proxy_url=ctx.proxy_url,
        )
        if fallback_res is None:
            raise ytdlp_exc
        raw_path, info = fallback_res
        if max_filesize_bytes and max_filesize_bytes > 0 and raw_path.exists():
            actual_sz = raw_path.stat().st_size
            if actual_sz > max_filesize_bytes:
                raw_path.unlink(missing_ok=True)
                limit_mb = max(1, max_filesize_bytes // (1024 * 1024))
                raise RuntimeError(f"حجم فایل از سقف پلن شما ({limit_mb} MB) بیشتر است.") from None
    title = (title_override or str(info.get("title") or default_title))[:120]
    artist = artist_override if artist_override is not None else str(info.get("uploader") or info.get("creator") or "")
    cover = await download_thumbnail(
        thumb_override or info.get("thumbnail"),
        ctx.work_dir / "cover.jpg",
        proxy_url=ctx.proxy_url,
    )

    sub_path: Path | None = None
    if req.burn_subtitles:
        await progress(82, "converting")
        sub_path = await fetch_subtitles_srt(
            target_url,
            ctx.work_dir,
            langs=req.subtitle_langs,
            cookies_file=cookies,
            proxy_url=ctx.proxy_url,
            raw_media_path=raw_path,
        )

    raw_size_bytes = raw_path.stat().st_size if raw_path.exists() else None
    final_path, media_type = await convert_media(
        raw_path,
        req.target_format,
        ctx.work_dir,
        title=title,
        artist=artist,
        cover_path=cover,
        trim_start=req.trim_start,
        trim_end=req.trim_end,
        compress_mb=req.compress_mb,
        watermark_text=req.watermark_text,
        subtitle_path=sub_path,
        audio_fx=req.audio_fx,
        overlay_logo_path=Path(req.overlay_logo_path) if req.overlay_logo_path else None,
        intro_clip_path=Path(req.intro_clip_path) if req.intro_clip_path else None,
        outro_clip_path=Path(req.outro_clip_path) if req.outro_clip_path else None,
        privacy_clean=req.privacy_clean,
        gif_caption=req.gif_caption,
    )
    final_size_bytes = final_path.stat().st_size if final_path.exists() else None
    original_size_bytes = (
        raw_size_bytes
        if raw_size_bytes and final_size_bytes and raw_size_bytes > final_size_bytes
        else None
    )
    await progress(95, "uploading")
    return DownloadResult(
        file_path=final_path,
        media_type=media_type,
        title=title,
        duration_sec=int(info.get("duration") or 0) or None,
        thumbnail_path=cover,
        performer=artist or None,
        original_size_bytes=original_size_bytes,
    )

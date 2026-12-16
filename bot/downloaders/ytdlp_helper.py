"""Shared async yt-dlp extraction and download helper."""
from __future__ import annotations

import asyncio
import importlib.util
import random
import re
from pathlib import Path
from typing import Any

import httpx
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


def _build_ytdlp_base_opts(
    *,
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
    allow_playlist: bool = False,
) -> dict[str, Any]:
    """Build hardened, rate-limit-friendly yt-dlp base options shared across extract/download paths."""
    settings = get_settings()
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": not allow_playlist,
        "socket_timeout": 30,
        "retries": 3,
        "extractor_retries": 3,
        "fragment_retries": 3,
        "http_headers": {
            "User-Agent": random.choice(_DESKTOP_USER_AGENTS),  # nosec B311
            "Accept-Language": "en-US,en;q=0.9",
        },
    }
    if settings.YTDLP_SLEEP_REQUESTS > 0:
        opts["sleep_interval_requests"] = settings.YTDLP_SLEEP_REQUESTS
    if cookies_file and cookies_file.exists():
        opts["cookiefile"] = str(cookies_file)
    if proxy_url:
        opts["proxy"] = proxy_url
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
    )
    opts["skip_download"] = True

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return info or {}

    return await asyncio.to_thread(_run)


def estimate_quality_sizes(info: dict[str, Any]) -> dict[str, float | None]:
    """Estimate MB sizes for common quality presets from yt-dlp format entries or duration fallback."""
    buckets: dict[int, float] = {}
    audio_mb: float | None = None
    for fmt in info.get("formats") or []:
        if not isinstance(fmt, dict):
            continue
        raw_bytes = fmt.get("filesize") or fmt.get("filesize_approx")
        if not raw_bytes:
            continue
        mb = round(float(raw_bytes) / (1024 * 1024), 1)
        height = fmt.get("height")
        vcodec = fmt.get("vcodec") or "none"
        acodec = fmt.get("acodec") or "none"
        if vcodec == "none" and acodec != "none":
            audio_mb = max(audio_mb or 0.0, mb)
        elif height:
            h = int(height)
            buckets[h] = max(buckets.get(h, 0.0), mb)

    dur = float(info.get("duration") or 0)
    if audio_mb is None and dur > 0:
        audio_mb = round((dur * 192.0) / 8192.0, 1)

    def _pick(target_h: int, fallback_kbps: float) -> float | None:
        matched = [sz for h, sz in buckets.items() if abs(h - target_h) <= 160]
        if matched:
            return round(max(matched) + (audio_mb or 0.0), 1)
        if dur > 0:
            return round((dur * fallback_kbps) / 8192.0, 1)
        return None

    return {
        "4k": _pick(2160, 12000.0),
        "1080p": _pick(1080, 4200.0),
        "720p": _pick(720, 2100.0),
        "360p": _pick(360, 750.0),
        "audio": audio_mb,
    }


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
    )
    opts["outtmpl"] = str(work_dir / "%(autonumber)03d_%(id)s.%(ext)s")
    opts["format"] = "bestvideo+bestaudio/best"
    opts["merge_output_format"] = "mp4"

    def _run() -> dict[str, Any]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            return ydl.extract_info(url, download=True) or {}

    info = await asyncio.to_thread(_run)
    files = sorted(
        [
            p
            for p in work_dir.iterdir()
            if p.is_file() and not p.name.endswith(".txt") and p.name != "cover.jpg"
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
) -> tuple[Path, dict[str, Any]]:
    loop = asyncio.get_running_loop()

    def _hook(d: dict[str, Any]) -> None:
        if progress_cb is None:
            return
        if d.get("status") == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            downloaded = d.get("downloaded_bytes") or 0
            pct = int((downloaded / total) * 75) if total else 35
            asyncio.run_coroutine_threadsafe(progress_cb(max(5, min(80, pct)), "downloading"), loop)
        elif d.get("status") == "finished":
            asyncio.run_coroutine_threadsafe(progress_cb(85, "converting"), loop)

    out_tmpl = str(work_dir / "%(id)s.%(ext)s")
    opts = _build_ytdlp_base_opts(
        cookies_file=cookies_file,
        proxy_url=proxy_url,
        allow_playlist=False,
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
        # Fallback: pick newest media file in work_dir
        candidates = sorted(
            [p for p in work_dir.iterdir() if p.is_file() and not p.name.endswith(".txt")],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        if not candidates:
            raise FileNotFoundError("Downloaded file not found in work directory")
        path = candidates[0]
    return path, info


async def download_thumbnail(url: str | None, dest_path: Path) -> Path | None:
    if not url:
        return None
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url)
            if resp.status_code == 200 and resp.content:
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
    from bot.config import get_settings

    if raw_media_path and raw_media_path.exists() and get_settings().WHISPER_API_KEY.strip():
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
    from urllib.parse import urlparse

    from bot.config import get_settings
    from bot.downloaders.fallback_engine import fetch_via_fallback

    await progress(12, "extracting")
    cookies = ctx.cookies_file if use_cookies else None
    if cookies is None:
        host = (urlparse(target_url).hostname or "").lower()
        yt_cookie_cfg = get_settings().YOUTUBE_COOKIES_FILE.strip()
        if yt_cookie_cfg and any(h in host for h in ("youtube.com", "youtu.be", "music.youtube.com")):
            yt_path = Path(yt_cookie_cfg)
            if yt_path.exists():
                cookies = yt_path

    try:
        raw_path, info = await download_with_ytdlp(
            target_url,
            ctx.work_dir,
            format_spec=format_spec,
            cookies_file=cookies,
            proxy_url=ctx.proxy_url,
            progress_cb=progress,
            live_duration_sec=req.live_duration_sec,
        )
    except Exception as ytdlp_exc:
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
    title = (title_override or str(info.get("title") or default_title))[:120]
    artist = artist_override if artist_override is not None else str(info.get("uploader") or info.get("creator") or "")
    cover = await download_thumbnail(thumb_override or info.get("thumbnail"), ctx.work_dir / "cover.jpg")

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
    await progress(95, "uploading")
    return DownloadResult(
        file_path=final_path,
        media_type=media_type,
        title=title,
        duration_sec=int(info.get("duration") or 0) or None,
        thumbnail_path=cover,
        performer=artist or None,
    )

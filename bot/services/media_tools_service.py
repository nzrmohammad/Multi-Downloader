"""Media utility services: MediaInfo probe card, 10s teaser generator, and Reader-Mode Article-to-PDF."""
from __future__ import annotations

import asyncio
import html
import json
import textwrap
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from bot.downloaders.media_pipeline import _run_ffmpeg
from bot.downloaders.providers.direct_file import build_safe_http_client, is_safe_public_url
from bot.services.creative_studio import _HTML_TAG_RE, _SCRIPT_STYLE_RE, _resolve_font


async def probe_media_info(file_path: Path, timeout_sec: int = 20) -> dict[str, Any]:
    """Inspect real container/stream metadata via ffprobe (codec, resolution, FPS, bitrate, audio)."""
    proc = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(file_path),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        raise RuntimeError("زمان بررسی فایل (ffprobe) به پایان رسید.") from None

    if proc.returncode != 0:
        raise RuntimeError(f"خطای ffprobe: {err.decode('utf-8', errors='ignore')[:160]}")

    data = json.loads(out.decode("utf-8", errors="ignore") or "{}")
    fmt = data.get("format") or {}
    streams = data.get("streams") or []
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    fps: float | None = None
    if v_stream and v_stream.get("r_frame_rate") and "/" in str(v_stream["r_frame_rate"]):
        num, den = str(v_stream["r_frame_rate"]).split("/", 1)
        try:
            if float(den) > 0:
                fps = round(float(num) / float(den), 2)
        except ValueError:
            fps = None

    return {
        "format_name": str(fmt.get("format_name") or ""),
        "duration_sec": round(float(fmt.get("duration") or 0), 2) or None,
        "size_bytes": int(fmt.get("size") or file_path.stat().st_size),
        "bitrate_kbps": round(int(fmt.get("bit_rate") or 0) / 1000) or None,
        "video": {
            "codec": str(v_stream.get("codec_name") or ""),
            "width": int(v_stream.get("width") or 0),
            "height": int(v_stream.get("height") or 0),
            "fps": fps,
        }
        if v_stream
        else None,
        "audio": {
            "codec": str(a_stream.get("codec_name") or ""),
            "sample_rate": int(a_stream.get("sample_rate") or 0),
            "channels": int(a_stream.get("channels") or 0),
        }
        if a_stream
        else None,
    }


async def create_preview_teaser(
    video_path: Path,
    work_dir: Path,
    *,
    start_sec: int = 0,
    duration_sec: int = 10,
    as_gif: bool = False,
) -> Path:
    """Create a short preview MP4 teaser or animated GIF clip from a video."""
    dur = max(2, min(30, int(duration_sec or 10)))
    start = max(0, int(start_sec or 0))
    if as_gif:
        out = work_dir / f"{video_path.stem}_teaser.gif"
        await _run_ffmpeg([
            "-ss", str(start),
            "-t", str(dur),
            "-i", str(video_path),
            "-vf", "fps=10,scale=480:-1:flags=lanczos",
            "-y",
            str(out),
        ])
        return out
    out = work_dir / f"{video_path.stem}_teaser.mp4"
    await _run_ffmpeg([
        "-ss", str(start),
        "-t", str(dur),
        "-i", str(video_path),
        "-vf", "scale='min(720,iw)':-2",
        "-c:v", "libx264", "-preset", "fast", "-crf", "26",
        "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart",
        "-y",
        str(out),
    ])
    return out


def _shape_rtl(text: str) -> str:
    """Reshape Arabic/Persian text when optional shaping libs are installed."""
    if not text:
        return text
    try:
        import arabic_reshaper  # type: ignore[import-not-found]
        from bidi.algorithm import get_display  # type: ignore[import-not-found]

        return get_display(arabic_reshaper.reshape(text))
    except ImportError:
        return text


def _render_text_pages_pdf(title: str, body_text: str, out_pdf: Path, *, source_url: str = "") -> Path:
    """Render clean A4 Reader-Mode pages into a PDF using Pillow (zero extra dependencies)."""
    w, h = 1240, 1754  # A4 @ 150 DPI
    margin = 90
    title_font = _resolve_font(34, prefer_body=True)
    body_font = _resolve_font(22, prefer_body=True)
    meta_font = _resolve_font(16, prefer_body=True)

    wrapped_lines: list[str] = []
    for para in body_text.splitlines():
        clean_p = para.strip()
        if not clean_p:
            wrapped_lines.append("")
            continue
        wrapped_lines.extend(textwrap.wrap(clean_p, width=78))

    line_h = 34
    first_page_capacity = max(10, (h - margin * 2 - 140) // line_h)
    other_page_capacity = max(10, (h - margin * 2 - 40) // line_h)

    chunks: list[list[str]] = []
    idx = 0
    cap = first_page_capacity
    while idx < len(wrapped_lines) or not chunks:
        chunks.append(wrapped_lines[idx : idx + cap])
        idx += cap
        cap = other_page_capacity
        if len(chunks) >= 12:
            break

    pages: list[Image.Image] = []
    for p_idx, lines in enumerate(chunks):
        img = Image.new("RGB", (w, h), (255, 255, 255))
        draw = ImageDraw.Draw(img)
        y = margin
        if p_idx == 0:
            draw.text((margin, y), _shape_rtl((title or "Article")[:70]), font=title_font, fill=(17, 24, 39))
            y += 56
            if source_url:
                draw.text((margin, y), source_url[:100], font=meta_font, fill=(100, 116, 139))
                y += 34
            draw.line([(margin, y), (w - margin, y)], fill=(226, 232, 240), width=2)
            y += 28
        for ln in lines:
            if ln:
                draw.text((margin, y), _shape_rtl(ln), font=body_font, fill=(30, 41, 59))
            y += line_h
        pages.append(img)

    pages[0].save(str(out_pdf), "PDF", resolution=150.0, save_all=True, append_images=pages[1:])
    for p in pages:
        p.close()
    return out_pdf


async def render_article_to_pdf(url_or_text: str, work_dir: Path, *, title: str = "") -> tuple[Path, str]:
    """Fetch a public webpage in Reader Mode (or raw text) and export a clean multi-page PDF."""
    raw = (url_or_text or "").strip()
    if not raw:
        raise ValueError("لینک مقاله یا متن الزامی است.")

    source_url = ""
    extracted_title = title.strip()
    body_text = raw
    if raw.startswith(("http://", "https://")):
        if not await asyncio.to_thread(is_safe_public_url, raw):
            raise ValueError("آدرس لینک ناامن یا مسدود است.")
        source_url = raw
        async with build_safe_http_client(timeout=20.0) as client:
            async with client.stream("GET", raw, headers={"User-Agent": "Mozilla/5.0 MediaPulseReader"}) as resp:
                resp.raise_for_status()
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if ctype and not any(t in ctype for t in ("text/", "html", "xml", "json")):
                    raise ValueError("آدرس واردشده یک صفحه متنی/مقاله نیست.")
                chunks: list[bytes] = []
                total = 0
                async for ch in resp.aiter_bytes():
                    total += len(ch)
                    chunks.append(ch)
                    if total >= 512_000:
                        break
                page_html = b"".join(chunks)[:512_000].decode(resp.encoding or "utf-8", errors="ignore")
        if not extracted_title:
            import re

            m_title = re.search(r"<title[^>]*>(.*?)</title>", page_html, re.IGNORECASE | re.DOTALL)
            if m_title:
                extracted_title = " ".join(html.unescape(m_title.group(1)).split())[:80]
        cleaned = _SCRIPT_STYLE_RE.sub(" ", page_html)
        cleaned = cleaned.replace("</p>", "\n\n").replace("<br>", "\n").replace("<br/>", "\n")
        cleaned = _HTML_TAG_RE.sub(" ", cleaned)
        body_text = "\n".join(line.strip() for line in html.unescape(cleaned).splitlines() if line.strip())

    out_pdf = work_dir / "article_reader.pdf"
    await asyncio.to_thread(
        _render_text_pages_pdf,
        extracted_title or "Article",
        body_text[:15_000],
        out_pdf,
        source_url=source_url,
    )
    return out_pdf, (extracted_title or "Article")

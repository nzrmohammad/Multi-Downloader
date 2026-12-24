"""Creative Studio tools: Photo-to-Reel slideshow, Cover/Thumbnail card, AI Video Translate/Dub, Article-to-Podcast & Auto-Tagging."""

from __future__ import annotations

import asyncio
import html
import re
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageDraw, ImageFont

from bot.downloaders.media_pipeline import _run_ffmpeg, build_subtitle_filter
from bot.downloaders.providers.direct_file import build_safe_http_client, is_safe_public_url
from bot.services.app_settings_service import get_cached_store_settings
from bot.services.transcription import summarize_transcript, transcribe_media

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_SCRIPT_STYLE_RE = re.compile(r"<(script|style)[^>]*>[\s\S]*?</\1>", re.IGNORECASE)

_MUSIC_WORDS = ("music", "song", "official audio", "remix", "track", "آهنگ", "موزیک", "تک‌تراک")
_PODCAST_WORDS = ("podcast", "episode", "talk", "پادکست", "اپیزود", "گفتگو")


def infer_media_tags(
    platform: str,
    target_format: str,
    title: str | None = None,
    duration_sec: int | None = None,
) -> list[str]:
    """Infer helpful hashtag categories automatically for library filtering & organization."""
    tags: list[str] = []
    norm_plat = (platform or "").strip().lower()
    if norm_plat and norm_plat != "adult_18":
        tags.append(f"#{norm_plat}")

    fmt = (target_format or "original").lower()
    low_title = (title or "").lower()

    if fmt in ("mp3", "m4a", "flac", "voice") or norm_plat in ("spotify", "apple_music", "soundcloud", "radiojavan", "ytmusic"):
        tags.append("#موزیک")
    if fmt == "gif" or norm_plat == "pinterest":
        tags.append("#تصویر_گیف")
    if norm_plat == "podcasts" or any(w in low_title for w in _PODCAST_WORDS):
        if "#پادکست" not in tags:
            tags.append("#پادکست")
    if any(w in low_title for w in _MUSIC_WORDS) and "#موزیک" not in tags:
        tags.append("#موزیک")
    if duration_sec is not None and 0 < duration_sec <= 65 and fmt not in ("mp3", "m4a", "flac", "voice"):
        tags.append("#ویدیو_کوتاه")
    if "stories" in low_title or "story" in low_title or "استوری" in low_title:
        tags.append("#استوری")
    return tags[:5]


def _resolve_font(size: int, *, prefer_body: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    root = Path(__file__).resolve().parents[2]
    headline_fonts = [
        root / "frontend" / "public" / "fonts" / "Lalezar-Regular.ttf",
        root / "frontend" / "public" / "fonts" / "Vazirmatn-Bold.ttf",
        root / "bot" / "web" / "dist" / "fonts" / "Vazirmatn-Bold.ttf",
    ]
    body_fonts = [
        root / "frontend" / "public" / "fonts" / "Vazirmatn-Bold.ttf",
        root / "bot" / "web" / "dist" / "fonts" / "Vazirmatn-Bold.ttf",
        root / "frontend" / "public" / "fonts" / "Lalezar-Regular.ttf",
    ]
    for path in (body_fonts if prefer_body else headline_fonts):
        if path.exists():
            try:
                return ImageFont.truetype(str(path), size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def render_cover_card(
    image_path: Path,
    title_text: str,
    subtitle_text: str,
    out_path: Path,
    *,
    accent_hex: str = "#6366f1",
) -> Path:
    """Render a high-contrast 1280x720 YouTube/Instagram cover thumbnail card with headline scrim."""
    with Image.open(image_path).convert("RGBA") as base:
        tw, th = 1280, 720
        resized = base.resize((tw, th), Image.Resampling.LANCZOS)

    overlay = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    # Dark bottom gradient scrim
    for y in range(360, 720):
        alpha = int(((y - 360) / 360) * 215)
        draw.line([(0, y), (1280, y)], fill=(10, 12, 20, alpha))

    # Crisp accent bar
    draw.rectangle([(48, 520), (60, 668)], fill=accent_hex)

    title_font = _resolve_font(54)
    sub_font = _resolve_font(28)
    fallback_brand = get_cached_store_settings().app_name or "MediaPulse"
    draw.text((84, 525), (title_text or fallback_brand)[:48], font=title_font, fill=(255, 255, 255, 255))
    if subtitle_text:
        draw.text((84, 608), subtitle_text[:68], font=sub_font, fill=(210, 220, 235, 235))

    composed = Image.alpha_composite(resized, overlay).convert("RGB")
    composed.save(str(out_path), format="JPEG", quality=92)
    return out_path


async def create_photo_slideshow_reel(
    image_paths: list[Path],
    work_dir: Path,
    *,
    audio_path: Path | None = None,
    seconds_per_photo: float = 3.0,
) -> Path:
    """Build a 1080x1920 vertical slideshow reel from 1..15 photos + optional background music."""
    valid = [p for p in image_paths[:15] if p.exists()]
    if not valid:
        raise RuntimeError("حداقل یک تصویر برای ساخت ریلز الزامی است.")

    dur = max(1.0, min(10.0, float(seconds_per_photo)))
    list_file = work_dir / "slides.txt"
    lines: list[str] = []
    for p in valid:
        safe_p = str(p).replace("\\", "/").replace("'", r"'\''")
        lines.append(f"file '{safe_p}'")
        lines.append(f"duration {dur}")
    last_p = str(valid[-1]).replace("\\", "/").replace("'", r"'\''")
    lines.append(f"file '{last_p}'")
    list_file.write_text("\n".join(lines), encoding="utf-8")

    out_mp4 = work_dir / "slideshow_reel.mp4"
    args = [
        "-f", "concat",
        "-safe", "0",
        "-i", str(list_file),
    ]
    if audio_path and audio_path.exists():
        args.extend(["-i", str(audio_path)])

    vf = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25"
    args.extend(["-vf", vf, "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-pix_fmt", "yuv420p"])
    if audio_path and audio_path.exists():
        args.extend(["-c:a", "aac", "-b:a", "160k", "-shortest"])
    args.extend(["-movflags", "+faststart", str(out_mp4)])
    await _run_ffmpeg(args)
    return out_mp4


async def _synthesize_tts_mp3(text: str, out_mp3: Path, *, voice: str = "alloy") -> Path:
    from bot.services.app_settings_service import get_cached_store_settings

    store = get_cached_store_settings()
    api_key = (store.llm_api_key or store.whisper_api_key or "").strip()
    if not api_key:
        raise RuntimeError("برای تولید صدا (TTS/پادکست) کلید LLM یا Whisper در پنل ادمین تنظیم نشده است.")

    base_url = store.llm_api_url.rsplit("/chat/completions", 1)[0].rstrip("/")
    tts_url = f"{base_url}/audio/speech"
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            tts_url,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={"model": "gpt-4o-mini-tts", "voice": voice, "input": text[:4000]},
        )
        if resp.status_code >= 400:
            raise RuntimeError(f"خطای سرویس تولید صدا ({resp.status_code}): {resp.text[:160]}")
        out_mp3.write_bytes(resp.content)
    return out_mp3


async def article_to_podcast(url_or_text: str, work_dir: Path) -> tuple[Path, str]:
    """Fetch a public web article (or raw text), summarize/polish it, and synthesize an MP3 podcast."""
    raw_input = (url_or_text or "").strip()
    if not raw_input:
        raise ValueError("لینک مقاله یا متن ارسال نشده است.")

    extracted_text = raw_input
    if raw_input.startswith(("http://", "https://")):
        if not await asyncio.to_thread(is_safe_public_url, raw_input):
            raise ValueError("آدرس لینک نامعتبر یا مسدود است.")
        async with build_safe_http_client(timeout=20.0) as client:
            resp = await client.get(raw_input, headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"})
            resp.raise_for_status()
            cleaned = _SCRIPT_STYLE_RE.sub(" ", resp.text)
            cleaned = _HTML_TAG_RE.sub(" ", cleaned)
            extracted_text = " ".join(html.unescape(cleaned).split())

    script = extracted_text[:3500]
    if get_cached_store_settings().llm_api_key.strip():
        try:
            script = await summarize_transcript(extracted_text[:8000])
        except Exception:
            pass

    out_mp3 = work_dir / "article_podcast.mp3"
    await _synthesize_tts_mp3(script, out_mp3)
    return out_mp3, script


async def translate_and_sub_video(
    video_path: Path,
    work_dir: Path,
    *,
    target_lang: str = "fa",
    dub: bool = False,
) -> tuple[Path, str]:
    """Transcribe video, translate subtitles via LLM, and optionally dub audio with TTS."""
    from bot.services.app_settings_service import get_cached_store_settings

    store = get_cached_store_settings()
    tr = await transcribe_media(video_path, work_dir)
    if not tr.srt_content.strip():
        raise RuntimeError("متنی برای ترجمه از ویدیو استخراج نشد.")

    translated_srt = tr.srt_content
    if store.llm_api_key.strip():
        lang_label = "Persian (Farsi)" if target_lang == "fa" else target_lang
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                store.llm_api_url,
                headers={"Authorization": f"Bearer {store.llm_api_key}", "Content-Type": "application/json"},
                json={
                    "model": store.llm_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": f"Translate this SRT subtitle file cleanly into {lang_label}. Keep all SRT timestamps and numbering intact.",
                        },
                        {"role": "user", "content": tr.srt_content[:6000]},
                    ],
                },
            )
            if resp.status_code < 400:
                data = resp.json()
                content = data["choices"][0]["message"]["content"]
                if content.strip():
                    translated_srt = content.strip()

    srt_path = work_dir / "translated_sub.srt"
    srt_path.write_text(translated_srt, encoding="utf-8")
    out_vid = work_dir / f"{video_path.stem}_translated.mp4"
    sub_vf = build_subtitle_filter(srt_path)

    if dub:
        plain_text = " ".join(
            line.strip()
            for line in translated_srt.splitlines()
            if line.strip() and not line.strip().isdigit() and "-->" not in line
        )
        dub_mp3 = work_dir / "dub_track.mp3"
        await _synthesize_tts_mp3(plain_text, dub_mp3)
        vf_args = ["-vf", sub_vf] if sub_vf else []
        await _run_ffmpeg([
            "-i", str(video_path),
            "-i", str(dub_mp3),
            *vf_args,
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k",
            "-shortest", "-movflags", "+faststart",
            str(out_vid),
        ])
    else:
        vf_args = ["-vf", sub_vf] if sub_vf else []
        await _run_ffmpeg([
            "-i", str(video_path),
            *vf_args,
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-c:a", "copy", "-movflags", "+faststart",
            str(out_vid),
        ])

    return out_vid, translated_srt


def extract_media_title_meta(info: dict[str, Any]) -> str:
    return str(info.get("title") or "Media")[:120]

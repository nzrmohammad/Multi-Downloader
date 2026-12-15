"""Whisper AI speech-to-text & SRT subtitle generator (OpenAI / Groq compatible API)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from pathlib import Path

import httpx

from bot.config import get_settings


@dataclass(slots=True)
class TranscriptResult:
    text: str
    srt_content: str
    language: str = ""


def format_srt_timestamp(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3_600_000)
    mins, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def segments_to_srt(segments: list[dict]) -> str:
    """Convert Whisper verbose_json segments into standard SRT subtitle text."""
    blocks: list[str] = []
    for idx, seg in enumerate(segments, 1):
        start = format_srt_timestamp(float(seg.get("start", 0.0)))
        end = format_srt_timestamp(float(seg.get("end", 0.0)))
        txt = str(seg.get("text") or "").strip()
        if not txt:
            continue
        blocks.append(f"{idx}\n{start} --> {end}\n{txt}")
    return "\n\n".join(blocks)


async def prepare_speech_audio(input_path: Path, work_dir: Path) -> Path:
    """Downsample any audio/video to lightweight 16kHz mono MP3 for fast Whisper upload."""
    out = work_dir / f"{input_path.stem}_speech.mp3"
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_path),
        "-vn",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-b:a",
        "64k",
        str(out),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    _, stderr = await proc.communicate()
    if proc.returncode != 0 or not out.exists():
        raise RuntimeError(f"FFmpeg audio prep failed: {stderr.decode(errors='replace').strip()}")
    return out


async def transcribe_media(media_path: Path, work_dir: Path, language: str | None = None) -> TranscriptResult:
    """Transcribe audio/video using OpenAI/Groq-compatible Whisper API and produce text + SRT."""
    settings = get_settings()
    if not settings.WHISPER_API_KEY.strip():
        raise RuntimeError("کلید WHISPER_API_KEY در تنظیمات .env ثبت نشده است.")

    audio_file = await prepare_speech_audio(media_path, work_dir)
    form_data: dict[str, str] = {
        "model": settings.WHISPER_MODEL,
        "response_format": "verbose_json",
    }
    if language:
        form_data["language"] = language

    headers = {"Authorization": f"Bearer {settings.WHISPER_API_KEY.strip()}"}
    async with httpx.AsyncClient(timeout=120.0) as client:
        with audio_file.open("rb") as fh:
            resp = await client.post(
                settings.WHISPER_API_URL.strip(),
                headers=headers,
                data=form_data,
                files={"file": (audio_file.name, fh, "audio/mpeg")},
            )
        resp.raise_for_status()
        data = resp.json()

    text = str(data.get("text") or "").strip()
    segments = list(data.get("segments") or [])
    if segments:
        srt = segments_to_srt(segments)
    elif text:
        srt = f"1\n00:00:00,000 --> 00:00:30,000\n{text}"
    else:
        srt = ""
    return TranscriptResult(text=text, srt_content=srt, language=str(data.get("language") or ""))


async def summarize_transcript(text: str, lang: str = "fa") -> str:
    """Summarize transcribed text into 5 crisp bullet points via OpenAI-compatible LLM API."""
    settings = get_settings()
    api_key = settings.LLM_API_KEY.strip() or settings.WHISPER_API_KEY.strip()
    if not api_key:
        raise RuntimeError("کلید LLM_API_KEY یا WHISPER_API_KEY در تنظیمات .env ثبت نشده است.")

    prompt = (
        "Summarize the following transcript into 5 concise Persian bullet points:"
        if lang == "fa"
        else "Summarize the following transcript into 5 concise bullet points:"
    )
    async with httpx.AsyncClient(timeout=45.0) as client:
        resp = await client.post(
            settings.LLM_API_URL.strip(),
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": settings.LLM_MODEL,
                "messages": [
                    {"role": "system", "content": "You summarize audio/video transcripts cleanly and accurately."},
                    {"role": "user", "content": f"{prompt}\n\n{text[:8000]}"},
                ],
                "temperature": 0.3,
            },
        )
        resp.raise_for_status()
        data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError("پاسخی از سرویس خلاصه‌ساز دریافت نشد.")
    return str(((choices[0].get("message") or {}).get("content")) or "").strip()


async def translate_caption(text: str, target_lang: str = "fa") -> str:
    """Translate social post text into `target_lang` via LLM_API_KEY when configured; otherwise return original."""
    clean = (text or "").strip()
    if not clean:
        return ""
    settings = get_settings()
    api_key = settings.LLM_API_KEY.strip() or settings.WHISPER_API_KEY.strip()
    if not api_key:
        return clean
    lang_name = "Persian (Farsi)" if target_lang == "fa" else "English"
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                settings.LLM_API_URL.strip(),
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": settings.LLM_MODEL,
                    "messages": [
                        {
                            "role": "system",
                            "content": f"Translate the social media post accurately into fluent {lang_name}. Keep hashtags and mentions intact. Output only the translation.",
                        },
                        {"role": "user", "content": clean[:3500]},
                    ],
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            choices = (resp.json().get("choices") or [])
            if choices:
                translated = str(((choices[0].get("message") or {}).get("content")) or "").strip()
                if translated:
                    return translated
    except Exception:
        pass
    return clean


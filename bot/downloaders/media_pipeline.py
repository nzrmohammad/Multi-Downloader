"""Async FFmpeg media conversion & metadata tagging pipeline."""
from __future__ import annotations

import asyncio
import io
import logging
import zipfile
from pathlib import Path

from mutagen.id3 import APIC, ID3, TALB, TIT2, TPE1
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4, MP4Cover
from PIL import Image

logger = logging.getLogger(__name__)


async def _run_ffmpeg(args: list[str], timeout_sec: int = 600) -> None:
    """Execute FFmpeg with a hard timeout, killing hung child processes cleanly."""
    proc = await asyncio.create_subprocess_exec(
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        _, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
    except TimeoutError as exc:
        proc.kill()
        await proc.wait()
        raise RuntimeError(f"FFmpeg timed out after {timeout_sec}s") from exc
    if proc.returncode != 0:
        err = stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"FFmpeg failed ({proc.returncode}): {err}")


def _normalize_jpeg_cover_bytes(cover_path: Path | None) -> bytes | None:
    """Convert any thumbnail (including WebP/PNG) into clean RGB JPEG bytes for ID3/MP4 tags."""
    if not cover_path or not cover_path.exists():
        return None
    try:
        with Image.open(cover_path) as im:
            buf = io.BytesIO()
            im.convert("RGB").save(buf, format="JPEG", quality=90)
            return buf.getvalue()
    except Exception:
        try:
            return cover_path.read_bytes()
        except Exception:
            return None


def embed_audio_metadata(
    audio_path: Path,
    title: str,
    artist: str = "",
    album: str = "",
    cover_path: Path | None = None,
) -> None:
    """Embed title, artist, album, and cover art into MP3 or M4A files."""
    ext = audio_path.suffix.lower()
    cover_bytes = _normalize_jpeg_cover_bytes(cover_path)

    if ext == ".mp3":
        audio = MP3(str(audio_path), ID3=ID3)
        try:
            audio.add_tags()
        except Exception:
            pass
        audio.tags["TIT2"] = TIT2(encoding=3, text=title)
        if artist:
            audio.tags["TPE1"] = TPE1(encoding=3, text=artist)
        if album:
            audio.tags["TALB"] = TALB(encoding=3, text=album)
        if cover_bytes:
            audio.tags["APIC"] = APIC(
                encoding=3,
                mime="image/jpeg",
                type=3,
                desc="Cover",
                data=cover_bytes,
            )
        audio.save()
    elif ext in (".m4a", ".mp4"):
        mp4 = MP4(str(audio_path))
        mp4["\xa9nam"] = [title]
        if artist:
            mp4["\xa9ART"] = [artist]
        if album:
            mp4["\xa9alb"] = [album]
        if cover_bytes:
            mp4["covr"] = [MP4Cover(cover_bytes, imageformat=MP4Cover.FORMAT_JPEG)]
        mp4.save()


async def _probe_duration(path: Path, timeout_sec: int = 30) -> float | None:
    proc = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(path),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        return None
    if proc.returncode != 0:
        return None
    try:
        return float(out.decode().strip())
    except ValueError:
        return None


def images_to_pdf(image_paths: list[Path], out_pdf: Path) -> Path:
    """Convert one or more images into a single clean PDF document."""
    pages: list[Image.Image] = []
    try:
        for p in image_paths:
            if p.exists() and p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
                with Image.open(p) as im:
                    pages.append(im.convert("RGB"))
        if not pages:
            raise RuntimeError("تصویری برای تبدیل به PDF یافت نشد.")
        pages[0].save(str(out_pdf), "PDF", save_all=True, append_images=pages[1:])
        return out_pdf
    finally:
        for page in pages:
            page.close()


def bundle_files_zip(file_paths: list[Path], out_zip: Path) -> Path:
    """Package multiple media/album files cleanly into a single ZIP archive."""
    valid = [p for p in file_paths if p.exists() and p.is_file()]
    if not valid:
        raise RuntimeError("فایلی برای ساخت آرشیو ZIP وجود ندارد.")
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, path in enumerate(valid, 1):
            zf.write(path, arcname=f"{idx:02d}_{path.name}")
    return out_zip


async def strip_media_metadata(media_path: Path, work_dir: Path) -> Path:
    """Scrub EXIF, GPS, camera/device, and container tracking tags from images/video/audio."""
    ext = media_path.suffix.lower()
    if ext in (".jpg", ".jpeg", ".png", ".webp"):
        cleaned = work_dir / f"{media_path.stem}_clean{ext}"

        def _strip_img() -> Path:
            with Image.open(media_path) as im:
                if im.mode == "P":
                    out_im = im.convert("RGBA")
                elif im.mode in ("RGBA", "LA", "RGB", "L"):
                    out_im = im.copy()
                    out_im.info = {}
                else:
                    out_im = im.convert("RGB")
                fmt_name = "JPEG" if ext in (".jpg", ".jpeg") else ext.lstrip(".").upper()
                if fmt_name == "JPEG" and out_im.mode != "RGB":
                    out_im = out_im.convert("RGB")
                out_im.save(cleaned, format=fmt_name)
            return cleaned

        return await asyncio.to_thread(_strip_img)

    if ext in (".mp4", ".mkv", ".mov", ".webm", ".mp3", ".m4a", ".flac", ".ogg"):
        cleaned = work_dir / f"{media_path.stem}_clean{ext}"
        await _run_ffmpeg(["-i", str(media_path), "-map_metadata", "-1", "-c", "copy", str(cleaned)])
        return cleaned

    return media_path


def _escape_drawtext(text: str, max_len: int = 40) -> str:
    """Escape FFmpeg drawtext special characters safely."""
    clean = text.strip()[:max_len]
    return (
        clean.replace("\\", "\\\\")
        .replace(":", r"\:")
        .replace("'", "")
        .replace("%", "\\%")
        .replace(",", r"\,")
        .replace(";", r"\;")
    )


def _safe_watermark_filter(watermark_text: str | None) -> str | None:
    if not watermark_text or not watermark_text.strip():
        return None
    clean = _escape_drawtext(watermark_text, 40)
    return (
        f"drawtext=text='{clean}':fontsize=22:fontcolor=white@0.8:"
        "box=1:boxcolor=black@0.4:boxborderw=6:x=w-tw-16:y=h-th-16"
    )


def build_subtitle_filter(srt_path: Path | None) -> str | None:
    """Build an FFmpeg libass subtitle burn-in filter string safely across Windows/POSIX paths."""
    if not srt_path or not srt_path.exists():
        return None
    escaped = (
        str(srt_path)
        .replace("\\", "/")
        .replace(":", r"\:")
        .replace("'", r"\'\\\'\'")
        .replace(",", r"\,")
        .replace(";", r"\;")
        .replace("[", r"\[")
        .replace("]", r"\]")
    )
    return f"subtitles='{escaped}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2'"


async def _probe_has_audio(path: Path, timeout_sec: int = 20) -> bool:
    """Return True when the media container has at least one audio stream."""
    proc = await asyncio.create_subprocess_exec(
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a",
        "-show_entries",
        "stream=codec_type",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        str(path),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        return True
    if proc.returncode != 0:
        return True
    return bool(out.decode(errors="ignore").strip())


def _even_dims_vf(vf: str | None) -> str:
    """Ensure even width and height so libx264 never fails on odd-dimension stories/reels."""
    return _combine_video_filters(vf, "scale=trunc(iw/2)*2:trunc(ih/2)*2") or "scale=trunc(iw/2)*2:trunc(ih/2)*2"


def _combine_video_filters(*filters: str | None) -> str | None:
    active = [f for f in filters if f]
    return ",".join(active) if active else None


_AUDIO_FX_FILTERS = {
    "karaoke": "pan=stereo|c0=c0-c1|c1=c1-c0",
    "vocal_remove": "pan=stereo|c0=c0-c1|c1=c1-c0",
    "vocal_extract": "pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1,highpass=f=220,lowpass=f=3800",
    "voice_enhance": "highpass=f=80,afftdn=nf=-20,loudnorm=I=-16:TP=-1.5:LRA=11",
    "nightcore": "asetrate=44100*1.22,aresample=44100",
    "slowed_reverb": "asetrate=44100*0.86,aresample=44100,aecho=0.8:0.88:55:0.35",
    "bass_boost": "bass=g=8:f=110:w=0.6",
    "silence_trim": "silenceremove=stop_periods=-1:stop_duration=0.7:stop_threshold=-40dB",
}


def build_audio_fx_filter(audio_fx: str | None) -> str | None:
    if not audio_fx:
        return None
    return _AUDIO_FX_FILTERS.get(audio_fx.strip().lower())


def split_oversized_file(file_path: Path, work_dir: Path, max_part_bytes: int, *, max_parts: int = 10) -> list[Path]:
    """Split an oversized file into sequential binary chunks ready for multi-part Telegram upload."""
    if max_part_bytes <= 0:
        raise ValueError("حداکثر حجم پارت نامعتبر است.")
    size = file_path.stat().st_size
    if size <= max_part_bytes:
        return [file_path]
    estimated_parts = (size + max_part_bytes - 1) // max_part_bytes
    if estimated_parts > max_parts:
        raise RuntimeError(
            f"فایل ({size // (1024 * 1024)} MB) به بیش از {max_parts} پارت نیاز دارد."
        )

    parts: list[Path] = []
    chunk_buf_size = 256 * 1024
    with file_path.open("rb") as src:
        idx = 1
        while True:
            written = 0
            part_path = work_dir / f"{file_path.name}.part{idx:03d}"
            has_data = False
            with part_path.open("wb") as dst:
                while written < max_part_bytes:
                    to_read = min(chunk_buf_size, max_part_bytes - written)
                    buf = src.read(to_read)
                    if not buf:
                        break
                    has_data = True
                    dst.write(buf)
                    written += len(buf)
            if not has_data:
                part_path.unlink(missing_ok=True)
                break
            parts.append(part_path)
            if written < max_part_bytes:
                break
            idx += 1
    return parts


async def create_video_storyboard(video_path: Path, out_jpg: Path) -> Path:
    """Extract a 3x3 keyframe contact sheet image summarizing the video."""
    dur = await _probe_duration(video_path) or 18.0
    fps_val = max(0.05, round(9.0 / max(dur, 1.0), 4))
    await _run_ffmpeg([
        "-i", str(video_path),
        "-vf", f"fps={fps_val},scale=360:-1,tile=3x3",
        "-frames:v", "1",
        str(out_jpg),
    ])
    return out_jpg


async def overlay_png_on_video(video_path: Path, logo_path: Path, out_path: Path) -> Path:
    """Burn a transparent PNG brand logo into the bottom-right corner of a video."""
    await _run_ffmpeg([
        "-i", str(video_path),
        "-i", str(logo_path),
        "-filter_complex", "[1:v]scale=120:-1[wm];[0:v][wm]overlay=W-w-16:H-h-16",
        "-c:v", "libx264", "-preset", "fast", "-crf", "22",
        "-c:a", "copy", "-movflags", "+faststart",
        str(out_path),
    ])
    return out_path


async def stitch_intro_outro(
    video_path: Path,
    work_dir: Path,
    intro_path: Path | None = None,
    outro_path: Path | None = None,
) -> Path:
    """Concatenate optional intro/outro clips before/after the main video at uniform 720p H.264."""
    clips = [p for p in (intro_path, video_path, outro_path) if p and p.exists()]
    if len(clips) <= 1:
        return video_path
    has_audio_flags = await asyncio.gather(*[_probe_has_audio(c) for c in clips])
    any_has_audio = any(has_audio_flags)
    out = work_dir / f"{video_path.stem}_stitched.mp4"
    args: list[str] = []
    fc_parts: list[str] = []
    concat_inputs: list[str] = []
    for idx, (clip, has_aud) in enumerate(zip(clips, has_audio_flags, strict=True)):
        args.extend(["-i", str(clip)])
        fc_parts.append(
            f"[{idx}:v]scale=1280:720:force_original_aspect_ratio=decrease,"
            f"pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1[v{idx}]"
        )
        if any_has_audio:
            if has_aud:
                fc_parts.append(f"[{idx}:a]aresample=44100,aformat=channel_layouts=stereo[a{idx}]")
            else:
                dur = await _probe_duration(clip) or 1.0
                fc_parts.append(f"anullsrc=channel_layout=stereo:sample_rate=44100:duration={dur:.2f}[a{idx}]")
            concat_inputs.append(f"[v{idx}][a{idx}]")
        else:
            concat_inputs.append(f"[v{idx}]")
    if any_has_audio:
        fc_parts.append(f"{''.join(concat_inputs)}concat=n={len(clips)}:v=1:a=1[vout][aout]")
        map_args = ["-map", "[vout]", "-map", "[aout]", "-c:a", "aac", "-b:a", "128k"]
    else:
        fc_parts.append(f"{''.join(concat_inputs)}concat=n={len(clips)}:v=1:a=0[vout]")
        map_args = ["-map", "[vout]", "-an"]
    args.extend([
        "-filter_complex", ";".join(fc_parts),
        *map_args,
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "23",
        "-movflags", "+faststart",
        str(out),
    ])
    await _run_ffmpeg(args)
    return out


async def _finalize_video_pipeline(
    working: Path,
    work_dir: Path,
    *,
    stem: str,
    out_name: str,
    force_transcode: bool,
    compress_mb: int | None,
    video_vf: str | None,
    af_filter: str | None,
    af_args: list[str],
    overlay_logo_path: Path | None,
    intro_clip_path: Path | None,
    outro_clip_path: Path | None,
    privacy_clean: bool,
    audio_bitrate_compressed: str = "128k",
) -> Path:
    """Shared video transcoding, compression, logo overlay, stitching, and privacy-clean helper."""
    has_logo = bool(overlay_logo_path and overlay_logo_path.exists())
    has_stitch = bool(
        (intro_clip_path and intro_clip_path.exists())
        or (outro_clip_path and outro_clip_path.exists())
    )
    if force_transcode or compress_mb or video_vf or af_filter:
        out = work_dir / out_name
        has_audio = await _probe_has_audio(working)
        dur = (await _probe_duration(working) or 60.0) if compress_mb else 60.0
        v_args = (
            ["-b:v", f"{max(150, int((compress_mb * 8192) / max(dur, 1.0)) - 96)}k"]
            if (compress_mb and compress_mb > 0)
            else ["-crf", "22"]
        )
        safe_vf = _even_dims_vf(video_vf)
        audio_args = [*af_args, "-c:a", "aac", "-b:a", audio_bitrate_compressed if compress_mb else "192k"] if has_audio else ["-an"]
        await _run_ffmpeg([
            "-i", str(working),
            "-vf", safe_vf,
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", *v_args,
            *audio_args,
            "-movflags", "+faststart",
            str(out),
        ])
        working = out
    if has_logo and overlay_logo_path is not None:
        working = await overlay_png_on_video(working, overlay_logo_path, work_dir / f"{stem}_logo.mp4")
    if has_stitch:
        working = await stitch_intro_outro(working, work_dir, intro_clip_path, outro_clip_path)
    if privacy_clean:
        working = await strip_media_metadata(working, work_dir)
    return working


async def convert_media(
    input_path: Path,
    target_format: str,
    work_dir: Path,
    title: str = "Media",
    artist: str = "",
    cover_path: Path | None = None,
    trim_start: int | None = None,
    trim_end: int | None = None,
    compress_mb: int | None = None,
    watermark_text: str | None = None,
    subtitle_path: Path | None = None,
    audio_fx: str | None = None,
    overlay_logo_path: Path | None = None,
    intro_clip_path: Path | None = None,
    outro_clip_path: Path | None = None,
    privacy_clean: bool = False,
    gif_caption: str | None = None,
) -> tuple[Path, str]:
    """Trim, watermark, compress, and convert downloaded media; returns (output_path, telegram_media_type)."""
    working = input_path
    stem = input_path.stem

    # Optional time trimming before format conversion
    if (trim_start is not None and trim_start >= 0) or (trim_end is not None and trim_end > 0):
        trimmed = work_dir / f"{stem}_trim{input_path.suffix}"
        trim_args: list[str] = []
        if trim_start is not None and trim_start > 0:
            trim_args.extend(["-ss", str(trim_start)])
        trim_args.extend(["-i", str(working)])
        if trim_end is not None and trim_end > (trim_start or 0):
            trim_args.extend(["-t", str(trim_end - (trim_start or 0))])
        trim_args.extend(["-c", "copy", str(trimmed)])
        await _run_ffmpeg(trim_args)
        working = trimmed

    fmt = (target_format or "original").lower().strip()
    wm_filter = _safe_watermark_filter(watermark_text)
    sub_filter = build_subtitle_filter(subtitle_path)
    video_vf = _combine_video_filters(sub_filter, wm_filter)
    af_filter = build_audio_fx_filter(audio_fx)
    af_args = ["-af", af_filter] if af_filter else []

    if fmt == "thumbnail":
        if cover_path and cover_path.exists():
            return cover_path, "photo"
        out = work_dir / f"{stem}_thumb.jpg"
        await _run_ffmpeg(["-i", str(working), "-ss", "00:00:01", "-vframes", "1", str(out)])
        return out, "photo"

    if fmt == "storyboard":
        out = work_dir / f"{stem}_storyboard.jpg"
        return await create_video_storyboard(working, out), "photo"

    if fmt == "pdf":
        out = work_dir / f"{stem}.pdf"
        if working.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            return await asyncio.to_thread(images_to_pdf, [working], out), "document"
        if cover_path and cover_path.exists():
            return await asyncio.to_thread(images_to_pdf, [cover_path], out), "document"
        raise RuntimeError("تبدیل به PDF فقط برای تصاویر یا کاروسل عکس پشتیبانی می‌شود.")

    if fmt in ("webm_sticker", "sticker", "sticker_pack"):
        # Telegram Video Sticker spec: VP9 WebM <= 2.9s, max 512px, no audio
        out = work_dir / f"{stem}_sticker.webm"
        await _run_ffmpeg([
            "-i", str(working),
            "-t", "2.9",
            "-an",
            "-vf", "scale='if(gte(iw,ih),512,-2)':'if(gte(iw,ih),-2,512)',fps=30",
            "-c:v", "libvpx-vp9", "-b:v", "350k", "-pix_fmt", "yuva420p",
            str(out),
        ])
        return out, ("sticker_pack" if fmt == "sticker_pack" else "sticker")

    if fmt == "gif":
        out = work_dir / f"{stem}.gif"
        vf = "fps=15,scale=480:-1:flags=lanczos"
        if gif_caption and gif_caption.strip():
            clean_cap = _escape_drawtext(gif_caption, 60)
            vf = (
                f"{vf},drawtext=text='{clean_cap}':fontsize=22:fontcolor=white:"
                "box=1:boxcolor=black@0.65:boxborderw=8:x=(w-text_w)/2:y=h-th-18"
            )
        if wm_filter:
            vf = f"{vf},{wm_filter}"
        await _run_ffmpeg(["-i", str(working), "-t", "15", "-vf", vf, str(out)])
        return out, "animation"

    if fmt in ("original", ""):
        ext = working.suffix.lower()
        is_video_file = ext in (".mp4", ".mkv", ".mov", ".webm")
        if is_video_file:
            final_vid = await _finalize_video_pipeline(
                working,
                work_dir,
                stem=stem,
                out_name=f"{stem}_processed.mp4",
                force_transcode=False,
                compress_mb=compress_mb,
                video_vf=video_vf,
                af_filter=af_filter,
                af_args=af_args,
                overlay_logo_path=overlay_logo_path,
                intro_clip_path=intro_clip_path,
                outro_clip_path=outro_clip_path,
                privacy_clean=privacy_clean,
                audio_bitrate_compressed="96k",
            )
            return final_vid, "video"

        if ext in (".mp3", ".m4a", ".flac", ".wav"):
            if af_filter:
                fx_out = work_dir / f"{stem}_fx{ext}"
                await _run_ffmpeg(["-i", str(working), *af_args, str(fx_out)])
                working = fx_out
            if privacy_clean:
                working = await strip_media_metadata(working, work_dir)
            return working, "audio"
        if ext in (".jpg", ".jpeg", ".png", ".webp"):
            out_img = await strip_media_metadata(working, work_dir) if privacy_clean else working
            return out_img, "photo"
        if ext == ".ogg":
            return working, "voice"
        out_vid = await strip_media_metadata(working, work_dir) if privacy_clean else working
        return out_vid, "video"

    if fmt == "mp3":
        out = work_dir / f"{stem}.mp3"
        if working.suffix.lower() != ".mp3" or af_filter:
            if out.resolve() == working.resolve():
                out = work_dir / f"{stem}_conv.mp3"
            await _run_ffmpeg(["-i", str(working), "-vn", *af_args, "-c:a", "libmp3lame", "-b:a", "320k", str(out)])
        else:
            out = working
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        else:
            await asyncio.to_thread(embed_audio_metadata, out, title=title, artist=artist, cover_path=cover_path)
        return out, "audio"

    if fmt == "m4a":
        out = work_dir / f"{stem}.m4a"
        if working.suffix.lower() != ".m4a" or af_filter:
            if out.resolve() == working.resolve():
                out = work_dir / f"{stem}_conv.m4a"
            await _run_ffmpeg(["-i", str(working), "-vn", *af_args, "-c:a", "aac", "-b:a", "256k", str(out)])
        else:
            out = working
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        else:
            await asyncio.to_thread(embed_audio_metadata, out, title=title, artist=artist, cover_path=cover_path)
        return out, "audio"

    if fmt == "flac":
        out = work_dir / f"{stem}.flac"
        if out.resolve() == working.resolve():
            out = work_dir / f"{stem}_conv.flac"
        await _run_ffmpeg(["-i", str(working), "-vn", *af_args, "-c:a", "flac", str(out)])
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        return out, "audio"

    if fmt == "voice":
        out = work_dir / f"{stem}_voice.ogg"
        await _run_ffmpeg(["-i", str(working), "-vn", *af_args, "-c:a", "libopus", "-b:a", "64k", str(out)])
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        return out, "voice"

    if fmt == "video_note":
        # Telegram Video Notes must be 1:1 square MP4 <= 60 seconds
        out = work_dir / f"{stem}_vnote.mp4"
        await _run_ffmpeg([
            "-i", str(working),
            "-t", "59",
            "-vf", "crop=min(iw\\,ih):min(iw\\,ih),scale=384:384",
            "-c:v", "libx264", "-preset", "fast", "-crf", "24",
            "-c:a", "aac", "-b:a", "96k",
            "-movflags", "+faststart",
            str(out),
        ])
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        return out, "video_note"

    if fmt == "mp4":
        final_mp4 = await _finalize_video_pipeline(
            working,
            work_dir,
            stem=stem,
            out_name=f"{stem}_converted.mp4",
            force_transcode=working.suffix.lower() != ".mp4",
            compress_mb=compress_mb,
            video_vf=video_vf,
            af_filter=af_filter,
            af_args=af_args,
            overlay_logo_path=overlay_logo_path,
            intro_clip_path=intro_clip_path,
            outro_clip_path=outro_clip_path,
            privacy_clean=privacy_clean,
            audio_bitrate_compressed="128k",
        )
        return final_mp4, "video"

    if fmt == "ringtone":
        # 30-second MP3 ringtone with subtle fade-out
        out = work_dir / f"{stem}_ringtone.mp3"
        rt_filter = f"{af_filter},afade=t=out:st=28:d=2" if af_filter else "afade=t=out:st=28:d=2"
        await _run_ffmpeg([
            "-i", str(working),
            "-vn",
            "-t", "30",
            "-af", rt_filter,
            "-c:a", "libmp3lame",
            "-b:a", "192k",
            str(out),
        ])
        if privacy_clean:
            out = await strip_media_metadata(out, work_dir)
        else:
            await asyncio.to_thread(embed_audio_metadata, out, title=f"{title} (Ringtone)", artist=artist, cover_path=cover_path)
        return out, "audio"

    if fmt == "vertical_9_16":
        # Auto-frame horizontal video into 9:16 Reels/Shorts with blurred backdrop + full branding pipeline
        raw_reels = work_dir / f"{stem}_reels_raw.mp4"
        fg_extra = f",{video_vf}" if video_vf else ""
        fc = (
            "[0:v]split=2[bg][fg];"
            "[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:10[bgb];"
            f"[fg]scale=1080:-2{fg_extra}[fgs];"
            "[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1"
        )
        cmd = [
            "-i", str(working),
            "-filter_complex", fc,
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            *af_args,
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            str(raw_reels),
        ]
        await _run_ffmpeg(cmd)
        final_reels = await _finalize_video_pipeline(
            raw_reels,
            work_dir,
            stem=f"{stem}_reels_9x16",
            out_name=f"{stem}_reels_9x16.mp4",
            force_transcode=False,
            compress_mb=compress_mb,
            video_vf=None,
            af_filter=None,
            af_args=af_args,
            overlay_logo_path=overlay_logo_path,
            intro_clip_path=intro_clip_path,
            outro_clip_path=outro_clip_path,
            privacy_clean=privacy_clean,
        )
        return final_reels, "video"

    return working, "document"

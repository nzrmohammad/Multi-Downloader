"""Magnet & torrent download bridge via aria2c (bounded size, no seeding)."""
from __future__ import annotations

import asyncio
import re
import shutil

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


class MagnetTorrentDownloader(BaseDownloader):
    platform_id = "torrent"
    display_name = "Torrent / Magnet"
    accent_color = "#14B8A6"
    supported_patterns = (re.compile(r"^magnet:\?xt=urn:btih:[A-Za-z0-9]{20,}", re.I),)
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original", "zip"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        dn_match = re.search(r"[?&]dn=([^&]+)", url)
        from urllib.parse import unquote_plus

        title = unquote_plus(dn_match.group(1))[:100] if dn_match else "Magnet Download"
        hash_match = re.search(r"btih:([A-Za-z0-9]+)", url, re.I)
        media_id = hash_match.group(1)[:40] if hash_match else "magnet"
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            qualities=[QualityOption(id="best", label="فایل اصلی / آرشیو ZIP", ext="zip")],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        aria_bin = shutil.which("aria2c")
        if not aria_bin:
            raise RuntimeError("ابزار aria2c برای دانلود لینک‌های مگنت روی سرور نصب نشده است.")

        await progress(10, "downloading")
        dl_dir = ctx.work_dir / "torrent_files"
        dl_dir.mkdir(parents=True, exist_ok=True)

        cmd = [
            aria_bin,
            "--seed-time=0",
            "--bt-stop-timeout=90",
            "--bt-detach-seed-only=true",
            "--enable-dht=true",
            "--max-overall-upload-limit=1K",
            "--summary-interval=0",
            "--follow-torrent=mem",
        ]
        if ctx.proxy_url and ctx.proxy_url.startswith(("http://", "https://")):
            cmd.append(f"--all-proxy={ctx.proxy_url}")
        cmd.extend(["-d", str(dl_dir), "--", req.url])

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            _, stderr = await asyncio.wait_for(proc.communicate(), timeout=600)
        except TimeoutError as exc:
            proc.kill()
            await proc.wait()
            raise RuntimeError("زمان مجاز دریافت فایل تورنت به پایان رسید.") from exc

        if proc.returncode != 0:
            err = stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(f"aria2c failed ({proc.returncode}): {err}")

        files = sorted([p for p in dl_dir.rglob("*") if p.is_file()])
        if not files:
            raise RuntimeError("هیچ فایلی از لینک مگنت دریافت نشد.")

        await progress(88, "converting")
        if len(files) > 1 or req.target_format == "zip":
            from bot.downloaders.media_pipeline import bundle_files_zip

            out_zip = ctx.work_dir / "torrent_bundle.zip"
            await asyncio.to_thread(bundle_files_zip, files, out_zip)
            await progress(95, "uploading")
            return DownloadResult(file_path=out_zip, media_type="document", title="Torrent Archive")

        f = files[0]
        ext = f.suffix.lower()
        mtype = (
            "video"
            if ext in (".mp4", ".mkv", ".webm", ".mov")
            else "audio"
            if ext in (".mp3", ".m4a", ".flac")
            else "photo"
            if ext in (".jpg", ".jpeg", ".png", ".webp")
            else "document"
        )
        await progress(95, "uploading")
        return DownloadResult(file_path=f, media_type=mtype, title=f.stem[:100])

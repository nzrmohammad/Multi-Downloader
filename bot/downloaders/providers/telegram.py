"""Telegram channel/post downloader plugin with MTProto Userbot support for restricted/private channels."""
from __future__ import annotations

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
from bot.downloaders.media_pipeline import convert_media
from bot.downloaders.userbot_pool import download_via_userbot

_PUBLIC_TG_RE = re.compile(r"(?:https?://)?(?:t\.me|telegram\.me)/([A-Za-z0-9_]{3,})/(\d+)", re.IGNORECASE)
_PRIVATE_TG_RE = re.compile(r"(?:https?://)?(?:t\.me|telegram\.me)/c/(\d+)/(\d+)", re.IGNORECASE)


class TelegramDownloader(BaseDownloader):
    platform_id = "telegram"
    display_name = "Telegram"
    accent_color = "#2AABEE"
    supported_patterns = (_PUBLIC_TG_RE, _PRIVATE_TG_RE)
    capabilities = ProviderCapabilities(
        supports_video=True,
        supports_audio=True,
        supports_playlist=False,
        supports_auth_options=True,
        supported_formats=("original", "mp4", "mp3", "m4a", "voice", "video_note"),
    )

    @staticmethod
    def parse_link(url: str) -> tuple[int | str, int, bool]:
        m_priv = _PRIVATE_TG_RE.search(url)
        if m_priv:
            chat_id = int(f"-100{m_priv.group(1)}")
            return chat_id, int(m_priv.group(2)), True
        m_pub = _PUBLIC_TG_RE.search(url)
        if m_pub:
            return m_pub.group(1), int(m_pub.group(2)), False
        raise ValueError("لینک تلگرام نامعتبر است.")

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        from bot.downloaders.userbot_pool import probe_telegram_message_meta
        from bot.downloaders.ytdlp_helper import _bytes_to_mb, estimate_audio_format_sizes

        chat_ref, msg_id, is_private = self.parse_link(url)
        media_id = f"{chat_ref}_{msg_id}"
        title = f"پست تلگرام ({chat_ref} #{msg_id})"
        exact_mb: float | None = None
        duration_sec: int | None = None
        if ctx.userbot_session_string and ctx.tg_api_id and ctx.tg_api_hash:
            try:
                sz_bytes, probed_title, probed_dur = await probe_telegram_message_meta(
                    ctx.userbot_session_string,
                    ctx.tg_api_id,
                    ctx.tg_api_hash,
                    chat_ref,
                    msg_id,
                )
                if sz_bytes:
                    exact_mb = _bytes_to_mb(sz_bytes)
                if probed_title:
                    title = probed_title
                if probed_dur:
                    duration_sec = probed_dur
            except Exception:
                pass
        audio_sizes = estimate_audio_format_sizes(duration_sec)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=media_id,
            title=title,
            source_url=url,
            author=str(chat_ref),
            duration_sec=duration_sec,
            qualities=[
                QualityOption(
                    id="best",
                    label="فایل اصلی تلگرام",
                    ext="mp4",
                    filesize_mb=exact_mb,
                    is_exact_size=exact_mb is not None,
                ),
                QualityOption(id="audio", label="تبدیل به MP3", ext="mp3", filesize_mb=audio_sizes["mp3"]),
            ],
            requires_auth=is_private,
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        if not (ctx.userbot_session_string and ctx.tg_api_id and ctx.tg_api_hash):
            raise RuntimeError(
                "برای دانلود از پست‌ها/کانال‌های تلگرام، حداقل یک Userbot MTProto و TG_API_ID/TG_API_HASH باید در پنل تنظیم شود."
            )
        await progress(20, "downloading")
        chat_ref, msg_id, _ = self.parse_link(req.url)
        raw_path, detected_type, title = await download_via_userbot(
            session_string=ctx.userbot_session_string,
            api_id=ctx.tg_api_id,
            api_hash=ctx.tg_api_hash,
            chat_ref=chat_ref,
            message_id=msg_id,
            work_dir=ctx.work_dir,
        )
        await progress(80, "converting")
        target_fmt = req.target_format
        if req.quality == "audio" and target_fmt == "original":
            target_fmt = "mp3"

        if target_fmt == "original" and not (req.trim_start or req.trim_end or req.compress_mb):
            if req.privacy_clean:
                from bot.downloaders.media_pipeline import strip_media_metadata

                final_path = await strip_media_metadata(raw_path, ctx.work_dir)
            else:
                final_path = raw_path
            media_type = detected_type
        else:
            final_path, media_type = await convert_media(
                raw_path,
                target_fmt,
                ctx.work_dir,
                title=title,
                trim_start=req.trim_start,
                trim_end=req.trim_end,
                compress_mb=req.compress_mb,
                privacy_clean=req.privacy_clean,
            )

        await progress(95, "uploading")
        return DownloadResult(file_path=final_path, media_type=media_type, title=title)

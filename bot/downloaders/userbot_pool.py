"""MTProto Userbot Pool (Kurigram/Pyrogram) for private or forward-restricted Telegram posts."""
from __future__ import annotations

import logging
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.security import decrypt_secret, encrypt_secret
from bot.config import get_settings
from bot.db.repositories.session_repo import SessionPoolRepository

logger = logging.getLogger(__name__)


class TelegramUserbotPool:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.repo = SessionPoolRepository(session)
        self.settings = get_settings()

    async def add_session(self, label: str, session_string: str, phone_hint: str | None = None):
        encrypted = encrypt_secret(session_string.strip(), self.settings.SESSION_ENCRYPTION_KEY)
        return await self.repo.add_tg_userbot(label, encrypted, phone_hint)

    async def acquire_with_id(self, *, exclude_ids: set[int] | None = None) -> tuple[int, str] | None:
        row = (
            await self.repo.pick_tg_userbot(exclude_ids=exclude_ids)
            if exclude_ids
            else await self.repo.pick_tg_userbot()
        )
        if row is None:
            return None
        return row.id, decrypt_secret(row.encrypted_session_string, self.settings.SESSION_ENCRYPTION_KEY)

    async def acquire_session_string(self) -> str | None:
        acquired = await self.acquire_with_id()
        return acquired[1] if acquired is not None else None

    async def report_failure(self, session_id: int | None, error_msg: str) -> None:
        if session_id is None:
            return
        low = error_msg.lower()
        status = (
            "floodwait"
            if "floodwait" in low
            else "revoked"
            if any(k in low for k in ("authkey", "revoked", "deactivated", "banned"))
            else "error"
        )
        await self.repo.mark_tg_userbot_status(session_id, status=status)


async def download_via_userbot(
    session_string: str,
    api_id: int,
    api_hash: str,
    chat_ref: int | str,
    message_id: int,
    work_dir: Path,
) -> tuple[Path, str, str]:
    """Download media from a public/private/restricted Telegram post using MTProto Userbot."""
    from pyrogram import Client

    client = Client(
        name="worker_userbot",
        api_id=api_id,
        api_hash=api_hash,
        session_string=session_string,
        in_memory=True,
        no_updates=True,
    )
    async with client:
        msg = await client.get_messages(chat_ref, message_id)
        if msg is None or msg.empty:
            raise RuntimeError("پیام تلگرامی یافت نشد یا یوزربات عضو کانال نیست.")

        if not (msg.video or msg.audio or msg.voice or msg.video_note or msg.photo or msg.document or msg.animation):
            raise RuntimeError("این پیام شامل فایل رسانه‌ای قابل دانلود نیست.")

        dest = await client.download_media(msg, file_name=str(work_dir) + "/")
        if not dest:
            raise RuntimeError("دانلود فایل از تلگرام ناموفق بود.")
        path = Path(dest)
        media_type = (
            "video" if (msg.video or msg.animation)
            else "audio" if msg.audio
            else "voice" if msg.voice
            else "video_note" if msg.video_note
            else "photo" if msg.photo
            else "document"
        )
        title = (msg.caption or msg.text or path.stem)[:120]
        return path, media_type, title

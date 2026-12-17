"""Instagram Session & Proxy Pool manager with Fernet decryption and cooldown rotation."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.security import decrypt_secret, encrypt_secret
from bot.config import get_settings
from bot.db.repositories.session_repo import SessionPoolRepository


@dataclass(slots=True)
class AcquiredIGAuth:
    session_id: int | None
    cookies_file: Path
    proxy_url: str | None
    is_user_personal: bool = False


def write_netscape_cookies(raw_cookies: str, dest_path: Path) -> Path:
    """Convert raw Netscape cookies.txt, JSON cookie list, or sessionid token into cookies.txt."""
    text = raw_cookies.strip()
    if "# Netscape HTTP Cookie File" in text or "\t" in text:
        dest_path.write_text(text + "\n", encoding="utf-8")
        return dest_path

    lines = ["# Netscape HTTP Cookie File"]
    if text.startswith("[") or text.startswith("{"):
        parsed = json.loads(text)
        items = parsed if isinstance(parsed, list) else [parsed]
        for c in items:
            domain = c.get("domain", ".instagram.com")
            sub = "TRUE" if domain.startswith(".") else "FALSE"
            path = c.get("path", "/")
            secure = "TRUE" if c.get("secure", True) else "FALSE"
            exp = str(int(c.get("expirationDate", 2147483647)))
            name = c["name"]
            value = c["value"]
            lines.append(f"{domain}\t{sub}\t{path}\t{secure}\t{exp}\t{name}\t{value}")
    else:
        # Bare sessionid string
        lines.append(f".instagram.com\tTRUE\t/\tTRUE\t2147483647\tsessionid\t{text}")

    dest_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return dest_path


class InstagramSessionManager:
    def __init__(self, session: AsyncSession):
        self.session = session
        self.repo = SessionPoolRepository(session)
        self.secret = get_settings().SESSION_ENCRYPTION_KEY

    async def add_admin_session(
        self,
        label: str,
        username: str,
        raw_cookies: str,
        proxy_url: str | None = None,
    ):
        encrypted = encrypt_secret(raw_cookies.strip(), self.secret)
        return await self.repo.add_ig_session(label, username, encrypted, proxy_url)

    async def save_user_personal_session(
        self,
        telegram_id: int,
        raw_cookies: str,
        ig_username: str | None = None,
    ):
        encrypted = encrypt_secret(raw_cookies.strip(), self.secret)
        return await self.repo.upsert_user_ig_session(telegram_id, encrypted, ig_username)

    async def acquire_for_job(
        self,
        work_dir: Path,
        user_telegram_id: int,
        prefer_personal: bool = False,
        exclude_session_ids: set[int] | None = None,
    ) -> AcquiredIGAuth | None:
        if prefer_personal:
            personal = await self.repo.get_user_ig_session(user_telegram_id)
            if personal is not None:
                raw = decrypt_secret(personal.encrypted_cookies, self.secret)
                cpath = write_netscape_cookies(raw, work_dir / "ig_user_cookies.txt")
                return AcquiredIGAuth(
                    session_id=None,
                    cookies_file=cpath,
                    proxy_url=None,
                    is_user_personal=True,
                )

        pool_row = (
            await self.repo.pick_available_ig_session(exclude_ids=exclude_session_ids)
            if exclude_session_ids
            else await self.repo.pick_available_ig_session()
        )
        if pool_row is None:
            return None
        raw = decrypt_secret(pool_row.encrypted_cookies, self.secret)
        cpath = write_netscape_cookies(raw, work_dir / f"ig_pool_{pool_row.id}.txt")
        return AcquiredIGAuth(
            session_id=pool_row.id,
            cookies_file=cpath,
            proxy_url=pool_row.proxy_url,
            is_user_personal=False,
        )

    async def report_failure(self, session_id: int | None, error_msg: str) -> None:
        if session_id is None:
            return
        lowered = error_msg.lower()
        is_checkpoint = any(k in lowered for k in ("checkpoint", "challenge", "login_required", "suspended"))
        await self.repo.mark_ig_session_error(
            session_id,
            error_msg=error_msg,
            checkpoint=is_checkpoint,
            cooldown_minutes=30,
        )

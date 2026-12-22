"""System access policy: Maintenance Mode, Drain Mode, Invite-Only/Waitlist, VIP-Only & Anti-Spam Cooldown."""

from __future__ import annotations

import logging
import secrets
import time
from typing import Any

from aiogram import Bot
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import AccessInviteCode, AppSetting, User, WaitlistRequest
from bot.services.quota_service import resolve_entitlements

logger = logging.getLogger(__name__)

SYSTEM_ACCESS_POLICY_KEY = "system_access_policy"
DEFAULT_ACCESS_POLICY: dict[str, Any] = {
    "maintenance_mode": False,
    "maintenance_message": "🛠 ربات موقتاً جهت بروزرسانی و بهبود سرعت در حال نگهداری است. لطفاً کمی بعد تلاش کنید.",
    "maintenance_eta": "",
    "drain_mode": False,
    "invite_only": False,
    "vip_only_mode": False,
    "antispam_cooldown_sec": 0,
    "notify_user_ids": [],
    "global_webhook_url": "",
}

_USER_LINK_LAST_TS: dict[int, float] = {}


async def get_access_policy(session: AsyncSession) -> dict[str, Any]:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == SYSTEM_ACCESS_POLICY_KEY))).scalar_one_or_none()
    merged = dict(DEFAULT_ACCESS_POLICY)
    if row is not None and isinstance(row.value_json, dict):
        merged.update(row.value_json)
    return merged


async def update_access_policy(
    session: AsyncSession,
    *,
    bot: Bot | None = None,
    maintenance_mode: bool | None = None,
    maintenance_message: str | None = None,
    maintenance_eta: str | None = None,
    drain_mode: bool | None = None,
    invite_only: bool | None = None,
    vip_only_mode: bool | None = None,
    antispam_cooldown_sec: int | None = None,
    global_webhook_url: str | None = None,
) -> dict[str, Any]:
    current = await get_access_policy(session)
    was_maint = bool(current.get("maintenance_mode"))

    if maintenance_mode is not None:
        current["maintenance_mode"] = bool(maintenance_mode)
    if maintenance_message is not None:
        current["maintenance_message"] = maintenance_message.strip()[:400] or DEFAULT_ACCESS_POLICY["maintenance_message"]
    if maintenance_eta is not None:
        current["maintenance_eta"] = maintenance_eta.strip()[:80]
    if drain_mode is not None:
        current["drain_mode"] = bool(drain_mode)
    if invite_only is not None:
        current["invite_only"] = bool(invite_only)
    if vip_only_mode is not None:
        current["vip_only_mode"] = bool(vip_only_mode)
    if antispam_cooldown_sec is not None:
        current["antispam_cooldown_sec"] = max(0, min(300, int(antispam_cooldown_sec)))
    if global_webhook_url is not None:
        current["global_webhook_url"] = global_webhook_url.strip()[:500]

    notify_targets: list[int] = []
    if was_maint and not current["maintenance_mode"]:
        notify_targets = [int(uid) for uid in (current.get("notify_user_ids") or [])]
        current["notify_user_ids"] = []

    row = (await session.execute(select(AppSetting).where(AppSetting.key == SYSTEM_ACCESS_POLICY_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=SYSTEM_ACCESS_POLICY_KEY, value_json=current))
    else:
        row.value_json = current
    await session.flush()

    if bot is not None and notify_targets:
        for uid in notify_targets[:200]:
            try:
                await bot.send_message(
                    uid,
                    "✅ <b>تعمیرات سرور به پایان رسید!</b>\nربات هم‌اکنون کاملاً فعال و آماده دریافت لینک‌های شماست. 🚀",
                    parse_mode="HTML",
                )
            except Exception as exc:
                logger.debug("Failed maintenance resume notify for %s: %s", uid, exc)
    return current


async def subscribe_maintenance_notify(session: AsyncSession, telegram_id: int) -> int:
    current = await get_access_policy(session)
    ids = [int(x) for x in (current.get("notify_user_ids") or [])]
    if telegram_id not in ids:
        ids.append(telegram_id)
        current["notify_user_ids"] = ids[-500:]
        row = (await session.execute(select(AppSetting).where(AppSetting.key == SYSTEM_ACCESS_POLICY_KEY))).scalar_one_or_none()
        if row is None:
            session.add(AppSetting(key=SYSTEM_ACCESS_POLICY_KEY, value_json=current))
        else:
            row.value_json = current
        await session.flush()
    return len(current["notify_user_ids"])


def check_and_touch_cooldown(telegram_id: int, cooldown_sec: int) -> int:
    """Return remaining cooldown seconds (>0 means throttled), or 0 and update timestamp."""
    if cooldown_sec <= 0 or telegram_id in get_settings().ADMIN_IDS:
        return 0
    now = time.monotonic()
    if len(_USER_LINK_LAST_TS) > 5000:
        cutoff = now - max(60.0, float(cooldown_sec) * 2)
        stale = [k for k, ts in _USER_LINK_LAST_TS.items() if ts < cutoff]
        for k in stale:
            _USER_LINK_LAST_TS.pop(k, None)
    last = _USER_LINK_LAST_TS.get(telegram_id, 0.0)
    elapsed = now - last
    if elapsed < cooldown_sec:
        return max(1, int(cooldown_sec - elapsed))
    _USER_LINK_LAST_TS[telegram_id] = now
    return 0


async def evaluate_download_access_gate(
    session: AsyncSession,
    telegram_id: int,
    ent: Any,
    *,
    check_maintenance: bool = False,
    check_invite: bool = False,
) -> tuple[int, str | None]:
    """Single source of truth for Maintenance, Drain, Invite-Only, VIP-Only & Anti-Spam checks."""
    if telegram_id in get_settings().ADMIN_IDS:
        return 200, None
    policy = await get_access_policy(session)
    if check_maintenance and policy.get("maintenance_mode"):
        return 503, str(policy.get("maintenance_message") or "🛠 ربات در حال تعمیرات است.")
    if policy.get("drain_mode"):
        return 503, "⏳ سرور در حال تکمیل صف و آماده‌سازی برای بروزرسانی است؛ لینک جدید موقتاً پذیرفته نمی‌شود."
    if check_invite and policy.get("invite_only") and not await is_user_invite_authorized(session, telegram_id):
        return 403, "🔐 ربات فقط با دعوت‌نامه یا تایید ادمین فعال است."
    if policy.get("vip_only_mode") and not ent.is_paid:
        return 403, "💎 به علت ترافیک بالا، سرویس موقتاً فقط برای کاربران اشتراکی (VIP) باز است."
    wait_sec = check_and_touch_cooldown(telegram_id, int(policy.get("antispam_cooldown_sec") or 0))
    if wait_sec > 0:
        return 429, f"🛡 محدودیت ضداسپم فعال است؛ لطفاً {wait_sec} ثانیه دیگر تلاش کنید."
    return 200, None


async def is_user_invite_authorized(session: AsyncSession, telegram_id: int) -> bool:
    """Return True if user bypasses Invite-Only gate (admin, invited via referral, or waitlist approved)."""
    if telegram_id in get_settings().ADMIN_IDS:
        return True
    user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    if user is not None and user.referred_by_id is not None:
        return True
    req = (
        await session.execute(select(WaitlistRequest).where(WaitlistRequest.user_telegram_id == telegram_id))
    ).scalar_one_or_none()
    if req is not None and req.status == "approved":
        return True
    ent = await resolve_entitlements(session, telegram_id)
    return ent.is_paid


async def create_invite_code(
    session: AsyncSession,
    *,
    creator_telegram_id: int | None = None,
    max_uses: int = 1,
    is_admin: bool = False,
) -> AccessInviteCode:
    if not is_admin and creator_telegram_id is not None:
        active_cnt = int(
            (
                await session.execute(
                    select(func.count(AccessInviteCode.id)).where(
                        AccessInviteCode.creator_telegram_id == creator_telegram_id,
                        AccessInviteCode.is_active.is_(True),
                    )
                )
            ).scalar()
            or 0
        )
        if active_cnt >= 3:
            raise ValueError("هر کاربر حداکثر 3 کد دعوت فعال می‌تواند بسازد.")
        max_uses = 1

    code_str = f"INV-{secrets.token_hex(3).upper()}"
    row = AccessInviteCode(
        code=code_str,
        creator_telegram_id=creator_telegram_id,
        max_uses=max(1, min(1000, int(max_uses or 1))),
    )
    session.add(row)
    await session.flush()
    return row


async def list_invite_codes(session: AsyncSession, creator_telegram_id: int | None = None) -> list[AccessInviteCode]:
    stmt = select(AccessInviteCode).order_by(AccessInviteCode.created_at.desc()).limit(50)
    if creator_telegram_id is not None:
        stmt = stmt.where(AccessInviteCode.creator_telegram_id == creator_telegram_id)
    return list((await session.execute(stmt)).scalars().all())


async def redeem_access_invite_code(session: AsyncSession, telegram_id: int, code: str) -> dict:
    clean = (code or "").strip().upper()
    inv = (await session.execute(select(AccessInviteCode).where(AccessInviteCode.code == clean))).scalar_one_or_none()
    if inv is None or not inv.is_active or inv.used_count >= inv.max_uses:
        return {"ok": False, "error": "کد دعوت نامعتبر یا منقضی شده است."}

    res = await session.execute(
        update(AccessInviteCode)
        .where(
            AccessInviteCode.id == inv.id,
            AccessInviteCode.is_active.is_(True),
            AccessInviteCode.used_count < AccessInviteCode.max_uses,
        )
        .values(used_count=AccessInviteCode.used_count + 1)
    )
    if res.rowcount != 1:
        return {"ok": False, "error": "کد دعوت نامعتبر یا منقضی شده است."}
    await session.refresh(inv)
    if inv.used_count >= inv.max_uses:
        inv.is_active = False

    req = (
        await session.execute(select(WaitlistRequest).where(WaitlistRequest.user_telegram_id == telegram_id))
    ).scalar_one_or_none()
    if req is None:
        req = WaitlistRequest(user_telegram_id=telegram_id, status="approved", note=f"code:{clean}")
        session.add(req)
    else:
        req.status = "approved"
        req.note = f"code:{clean}"
    await session.flush()
    return {"ok": True, "code": clean}


async def request_waitlist_entry(session: AsyncSession, telegram_id: int, note: str = "") -> WaitlistRequest:
    req = (
        await session.execute(select(WaitlistRequest).where(WaitlistRequest.user_telegram_id == telegram_id))
    ).scalar_one_or_none()
    if req is None:
        req = WaitlistRequest(user_telegram_id=telegram_id, status="pending", note=note.strip()[:200])
        session.add(req)
        await session.flush()
    return req


async def list_waitlist(session: AsyncSession, status: str | None = "pending") -> list[WaitlistRequest]:
    stmt = select(WaitlistRequest).order_by(WaitlistRequest.created_at.desc()).limit(50)
    if status:
        stmt = stmt.where(WaitlistRequest.status == status)
    return list((await session.execute(stmt)).scalars().all())


async def decide_waitlist(
    session: AsyncSession,
    user_telegram_id: int,
    *,
    approved: bool,
    bot: Bot | None = None,
) -> bool:
    req = (
        await session.execute(select(WaitlistRequest).where(WaitlistRequest.user_telegram_id == user_telegram_id))
    ).scalar_one_or_none()
    if req is None:
        if not approved:
            return False
        req = WaitlistRequest(user_telegram_id=user_telegram_id, status="approved", note="admin_grant")
        session.add(req)
    else:
        req.status = "approved" if approved else "rejected"
    await session.flush()

    if bot is not None:
        try:
            msg = (
                "🎉 <b>درخواست عضویت شما تایید شد!</b>\nاکنون می‌توانید /start را بزنید و از ربات استفاده کنید."
                if approved
                else "⛔ متاسفانه درخواست عضویت شما در حال حاضر تایید نشد."
            )
            await bot.send_message(user_telegram_id, msg, parse_mode="HTML")
        except Exception:
            pass
    return True

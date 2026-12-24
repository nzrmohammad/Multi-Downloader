"""Subscription, Happy Hour, and free-tier quota enforcement."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import AppSetting, User
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository

QUALITY_RANK = {"360p": 1, "480p": 2, "720p": 3, "1080p": 4, "1440p": 5, "4k": 6, "2160p": 6, "best": 4}
_HAPPY_HOUR_KEY = "happy_hour_config"
_DEFAULT_HAPPY_HOUR = {"enabled": False, "start_hour": 2, "end_hour": 7, "mode": "free"}
_USER_QUOTA_LOCKS: dict[int, asyncio.Lock] = {}


def user_quota_lock(telegram_id: int) -> asyncio.Lock:
    """Return an asyncio lock per Telegram user to serialize concurrent quota checks/debits."""
    if len(_USER_QUOTA_LOCKS) > 5000:
        for k in [key for key, lk in _USER_QUOTA_LOCKS.items() if not lk.locked() and key != telegram_id]:
            _USER_QUOTA_LOCKS.pop(k, None)
    lock = _USER_QUOTA_LOCKS.get(telegram_id)
    if lock is None:
        lock = asyncio.Lock()
        _USER_QUOTA_LOCKS[telegram_id] = lock
    return lock


async def get_happy_hour_config(session: AsyncSession) -> dict[str, Any]:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == _HAPPY_HOUR_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value_json, dict):
        return dict(_DEFAULT_HAPPY_HOUR)
    return {
        "enabled": bool(row.value_json.get("enabled", False)),
        "start_hour": int(row.value_json.get("start_hour", 2)) % 24,
        "end_hour": int(row.value_json.get("end_hour", 7)) % 24,
        "mode": row.value_json.get("mode") if row.value_json.get("mode") in ("free", "half") else "free",
    }


async def set_happy_hour_config(
    session: AsyncSession,
    *,
    enabled: bool,
    start_hour: int,
    end_hour: int,
    mode: str = "free",
) -> dict[str, Any]:
    norm = {
        "enabled": bool(enabled),
        "start_hour": int(start_hour) % 24,
        "end_hour": int(end_hour) % 24,
        "mode": mode if mode in ("free", "half") else "free",
    }
    row = (await session.execute(select(AppSetting).where(AppSetting.key == _HAPPY_HOUR_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=_HAPPY_HOUR_KEY, value_json=norm))
    else:
        row.value_json = norm
    await session.flush()
    return norm


def is_happy_hour_active(cfg: dict[str, Any], *, now: datetime | None = None, tz_name: str | None = None) -> bool:
    """Return True if local hour falls inside the configured Happy Hour window."""
    if not cfg.get("enabled"):
        return False
    tz = ZoneInfo(tz_name or get_settings().TIMEZONE or "Asia/Tehran")
    local_dt = now.astimezone(tz) if now is not None else datetime.now(tz)
    h = local_dt.hour
    start_h = int(cfg.get("start_hour", 2)) % 24
    end_h = int(cfg.get("end_hour", 7)) % 24
    if start_h == end_h:
        return True
    if start_h < end_h:
        return start_h <= h < end_h
    return h >= start_h or h < end_h


def is_in_quiet_hours(
    presets: dict[str, Any] | None, *, now: datetime | None = None, tz_name: str | None = None
) -> bool:
    """Return True when the local hour falls inside a user's configured Quiet Hours window."""
    if not isinstance(presets, dict):
        return False
    qh = presets.get("quiet_hours")
    if not isinstance(qh, dict) or not qh.get("enabled"):
        return False
    return is_happy_hour_active(
        {"enabled": True, "start_hour": qh.get("start_hour", 0), "end_hour": qh.get("end_hour", 8)},
        now=now,
        tz_name=tz_name,
    )


def next_happy_hour_start_utc(
    cfg: dict[str, Any], *, now: datetime | None = None, tz_name: str | None = None
) -> datetime:
    """Return the next UTC timestamp when the configured Happy Hour window begins."""
    tz = ZoneInfo(tz_name or get_settings().TIMEZONE or "Asia/Tehran")
    ref = now.astimezone(tz) if now is not None else datetime.now(tz)
    start_h = int(cfg.get("start_hour", 2)) % 24
    candidate = ref.replace(hour=start_h, minute=0, second=0, microsecond=0)
    if candidate <= ref:
        candidate += timedelta(days=1)
    return candidate.astimezone(UTC)


@dataclass(slots=True)
class EffectiveEntitlements:
    plan_name: str
    is_paid: bool
    daily_quota: int  # 0 = unlimited
    used_today: int
    extra_quota_balance: int
    max_file_mb: int
    max_quality: str
    allow_playlist: bool
    allow_format_convert: bool
    allow_private_ig: bool
    allow_ai_tools: bool
    priority_queue: bool
    remove_watermark_footer: bool
    allowed_platforms: list[str] | None = None  # None / [] = all enabled platforms
    allow_pooled_cookies: bool = False
    allow_restricted_tg: bool = False
    allow_adult: bool = False
    expires_at: str | None = None
    is_team_member: bool = False
    happy_hour_active: bool = False
    happy_hour_mode: str = ""

    def is_platform_allowed(self, platform_id: str) -> bool:
        pid = (platform_id or "").strip().lower()
        if pid in ("adult", "adult_18") and not self.allow_adult:
            return False
        if not self.allowed_platforms:
            return True
        return pid in self.allowed_platforms

    @property
    def remaining_today(self) -> int | None:
        if self.daily_quota <= 0:
            return None
        return max(0, self.daily_quota - self.used_today)

    @property
    def can_download(self) -> bool:
        if self.daily_quota <= 0:
            return True
        return self.used_today < self.daily_quota or self.extra_quota_balance > 0

    def is_quality_allowed(self, quality: str) -> bool:
        q = quality.lower().strip()
        if q in ("best", "audio", "original"):
            return True
        max_rank = QUALITY_RANK.get(self.max_quality.lower(), 3)
        req_rank = QUALITY_RANK.get(q, 3)
        return req_rank <= max_rank


async def resolve_entitlements(
    session: AsyncSession,
    telegram_id: int,
    *,
    now: datetime | None = None,
) -> EffectiveEntitlements:
    from bot.services.app_settings_service import get_store_settings

    settings = get_settings()
    store = await get_store_settings(session)
    sub_repo = SubscriptionRepository(session)
    dl_repo = DownloadRepository(session)
    user = await UserRepository(session).get_by_telegram_id(telegram_id)
    bonus = user.bonus_daily_downloads if user else 0
    extra_bal = user.extra_quota_balance if user else 0

    used_today = await dl_repo.count_today_usage(telegram_id, store.timezone)
    active = await sub_repo.get_active_subscription(telegram_id)
    is_team_member = False
    if active is None:
        from bot.services.team_service import get_team_owner_id

        owner_id = await get_team_owner_id(session, telegram_id)
        if owner_id is not None:
            owner_active = await sub_repo.get_active_subscription(owner_id)
            if owner_active is not None:
                active = owner_active
                is_team_member = True

    hh_cfg = await get_happy_hour_config(session)
    hh_active = is_happy_hour_active(hh_cfg, now=now, tz_name=store.timezone)
    hh_mode = str(hh_cfg.get("mode") or "free") if hh_active else ""

    if active is None:
        daily = 0 if store.free_daily_quota <= 0 else store.free_daily_quota + bonus
        if hh_active and daily > 0:
            daily = 0 if hh_mode == "free" else (daily * 2)
        return EffectiveEntitlements(
            plan_name="رایگان" if settings.DEFAULT_LANGUAGE == "fa" else "Free",
            is_paid=False,
            daily_quota=daily,
            used_today=used_today,
            extra_quota_balance=extra_bal,
            max_file_mb=store.free_max_file_mb,
            max_quality=store.free_max_quality,
            allow_playlist=False,
            allow_format_convert=True,
            allow_private_ig=False,
            allow_ai_tools=False,
            priority_queue=False,
            remove_watermark_footer=False,
            allowed_platforms=list(store.free_allowed_platforms) if store.free_allowed_platforms else None,
            allow_pooled_cookies=bool(store.free_allow_pooled_cookies),
            allow_restricted_tg=bool(store.free_allow_restricted_tg),
            allow_adult=bool(store.free_allow_adult),
            expires_at=None,
            happy_hour_active=hh_active,
            happy_hour_mode=hh_mode,
        )

    sub, plan = active
    daily = plan.daily_quota
    if hh_active and daily > 0:
        daily = 0 if hh_mode == "free" else (daily * 2)
    raw_allowed = (getattr(plan, "allowed_platforms_json", "") or "").strip()
    allowed_platforms: list[str] | None = None
    if raw_allowed:
        import json as _json

        try:
            parsed_plats = _json.loads(raw_allowed)
            if isinstance(parsed_plats, list) and parsed_plats:
                allowed_platforms = [str(x).strip().lower() for x in parsed_plats if str(x).strip()]
        except Exception:
            allowed_platforms = None
    return EffectiveEntitlements(
        plan_name=plan.name_fa,
        is_paid=True,
        daily_quota=daily,
        used_today=used_today,
        extra_quota_balance=extra_bal,
        max_file_mb=plan.max_file_mb,
        max_quality=plan.max_quality,
        allow_playlist=plan.allow_playlist,
        allow_format_convert=plan.allow_format_convert,
        allow_private_ig=plan.allow_private_ig,
        allow_ai_tools=plan.allow_ai_tools,
        priority_queue=plan.priority_queue,
        remove_watermark_footer=plan.remove_watermark_footer,
        allowed_platforms=allowed_platforms,
        allow_pooled_cookies=bool(getattr(plan, "allow_pooled_cookies", False)),
        allow_restricted_tg=bool(getattr(plan, "allow_restricted_tg", False)),
        allow_adult=bool(getattr(plan, "allow_adult", False)),
        expires_at=sub.expires_at.isoformat(),
        is_team_member=is_team_member,
        happy_hour_active=hh_active,
        happy_hour_mode=hh_mode,
    )


async def consume_extra_quota_if_needed(session: AsyncSession, telegram_id: int, ent: EffectiveEntitlements) -> bool:
    """Atomically decrement extra_quota_balance when daily_quota is exhausted. Returns True if consumed."""
    if ent.daily_quota > 0 and ent.used_today >= ent.daily_quota and ent.extra_quota_balance > 0:
        res = await session.execute(
            update(User)
            .where(User.telegram_id == telegram_id, User.extra_quota_balance > 0)
            .values(extra_quota_balance=User.extra_quota_balance - 1)
        )
        if res.rowcount == 1:
            await session.flush()
            return True
    return False


async def refund_extra_quota(session: AsyncSession, telegram_id: int, count: int = 1) -> None:
    """Refund extra_quota_balance when a queued job fails or is cancelled before delivery."""
    if count <= 0:
        return
    await session.execute(
        update(User)
        .where(User.telegram_id == telegram_id)
        .values(extra_quota_balance=User.extra_quota_balance + count)
    )
    await session.flush()


async def refund_job_extra_quota_if_needed(session: AsyncSession, job: Any) -> bool:
    """Idempotently refund +1 extra_quota_balance if `job` consumed extra quota and hasn't been refunded."""
    opts = dict(getattr(job, "options_json", None) or {})
    if not opts.get("consumed_extra_quota"):
        return False
    opts["consumed_extra_quota"] = False
    job.options_json = opts
    await refund_extra_quota(session, job.user_telegram_id)
    return True

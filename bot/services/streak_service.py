"""Daily activity streak tracking & automatic milestone rewards (downloads + renewal coupons)."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from aiogram import Bot
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import Coupon, User, utcnow

_MILESTONES: tuple[tuple[int, int, int], ...] = (
    # (days_required, bonus_downloads, coupon_discount_percent)
    (3, 3, 0),
    (7, 10, 0),
    (30, 50, 30),
)


def _local_today(now: datetime | None = None):
    tz_name = get_settings().TIMEZONE or "Asia/Tehran"
    tz = ZoneInfo(tz_name)
    dt = now.astimezone(tz) if now is not None else datetime.now(tz)
    return dt.date()


def get_streak_summary(user: User) -> dict[str, Any]:
    """Return read-only daily streak metrics & next milestone for API/UI."""
    presets = dict(user.presets_json or {})
    days = int(presets.get("streak_days") or 0)
    best = max(days, int(presets.get("streak_best") or 0))
    claimed = [int(x) for x in (presets.get("streak_milestones_claimed") or [])]

    next_days = 30
    next_downloads = 50
    for m_days, m_dl, _ in _MILESTONES:
        if days < m_days:
            next_days = m_days
            next_downloads = m_dl
            break

    return {
        "days": days,
        "best": best,
        "last_date": presets.get("streak_last_date"),
        "next_milestone": next_days,
        "next_reward_downloads": next_downloads,
        "claimed_milestones": claimed,
        "latest_coupon": presets.get("streak_last_coupon"),
        "milestones": [
            {"days": m_d, "downloads": m_dl, "coupon_percent": m_cp, "reached": m_d in claimed or days >= m_d}
            for m_d, m_dl, m_cp in _MILESTONES
        ],
    }


async def record_daily_activity(
    session: AsyncSession,
    user: User,
    bot: Bot | None = None,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Record daily presence, update consecutive streak, and grant 3/7/30-day milestone rewards."""
    today = _local_today(now)
    today_iso = today.isoformat()
    yesterday_iso = (today - timedelta(days=1)).isoformat()

    presets = dict(user.presets_json or {})
    last_iso = str(presets.get("streak_last_date") or "")
    current_days = int(presets.get("streak_days") or 0)

    if last_iso == today_iso:
        return {"updated": False, "streak": get_streak_summary(user), "reward": None}

    if last_iso == yesterday_iso and current_days > 0:
        new_days = current_days + 1
    else:
        new_days = 1

    claimed: list[int] = [int(x) for x in (presets.get("streak_milestones_claimed") or [])]
    if new_days == 1:
        claimed = []

    presets["streak_days"] = new_days
    presets["streak_last_date"] = today_iso
    presets["streak_best"] = max(int(presets.get("streak_best") or 0), new_days)

    reward_info: dict[str, Any] | None = None
    for m_days, bonus_dl, discount_pct in _MILESTONES:
        if new_days == m_days and m_days not in claimed:
            claimed.append(m_days)
            if bonus_dl > 0:
                from sqlalchemy import update as sa_update

                await session.execute(
                    sa_update(User)
                    .where(User.telegram_id == user.telegram_id)
                    .values(extra_quota_balance=User.extra_quota_balance + bonus_dl)
                )
            coupon_code: str | None = None
            if discount_pct > 0:
                coupon_code = f"STK{m_days}-{secrets.token_hex(3).upper()}"
                session.add(
                    Coupon(
                        code=coupon_code,
                        bound_telegram_id=user.telegram_id,
                        discount_percent=discount_pct,
                        discount_amount=0,
                        max_uses=1,
                        expires_at=utcnow() + timedelta(days=30),
                        is_active=True,
                    )
                )
                presets["streak_last_coupon"] = coupon_code
            reward_info = {
                "milestone_days": m_days,
                "bonus_downloads": bonus_dl,
                "coupon_code": coupon_code,
                "discount_percent": discount_pct,
            }
            break

    presets["streak_milestones_claimed"] = claimed
    user.presets_json = presets
    await session.flush()

    if reward_info and bot is not None:
        lang = user.language or "fa"
        if lang == "en":
            msg = (
                f"🔥 <b>{reward_info['milestone_days']}-Day Streak Unlocked!</b>\n"
                f"🎁 Bonus added: <b>+{reward_info['bonus_downloads']} extra downloads</b>"
            )
            if reward_info["coupon_code"]:
                msg += f"\n🏷 Renewal Coupon ({reward_info['discount_percent']}% OFF): <code>{reward_info['coupon_code']}</code>"
        else:
            msg = (
                f"🔥 <b>تبریک! زنجیره حضور {reward_info['milestone_days']} روزه تکمیل شد!</b>\n"
                f"🎁 جایزه فوری: <b>+{reward_info['bonus_downloads']} دانلود اضافه</b>"
            )
            if reward_info["coupon_code"]:
                msg += f"\n🏷 کد تخفیف تمدید ({reward_info['discount_percent']}٪): <code>{reward_info['coupon_code']}</code>"
        try:
            await bot.send_message(user.telegram_id, msg, parse_mode="HTML")
        except Exception:
            pass

    return {"updated": True, "streak": get_streak_summary(user), "reward": reward_info}

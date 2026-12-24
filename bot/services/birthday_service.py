"""Jalali birthday registration, countdown, and automated annual gift reward service."""
from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import jdatetime
from aiogram import Bot
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import AppSetting, Coupon, User, WalletLedger, utcnow
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.bank_sms_parser import normalize_digits

logger = logging.getLogger(__name__)

BIRTHDAY_CONFIG_KEY = "birthday_reward_config"
DEFAULT_BIRTHDAY_TEMPLATE = (
    "🎂 <b>زادروزتان فرخنده و مبارک باد!</b> 🎉\n\n"
    "{first_name} عزیز، سالروز تولدتان را صمیمانه تبریک می‌گوییم! 🌸\n\n"
    "🎁 هدیه تولد شما: +{bonus_downloads} دانلود رایگان، {wallet_bonus} تومان شارژ هدیه "
    "و کد تخفیف {discount_pct}%:\n<code>{coupon_code}</code>\n\n"
    "با آرزوی بهترین لحظه‌ها و دانلودهای پرسرعت 💫"
)
DEFAULT_BIRTHDAY_CONFIG: dict[str, Any] = {
    "enabled": True,
    "bonus_downloads": 10,
    "discount_percent": 25,
    "wallet_bonus_toman": 15_000,
    "require_paid_order": False,
    "custom_message": "",
}


def parse_and_validate_jalali_birthdate(raw_input: str) -> tuple[bool, str | None, str]:
    """Parse and validate a Jalali birth date ('YYYY/MM/DD' or 'MM/DD', Persian/Latin digits)."""
    raw = normalize_digits((raw_input or "").strip())
    if not raw:
        return False, None, "لطفاً تاریخ تولد را وارد نمایید."

    for sep in ("-", ".", " "):
        raw = raw.replace(sep, "/")
    parts = [p.strip() for p in raw.split("/") if p.strip()]

    if len(parts) == 2:
        year = 1380
        m_str, d_str = parts[0], parts[1]
    elif len(parts) == 3:
        year_str, m_str, d_str = parts
        if not year_str.isdigit():
            return False, None, "سال تولد باید فقط شامل عدد باشد."
        year = int(year_str)
    else:
        return False, None, "فرمت نامعتبر است. نمونه صحیح: 1378/04/15 یا 04/15"

    if not (m_str.isdigit() and d_str.isdigit()):
        return False, None, "ماه و روز باید فقط شامل عدد باشند."

    month = int(m_str)
    day = int(d_str)
    if year < 1300 or year > 1420:
        return False, None, "سال تولد شمسی باید بین 1300 تا 1420 باشد."
    if month < 1 or month > 12:
        return False, None, "ماه تولد باید بین 1 تا 12 باشد."

    if month <= 6:
        max_days = 31
    elif month <= 11:
        max_days = 30
    else:
        try:
            is_leap = jdatetime.date(year, 1, 1).isleap()
        except Exception:
            is_leap = False
        max_days = 30 if is_leap else 29

    if day < 1 or day > max_days:
        return False, None, f"روز تولد برای ماه {month} باید بین 1 تا {max_days} باشد."

    return True, f"{year:04d}/{month:02d}/{day:02d}", "تاریخ تولد با موفقیت ثبت شد."


def _jalali_today(tz_name: str = "Asia/Tehran") -> jdatetime.date:
    now_local = datetime.now(ZoneInfo(tz_name or "Asia/Tehran"))
    return jdatetime.date.fromgregorian(date=now_local.date())


def days_until_jalali_birthday(birth_date_val: str | None, tz_name: str = "Asia/Tehran") -> int | None:
    """Return 0 when today is the user's Jalali birthday, otherwise days until next occurrence."""
    if not birth_date_val or not isinstance(birth_date_val, str) or not birth_date_val.strip():
        return None
    clean = normalize_digits(birth_date_val.strip().replace("-", "/"))
    parts = [int(p) for p in clean.split("/") if p.isdigit()]
    if len(parts) == 3:
        _, b_month, b_day = parts
    elif len(parts) == 2:
        b_month, b_day = parts
    else:
        return None

    try:
        today_j = _jalali_today(tz_name)
        if today_j.month == b_month and today_j.day == b_day:
            return 0
        for year_candidate in (today_j.year, today_j.year + 1):
            try:
                target = jdatetime.date(year_candidate, b_month, b_day)
            except ValueError:
                target = jdatetime.date(year_candidate, b_month, 29 if b_month == 12 else max(1, b_day - 1))
            if target >= today_j:
                return (target - today_j).days
    except Exception:
        return None
    return None


async def get_birthday_reward_config(session: AsyncSession) -> dict[str, Any]:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == BIRTHDAY_CONFIG_KEY))).scalar_one_or_none()
    merged = dict(DEFAULT_BIRTHDAY_CONFIG)
    if row is not None and isinstance(row.value_json, dict):
        merged.update(row.value_json)
    return merged


async def set_birthday_reward_config(
    session: AsyncSession,
    *,
    enabled: bool | None = None,
    bonus_downloads: int | None = None,
    discount_percent: int | None = None,
    wallet_bonus_toman: int | None = None,
    require_paid_order: bool | None = None,
    custom_message: str | None = None,
) -> dict[str, Any]:
    cfg = await get_birthday_reward_config(session)
    if enabled is not None:
        cfg["enabled"] = bool(enabled)
    if bonus_downloads is not None:
        cfg["bonus_downloads"] = max(0, min(500, int(bonus_downloads)))
    if discount_percent is not None:
        cfg["discount_percent"] = max(0, min(90, int(discount_percent)))
    if wallet_bonus_toman is not None:
        cfg["wallet_bonus_toman"] = max(0, min(5_000_000, int(wallet_bonus_toman)))
    if require_paid_order is not None:
        cfg["require_paid_order"] = bool(require_paid_order)
    if custom_message is not None:
        cfg["custom_message"] = str(custom_message).strip()[:1200]

    row = (await session.execute(select(AppSetting).where(AppSetting.key == BIRTHDAY_CONFIG_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=BIRTHDAY_CONFIG_KEY, value_json=cfg))
    else:
        row.value_json = cfg
    await session.flush()
    return cfg


async def _find_year_birthday_coupon(session: AsyncSession, telegram_id: int, jalali_year: int) -> Coupon | None:
    prefix = f"BDAY_{telegram_id}_{jalali_year}_%"
    res = await session.execute(select(Coupon).where(Coupon.code.like(prefix)).order_by(Coupon.id.desc()).limit(1))
    return res.scalar_one_or_none()


async def _already_claimed_this_year(session: AsyncSession, telegram_id: int, jalali_year: int) -> bool:
    user_presets = (
        await session.execute(select(User.presets_json).where(User.telegram_id == telegram_id))
    ).scalar_one_or_none()
    if isinstance(user_presets, dict):
        claimed_years = user_presets.get("birthday_claimed_years") or []
        if jalali_year in claimed_years:
            return True
    if await _find_year_birthday_coupon(session, telegram_id, jalali_year) is not None:
        return True
    ref = f"bday:{jalali_year}"
    ledger_row = (
        await session.execute(
            select(WalletLedger.id).where(
                WalletLedger.user_telegram_id == telegram_id,
                WalletLedger.kind == "birthday_gift",
                WalletLedger.reference == ref,
            ).limit(1)
        )
    ).first()
    return ledger_row is not None


async def get_user_birthday_summary(session: AsyncSession, user: User) -> dict[str, Any]:
    from bot.services.app_settings_service import get_store_settings

    tz_name = (await get_store_settings(session)).timezone or get_settings().TIMEZONE
    cfg = await get_birthday_reward_config(session)
    bdate = user.birth_date_jalali
    days_left = days_until_jalali_birthday(bdate, tz_name)
    today_j = _jalali_today(tz_name)
    coupon = await _find_year_birthday_coupon(session, user.telegram_id, today_j.year)
    claimed = await _already_claimed_this_year(session, user.telegram_id, today_j.year)
    return {
        "birth_date": bdate,
        "days_until": days_left,
        "is_today": days_left == 0,
        "reward_enabled": bool(cfg.get("enabled", True)),
        "gift_claimed": claimed,
        "bonus_downloads": int(cfg.get("bonus_downloads") or 0),
        "discount_percent": int(cfg.get("discount_percent") or 0),
        "wallet_bonus_toman": int(cfg.get("wallet_bonus_toman") or 0),
        "today_coupon": coupon.code if coupon and coupon.is_active else None,
    }


async def claim_birthday_gift(
    session: AsyncSession,
    user: User,
    *,
    bot: Bot | None = None,
) -> dict[str, Any]:
    """Idempotently grant annual birthday gifts (extra downloads, personal coupon, wallet gift)."""
    from bot.db.models import Order
    from bot.services.app_settings_service import get_store_settings

    tz_name = (await get_store_settings(session)).timezone or get_settings().TIMEZONE
    cfg = await get_birthday_reward_config(session)
    if not cfg.get("enabled", True):
        return {"ok": False, "error": "سیستم هدیه تولد در حال حاضر غیرفعال است."}

    if cfg.get("require_paid_order"):
        paid_order = (
            await session.execute(
                select(Order.id).where(
                    Order.user_telegram_id == user.telegram_id,
                    Order.amount > 0,
                    Order.status == "paid",
                ).limit(1)
            )
        ).first()
        if paid_order is None:
            return {"ok": False, "error": "دریافت هدیه تولد نیازمند داشتن حداقل یک خرید موفق است."}

    days_left = days_until_jalali_birthday(user.birth_date_jalali, tz_name)
    if days_left != 0:
        return {"ok": False, "error": "امروز تاریخ تولد ثبت‌شده شما نیست."}

    today_j = _jalali_today(tz_name)
    if await _already_claimed_this_year(session, user.telegram_id, today_j.year):
        coupon = await _find_year_birthday_coupon(session, user.telegram_id, today_j.year)
        return {
            "ok": False,
            "already_claimed": True,
            "coupon_code": coupon.code if coupon else None,
            "error": "هدیه تولد امسال شما قبلاً دریافت شده است.",
        }

    bonus_dl = max(0, int(cfg.get("bonus_downloads") or 0))
    discount_pct = max(0, int(cfg.get("discount_percent") or 0))
    wallet_gift = max(0, int(cfg.get("wallet_bonus_toman") or 0))

    if bonus_dl > 0:
        from sqlalchemy import update as sa_update

        await session.execute(
            sa_update(User)
            .where(User.telegram_id == user.telegram_id)
            .values(extra_quota_balance=User.extra_quota_balance + bonus_dl)
        )

    presets = dict(user.presets_json or {})
    claimed_years = [int(y) for y in (presets.get("birthday_claimed_years") or []) if str(y).isdigit()]
    if today_j.year not in claimed_years:
        claimed_years.append(today_j.year)
    presets["birthday_claimed_years"] = claimed_years[-10:]
    user.presets_json = presets

    coupon_code: str | None = None
    if discount_pct > 0:
        coupon_code = f"BDAY_{user.telegram_id}_{today_j.year}_{secrets.token_hex(3).upper()}"
        session.add(
            Coupon(
                code=coupon_code,
                bound_telegram_id=user.telegram_id,
                discount_percent=discount_pct,
                discount_amount=0,
                max_uses=1,
                expires_at=utcnow() + timedelta(days=7),
                is_active=True,
            )
        )

    if wallet_gift > 0:
        await WalletRepository(session).adjust_balance(
            user.telegram_id,
            wallet_gift,
            kind="birthday_gift",
            reference=f"bday:{today_j.year}",
            note="🎂 هدیه نقدی روز تولد",
        )
    await session.flush()

    if bot is not None:
        from html import escape

        safe_name = escape(user.full_name or "دوست عزیز")
        custom_tpl = str(cfg.get("custom_message") or "").strip()
        if custom_tpl:
            class _SafeFmt(dict):
                def __missing__(self, key: str) -> str:
                    return ""

            msg = custom_tpl.format_map(
                _SafeFmt(
                    first_name=safe_name,
                    bonus_downloads=bonus_dl,
                    discount_pct=discount_pct,
                    coupon_code=coupon_code or "—",
                    wallet_bonus=f"{wallet_gift:,}",
                )
            )
        else:
            gift_lines = []
            if bonus_dl > 0:
                gift_lines.append(f"⚡ <b>+{bonus_dl} دانلود هدیه</b> به سهمیه شما اضافه شد")
            if wallet_gift > 0:
                gift_lines.append(f"💰 <b>{wallet_gift:,} تومان شارژ هدیه</b> به کیف پول شما واریز شد")
            if coupon_code:
                gift_lines.append(
                    f"🎟 <b>کد تخفیف اختصاصی {discount_pct}% (اعتبار 7 روز):</b>\n<code>{coupon_code}</code>"
                )
            body = "\n".join(gift_lines) if gift_lines else "🎁 یک پکیج هدیه تولد برایتان فعال شد!"
            msg = (
                "🎂 <b>زادروزتان فرخنده و مبارک باد!</b> 🎉\n\n"
                f"{safe_name}، سالروز تولدتان را صمیمانه تبریک می‌گوییم! 🌸\n\n"
                f"{body}\n\n"
                "با آرزوی بهترین لحظه‌ها و دانلودهای پرسرعت 💫"
            )
        try:
            await bot.send_message(user.telegram_id, msg, parse_mode="HTML")
        except Exception as exc:
            logger.debug("Birthday DM failed for %s: %s", user.telegram_id, exc)

    return {
        "ok": True,
        "message": "🎉 کادوی تولد شما با موفقیت فعال شد!",
        "bonus_downloads": bonus_dl,
        "discount_percent": discount_pct,
        "wallet_bonus_toman": wallet_gift,
        "coupon_code": coupon_code,
    }


async def run_birthday_sweep_once(session: AsyncSession, bot: Bot | None = None) -> int:
    """Grant annual birthday gifts to all eligible non-banned users whose Jalali birthday is today."""
    from bot.services.app_settings_service import get_store_settings

    cfg = await get_birthday_reward_config(session)
    if not cfg.get("enabled", True):
        return 0
    tz_name = (await get_store_settings(session)).timezone or get_settings().TIMEZONE
    today_j = _jalali_today(tz_name)
    m_str = f"{today_j.month:02d}"
    d_str = f"{today_j.day:02d}"

    res = await session.execute(
        select(User).where(
            User.birth_date_jalali.is_not(None),
            User.is_banned.is_(False),
            or_(
                User.birth_date_jalali.like(f"%/{m_str}/{d_str}"),
                User.birth_date_jalali.like(f"%-{m_str}-{d_str}"),
                User.birth_date_jalali.like(f"%/{today_j.month}/{today_j.day}"),
            ),
        )
    )
    rewarded = 0
    for user in res.scalars().all():
        outcome = await claim_birthday_gift(session, user, bot=bot)
        if outcome.get("ok"):
            rewarded += 1
    return rewarded

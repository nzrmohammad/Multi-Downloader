"""Jalali birth-date age verification (18+) for opt-in adult providers."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import jdatetime

from bot.services.bank_sms_parser import normalize_digits


def verify_jalali_age_18_plus(raw_date: str, tz_name: str = "Asia/Tehran") -> tuple[bool, str | None, str]:
    """Validate YYYY/MM/DD Jalali birth date and confirm user is at least 18 years old."""
    cleaned = normalize_digits((raw_date or "").strip().replace("-", "/"))
    parts = cleaned.split("/")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return False, None, "فرمت تاریخ باید به‌صورت YYYY/MM/DD باشد (مثال: 1380/04/15)."

    year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
    if year < 1300 or year > 1420:
        return False, None, "سال تولد شمسی نامعتبر است."
    try:
        j_birth = jdatetime.date(year, month, day)
    except ValueError:
        return False, None, "تاریخ شمسی واردشده معتبر نیست."

    g_birth = j_birth.togregorian()
    today = datetime.now(ZoneInfo(tz_name)).date()
    age = today.year - g_birth.year - ((today.month, today.day) < (g_birth.month, g_birth.day))
    if age < 18:
        return False, None, "⛔ دسترسی به این بخش فقط برای افراد بالای 18 سال مجاز است."
    formatted = f"{year:04d}/{month:02d}/{day:02d}"
    return True, formatted, "سن شما (18+) با موفقیت تأیید شد."

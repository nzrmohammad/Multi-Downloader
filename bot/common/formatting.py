"""Formatting utilities: Toman amounts, file sizes, durations, and Jalali dates."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from html import escape
from zoneinfo import ZoneInfo

import jdatetime

_EXT_LINK_RE = re.compile(r"https?://\S+", re.IGNORECASE)
_EXT_MENTION_RE = re.compile(r"@[A-Za-z0-9_]{2,}")


def fmt_toman(amount: int | float) -> str:
    return f"{int(amount):,}"


def fmt_bytes(size: int) -> str:
    if size <= 0:
        return "0 B"
    units = ("B", "KB", "MB", "GB", "TB")
    val = float(size)
    idx = 0
    while val >= 1024 and idx < len(units) - 1:
        val /= 1024
        idx += 1
    return f"{val:.1f} {units[idx]}" if idx >= 2 else f"{int(val)} {units[idx]}"


def fmt_duration(seconds: int | float | None) -> str:
    if not seconds or seconds <= 0:
        return "00:00"
    total = int(seconds)
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs:
        return f"{hrs:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def format_datetime(dt: datetime | None, lang: str = "fa", tz_name: str = "Asia/Tehran") -> str:
    if dt is None:
        return "—"
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    local_dt = dt.astimezone(ZoneInfo(tz_name))
    if lang == "fa":
        jdt = jdatetime.datetime.fromgregorian(datetime=local_dt)
        return jdt.strftime("%Y/%m/%d · %H:%M")
    return local_dt.strftime("%Y-%m-%d %H:%M")


def progress_bar(percent: int, width: int = 10) -> str:
    clamped = max(0, min(100, int(percent)))
    filled = round((clamped / 100) * width)
    return "▓" * filled + "░" * (width - filled)


def render_custom_caption(
    *,
    raw_title: str | None,
    platform: str,
    bot_username: str,
    presets: dict | None = None,
    strip_caption: bool = False,
    remove_footer: bool = False,
    is_adult: bool = False,
    auto_delete_seconds: int = 0,
) -> str:
    """Build delivery caption respecting user's caption template & link/mention stripping presets."""
    cfg = presets or {}
    if strip_caption:
        caption = ""
    else:
        title = str(raw_title or "Media")
        if cfg.get("strip_source_links"):
            title = _EXT_LINK_RE.sub("", title)
            title = _EXT_MENTION_RE.sub("", title)
            title = " ".join(title.split()) or "Media"
        safe_title = escape(title[:200])
        template = str(cfg.get("caption_template") or "").strip()
        footer = "" if remove_footer else f"\n\n🤖 @{bot_username}"
        if template:
            rendered = (
                escape(template)
                .replace("{title}", safe_title)
                .replace("{platform}", escape(platform))
                .replace("{bot}", f"@{bot_username}")
            )
            caption = f"{rendered}{footer}"
        else:
            caption = f"✨ <b>{safe_title}</b>{footer}"

    if is_adult and auto_delete_seconds > 0:
        suffix = f"\n\n⏳ <i>حذف خودکار پس از {auto_delete_seconds} ثانیه</i>"
        caption = f"{caption}{suffix}" if caption else suffix.lstrip()
    return caption

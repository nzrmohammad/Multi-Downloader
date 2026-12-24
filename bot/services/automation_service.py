"""User conditional Auto-Rules (IFTTT), Off-Peak Queue helper, and Dynamic Plan Builder."""
from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import SubscriptionPlan, User
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.app_settings_service import StoreSettings, get_store_settings

MAX_AUTO_RULES = 10
_ALLOWED_FORMATS = {"original", "mp4", "mp3", "m4a", "flac", "pdf", "zip"}
_ALLOWED_QUALITIES = {"best", "4k", "1080p", "720p", "480p", "audio"}


def list_auto_rules(presets: dict[str, Any] | None) -> list[dict[str, Any]]:
    raw = (presets or {}).get("auto_rules")
    if not isinstance(raw, list):
        return []
    return [dict(r) for r in raw if isinstance(r, dict) and r.get("id")][:MAX_AUTO_RULES]


def sanitize_auto_rule(payload: dict[str, Any]) -> dict[str, Any]:
    name = str(payload.get("name") or "").strip()[:64]
    if not name:
        raise ValueError("نام قانون الزامی است.")
    platform = str(payload.get("platform") or "").strip().lower()[:32]
    url_contains = str(payload.get("url_contains") or "").strip().lower()[:120]
    min_dur = max(0, int(payload.get("min_duration_sec") or 0))
    max_dur = max(0, int(payload.get("max_duration_sec") or 0))
    if min_dur > 0 and max_dur > 0 and min_dur > max_dur:
        raise ValueError("حداقل مدت‌زمان نمی‌تواند بیشتر از حداکثر مدت‌زمان باشد.")
    target_format = str(payload.get("target_format") or "original").strip().lower()
    if target_format not in _ALLOWED_FORMATS:
        raise ValueError(f"فرمت نامعتبر است. گزینه‌های مجاز: {', '.join(sorted(_ALLOWED_FORMATS))}")
    quality = str(payload.get("quality") or "best").strip().lower()
    if quality not in _ALLOWED_QUALITIES:
        raise ValueError(f"کیفیت نامعتبر است. گزینه‌های مجاز: {', '.join(sorted(_ALLOWED_QUALITIES))}")
    forward_chat_id = str(payload.get("forward_chat_id") or "").strip()[:64]
    hashtag = str(payload.get("hashtag") or "").strip()[:40].lstrip("#")
    auto_subtitle = bool(payload.get("auto_subtitle", False))
    rule_id = str(payload.get("id") or uuid.uuid4().hex[:8])[:16]
    return {
        "id": rule_id,
        "name": name,
        "enabled": bool(payload.get("enabled", True)),
        "platform": platform,
        "url_contains": url_contains,
        "min_duration_sec": min_dur,
        "max_duration_sec": max_dur,
        "target_format": target_format,
        "quality": quality,
        "forward_chat_id": forward_chat_id,
        "hashtag": hashtag,
        "auto_subtitle": auto_subtitle,
    }


def save_auto_rule(user: User, payload: dict[str, Any]) -> list[dict[str, Any]]:
    rule = sanitize_auto_rule(payload)
    presets = dict(user.presets_json or {})
    rules = list_auto_rules(presets)
    replaced = False
    for idx, existing in enumerate(rules):
        if existing.get("id") == rule["id"]:
            rules[idx] = rule
            replaced = True
            break
    if not replaced:
        if len(rules) >= MAX_AUTO_RULES:
            raise ValueError(f"حداکثر {MAX_AUTO_RULES} قانون خودکار مجاز است.")
        rules.append(rule)
    presets["auto_rules"] = rules
    user.presets_json = presets
    return rules


def delete_auto_rule(user: User, rule_id: str) -> list[dict[str, Any]]:
    presets = dict(user.presets_json or {})
    rules = [r for r in list_auto_rules(presets) if r.get("id") != rule_id]
    presets["auto_rules"] = rules
    user.presets_json = presets
    return rules


def evaluate_auto_rules(
    presets: dict[str, Any] | None,
    *,
    platform: str,
    source_url: str,
    duration_sec: int | None = None,
) -> dict[str, Any] | None:
    """Return the first matching enabled auto-rule actions, or None."""
    low_url = (source_url or "").lower()
    dur = int(duration_sec or 0)
    for rule in list_auto_rules(presets):
        if not rule.get("enabled", True):
            continue
        r_plat = str(rule.get("platform") or "").strip().lower()
        if r_plat and r_plat != platform.lower():
            continue
        r_sub = str(rule.get("url_contains") or "").strip().lower()
        if r_sub and r_sub not in low_url:
            continue
        min_d = int(rule.get("min_duration_sec") or 0)
        max_d = int(rule.get("max_duration_sec") or 0)
        if min_d > 0 and (dur <= 0 or dur < min_d):
            continue
        if max_d > 0 and (dur <= 0 or dur > max_d):
            continue
        return rule
    return None


def compute_next_off_peak_utc(tz_name: str, start_hour: int, end_hour: int) -> datetime:
    """Compute the next UTC timestamp inside the configured off-peak window."""
    try:
        tz = ZoneInfo(tz_name or "Asia/Tehran")
    except Exception:
        tz = timezone.utc
    now_local = datetime.now(tz)
    s_h = max(0, min(23, int(start_hour)))
    e_h = max(0, min(23, int(end_hour)))
    in_window = (s_h <= now_local.hour < e_h) if s_h < e_h else (now_local.hour >= s_h or now_local.hour < e_h)
    if in_window:
        return (now_local + timedelta(minutes=1)).astimezone(timezone.utc)
    cand = now_local.replace(hour=s_h, minute=5, second=0, microsecond=0)
    if cand <= now_local:
        cand += timedelta(days=1)
    return cand.astimezone(timezone.utc)


def quote_custom_plan(
    store: StoreSettings,
    *,
    daily_quota: int,
    max_file_mb: int,
    max_quality: str,
    allow_ai_tools: bool,
    duration_days: int = 30,
) -> dict[str, Any]:
    """Server-side pricing calculator for Dynamic Plan Builder."""
    quota = max(5, min(500, int(daily_quota or 20)))
    file_mb = max(50, min(2000, int(max_file_mb or 200)))
    days = max(7, min(180, int(duration_days or 30)))
    qual = str(max_quality or "1080p").lower()
    if qual not in ("720p", "1080p", "4k"):
        qual = "1080p"

    monthly = (
        store.custom_plan_base_toman
        + quota * store.custom_plan_per_daily_dl_toman
        + (file_mb // 100) * store.custom_plan_per_100mb_toman
        + (store.custom_plan_4k_toman if qual == "4k" else 0)
        + (store.custom_plan_ai_toman if allow_ai_tools else 0)
    )
    final_price = max(5_000, int(round(monthly * (days / 30) / 1000) * 1000))
    return {
        "daily_quota": quota,
        "max_file_mb": file_mb,
        "max_quality": qual,
        "allow_ai_tools": bool(allow_ai_tools),
        "duration_days": days,
        "price_toman": final_price,
    }


async def purchase_custom_plan(
    session: AsyncSession,
    user_telegram_id: int,
    *,
    daily_quota: int,
    max_file_mb: int,
    max_quality: str,
    allow_ai_tools: bool,
    duration_days: int = 30,
    expected_price_toman: int | None = None,
) -> dict[str, Any]:
    store = await get_store_settings(session)
    quote = quote_custom_plan(
        store,
        daily_quota=daily_quota,
        max_file_mb=max_file_mb,
        max_quality=max_quality,
        allow_ai_tools=allow_ai_tools,
        duration_days=duration_days,
    )
    price = int(quote["price_toman"])
    if expected_price_toman is not None and int(expected_price_toman) != price:
        raise ValueError(f"قیمت پلن تغییر کرده است ({price:,} تومان). لطفاً دوباره تایید کنید.")
    wallet_repo = WalletRepository(session)
    wallet = await wallet_repo.adjust_balance(
        user_telegram_id,
        -price,
        kind="purchase",
        reference="custom_plan",
        note=f"پلن دلخواه ({quote['daily_quota']}/روز، {quote['max_file_mb']}MB، {quote['max_quality']})",
    )
    plan = SubscriptionPlan(
        slug=f"custom-{user_telegram_id}-{secrets.token_hex(4)}",
        name_fa=f"پلن دلخواه ({quote['daily_quota']} دانلود · {quote['max_quality'].upper()})",
        name_en=f"Custom Plan ({quote['daily_quota']} dl · {quote['max_quality'].upper()})",
        description_fa="ساخته‌شده با سازنده پلن پویا",
        description_en="Built via Dynamic Plan Builder",
        price_toman=price,
        duration_days=quote["duration_days"],
        daily_quota=quote["daily_quota"],
        max_file_mb=quote["max_file_mb"],
        max_quality=quote["max_quality"],
        allow_playlist=True,
        allow_format_convert=True,
        allow_ai_tools=quote["allow_ai_tools"],
        ai_monthly_budget_toman=store.ai_free_monthly_budget_toman * 3 if quote["allow_ai_tools"] else 0,
        is_active=False,
    )
    session.add(plan)
    await session.flush()
    sub_repo = SubscriptionRepository(session)
    sub = await sub_repo.activate_plan(user_telegram_id, plan)
    order = await sub_repo.create_order(
        telegram_id=user_telegram_id,
        plan=plan,
        amount=price,
        coupon_code="CUSTOM_PLAN",
    )
    return {
        "ok": True,
        "order_id": order.id,
        "plan_name": plan.name_fa,
        "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        "new_balance": wallet.balance,
        "quote": quote,
    }

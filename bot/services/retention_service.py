"""Smart retention & churn winback engine creating personal 24h coupons for lapsed users."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta

from aiogram import Bot
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import Coupon, UserSubscription, utcnow
from bot.db.repositories.user_repo import UserRepository

logger = logging.getLogger(__name__)


async def run_winback_offers_once(session: AsyncSession, bot: Bot | None = None) -> int:
    """Issue a one-time personal discount coupon to users whose paid plan lapsed past churn_days."""
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    discount_pct = store.winback_discount_percent
    churn_days = store.winback_churn_days
    cooldown_days = store.winback_cooldown_days
    coupon_hours = store.winback_coupon_hours

    now = utcnow()
    churn_cutoff = now - timedelta(days=churn_days)
    res = await session.execute(
        select(UserSubscription)
        .where(UserSubscription.status == "expired", UserSubscription.expires_at <= churn_cutoff)
        .order_by(UserSubscription.expires_at.desc())
        .limit(50)
    )
    subs = res.scalars().all()
    sent_count = 0
    seen_users: set[int] = set()
    user_repo = UserRepository(session)

    for sub in subs:
        uid = sub.user_telegram_id
        if uid in seen_users:
            continue
        seen_users.add(uid)

        user = await user_repo.get_by_telegram_id(uid)
        if user is None or user.is_banned:
            continue

        presets = dict(user.presets_json or {})
        last_raw = presets.get("last_winback_at")
        if last_raw:
            try:
                last_dt = datetime.fromisoformat(str(last_raw))
                if last_dt > now - timedelta(days=cooldown_days):
                    continue
            except ValueError:
                pass

        code = f"WIN{str(uid)[-4:]}{uuid.uuid4().hex[:4].upper()}"
        coupon = Coupon(
            code=code,
            bound_telegram_id=uid,
            discount_percent=discount_pct,
            discount_amount=0,
            max_uses=1,
            expires_at=now + timedelta(hours=coupon_hours),
        )
        session.add(coupon)
        presets["last_winback_at"] = now.isoformat()
        user.presets_json = presets
        sent_count += 1

        if bot is not None:
            lang = user.language or "fa"
            msg = (
                f"💌 <b>دلتنگ شما شدیم!</b>\n"
                f"یک کد تخفیف ویژه <b>{discount_pct}٪</b> با اعتبار {coupon_hours} ساعت فقط برای تمدید اشتراک شما صادر شد:\n\n"
                f"🎁 کد: <code>{code}</code>"
                if lang == "fa"
                else f"💌 <b>We miss you!</b>\n"
                f"Here is a personal <b>{discount_pct}% OFF</b> coupon valid for {coupon_hours} hours on your renewal:\n\n"
                f"🎁 Code: <code>{code}</code>"
            )
            try:
                await bot.send_message(uid, msg, parse_mode="HTML")
            except Exception as exc:
                logger.debug("Winback send skipped for %s: %s", uid, exc)

    await session.flush()
    return sent_count


async def run_wallet_auto_renew_once(session: AsyncSession, bot: Bot | None = None) -> int:
    """Auto-renew active subscriptions expiring within 24h when user enabled wallet auto-renew."""
    from datetime import timedelta

    from sqlalchemy import select

    from bot.db.models import User, UserSubscription, utcnow
    from bot.services.purchase_service import purchase_subscription

    now = utcnow()
    horizon = now + timedelta(hours=24)
    subs = (
        await session.execute(
            select(UserSubscription).where(
                UserSubscription.status == "active",
                UserSubscription.expires_at.is_not(None),
                UserSubscription.expires_at > now,
                UserSubscription.expires_at <= horizon,
            )
        )
    ).scalars().all()
    renewed = 0
    for sub in subs:
        user = (
            await session.execute(select(User).where(User.telegram_id == sub.user_telegram_id))
        ).scalar_one_or_none()
        if user is None:
            continue
        presets = dict(user.presets_json or {})
        if not (presets.get("auto_renew_wallet") or sub.auto_renew):
            continue
        exp_key = f"{sub.id}:{sub.expires_at.date().isoformat() if sub.expires_at else ''}"
        if presets.get("last_auto_renew_key") == exp_key:
            continue
        res = await purchase_subscription(session, user.telegram_id, sub.plan_id)
        if res.ok:
            presets["last_auto_renew_key"] = exp_key
            user.presets_json = presets
            renewed += 1
            if bot is not None:
                try:
                    msg = (
                        "✅ Your subscription was auto-renewed from your wallet balance."
                        if (user.language or "fa") == "en"
                        else "✅ اشتراک شما به‌صورت خودکار از موجودی کیف پول تمدید شد."
                    )
                    await bot.send_message(user.telegram_id, msg)
                except Exception:
                    pass
    return renewed

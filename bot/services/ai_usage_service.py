"""Per-user AI usage & estimated cost tracking with monthly budget enforcement."""
from __future__ import annotations

import math
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import AiUsageLog, SubscriptionPlan, UserSubscription, utcnow
from bot.services.app_settings_service import get_store_settings


async def estimate_ai_cost_toman(session: AsyncSession, provider: str, units: int) -> int:
    store = await get_store_settings(session)
    safe_units = max(0, int(units or 0))
    if provider == "whisper":
        mins = max(1, math.ceil(safe_units / 60)) if safe_units > 0 else 0
        return mins * store.ai_whisper_cost_per_min_toman
    if provider == "llm":
        blocks = max(1, math.ceil(safe_units / 1000)) if safe_units > 0 else 0
        return blocks * store.ai_llm_cost_per_1k_tok_toman
    return 0


async def record_ai_usage(
    session: AsyncSession,
    user_telegram_id: int,
    provider: str,
    model: str,
    units: int,
) -> AiUsageLog:
    cost = await estimate_ai_cost_toman(session, provider, units)
    row = AiUsageLog(
        user_telegram_id=int(user_telegram_id),
        provider=str(provider)[:24],
        model=str(model or "")[:64],
        units=max(0, int(units or 0)),
        estimated_cost_toman=cost,
    )
    session.add(row)
    await session.flush()
    return row


async def get_user_ai_budget_status(session: AsyncSession, user_telegram_id: int) -> dict:
    store = await get_store_settings(session)
    now = utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    spent = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(AiUsageLog.estimated_cost_toman), 0)).where(
                    AiUsageLog.user_telegram_id == user_telegram_id,
                    AiUsageLog.created_at >= month_start,
                )
            )
        ).scalar_one()
        or 0
    )
    calls = int(
        (
            await session.execute(
                select(func.count(AiUsageLog.id)).where(
                    AiUsageLog.user_telegram_id == user_telegram_id,
                    AiUsageLog.created_at >= month_start,
                )
            )
        ).scalar_one()
        or 0
    )
    plan_budget = (
        await session.execute(
            select(SubscriptionPlan.ai_monthly_budget_toman)
            .join(UserSubscription, UserSubscription.plan_id == SubscriptionPlan.id)
            .where(
                UserSubscription.user_telegram_id == user_telegram_id,
                UserSubscription.status == "active",
                UserSubscription.expires_at > now,
            )
            .order_by(UserSubscription.expires_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    # Active paid plan with ai_monthly_budget_toman == 0 means unlimited; no active plan uses store free budget.
    budget = int(plan_budget) if plan_budget is not None else int(store.ai_free_monthly_budget_toman)
    exceeded = budget > 0 and spent >= budget
    return {
        "spent_toman": spent,
        "budget_toman": budget,
        "remaining_toman": max(0, budget - spent) if budget > 0 else None,
        "calls_this_month": calls,
        "exceeded": exceeded,
    }


async def check_ai_budget(session: AsyncSession, user_telegram_id: int) -> dict:
    status = await get_user_ai_budget_status(session, user_telegram_id)
    if status["exceeded"]:
        raise ValueError(
            f"سقف بودجه ماهانه ابزارهای هوش مصنوعی شما ({status['budget_toman']:,} تومان) تکمیل شده است."
        )
    return status


async def get_admin_ai_cost_summary(session: AsyncSession, days: int = 30) -> dict:
    safe_days = max(1, min(365, int(days or 30)))
    since = utcnow() - timedelta(days=safe_days)
    totals_row = (
        await session.execute(
            select(
                func.count(AiUsageLog.id),
                func.coalesce(func.sum(AiUsageLog.estimated_cost_toman), 0),
                func.coalesce(func.sum(AiUsageLog.units), 0),
            ).where(AiUsageLog.created_at >= since)
        )
    ).one()
    by_provider_rows = (
        await session.execute(
            select(
                AiUsageLog.provider,
                func.count(AiUsageLog.id),
                func.coalesce(func.sum(AiUsageLog.estimated_cost_toman), 0),
            )
            .where(AiUsageLog.created_at >= since)
            .group_by(AiUsageLog.provider)
        )
    ).all()
    top_users_rows = (
        await session.execute(
            select(
                AiUsageLog.user_telegram_id,
                func.count(AiUsageLog.id).label("calls"),
                func.coalesce(func.sum(AiUsageLog.estimated_cost_toman), 0).label("cost"),
            )
            .where(AiUsageLog.created_at >= since)
            .group_by(AiUsageLog.user_telegram_id)
            .order_by(func.coalesce(func.sum(AiUsageLog.estimated_cost_toman), 0).desc())
            .limit(10)
        )
    ).all()
    return {
        "days": safe_days,
        "total_calls": int(totals_row[0] or 0),
        "total_cost_toman": int(totals_row[1] or 0),
        "total_units": int(totals_row[2] or 0),
        "by_provider": [
            {"provider": str(p), "calls": int(c or 0), "cost_toman": int(cost or 0)}
            for p, c, cost in by_provider_rows
        ],
        "top_users": [
            {"telegram_id": int(uid), "calls": int(c or 0), "cost_toman": int(cost or 0)}
            for uid, c, cost in top_users_rows
        ],
    }

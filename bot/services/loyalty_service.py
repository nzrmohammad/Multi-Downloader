"""VIP Loyalty Tiers (Bronze -> Silver -> Gold -> Diamond) with renewal discounts."""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import DownloadJob, Order


@dataclass(frozen=True, slots=True)
class LoyaltyTierSpec:
    id: str
    label_fa: str
    label_en: str
    min_points: int
    discount_percent: int


LOYALTY_TIERS: tuple[LoyaltyTierSpec, ...] = (
    LoyaltyTierSpec("bronze", "برنزی", "Bronze", 0, 0),
    LoyaltyTierSpec("silver", "نقره‌ای", "Silver", 25, 5),
    LoyaltyTierSpec("gold", "طلایی", "Gold", 100, 10),
    LoyaltyTierSpec("diamond", "الماسی", "Diamond", 300, 15),
)


async def get_user_loyalty_status(session: AsyncSession, telegram_id: int) -> dict:
    """Compute loyalty points (completed downloads + 1pt per 10k Toman spent) and active tier."""
    dl_count = int(
        (
            await session.execute(
                select(func.count(DownloadJob.id)).where(
                    DownloadJob.user_telegram_id == telegram_id,
                    DownloadJob.status == "done",
                )
            )
        ).scalar_one()
        or 0
    )
    spent_toman = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(Order.amount), 0)).where(
                    Order.user_telegram_id == telegram_id,
                    Order.status == "paid",
                )
            )
        ).scalar_one()
        or 0
    )
    points = dl_count + (spent_toman // 10_000)

    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    tiers = sorted(store.loyalty_tiers or [], key=lambda x: int(x.get("min_points", 0)))
    if not tiers:
        tiers = [
            {
                "id": t.id,
                "label_fa": t.label_fa,
                "label_en": t.label_en,
                "min_points": t.min_points,
                "discount_percent": t.discount_percent,
            }
            for t in LOYALTY_TIERS
        ]

    current = tiers[0]
    next_tier: dict | None = tiers[1] if len(tiers) > 1 else None
    for idx, tier in enumerate(tiers):
        if points >= int(tier.get("min_points", 0)):
            current = tier
            next_tier = tiers[idx + 1] if idx + 1 < len(tiers) else None

    disc = int(current.get("discount_percent", 0)) if store.loyalty_enabled else 0
    return {
        "enabled": store.loyalty_enabled,
        "tier": current["id"],
        "label_fa": current["label_fa"],
        "label_en": current["label_en"],
        "discount_percent": disc,
        "points": points,
        "downloads_count": dl_count,
        "next_target_points": int(next_tier["min_points"]) if next_tier else None,
    }

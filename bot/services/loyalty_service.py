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
                )
            )
        ).scalar_one()
        or 0
    )
    points = dl_count + (spent_toman // 10_000)

    current = LOYALTY_TIERS[0]
    next_tier: LoyaltyTierSpec | None = LOYALTY_TIERS[1]
    for idx, tier in enumerate(LOYALTY_TIERS):
        if points >= tier.min_points:
            current = tier
            next_tier = LOYALTY_TIERS[idx + 1] if idx + 1 < len(LOYALTY_TIERS) else None

    return {
        "tier": current.id,
        "label_fa": current.label_fa,
        "label_en": current.label_en,
        "discount_percent": current.discount_percent,
        "points": points,
        "downloads_count": dl_count,
        "next_target_points": next_tier.min_points if next_tier else None,
    }

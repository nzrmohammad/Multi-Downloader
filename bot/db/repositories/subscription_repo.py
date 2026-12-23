"""Subscription plans, orders, coupons, and active user subscriptions."""
from __future__ import annotations

from datetime import timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import Coupon, Order, SubscriptionPlan, UserSubscription, utcnow


class SubscriptionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def ensure_default_plans(self) -> None:
        res = await self.session.execute(select(SubscriptionPlan.id).limit(1))
        if res.scalar_one_or_none() is not None:
            return
        defaults = [
            SubscriptionPlan(
                slug="plus-monthly",
                name_fa="پلاس ماهانه",
                name_en="Plus Monthly",
                description_fa="تبدیل فرمت، دانلود پلی‌لیست و کیفیت بالا برای مصرف روزمره",
                description_en="Format converter, playlists & HD quality for daily use",
                price_toman=99_000,
                duration_days=30,
                daily_quota=50,
                max_file_mb=500,
                max_quality="1080p",
                allow_playlist=True,
                allow_format_convert=True,
                allow_private_ig=False,
                priority_queue=False,
                remove_watermark_footer=True,
                sort_order=1,
            ),
            SubscriptionPlan(
                slug="pro-monthly",
                name_fa="پرو نامحدود (VIP)",
                name_en="Pro Unlimited (VIP)",
                description_fa="دانلود نامحدود تا 4K و FLAC، پیج‌های پرایوت اینستاگرام و صف سریع",
                description_en="Unlimited 4K/FLAC downloads, Private IG support & Priority Queue",
                price_toman=199_000,
                duration_days=30,
                daily_quota=0,
                max_file_mb=2000,
                max_quality="4k",
                allow_playlist=True,
                allow_format_convert=True,
                allow_private_ig=True,
                allow_ai_tools=True,
                priority_queue=True,
                remove_watermark_footer=True,
                sort_order=2,
            ),
        ]
        self.session.add_all(defaults)
        await self.session.flush()

    async def list_plans(self, active_only: bool = True) -> list[SubscriptionPlan]:
        stmt = select(SubscriptionPlan).order_by(SubscriptionPlan.sort_order.asc(), SubscriptionPlan.id.asc())
        if active_only:
            stmt = stmt.where(SubscriptionPlan.is_active.is_(True))
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def get_plan(self, plan_id: int) -> SubscriptionPlan | None:
        res = await self.session.execute(select(SubscriptionPlan).where(SubscriptionPlan.id == plan_id))
        return res.scalar_one_or_none()

    async def get_active_subscription(self, telegram_id: int) -> tuple[UserSubscription, SubscriptionPlan] | None:
        now = utcnow()
        res = await self.session.execute(
            select(UserSubscription, SubscriptionPlan)
            .join(SubscriptionPlan, UserSubscription.plan_id == SubscriptionPlan.id)
            .where(
                UserSubscription.user_telegram_id == telegram_id,
                UserSubscription.status == "active",
                UserSubscription.expires_at > now,
            )
            .order_by(UserSubscription.expires_at.desc())
            .limit(1)
        )
        row = res.first()
        return (row[0], row[1]) if row else None

    async def activate_plan(self, telegram_id: int, plan: SubscriptionPlan) -> UserSubscription:
        now = utcnow()
        current = await self.get_active_subscription(telegram_id)
        if current and current[0].plan_id == plan.id:
            sub = current[0]
            sub_exp = sub.expires_at.replace(tzinfo=timezone.utc) if sub.expires_at.tzinfo is None else sub.expires_at
            base_time = max(sub_exp, now)
            sub.expires_at = base_time + timedelta(days=plan.duration_days)
            sub.reminded_before_expiry = False
        else:
            if current:
                current[0].status = "expired"
            sub = UserSubscription(
                user_telegram_id=telegram_id,
                plan_id=plan.id,
                status="active",
                starts_at=now,
                expires_at=now + timedelta(days=plan.duration_days),
            )
            self.session.add(sub)
        await self.session.flush()
        return sub

    async def revoke_active_subscriptions(self, telegram_id: int) -> int:
        res = await self.session.execute(
            update(UserSubscription)
            .where(
                UserSubscription.user_telegram_id == telegram_id,
                UserSubscription.status == "active",
            )
            .values(status="expired")
        )
        await self.session.flush()
        return int(res.rowcount or 0)

    async def get_coupon(self, code: str) -> Coupon | None:
        clean = code.strip().upper()
        res = await self.session.execute(select(Coupon).where(Coupon.code == clean))
        return res.scalar_one_or_none()

    async def create_order(
        self,
        telegram_id: int,
        plan: SubscriptionPlan,
        amount: int,
        discount_amount: int = 0,
        coupon_code: str | None = None,
    ) -> Order:
        order = Order(
            user_telegram_id=telegram_id,
            plan_id=plan.id,
            plan_name=plan.name_fa,
            amount=amount,
            discount_amount=discount_amount,
            coupon_code=coupon_code,
            status="paid",
        )
        self.session.add(order)
        await self.session.flush()
        return order

    async def list_orders_for_user(self, telegram_id: int, limit: int = 15) -> list[Order]:
        res = await self.session.execute(
            select(Order)
            .where(Order.user_telegram_id == telegram_id)
            .order_by(Order.created_at.desc())
            .limit(limit)
        )
        return list(res.scalars().all())

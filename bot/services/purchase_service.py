"""Subscription purchase, coupon validation, and referral commission service."""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import Coupon, SubscriptionPlan, utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository


@dataclass(slots=True)
class PurchaseResult:
    ok: bool
    message: str
    order_id: int | None = None
    final_amount: int = 0
    new_balance: int = 0
    expires_at: str | None = None


def compute_coupon_discount(
    plan_price: int,
    coupon: Coupon | None,
    *,
    telegram_id: int | None = None,
) -> tuple[int, str | None]:
    if coupon is None:
        return 0, None
    if not coupon.is_active:
        return 0, "کد تخفیف غیرفعال است."
    if coupon.bound_telegram_id and telegram_id is not None and coupon.bound_telegram_id != telegram_id:
        return 0, "این کد تخفیف اختصاصی کاربر دیگری است."
    if coupon.expires_at:
        now = utcnow()
        exp = coupon.expires_at if coupon.expires_at.tzinfo else coupon.expires_at.replace(tzinfo=now.tzinfo)
        if exp <= now:
            return 0, "کد تخفیف منقضی شده است."
    if coupon.used_count >= coupon.max_uses:
        return 0, "ظرفیت استفاده از این کد تخفیف تکمیل شده است."
    discount = coupon.discount_amount
    if coupon.discount_percent > 0:
        discount = max(discount, (plan_price * coupon.discount_percent) // 100)
    discount = min(plan_price, max(0, discount))
    return discount, None


async def purchase_subscription(
    session: AsyncSession,
    telegram_id: int,
    plan_id: int,
    coupon_code: str | None = None,
) -> PurchaseResult:
    sub_repo = SubscriptionRepository(session)
    wallet_repo = WalletRepository(session)
    user_repo = UserRepository(session)

    plan: SubscriptionPlan | None = await sub_repo.get_plan(plan_id)
    if plan is None or not plan.is_active:
        return PurchaseResult(ok=False, message="پلن انتخاب‌شده یافت نشد یا غیرفعال است.")

    if plan.sale_ends_at is not None:
        now = utcnow()
        ends = plan.sale_ends_at if plan.sale_ends_at.tzinfo else plan.sale_ends_at.replace(tzinfo=now.tzinfo)
        if ends <= now:
            return PurchaseResult(ok=False, message="مهلت فروش این بسته ویژه به پایان رسیده است.")

    if plan.max_purchases is not None and plan.purchases_count >= plan.max_purchases:
        return PurchaseResult(ok=False, message="ظرفیت فروش این بسته محدود به اتمام رسیده است.")

    discount = 0
    applied_coupon: Coupon | None = None
    if coupon_code and coupon_code.strip():
        applied_coupon = await sub_repo.get_coupon(coupon_code)
        if applied_coupon is None:
            return PurchaseResult(ok=False, message="کد تخفیف معتبر نیست.")
        discount, err = compute_coupon_discount(plan.price_toman, applied_coupon, telegram_id=telegram_id)
        if err:
            return PurchaseResult(ok=False, message=err)

    from bot.services.loyalty_service import get_user_loyalty_status

    loyalty = await get_user_loyalty_status(session, telegram_id)
    if loyalty["discount_percent"] > 0 and plan.price_toman > discount:
        loyalty_disc = ((plan.price_toman - discount) * loyalty["discount_percent"]) // 100
        discount = min(plan.price_toman, discount + loyalty_disc)

    final_amount = max(0, plan.price_toman - discount)
    wallet = await wallet_repo.get_wallet(telegram_id)
    if wallet.balance < final_amount:
        shortfall = final_amount - wallet.balance
        return PurchaseResult(
            ok=False,
            message=f"موجودی کیف پول کافی نیست. مبلغ {shortfall:,} تومان کم دارید.",
            final_amount=final_amount,
            new_balance=wallet.balance,
        )

    if plan.max_purchases is not None:
        stock_upd = await session.execute(
            update(SubscriptionPlan)
            .where(
                SubscriptionPlan.id == plan.id,
                SubscriptionPlan.purchases_count < SubscriptionPlan.max_purchases,
            )
            .values(purchases_count=SubscriptionPlan.purchases_count + 1)
        )
        if stock_upd.rowcount != 1:
            return PurchaseResult(ok=False, message="ظرفیت فروش این بسته محدود به اتمام رسیده است.")

    if applied_coupon is not None:
        cp_upd = await session.execute(
            update(Coupon)
            .where(Coupon.id == applied_coupon.id, Coupon.used_count < Coupon.max_uses)
            .values(used_count=Coupon.used_count + 1)
        )
        if cp_upd.rowcount != 1:
            return PurchaseResult(ok=False, message="ظرفیت استفاده از این کد تخفیف تکمیل شده است.")

    if final_amount > 0:
        try:
            wallet = await wallet_repo.adjust_balance(
                telegram_id,
                -final_amount,
                kind="purchase",
                reference=f"plan:{plan.slug}",
                note=f"خرید اشتراک {plan.name_fa}",
            )
        except ValueError:
            return PurchaseResult(
                ok=False,
                message="موجودی کیف پول کافی نیست.",
                final_amount=final_amount,
                new_balance=wallet.balance,
            )

    sub = await sub_repo.activate_plan(telegram_id, plan)
    order = await sub_repo.create_order(
        telegram_id=telegram_id,
        plan=plan,
        amount=final_amount,
        discount_amount=discount,
        coupon_code=applied_coupon.code if applied_coupon else None,
    )

    # Referral commission (configured % to inviter)
    comm_pct = max(0, min(100, int(get_settings().REFERRAL_COMMISSION_PERCENT)))
    user = await user_repo.get_by_telegram_id(telegram_id)
    if user and user.referred_by_id and final_amount > 0 and comm_pct > 0:
        commission = (final_amount * comm_pct) // 100
        if commission > 0:
            await wallet_repo.adjust_balance(
                user.referred_by_id,
                commission,
                kind="referral",
                reference=f"order:{order.id}",
                note=f"پورسانت معرفی کاربر {telegram_id}",
            )

    await session.flush()
    return PurchaseResult(
        ok=True,
        message="اشتراک شما با موفقیت فعال شد!",
        order_id=order.id,
        final_amount=final_amount,
        new_balance=wallet.balance,
        expires_at=sub.expires_at.isoformat(),
    )

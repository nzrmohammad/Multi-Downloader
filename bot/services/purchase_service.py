"""Subscription purchase, coupon validation, and referral commission service."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import Coupon, Order, SubscriptionPlan, utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.app_settings_service import get_active_flash_sale, get_store_settings
from bot.services.referral_service import resolve_inviter_commission_percent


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


async def validate_plan_availability(plan: SubscriptionPlan | None) -> str | None:
    """Validate that a plan exists, is active, within flash window, and has stock."""
    if plan is None or not plan.is_active:
        return "پلن انتخاب‌شده یافت نشد یا غیرفعال است."
    if plan.sale_ends_at is not None:
        now = utcnow()
        ends = plan.sale_ends_at if plan.sale_ends_at.tzinfo else plan.sale_ends_at.replace(tzinfo=now.tzinfo)
        if ends <= now:
            return "مهلت فروش این بسته ویژه به پایان رسیده است."
    if plan.max_purchases is not None and plan.purchases_count >= plan.max_purchases:
        return "ظرفیت فروش این بسته محدود به اتمام رسیده است."
    return None


async def reserve_limited_plan_stock(session: AsyncSession, plan: SubscriptionPlan) -> bool:
    """Atomically increment purchases_count when a plan has max_purchases."""
    if plan.max_purchases is None:
        return True
    stock_upd = await session.execute(
        update(SubscriptionPlan)
        .where(
            SubscriptionPlan.id == plan.id,
            SubscriptionPlan.purchases_count < SubscriptionPlan.max_purchases,
        )
        .values(purchases_count=SubscriptionPlan.purchases_count + 1)
    )
    return stock_upd.rowcount == 1


async def compute_plan_pricing(
    session: AsyncSession,
    telegram_id: int,
    plan: SubscriptionPlan,
    *,
    coupon_code: str | None = None,
) -> tuple[int, int, Coupon | None, Any, str | None]:
    """Compute (final_amount, discount, coupon, store, err) using SSOT discount rules."""
    sub_repo = SubscriptionRepository(session)
    store = await get_store_settings(session)
    flash = get_active_flash_sale(store)
    effective_base_price = plan.price_toman
    discount = 0
    if flash["active"] and plan.price_toman > 0 and plan.price_toman >= int(flash["min_price_toman"]):
        flash_disc = (plan.price_toman * int(flash["discount_pct"])) // 100
        discount = min(plan.price_toman, max(0, flash_disc))
        effective_base_price = max(0, plan.price_toman - discount)

    applied_coupon: Coupon | None = None
    if coupon_code and coupon_code.strip():
        applied_coupon = await sub_repo.get_coupon(coupon_code)
        if applied_coupon is None:
            return 0, 0, None, store, "کد تخفیف معتبر نیست."
        cp_disc, err = compute_coupon_discount(effective_base_price, applied_coupon, telegram_id=telegram_id)
        if err:
            return 0, 0, None, store, err
        discount = min(plan.price_toman, discount + cp_disc)

    from bot.services.loyalty_service import get_user_loyalty_status

    loyalty = await get_user_loyalty_status(session, telegram_id)
    if loyalty["discount_percent"] > 0 and plan.price_toman > discount:
        loyalty_disc = ((plan.price_toman - discount) * loyalty["discount_percent"]) // 100
        discount = min(plan.price_toman, discount + loyalty_disc)

    return max(0, plan.price_toman - discount), discount, applied_coupon, store, None


async def award_order_referral_commission(
    session: AsyncSession,
    telegram_id: int,
    order_id: int,
    final_amount: int,
    prior_paid_count: int,
    store: Any = None,
) -> None:
    """Credit inviter referral commission when a referred user pays >0 Toman."""
    if final_amount <= 0:
        return
    if store is None:
        store = await get_store_settings(session)
    user = await UserRepository(session).get_by_telegram_id(telegram_id)
    if not user or not user.referred_by_id:
        return
    comm_pct = await resolve_inviter_commission_percent(
        session,
        user.referred_by_id,
        store,
        is_renewal=prior_paid_count > 0,
    )
    if comm_pct > 0:
        commission = (final_amount * comm_pct) // 100
        if commission > 0:
            await WalletRepository(session).adjust_balance(
                user.referred_by_id,
                commission,
                kind="referral",
                reference=f"order:{order_id}",
                note=f"پورسانت معرفی کاربر {telegram_id}",
            )


async def purchase_subscription(
    session: AsyncSession,
    telegram_id: int,
    plan_id: int,
    coupon_code: str | None = None,
) -> PurchaseResult:
    sub_repo = SubscriptionRepository(session)
    wallet_repo = WalletRepository(session)

    plan: SubscriptionPlan | None = await sub_repo.get_plan(plan_id)
    avail_err = await validate_plan_availability(plan)
    if avail_err or plan is None:
        return PurchaseResult(ok=False, message=avail_err or "پلن انتخاب‌شده یافت نشد یا غیرفعال است.")

    final_amount, discount, applied_coupon, store, price_err = await compute_plan_pricing(
        session, telegram_id, plan, coupon_code=coupon_code
    )
    if price_err:
        return PurchaseResult(ok=False, message=price_err)

    wallet = await wallet_repo.get_wallet(telegram_id)
    if wallet.balance < final_amount:
        shortfall = final_amount - wallet.balance
        return PurchaseResult(
            ok=False,
            message=f"موجودی کیف پول کافی نیست. مبلغ {shortfall:,} تومان کم دارید.",
            final_amount=final_amount,
            new_balance=wallet.balance,
        )

    if not await reserve_limited_plan_stock(session, plan):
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
            # Refund coupon & limited plan stock so failed debit never leaks reservations
            if applied_coupon is not None:
                await session.execute(
                    update(Coupon)
                    .where(Coupon.id == applied_coupon.id, Coupon.used_count > 0)
                    .values(used_count=Coupon.used_count - 1)
                )
            if plan.max_purchases is not None:
                await session.execute(
                    update(SubscriptionPlan)
                    .where(SubscriptionPlan.id == plan.id, SubscriptionPlan.purchases_count > 0)
                    .values(purchases_count=SubscriptionPlan.purchases_count - 1)
                )
            return PurchaseResult(
                ok=False,
                message="موجودی کیف پول کافی نیست.",
                final_amount=final_amount,
                new_balance=wallet.balance,
            )

    prior_paid_count = int(
        (
            await session.execute(
                select(func.count(Order.id)).where(
                    Order.user_telegram_id == telegram_id,
                    Order.amount > 0,
                    Order.status == "paid",
                )
            )
        ).scalar_one()
        or 0
    )
    sub = await sub_repo.activate_plan(telegram_id, plan)
    order = await sub_repo.create_order(
        telegram_id=telegram_id,
        plan=plan,
        amount=final_amount,
        discount_amount=discount,
        coupon_code=applied_coupon.code if applied_coupon else None,
    )

    await award_order_referral_commission(session, telegram_id, order.id, final_amount, prior_paid_count, store)

    await session.flush()
    return PurchaseResult(
        ok=True,
        message="اشتراک شما با موفقیت فعال شد!",
        order_id=order.id,
        final_amount=final_amount,
        new_balance=wallet.balance,
        expires_at=sub.expires_at.isoformat(),
    )

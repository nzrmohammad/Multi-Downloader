"""Engagement & support services: Lucky Wheel, Pay-for-Me shared links, and Support Tickets."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import (
    DownloadJob,
    LuckyWheelSpin,
    Order,
    SharedPaymentLink,
    SupportTicket,
    User,
    utcnow,
)
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.purchase_service import (
    award_order_referral_commission,
    compute_plan_pricing,
    reserve_limited_plan_stock,
    validate_plan_availability,
)

WHEEL_PRIZES: tuple[tuple[str, int, str, int], ...] = (
    ("bonus_downloads", 2, "🎁 +2 دانلود رایگان امروز", 35),
    ("bonus_downloads", 5, "🚀 +5 دانلود رایگان امروز", 20),
    ("wallet_toman", 5_000, "💰 5,000 تومان شارژ کیف پول", 20),
    ("wallet_toman", 15_000, "💎 15,000 تومان شارژ کیف پول", 10),
    ("wallet_toman", 30_000, "👑 30,000 تومان جایزه ویژه", 5),
    ("bonus_downloads", 1, "✨ +1 دانلود هدیه", 10),
)

_WHEEL_PRIZE_DISPLAY: tuple[dict[str, str], ...] = (
    {"id": "dl_2", "icon": "🎁", "short_fa": "+2 دانلود", "short_en": "+2 DL", "label_en": "🎁 +2 Free Downloads Today"},
    {"id": "dl_5", "icon": "🚀", "short_fa": "+5 دانلود", "short_en": "+5 DL", "label_en": "🚀 +5 Free Downloads Today"},
    {"id": "wallet_5k", "icon": "💰", "short_fa": "5 هزار ت", "short_en": "5K T", "label_en": "💰 5,000 Toman Wallet Credit"},
    {"id": "wallet_15k", "icon": "💎", "short_fa": "15 هزار ت", "short_en": "15K T", "label_en": "💎 15,000 Toman Wallet Credit"},
    {"id": "wallet_30k", "icon": "👑", "short_fa": "30 هزار ت", "short_en": "30K T", "label_en": "👑 30,000 Toman Grand Prize"},
    {"id": "dl_1", "icon": "✨", "short_fa": "+1 دانلود", "short_en": "+1 DL", "label_en": "✨ +1 Bonus Download"},
)


def _today_utc_start(tz_name: str) -> datetime:
    tz = ZoneInfo(tz_name)
    now_local = datetime.now(tz)
    return now_local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def _seconds_until_next_day(tz_name: str) -> int:
    next_reset = _today_utc_start(tz_name) + timedelta(days=1)
    now_utc = datetime.now(timezone.utc)
    return max(1, int((next_reset - now_utc).total_seconds()))


def serialize_wheel_prizes() -> list[dict]:
    items: list[dict] = []
    for idx, (reward_type, reward_value, label_fa, _weight) in enumerate(WHEEL_PRIZES):
        meta = _WHEEL_PRIZE_DISPLAY[idx]
        items.append(
            {
                "index": idx,
                "id": meta["id"],
                "icon": meta["icon"],
                "reward_type": reward_type,
                "reward_value": reward_value,
                "short_fa": meta["short_fa"],
                "short_en": meta["short_en"],
                "label_fa": label_fa,
                "label_en": meta["label_en"],
            }
        )
    return items


def _find_prize_index(reward_type: str, reward_value: int) -> int:
    for idx, (r_type, r_val, _, _) in enumerate(WHEEL_PRIZES):
        if r_type == reward_type and r_val == reward_value:
            return idx
    return 0


async def can_spin_wheel_today(session: AsyncSession, telegram_id: int) -> bool:
    start = _today_utc_start(get_settings().TIMEZONE)
    res = await session.execute(
        select(LuckyWheelSpin.id).where(
            LuckyWheelSpin.user_telegram_id == telegram_id,
            LuckyWheelSpin.spun_at >= start,
        )
    )
    return res.scalar_one_or_none() is None


async def get_wheel_status(session: AsyncSession, telegram_id: int) -> dict:
    tz_name = get_settings().TIMEZONE
    start = _today_utc_start(tz_name)
    res = await session.execute(
        select(LuckyWheelSpin)
        .where(
            LuckyWheelSpin.user_telegram_id == telegram_id,
            LuckyWheelSpin.spun_at >= start,
        )
        .order_by(LuckyWheelSpin.spun_at.desc())
        .limit(1)
    )
    today_spin = res.scalar_one_or_none()
    can_spin = today_spin is None
    today_win = None
    if today_spin is not None:
        today_win = {
            "prize_index": _find_prize_index(today_spin.reward_type, today_spin.reward_value),
            "reward_type": today_spin.reward_type,
            "reward_value": today_spin.reward_value,
            "label": today_spin.label,
        }

    week_start = start - timedelta(days=6)
    weekly_downloads = int(
        (
            await session.execute(
                select(func.count(DownloadJob.id)).where(
                    DownloadJob.user_telegram_id == telegram_id,
                    DownloadJob.status == "done",
                    DownloadJob.created_at >= week_start,
                )
            )
        ).scalar_one()
        or 0
    )
    invited_count = int(
        (await session.execute(select(func.count(User.id)).where(User.referred_by_id == telegram_id))).scalar_one() or 0
    )
    user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    streak_days = int((user.presets_json or {}).get("streak_days") or 0) if user else 0
    quests = [
        {
            "id": "weekly_downloads",
            "title_fa": "5 دانلود موفق هفتگی",
            "title_en": "5 Weekly Downloads",
            "progress": min(5, weekly_downloads),
            "target": 5,
            "done": weekly_downloads >= 5,
        },
        {
            "id": "daily_streak",
            "title_fa": "زنجیره حضور 3 روزه",
            "title_en": "3-Day Activity Streak",
            "progress": min(3, streak_days),
            "target": 3,
            "done": streak_days >= 3,
        },
        {
            "id": "invite_friend",
            "title_fa": "دعوت حداقل 1 دوست",
            "title_en": "Invite 1 Friend",
            "progress": min(1, invited_count),
            "target": 1,
            "done": invited_count >= 1,
        },
    ]

    return {
        "can_spin": can_spin,
        "next_spin_seconds": 0 if can_spin else _seconds_until_next_day(tz_name),
        "prizes": serialize_wheel_prizes(),
        "today_win": today_win,
        "weekly_quests": quests,
    }


async def spin_lucky_wheel(session: AsyncSession, telegram_id: int) -> dict:
    from bot.services.quota_service import user_quota_lock

    async with user_quota_lock(telegram_id):
        if not await can_spin_wheel_today(session, telegram_id):
            return {"ok": False, "error": "شما امروز گردونه شانس را چرخانده‌اید! فردا دوباره سر بزنید."}

        weights = [p[3] for p in WHEEL_PRIZES]
        total = sum(weights)
        pick = secrets.randbelow(total)
        cumulative = 0
        chosen_index = 0
        chosen = WHEEL_PRIZES[0]
        for idx, prize in enumerate(WHEEL_PRIZES):
            cumulative += prize[3]
            if pick < cumulative:
                chosen_index = idx
                chosen = prize
                break

        reward_type, reward_value, label, _ = chosen
        user = await UserRepository(session).get_or_create(telegram_id)
        if reward_type == "bonus_downloads":
            user.bonus_daily_downloads += reward_value
        elif reward_type == "wallet_toman":
            await WalletRepository(session).adjust_balance(
                telegram_id,
                reward_value,
                kind="wheel",
                reference="lucky_wheel",
                note=label,
            )

        spin = LuckyWheelSpin(
            user_telegram_id=telegram_id,
            reward_type=reward_type,
            reward_value=reward_value,
            label=label,
        )
        session.add(spin)
        await session.flush()
    return {
        "ok": True,
        "prize_index": chosen_index,
        "reward_type": reward_type,
        "reward_value": reward_value,
        "label": label,
        "next_spin_seconds": _seconds_until_next_day(get_settings().TIMEZONE),
    }


async def create_shared_payment_link(
    session: AsyncSession,
    creator_telegram_id: int,
    plan_id: int,
    coupon_code: str | None = None,
) -> dict:
    plan = await SubscriptionRepository(session).get_plan(plan_id)
    avail_err = await validate_plan_availability(plan)
    if avail_err or plan is None:
        return {"ok": False, "error": avail_err or "پلن یافت نشد."}
    final_amount, _disc, _cp, _store, price_err = await compute_plan_pricing(
        session, creator_telegram_id, plan, coupon_code=coupon_code
    )
    if price_err:
        return {"ok": False, "error": price_err}
    code = f"PAY{secrets.token_hex(4).upper()}"
    row = SharedPaymentLink(
        code=code,
        creator_telegram_id=creator_telegram_id,
        plan_id=plan.id,
        amount=final_amount,
        coupon_code=_cp.code if _cp is not None else None,
        status="pending",
    )
    session.add(row)
    await session.flush()
    return {"ok": True, "code": code, "amount": final_amount, "plan_name": plan.name_fa}


async def settle_shared_payment_link(
    session: AsyncSession,
    code: str,
    payer_telegram_id: int,
) -> dict:
    clean = code.strip().upper()
    res = await session.execute(select(SharedPaymentLink).where(SharedPaymentLink.code == clean))
    link = res.scalar_one_or_none()
    if link is None or link.status != "pending":
        return {"ok": False, "error": "این لینک پرداخت معتبر نیست یا قبلاً پرداخت شده است."}

    sub_repo = SubscriptionRepository(session)
    wallet_repo = WalletRepository(session)
    plan = await sub_repo.get_plan(link.plan_id)
    avail_err = await validate_plan_availability(plan)
    if avail_err or plan is None:
        return {"ok": False, "error": avail_err or "پلن مرتبط یافت نشد."}

    payer_wallet = await wallet_repo.get_wallet(payer_telegram_id)
    if payer_wallet.balance < link.amount:
        return {"ok": False, "error": f"موجودی کیف پول شما کافی نیست (نیاز: {link.amount:,} تومان)."}

    upd = await session.execute(
        update(SharedPaymentLink)
        .where(SharedPaymentLink.id == link.id, SharedPaymentLink.status == "pending")
        .values(status="paid", payer_telegram_id=payer_telegram_id, paid_at=utcnow())
    )
    if upd.rowcount != 1:
        return {"ok": False, "error": "این لینک پرداخت معتبر نیست یا قبلاً پرداخت شده است."}

    if not await reserve_limited_plan_stock(session, plan):
        await session.execute(
            update(SharedPaymentLink)
            .where(SharedPaymentLink.id == link.id)
            .values(status="pending", payer_telegram_id=None, paid_at=None)
        )
        return {"ok": False, "error": "ظرفیت فروش این بسته محدود به اتمام رسیده است."}

    if link.coupon_code:
        from bot.db.models import Coupon

        cp_upd = await session.execute(
            update(Coupon)
            .where(
                Coupon.code == link.coupon_code,
                Coupon.is_active.is_(True),
                Coupon.used_count < Coupon.max_uses,
            )
            .values(used_count=Coupon.used_count + 1)
        )
        if cp_upd.rowcount != 1:
            await session.execute(
                update(SharedPaymentLink)
                .where(SharedPaymentLink.id == link.id)
                .values(status="pending", payer_telegram_id=None, paid_at=None)
            )
            return {"ok": False, "error": "ظرفیت استفاده از کد تخفیف این لینک تکمیل شده است."}

    if link.amount > 0:
        try:
            payer_wallet = await wallet_repo.adjust_balance(
                payer_telegram_id,
                -link.amount,
                kind="paylink",
                reference=f"paylink:{clean}",
                note=f"پرداخت اشتراکی برای کاربر {link.creator_telegram_id}",
            )
        except ValueError:
            await session.execute(
                update(SharedPaymentLink)
                .where(SharedPaymentLink.id == link.id)
                .values(status="pending", payer_telegram_id=None, paid_at=None)
            )
            return {"ok": False, "error": f"موجودی کیف پول شما کافی نیست (نیاز: {link.amount:,} تومان)."}

    prior_paid_count = int(
        (
            await session.execute(
                select(func.count(Order.id)).where(
                    Order.user_telegram_id == link.creator_telegram_id,
                    Order.amount > 0,
                )
            )
        ).scalar_one()
        or 0
    )
    await sub_repo.activate_plan(link.creator_telegram_id, plan)
    order = await sub_repo.create_order(
        telegram_id=link.creator_telegram_id,
        plan=plan,
        amount=link.amount,
        discount_amount=max(0, plan.price_toman - link.amount),
        coupon_code=f"PAYLINK:{clean}",
    )
    await award_order_referral_commission(
        session,
        link.creator_telegram_id,
        order.id,
        link.amount,
        prior_paid_count,
    )
    await session.refresh(link)
    await session.flush()
    return {
        "ok": True,
        "creator_telegram_id": link.creator_telegram_id,
        "plan_name": plan.name_fa,
        "amount": link.amount,
        "new_balance": payer_wallet.balance,
    }


async def create_support_ticket(
    session: AsyncSession,
    user_telegram_id: int,
    subject: str,
    message: str,
) -> SupportTicket:
    ticket = SupportTicket(
        user_telegram_id=user_telegram_id,
        subject=subject.strip()[:120],
        message=message.strip()[:2000],
        status="open",
    )
    session.add(ticket)
    await session.flush()
    return ticket


async def list_tickets(
    session: AsyncSession,
    user_telegram_id: int | None = None,
    status: str | None = None,
    limit: int = 30,
) -> list[SupportTicket]:
    stmt = select(SupportTicket).order_by(SupportTicket.created_at.desc()).limit(limit)
    if user_telegram_id is not None:
        stmt = stmt.where(SupportTicket.user_telegram_id == user_telegram_id)
    if status:
        stmt = stmt.where(SupportTicket.status == status)
    res = await session.execute(stmt)
    return list(res.scalars().all())

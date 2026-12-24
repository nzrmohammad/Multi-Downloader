"""Referral tracking, signup rewards, milestones, gift codes, commission stats, and leaderboard."""
from __future__ import annotations

from datetime import timedelta

from aiogram import Bot
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import GiftCode, GiftRedemption, Order, User, WalletLedger, utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.services.app_settings_service import StoreSettings, get_store_settings

REFERRAL_MILESTONES: tuple[tuple[int, int], ...] = (
    (5, 10),
    (10, 25),
    (25, 60),
)


async def _count_invited(session: AsyncSession, telegram_id: int) -> int:
    return int(
        (
            await session.execute(
                select(func.count(User.id)).where(User.referred_by_id == telegram_id)
            )
        ).scalar_one()
        or 0
    )


async def check_and_award_referral_milestones(
    session: AsyncSession,
    inviter: User,
    bot: Bot | None = None,
) -> int:
    """Award one-time milestone bonus downloads when inviter crosses invite tiers."""
    invited = await _count_invited(session, inviter.telegram_id)
    presets = dict(inviter.presets_json or {})
    claimed = list(presets.get("claimed_milestones") or [])
    total_awarded = 0

    for target, bonus in REFERRAL_MILESTONES:
        if invited >= target and target not in claimed:
            claimed.append(target)
            inviter.extra_quota_balance += bonus
            total_awarded += bonus

    if total_awarded > 0:
        presets["claimed_milestones"] = claimed
        inviter.presets_json = presets
        await session.flush()
        if bot is not None:
            lang = inviter.language or "fa"
            msg = (
                f"🏆 <b>دستاورد جدید دعوت دوستان!</b>\n"
                f"🎁 به خاطر رسیدن دعوت‌های شما به حدنصاب جدید، <b>+{total_awarded} دانلود رایگان</b> هدیه گرفتید!"
                if lang == "fa"
                else f"🏆 <b>Referral Milestone Reached!</b>\n"
                f"🎁 You unlocked <b>+{total_awarded} bonus downloads</b>!"
            )
            try:
                await bot.send_message(inviter.telegram_id, msg, parse_mode="HTML")
            except Exception:
                pass
    return total_awarded


async def count_partner_referrals(
    session: AsyncSession,
    inviter_id: int,
    *,
    only_paying: bool = True,
) -> int:
    if not only_paying:
        return await _count_invited(session, inviter_id)
    stmt = (
        select(func.count(func.distinct(Order.user_telegram_id)))
        .join(User, User.telegram_id == Order.user_telegram_id)
        .where(User.referred_by_id == inviter_id, Order.amount > 0)
    )
    return int((await session.execute(stmt)).scalar_one() or 0)


async def resolve_inviter_commission_percent(
    session: AsyncSession,
    inviter_id: int,
    store: StoreSettings | None = None,
    *,
    is_renewal: bool = False,
) -> int:
    """Resolve effective referral commission % considering renew toggle and 4-tier partner rules."""
    cfg = store or await get_store_settings(session)
    if not cfg.referral_enabled:
        return 0
    if is_renewal and not cfg.referral_renew_commission_enabled:
        return 0
    pct = max(0, min(50, int(cfg.referral_commission_percent)))
    if cfg.referral_partner_tiers_enabled and cfg.referral_partner_tiers:
        cnt = await count_partner_referrals(
            session,
            inviter_id,
            only_paying=cfg.referral_partner_only_paying,
        )
        for tier in sorted(cfg.referral_partner_tiers, key=lambda x: int(x.get("min_invites", 0))):
            if cnt >= int(tier.get("min_invites", 0)):
                pct = max(pct, min(50, int(tier.get("percent", 0))))
    return pct


async def apply_referral_signup(
    session: AsyncSession,
    new_user: User,
    inviter_id: int,
    bot: Bot | None = None,
) -> bool:
    """Link new user to inviter by Telegram ID and award signup + milestone rewards."""
    if new_user.referred_by_id is not None or inviter_id == new_user.telegram_id:
        return False
    store = await get_store_settings(session)
    if not store.referral_enabled:
        return False
    user_repo = UserRepository(session)
    inviter = await user_repo.get_by_telegram_id(inviter_id)
    if inviter is None or inviter.is_banned:
        return False

    new_user.referred_by_id = inviter.telegram_id
    bonus = max(0, store.referral_bonus_downloads)
    if bonus > 0:
        inviter.extra_quota_balance += bonus
    await session.flush()

    if bot is not None and bonus > 0:
        lang = inviter.language or "fa"
        msg = (
            f"🎉 <b>یک کاربر جدید با لینک دعوت شما عضو شد!</b>\n"
            f"🎁 <b>+{bonus} دانلود اضافه</b> به حساب شما افزوده شد."
            if lang == "fa"
            else f"🎉 <b>A friend joined using your invite link!</b>\n"
            f"🎁 <b>+{bonus} extra downloads</b> added to your account."
        )
        try:
            await bot.send_message(inviter.telegram_id, msg, parse_mode="HTML")
        except Exception:
            pass

    await check_and_award_referral_milestones(session, inviter, bot=bot)
    return True


async def get_referral_summary(
    session: AsyncSession,
    telegram_id: int,
    bot_username: str = "",
) -> dict:
    store = await get_store_settings(session)
    invited_count = await _count_invited(session, telegram_id)
    eff_comm_pct = await resolve_inviter_commission_percent(session, telegram_id, store, is_renewal=False)
    commission_earned = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(WalletLedger.delta), 0)).where(
                    WalletLedger.user_telegram_id == telegram_id,
                    WalletLedger.kind == "referral",
                )
            )
        ).scalar_one()
        or 0
    )
    user = await UserRepository(session).get_by_telegram_id(telegram_id)
    claimed = set((user.presets_json or {}).get("claimed_milestones") or []) if user else set()
    milestones = [
        {
            "target": target,
            "bonus_downloads": bonus,
            "reached": invited_count >= target,
            "claimed": target in claimed,
        }
        for target, bonus in REFERRAL_MILESTONES
    ]
    uname = bot_username.lstrip("@") or "YourBot"
    return {
        "telegram_id": telegram_id,
        "referral_enabled": store.referral_enabled,
        "invite_link": f"https://t.me/{uname}?start=ref_{telegram_id}",
        "invited_count": invited_count,
        "commission_earned_toman": commission_earned,
        "bonus_downloads_per_invite": store.referral_bonus_downloads,
        "commission_percent": eff_comm_pct,
        "partner_tiers_enabled": store.referral_partner_tiers_enabled,
        "partner_tiers": store.referral_partner_tiers if store.referral_partner_tiers_enabled else [],
        "milestones": milestones,
    }


async def get_referral_leaderboard(session: AsyncSession, limit: int = 5) -> list[dict]:
    res = await session.execute(
        select(User.referred_by_id, func.count(User.id).label("cnt"))
        .where(User.referred_by_id.is_not(None))
        .group_by(User.referred_by_id)
        .order_by(func.count(User.id).desc())
        .limit(limit)
    )
    rows = res.all()
    out: list[dict] = []
    for inviter_id, cnt in rows:
        inviter = await UserRepository(session).get_by_telegram_id(int(inviter_id))
        label = (inviter.full_name or inviter.username or f"ID {inviter_id}") if inviter else f"ID {inviter_id}"
        out.append({"telegram_id": int(inviter_id), "name": label, "invited_count": int(cnt)})
    return out


async def create_gift_code(
    session: AsyncSession,
    code: str,
    bonus_downloads: int = 0,
    bonus_days: int = 0,
    max_uses: int = 100,
) -> GiftCode:
    row = GiftCode(
        code=code.strip().upper(),
        bonus_downloads=max(0, int(bonus_downloads)),
        bonus_days=max(0, int(bonus_days)),
        max_uses=max(1, int(max_uses)),
    )
    session.add(row)
    await session.flush()
    return row


async def list_gift_codes(session: AsyncSession) -> list[GiftCode]:
    res = await session.execute(select(GiftCode).order_by(GiftCode.created_at.desc()))
    return list(res.scalars().all())


async def redeem_gift_code(session: AsyncSession, user_telegram_id: int, raw_code: str) -> dict:
    clean_code = raw_code.strip().upper()
    if not clean_code:
        return {"ok": False, "error": "کد هدیه خالی است."}

    gift = (await session.execute(select(GiftCode).where(GiftCode.code == clean_code))).scalar_one_or_none()
    if gift is None or not gift.is_active:
        return {"ok": False, "error": "کد هدیه نامعتبر یا غیرفعال است."}
    if gift.expires_at is not None:
        exp = gift.expires_at if gift.expires_at.tzinfo else gift.expires_at.replace(tzinfo=utcnow().tzinfo)
        if exp < utcnow():
            return {"ok": False, "error": "کد هدیه منقضی شده است."}
    if gift.used_count >= gift.max_uses:
        return {"ok": False, "error": "ظرفیت استفاده از این کد هدیه تکمیل شده است."}

    already = (
        await session.execute(
            select(GiftRedemption).where(
                GiftRedemption.gift_code_id == gift.id,
                GiftRedemption.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if already is not None:
        return {"ok": False, "error": "شما قبلاً از این کد هدیه استفاده کرده‌اید."}

    claim_res = await session.execute(
        update(GiftCode)
        .where(GiftCode.id == gift.id, GiftCode.used_count < GiftCode.max_uses)
        .values(used_count=GiftCode.used_count + 1)
    )
    if claim_res.rowcount != 1:
        return {"ok": False, "error": "ظرفیت استفاده از این کد هدیه تکمیل شده است."}

    user = await UserRepository(session).get_or_create(user_telegram_id)
    if gift.bonus_downloads > 0:
        user.extra_quota_balance += gift.bonus_downloads

    if gift.bonus_days > 0:
        sub_repo = SubscriptionRepository(session)
        await sub_repo.ensure_default_plans()
        plans = await sub_repo.list_plans(active_only=True)
        pro_plan = next((p for p in plans if p.priority_queue), plans[-1] if plans else None)
        if pro_plan is not None:
            active_pair = await sub_repo.get_active_subscription(user_telegram_id)
            if active_pair is not None:
                active_sub, _ = active_pair
                active_sub.expires_at = active_sub.expires_at + timedelta(days=gift.bonus_days)
            else:
                new_sub = await sub_repo.activate_plan(user_telegram_id, pro_plan)
                new_sub.auto_renew = False
                new_sub.expires_at = utcnow() + timedelta(days=gift.bonus_days)

    session.add(GiftRedemption(gift_code_id=gift.id, user_telegram_id=user_telegram_id))
    await session.flush()
    return {
        "ok": True,
        "bonus_downloads": gift.bonus_downloads,
        "bonus_days": gift.bonus_days,
        "message": f"🎁 کد هدیه اعمال شد: +{gift.bonus_downloads} دانلود / +{gift.bonus_days} روز اشتراک",
    }

"""Viral Gift Drop giveaway links funded from wallet (or free by admins)."""

from __future__ import annotations

import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import GiftDropLink, User, utcnow
from bot.db.repositories.wallet_repo import WalletRepository


async def create_gift_drop(
    session: AsyncSession,
    creator_telegram_id: int,
    *,
    downloads_per_claim: int = 5,
    max_claims: int = 1,
    ttl_hours: int = 72,
) -> GiftDropLink:
    from bot.services.app_settings_service import get_store_settings

    dl = max(1, min(100, int(downloads_per_claim)))
    claims = max(1, min(50, int(max_claims)))
    is_admin = creator_telegram_id in get_settings().ADMIN_IDS
    store = await get_store_settings(session)
    unit_price = max(0, int(store.gift_drop_price_per_download_toman))
    cost = 0 if is_admin else (dl * claims * unit_price)

    if cost > 0:
        wallet_repo = WalletRepository(session)
        wallet = await wallet_repo.get_wallet(creator_telegram_id)
        if wallet.balance < cost:
            raise ValueError(f"موجودی کیف پول برای ساخت لینک هدیه کافی نیست ({cost:,} تومان نیاز است).")
        await wallet_repo.adjust_balance(
            creator_telegram_id,
            -cost,
            kind="gift_drop",
            reference=f"drop:{dl}x{claims}",
            note=f"ساخت لینک هدیه ({claims} نفر × {dl} دانلود)",
        )

    code = f"DROP-{secrets.token_hex(4).upper()}"
    drop = GiftDropLink(
        code=code,
        creator_telegram_id=creator_telegram_id,
        downloads_per_claim=dl,
        max_claims=claims,
        total_cost_toman=cost,
        expires_at=utcnow() + timedelta(hours=max(1, ttl_hours)),
    )
    session.add(drop)
    await session.flush()
    return drop


async def claim_gift_drop(session: AsyncSession, user: User, raw_code: str) -> dict:
    code = (raw_code or "").strip().upper()
    drop = (await session.execute(select(GiftDropLink).where(GiftDropLink.code == code))).scalar_one_or_none()
    if drop is None or not drop.is_active:
        return {"ok": False, "error": "این لینک هدیه نامعتبر یا غیرفعال است."}
    if drop.expires_at is not None:
        exp = drop.expires_at if drop.expires_at.tzinfo else drop.expires_at.replace(tzinfo=utcnow().tzinfo)
        if exp <= utcnow():
            return {"ok": False, "error": "مهلت دریافت این هدیه به پایان رسیده است."}
    if drop.claimed_count >= drop.max_claims:
        return {"ok": False, "error": "ظرفیت این لینک هدیه تکمیل شده است."}

    claimers = [int(x) for x in (drop.claimers_json or [])]
    if user.telegram_id in claimers:
        return {"ok": False, "error": "شما قبلاً از این لینک هدیه استفاده کرده‌اید."}
    if user.telegram_id == drop.creator_telegram_id and user.telegram_id not in get_settings().ADMIN_IDS:
        return {"ok": False, "error": "نمی‌توانید لینک هدیه خودتان را دریافت کنید."}

    from sqlalchemy import update

    new_claimers = claimers + [user.telegram_id]
    new_count = drop.claimed_count + 1
    still_active = new_count < drop.max_claims
    upd = await session.execute(
        update(GiftDropLink)
        .where(
            GiftDropLink.id == drop.id,
            GiftDropLink.is_active.is_(True),
            GiftDropLink.claimed_count == drop.claimed_count,
            GiftDropLink.claimed_count < GiftDropLink.max_claims,
        )
        .values(
            claimers_json=new_claimers,
            claimed_count=new_count,
            is_active=still_active,
        )
    )
    if upd.rowcount != 1:
        return {"ok": False, "error": "ظرفیت این لینک هدیه هم‌اکنون تکمیل شد."}

    await session.execute(
        update(User)
        .where(User.telegram_id == user.telegram_id)
        .values(extra_quota_balance=User.extra_quota_balance + drop.downloads_per_claim)
    )
    await session.refresh(drop)
    await session.flush()
    return {
        "ok": True,
        "code": drop.code,
        "downloads_added": drop.downloads_per_claim,
        "remaining_claims": max(0, drop.max_claims - drop.claimed_count),
    }


async def list_user_gift_drops(session: AsyncSession, creator_telegram_id: int) -> list[GiftDropLink]:
    res = await session.execute(
        select(GiftDropLink)
        .where(GiftDropLink.creator_telegram_id == creator_telegram_id)
        .order_by(GiftDropLink.created_at.desc())
        .limit(20)
    )
    return list(res.scalars().all())

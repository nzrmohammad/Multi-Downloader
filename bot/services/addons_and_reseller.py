"""Add-on download packs & Reseller API key management."""
from __future__ import annotations

import hashlib
import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import AddonPack, ResellerApiKey
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.strip().encode("utf-8")).hexdigest()


async def ensure_default_addon_packs(session: AsyncSession) -> None:
    res = await session.execute(select(AddonPack.id).limit(1))
    if res.scalar_one_or_none() is not None:
        return
    session.add_all(
        [
            AddonPack(
                slug="pack-20",
                name_fa="بسته ۲۰ دانلود اضافه",
                name_en="20 Extra Downloads",
                downloads_count=20,
                price_toman=39_000,
                sort_order=1,
            ),
            AddonPack(
                slug="pack-100",
                name_fa="بسته ۱۰۰ دانلود اضافه",
                name_en="100 Extra Downloads",
                downloads_count=100,
                price_toman=149_000,
                sort_order=2,
            ),
        ]
    )
    await session.flush()


async def list_addon_packs(session: AsyncSession) -> list[AddonPack]:
    await ensure_default_addon_packs(session)
    res = await session.execute(
        select(AddonPack).where(AddonPack.is_active.is_(True)).order_by(AddonPack.sort_order.asc())
    )
    return list(res.scalars().all())


async def buy_addon_pack(session: AsyncSession, telegram_id: int, pack_id: int) -> dict:
    pack = (await session.execute(select(AddonPack).where(AddonPack.id == pack_id))).scalar_one_or_none()
    if pack is None or not pack.is_active:
        return {"ok": False, "error": "پکیج یافت نشد یا غیرفعال است."}

    wallet_repo = WalletRepository(session)
    wallet = await wallet_repo.get_wallet(telegram_id)
    if wallet.balance < pack.price_toman:
        return {"ok": False, "error": f"موجودی کافی نیست (نیاز: {pack.price_toman:,} تومان)."}

    wallet = await wallet_repo.adjust_balance(
        telegram_id,
        -pack.price_toman,
        kind="addon",
        reference=f"addon:{pack.slug}",
        note=f"خرید {pack.name_fa}",
    )
    user = await UserRepository(session).get_or_create(telegram_id)
    user.extra_quota_balance += pack.downloads_count
    await session.flush()
    return {
        "ok": True,
        "message": f"{pack.downloads_count} دانلود اضافه به حساب شما افزوده شد!",
        "extra_quota_balance": user.extra_quota_balance,
        "new_balance": wallet.balance,
    }


async def create_reseller_key(session: AsyncSession, telegram_id: int, name: str) -> tuple[ResellerApiKey, str]:
    raw_key = f"mp_live_{secrets.token_hex(20)}"
    row = ResellerApiKey(
        user_telegram_id=telegram_id,
        name=name.strip()[:64] or "Partner Key",
        key_prefix=raw_key[:14],
        key_hash=hash_api_key(raw_key),
        is_active=True,
    )
    session.add(row)
    await session.flush()
    return row, raw_key


async def list_reseller_keys(session: AsyncSession, telegram_id: int) -> list[ResellerApiKey]:
    res = await session.execute(
        select(ResellerApiKey)
        .where(ResellerApiKey.user_telegram_id == telegram_id)
        .order_by(ResellerApiKey.created_at.desc())
    )
    return list(res.scalars().all())


async def authenticate_reseller_key(session: AsyncSession, raw_key: str) -> ResellerApiKey | None:
    if not raw_key or not raw_key.startswith("mp_live_"):
        return None
    digest = hash_api_key(raw_key)
    res = await session.execute(
        select(ResellerApiKey).where(ResellerApiKey.key_hash == digest, ResellerApiKey.is_active.is_(True))
    )
    row = res.scalar_one_or_none()
    if row is not None:
        row.requests_count += 1
        await session.flush()
    return row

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


_DEFAULT_ADDON_PACKS = (
    {
        "slug": "pack-20",
        "name_fa": "بسته 20 دانلود اضافه",
        "name_en": "20 Extra Downloads",
        "downloads_count": 20,
        "price_toman": 39_000,
        "sort_order": 1,
    },
    {
        "slug": "pack-100",
        "name_fa": "بسته 100 دانلود اضافه",
        "name_en": "100 Extra Downloads",
        "downloads_count": 100,
        "price_toman": 149_000,
        "sort_order": 2,
    },
    {
        "slug": "micro-audio-50",
        "name_fa": "میکروپک صوتی بدون انقضا (50 دانلود)",
        "name_en": "Audio Micro-Pack (50, No Expiry)",
        "downloads_count": 50,
        "price_toman": 49_000,
        "sort_order": 3,
    },
    {
        "slug": "micro-4k-15",
        "name_fa": "میکروپک کیفیت 4K بدون انقضا (15 دانلود)",
        "name_en": "4K Micro-Pack (15, No Expiry)",
        "downloads_count": 15,
        "price_toman": 59_000,
        "sort_order": 4,
    },
)


async def ensure_default_addon_packs(session: AsyncSession) -> None:
    existing_slugs = set((await session.execute(select(AddonPack.slug))).scalars().all())
    added = False
    for spec in _DEFAULT_ADDON_PACKS:
        if spec["slug"] in existing_slugs:
            continue
        session.add(AddonPack(**spec))
        added = True
    if added:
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


def _normalize_domain(raw: str) -> str:
    clean = (raw or "").strip().lower()
    if "://" in clean:
        from urllib.parse import urlsplit

        clean = urlsplit(clean).hostname or ""
    return clean.split(":")[0].strip(".")[:128]


async def update_reseller_branding(
    session: AsyncSession,
    key_id: int,
    *,
    owner_telegram_id: int | None = None,
    brand_name: str = "",
    brand_logo_url: str = "",
    brand_accent: str = "",
    custom_domain: str = "",
) -> ResellerApiKey | None:
    import re

    stmt = select(ResellerApiKey).where(ResellerApiKey.id == int(key_id))
    if owner_telegram_id is not None:
        stmt = stmt.where(ResellerApiKey.user_telegram_id == int(owner_telegram_id))
    row = (await session.execute(stmt)).scalar_one_or_none()
    if row is None:
        return None

    logo = (brand_logo_url or "").strip()[:500]
    if logo and not logo.startswith("https://"):
        raise ValueError("آدرس لوگوی برند باید با https:// شروع شود.")
    accent = (brand_accent or "").strip()
    if accent and not re.fullmatch(r"#[0-9a-fA-F]{6}", accent):
        raise ValueError("کد رنگ برند باید به فرمت HEX مانند #6366F1 باشد.")
    domain = _normalize_domain(custom_domain)
    if domain:
        conflict = (
            await session.execute(
                select(ResellerApiKey.id).where(
                    ResellerApiKey.custom_domain == domain,
                    ResellerApiKey.id != int(key_id),
                )
            )
        ).scalars().first()
        if conflict is not None:
            raise ValueError("این دامنه اختصاصی قبلاً برای کلید دیگری ثبت شده است.")

    row.brand_name = (brand_name or "").strip()[:64]
    row.brand_logo_url = logo
    row.brand_accent = accent
    row.custom_domain = domain
    await session.flush()
    return row


async def get_white_label_by_domain(session: AsyncSession, raw_domain: str) -> dict | None:
    domain = _normalize_domain(raw_domain)
    if not domain:
        return None
    row = (
        await session.execute(
            select(ResellerApiKey).where(
                ResellerApiKey.custom_domain == domain,
                ResellerApiKey.is_active.is_(True),
            )
        )
    ).scalars().first()
    if row is None:
        return None
    return {
        "brand_name": row.brand_name,
        "brand_logo_url": row.brand_logo_url,
        "brand_accent": row.brand_accent,
        "custom_domain": row.custom_domain,
    }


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

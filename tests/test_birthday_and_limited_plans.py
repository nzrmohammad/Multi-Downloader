"""Tests for Jalali birthday gifts, bound coupons, and limited-stock plan purchases."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import jdatetime
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from bot.db.base import init_db
from bot.db.models import Coupon, SubscriptionPlan
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.birthday_service import (
    claim_birthday_gift,
    days_until_jalali_birthday,
    parse_and_validate_jalali_birthdate,
)
from bot.services.purchase_service import compute_coupon_discount, purchase_subscription


def test_parse_jalali_birthdate_formats():
    ok1, fmt1, _ = parse_and_validate_jalali_birthdate("۱۳۷۸-۰۴-۱۵")
    assert ok1 is True
    assert fmt1 == "1378/04/15"

    ok2, fmt2, _ = parse_and_validate_jalali_birthdate("04/15")
    assert ok2 is True
    assert fmt2 == "1380/04/15"

    bad, _, _ = parse_and_validate_jalali_birthdate("1378/13/40")
    assert bad is False


@pytest.mark.asyncio
async def test_birthday_gift_claim_and_bound_coupon():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    await init_db(engine)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    today_j = jdatetime.date.fromgregorian(date=datetime.now(ZoneInfo("Asia/Tehran")).date())
    today_bday = f"1375/{today_j.month:02d}/{today_j.day:02d}"
    assert days_until_jalali_birthday(today_bday, "Asia/Tehran") == 0

    async with sf() as session:
        u1 = await UserRepository(session).get_or_create(1001, "bdayuser", "Birthday User")
        u1.birth_date_jalali = today_bday
        await session.flush()

        res = await claim_birthday_gift(session, u1)
        assert res["ok"] is True
        assert u1.extra_quota_balance == 10
        assert res["coupon_code"]
        wallet = await WalletRepository(session).get_wallet(1001)
        assert wallet.balance == 15_000

        # Cannot double-claim in the same year
        res2 = await claim_birthday_gift(session, u1)
        assert res2["ok"] is False
        assert res2["already_claimed"] is True

        # Personal birthday coupon cannot be used by a different user
        from sqlalchemy import select

        coupon = (await session.execute(select(Coupon).where(Coupon.code == res["coupon_code"]))).scalar_one()
        disc_other, err_other = compute_coupon_discount(100_000, coupon, telegram_id=2002)
        assert disc_other == 0
        assert err_other is not None

        disc_owner, err_owner = compute_coupon_discount(100_000, coupon, telegram_id=1001)
        assert err_owner is None
        assert disc_owner == 25_000

    await engine.dispose()


@pytest.mark.asyncio
async def test_limited_stock_plan_enforces_max_purchases():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    await init_db(engine)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    async with sf() as session:
        plan = SubscriptionPlan(
            slug="flash-drop",
            name_fa="بسته ویژه محدود",
            name_en="Flash Drop",
            price_toman=10_000,
            duration_days=30,
            daily_quota=100,
            max_purchases=2,
            badge_text="نسخه محدود",
        )
        session.add(plan)
        await session.flush()

        for uid in (5001, 5002, 5003):
            await UserRepository(session).get_or_create(uid)
            await WalletRepository(session).adjust_balance(uid, 50_000, kind="admin_adjust")

        r1 = await purchase_subscription(session, 5001, plan.id)
        r2 = await purchase_subscription(session, 5002, plan.id)
        r3 = await purchase_subscription(session, 5003, plan.id)
        assert r1.ok is True
        assert r2.ok is True
        assert r3.ok is False
        assert "اتمام" in r3.message

    await engine.dispose()

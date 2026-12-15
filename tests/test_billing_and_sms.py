"""Tests for Card-to-Card SMS parser, BIN lookup, subscriptions, coupons, and quotas."""
from __future__ import annotations

import pytest

from bot.db.models import Coupon
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.bank_bins import lookup_bank_name
from bot.services.bank_sms_parser import parse_deposit_sms
from bot.services.purchase_service import purchase_subscription
from bot.services.quota_service import resolve_entitlements


def test_bank_bin_lookup():
    assert lookup_bank_name("6037-9917-1234-5678", "fa") == "بانک ملی ایران"
    assert lookup_bank_name("6104337700001111", "en") == "Mellat"
    assert lookup_bank_name("1234", "fa") is None


def test_bank_sms_parser_rial_and_toman():
    sms_rial = "واریز مبلغ ۱,۹۹۰,۰۰۰ ریال به حساب شما با موفقیت انجام شد."
    parsed = parse_deposit_sms(sms_rial)
    assert parsed is not None
    assert parsed.amount_toman == 199_000
    assert parsed.is_rial_converted is True

    sms_toman = "افزایش موجودی: +100,000 تومان"
    parsed2 = parse_deposit_sms(sms_toman)
    assert parsed2 is not None
    assert parsed2.amount_toman == 100_000

    withdraw = "برداشت مبلغ 500,000 ریال از حساب"
    assert parse_deposit_sms(withdraw) is None


@pytest.mark.asyncio
async def test_topup_coupon_purchase_referral_and_quota(db_session_factory):
    async with db_session_factory() as session:
        user_repo = UserRepository(session)
        sub_repo = SubscriptionRepository(session)
        wallet_repo = WalletRepository(session)

        await sub_repo.ensure_default_plans()
        inviter = await user_repo.get_or_create(1001, "inviter")
        buyer = await user_repo.get_or_create(1002, "buyer")
        await user_repo.set_referrer(buyer, inviter.telegram_id)

        # Free quota before purchase
        free_ent = await resolve_entitlements(session, buyer.telegram_id)
        assert free_ent.is_paid is False
        assert free_ent.is_quality_allowed("720p") is True
        assert free_ent.is_quality_allowed("4k") is False

        # Create and approve top-up
        topup = await wallet_repo.create_topup(buyer.telegram_id, 200_000, tracking_code="12345")
        await wallet_repo.resolve_topup(topup, approved=True, admin_id=999)

        # Create 20% coupon
        session.add(Coupon(code="OFF20", discount_percent=20, max_uses=10))
        await session.flush()

        plans = await sub_repo.list_plans()
        pro_plan = next(p for p in plans if p.slug == "pro-monthly")  # 199,000 Toman
        res = await purchase_subscription(session, buyer.telegram_id, pro_plan.id, coupon_code="off20")
        assert res.ok is True
        assert res.final_amount == 159_200  # 199,000 - 20%
        assert res.new_balance == 200_000 - 159_200

        # Check 10% referral commission
        inviter_wallet = await wallet_repo.get_wallet(inviter.telegram_id)
        assert inviter_wallet.balance == 15_920

        # Paid entitlements unlocked
        paid_ent = await resolve_entitlements(session, buyer.telegram_id)
        assert paid_ent.is_paid is True
        assert paid_ent.allow_private_ig is True
        assert paid_ent.is_quality_allowed("4k") is True


@pytest.mark.asyncio
async def test_financial_idempotency_topup_stars_and_crypto_tx_reuse(db_session_factory, monkeypatch):
    from datetime import timedelta
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from bot.config import get_settings
    from bot.db.models import CryptoInvoice, utcnow
    from bot.db.repositories.user_repo import UserRepository
    from bot.db.repositories.wallet_repo import WalletRepository
    from bot.handlers.payment_stars import stars_successful_payment
    from bot.services.crypto_gateway import poll_crypto_invoices_once

    monkeypatch.setenv("CRYPTO_ENABLED", "true")
    monkeypatch.setenv("STARS_ENABLED", "true")
    monkeypatch.setenv("STARS_RATE_TOMAN", "1000")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        user = await UserRepository(session).get_or_create(8181, "finuser", "Fin User")
        wr = WalletRepository(session)

        # 1) Atomic overdraft protection
        with pytest.raises(ValueError, match="Insufficient wallet balance"):
            await wr.adjust_balance(user.telegram_id, -5000, kind="purchase")

        # 2) Topup atomic resolve prevents double-credit
        top = await wr.create_topup(user.telegram_id, 25_000)
        await wr.resolve_topup(top, approved=True, admin_id=1)
        assert (await wr.get_wallet(user.telegram_id)).balance == 25_000
        with pytest.raises(ValueError, match="already resolved"):
            await wr.resolve_topup(top, approved=True, admin_id=1)
        assert (await wr.get_wallet(user.telegram_id)).balance == 25_000

        # 3) Telegram Stars replay with same charge_id only credits once
        msg = SimpleNamespace(
            from_user=SimpleNamespace(id=user.telegram_id),
            successful_payment=SimpleNamespace(
                currency="XTR",
                total_amount=10,
                telegram_payment_charge_id="STAR_CHG_999",
                invoice_payload=f"stars_topup:{user.telegram_id}:10",
            ),
            answer=AsyncMock(),
        )
        bot = AsyncMock()
        await stars_successful_payment(msg, bot, session)
        await stars_successful_payment(msg, bot, session)
        assert (await wr.get_wallet(user.telegram_id)).balance == 35_000

        # 4) Crypto tx_hash cannot pay two invoices
        inv1 = CryptoInvoice(
            code="CR_DUP_1",
            user_telegram_id=user.telegram_id,
            coin="TON",
            amount_toman=20_000,
            expected_coin_amount="1.000",
            wallet_address="UQ_TEST",
            memo="CR_DUP_1",
            status="pending",
            expires_at=utcnow() + timedelta(minutes=30),
        )
        inv2 = CryptoInvoice(
            code="CR_DUP_2",
            user_telegram_id=user.telegram_id,
            coin="TON",
            amount_toman=20_000,
            expected_coin_amount="1.000",
            wallet_address="UQ_TEST",
            memo="CR_DUP_1",
            status="pending",
            expires_at=utcnow() + timedelta(minutes=30),
        )
        session.add_all([inv1, inv2])
        await session.flush()

        from decimal import Decimal

        monkeypatch.setattr(
            "bot.services.crypto_gateway._fetch_ton_incoming",
            AsyncMock(return_value=[{"hash": "TX_ONCE_ONLY", "amount": Decimal("1.0"), "memo": "CR_DUP_1"}]),
        )
        paid = await poll_crypto_invoices_once(session, bot=None)
        assert paid == 1
        assert (await wr.get_wallet(user.telegram_id)).balance == 55_000


@pytest.mark.asyncio
async def test_extra_quota_atomic_consume_and_failure_refund(db_session_factory, monkeypatch, tmp_path):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from bot.config import get_settings
    from bot.db.repositories.download_repo import DownloadRepository
    from bot.db.repositories.user_repo import UserRepository
    from bot.handlers.downloader import enqueue_download
    from bot.services.download_orchestrator import execute_download_job
    from bot.services.gift_drop_service import create_gift_drop
    from bot.services.quota_service import EffectiveEntitlements

    monkeypatch.setenv("DOWNLOAD_TEMP_DIR", str(tmp_path))
    monkeypatch.setenv("GIFT_DROP_PRICE_PER_DOWNLOAD_TOMAN", "250")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        user = await UserRepository(session).get_or_create(9090, "quser", "Quota User")
        user.extra_quota_balance = 2
        from bot.db.repositories.wallet_repo import WalletRepository

        await WalletRepository(session).adjust_balance(9090, 5000, kind="topup")
        drop = await create_gift_drop(session, 9090, downloads_per_claim=2, max_claims=1)
        assert drop.total_cost_toman == 500  # 2 * 1 * 250 configured price

        ent = EffectiveEntitlements(
            plan_name="Free",
            is_paid=False,
            daily_quota=3,
            used_today=3,
            extra_quota_balance=2,
            max_file_mb=50,
            max_quality="720p",
            allow_playlist=False,
            allow_format_convert=True,
            allow_private_ig=False,
            allow_ai_tools=False,
            priority_queue=False,
            remove_watermark_footer=False,
        )
        bot = AsyncMock()
        monkeypatch.setattr("bot.handlers.downloader.execute_download_job", AsyncMock())
        uid = await enqueue_download(
            bot=bot,
            session=session,
            user_id=9090,
            platform="youtube",
            url="https://youtu.be/fail",
            quality="best",
            target_format="original",
            quota_ent=ent,
        )
        await session.commit()

        job = await DownloadRepository(session).get_by_uid(uid)
        assert job is not None
        assert job.options_json.get("consumed_extra_quota") is True
        u_after = await UserRepository(session).get_by_telegram_id(9090)
        assert u_after.extra_quota_balance == 1

    # Simulate provider failure -> extra quota must refund cleanly
    class BrokenProv:
        platform_id = "youtube"
        requires_age_verification = False

        async def download(self, req, ctx, progress):
            raise RuntimeError("Network timeout")

    monkeypatch.setattr("bot.services.download_orchestrator.get_registry", lambda: SimpleNamespace(get=lambda pid: BrokenProv()))
    await execute_download_job(job_uid=uid, session_factory=db_session_factory, bot=AsyncMock())

    async with db_session_factory() as check_sess:
        u_refunded = await UserRepository(check_sess).get_by_telegram_id(9090)
        assert u_refunded.extra_quota_balance == 2

        # Repeated refund check is idempotent (consumed_extra_quota was cleared)
        from bot.services.quota_service import refund_job_extra_quota_if_needed

        j_done = await DownloadRepository(check_sess).get_by_uid(uid)
        assert await refund_job_extra_quota_if_needed(check_sess, j_done) is False
        u_after2 = await UserRepository(check_sess).get_by_telegram_id(9090)
        assert u_after2.extra_quota_balance == 2

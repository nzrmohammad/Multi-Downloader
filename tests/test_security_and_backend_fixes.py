"""Regression tests for critical backend security, billing, DB, and downloader fixes."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from urllib.parse import urlencode

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.models import Coupon, GiftCode, SubscriptionPlan, TopupRequest, UserSubscription
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.providers.direct_file import is_safe_public_url
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import write_netscape_cookies
from bot.services.app_settings_service import update_store_settings
from bot.services.bank_sms_parser import parse_deposit_sms
from bot.services.birthday_service import claim_birthday_gift, set_birthday_reward_config
from bot.services.engagement_service import create_shared_payment_link, settle_shared_payment_link
from bot.services.provider_health import check_pool_expiry_alerts
from bot.services.quota_service import resolve_entitlements
from bot.services.referral_service import redeem_gift_code
from bot.web.server import create_web_app


def _init_data(bot_token: str, user_obj: dict, auth_date: int | None = None) -> str:
    pairs = {
        "auth_date": str(int(time.time()) if auth_date is None else auth_date),
        "user": json.dumps(user_obj, separators=(",", ":")),
    }
    check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    pairs["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(pairs)


def test_url_matching_blocks_spoofing_and_allows_pinterest_www():
    reg = get_registry()
    assert reg.match_url("https://evil.com/t.co/abc") is None
    assert reg.match_url("https://evil.com/?next=https://instagram.com/p/ABC/") is None
    assert reg.match_url("https://notyoutube.com/watch?v=dQw4w9WgXcQ") is None
    assert reg.match_url("https://example.com/file.mp4?ref=https://www.youtube.com/watch?v=123").platform_id == "direct_file"
    assert reg.match_url("https://www.pinterest.com/pin/1234567890123/").platform_id == "pinterest"


def test_ssrf_blocks_cgnat_and_fails_closed():
    assert is_safe_public_url("http://100.64.0.1/secret") is False
    assert is_safe_public_url("http://nonexistent.invalid.localtest/file.mp4") is False


def test_bank_sms_parser_rejects_plus98_withdrawal_and_prefers_labeled_amount():
    assert parse_deposit_sms("برداشت 200,000 ریال از حساب - پشتیبانی +982112345678") is None
    parsed = parse_deposit_sms("کارت 6037********1234 مبلغ واریز: 500,000 ریال")
    assert parsed is not None
    assert parsed.amount_toman == 50_000


def test_cookie_json_handles_null_expiration_date(tmp_path):
    raw = json.dumps([
        {"domain": ".instagram.com", "name": "sessionid", "value": "abc", "expirationDate": None},
        {"domain": ".instagram.com", "name": "bad"},
    ])
    out = write_netscape_cookies(raw, tmp_path / "c.txt", platform="instagram")
    text = out.read_text(encoding="utf-8")
    assert "sessionid\tabc" in text
    assert "\tbad\t" not in text


@pytest.mark.asyncio
async def test_security_presets_allowlist_ban_guard_and_sms_replay(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:SEC_FIX_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await update_store_settings(session, {"card_auto_enabled": True, "sms_webhook_secret": "sec-123"})
        urepo = UserRepository(session)
        u1 = await urepo.get_or_create(101, "u1", "User 1")
        u_ban = await urepo.get_or_create(202, "banned", "Banned")
        u_ban.is_banned = True
        session.add(TopupRequest(user_telegram_id=101, amount=50_000, method="card_auto", status="pending"))
        session.add(TopupRequest(user_telegram_id=101, amount=50_000, method="card_auto", status="pending"))
        await session.commit()
        assert u1.telegram_id == 101

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    h_u1 = {"X-Telegram-Init-Data": _init_data("123456:SEC_FIX_TOKEN", {"id": 101, "first_name": "U1"})}
    h_ban = {"X-Telegram-Init-Data": _init_data("123456:SEC_FIX_TOKEN", {"id": 202, "first_name": "B"})}
    h_future = {"X-Telegram-Init-Data": _init_data("123456:SEC_FIX_TOKEN", {"id": 101}, auth_date=int(time.time()) + 3600)}

    async with TestClient(TestServer(app)) as client:
        # Banned user blocked on web API
        assert (await client.get("/api/user/me", headers=h_ban)).status == 403
        # Future auth_date rejected
        assert (await client.get("/api/user/me", headers=h_future)).status == 401
        # Arbitrary path rejected from presets mass assignment
        r_set = await client.post(
            "/api/user/settings",
            headers=h_u1,
            json={"presets": {"overlay_logo_path": "/etc/passwd", "streak_days": 999, "auto_best": True}},
        )
        assert r_set.status == 200
        me = await (await client.get("/api/user/me", headers=h_u1)).json()
        assert "overlay_logo_path" not in (me["user"]["presets"] or {})
        assert me["user"]["presets"].get("streak_days") != 999
        assert me["user"]["presets"]["auto_best"] is True
        # Private user upload dir blocked publicly
        assert (await client.get("/media/uploads/101/logo.png")).status == 403
        # Free user blocked from AI summarize
        assert (await client.post("/api/user/ai/summarize", headers=h_u1, json={"title": "Test"})).status == 403
        # CORS prefix bypass blocked
        r_cors = await client.get("/health", headers={"Origin": "http://localhost.evil.com"})
        assert "Access-Control-Allow-Origin" not in r_cors.headers
        # Query-string SMS secret rejected
        r_q = await client.post("/api/webhooks/bank-sms?secret=sec-123", json={"text": "واریز 50000 تومان"})
        assert r_q.status == 401
        # Duplicate SMS replay blocked
        async with db_session_factory() as session:
            # leave only 1 pending topup of 75000
            session.add(TopupRequest(user_telegram_id=101, amount=75_000, method="card_auto", status="pending"))
            session.add(TopupRequest(user_telegram_id=101, amount=75_000, method="card_auto", status="pending"))
            await session.commit()
        r_sms1 = await client.post(
            "/api/webhooks/bank-sms",
            headers={"X-SMS-Secret": "sec-123"},
            json={"text": "واریز مبلغ 75,000 تومان"},
        )
        assert r_sms1.status == 200
        r_sms2 = await client.post(
            "/api/webhooks/bank-sms",
            headers={"X-SMS-Secret": "sec-123"},
            json={"text": "واریز مبلغ 75,000 تومان"},
        )
        assert (await r_sms2.json())["reason"] == "duplicate_sms"


@pytest.mark.asyncio
async def test_birthday_downloads_only_idempotent_paylink_coupon_and_naive_gift(db_session_factory):
    from bot.services.birthday_service import _jalali_today

    async with db_session_factory() as session:
        urepo = UserRepository(session)
        wrepo = WalletRepository(session)
        today_j = _jalali_today("Asia/Tehran")
        u = await urepo.get_or_create(301, "bday", "Bday User")
        u.birth_date_jalali = f"1375-{today_j.month:02d}-{today_j.day:02d}"
        payer = await urepo.get_or_create(302, "payer", "Payer")
        await wrepo.adjust_balance(payer.telegram_id, 500_000, kind="topup")
        await set_birthday_reward_config(
            session, enabled=True, bonus_downloads=5, discount_percent=0, wallet_bonus_toman=0, require_paid_order=False
        )
        first = await claim_birthday_gift(session, u)
        second = await claim_birthday_gift(session, u)
        assert first["ok"] is True
        assert second["ok"] is False
        assert second.get("already_claimed") is True

        # SharedPaymentLink enforces single-use coupon consumption
        plan = SubscriptionPlan(slug="spl_test", name_fa="تست", name_en="Test", duration_days=30, price_toman=100_000)
        session.add(plan)
        cp = Coupon(code="ONEUSE10", discount_percent=10, max_uses=1, used_count=0, is_active=True)
        session.add(cp)
        await session.flush()
        l1 = await create_shared_payment_link(session, u.telegram_id, plan.id, coupon_code="ONEUSE10")
        l2 = await create_shared_payment_link(session, u.telegram_id, plan.id, coupon_code="ONEUSE10")
        assert l1["ok"] and l2["ok"]
        s1 = await settle_shared_payment_link(session, l1["code"], payer.telegram_id)
        s2 = await settle_shared_payment_link(session, l2["code"], payer.telegram_id)
        assert s1["ok"] is True
        assert s2["ok"] is False

        # Naive expires_at on GiftCode does not raise TypeError
        gc = GiftCode(code="NAIVEGIFT", bonus_downloads=2, max_uses=5, expires_at=datetime.now(timezone.utc) + timedelta(days=1))
        session.add(gc)
        await session.flush()
        res_gc = await redeem_gift_code(session, u.telegram_id, "NAIVEGIFT")
        assert res_gc["ok"] is True

        # Healthy IG session does not trigger false-positive expiry alert
        from bot.db.models import IGSession

        session.add(IGSession(label="ig_ok", username="ig_ok_user", encrypted_cookies="dummy", status="healthy", failure_count=0))
        await session.flush()
        alerts = await check_pool_expiry_alerts(session, bot=None)
        assert alerts["ig_warnings"] == []

        # crypto_enabled explicit false stays false even when ton_enabled is true
        updated, _ = await update_store_settings(session, {"ton_enabled": True, "crypto_enabled": False})
        assert updated.crypto_enabled is False

        # Unlimited free quota stays unlimited even when bonus_daily_downloads > 0
        await update_store_settings(session, {"free_daily_quota": 0})
        u_free = await urepo.get_or_create(303, "free", "Free")
        u_free.bonus_daily_downloads = 5
        ent = await resolve_entitlements(session, u_free.telegram_id)
        assert ent.daily_quota == 0

        # Active paid sub doesn't break reports_service isoformat
        sub = UserSubscription(
            user_telegram_id=u.telegram_id,
            plan_id=plan.id,
            status="active",
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        session.add(sub)
        await session.flush()
        from bot.services.reports_service import compute_user_reports_hub

        rep = await compute_user_reports_hub(session, u.telegram_id)
        assert isinstance(rep, dict) and rep["analytics"]["forecast"]["expires_at"] is not None


@pytest.mark.asyncio
async def test_chunked_file_range_and_persistent_delayed_bridge(db_session_factory, tmp_path):
    from types import SimpleNamespace

    from aiohttp import web
    from sqlalchemy import select

    from bot.db.models import ScheduledPost
    from bot.services.channel_bridge_service import create_bridge, process_incoming_channel_post
    from bot.services.channel_publisher_service import process_due_scheduled_posts_once
    from bot.web.routes_user import serve_file_with_range

    # 1) Chunked HTTP 206 Range streaming
    sample = tmp_path / "media.mp4"
    sample.write_bytes(b"0123456789ABCDEF")

    async def _range_handler(request: web.Request) -> web.StreamResponse:
        return await serve_file_with_range(request, sample, "video/mp4", chunk_size=4)

    app = web.Application()
    app.router.add_get("/r", _range_handler)
    async with TestClient(TestServer(app)) as client:
        r_full = await client.get("/r")
        assert r_full.status == 200
        assert await r_full.read() == b"0123456789ABCDEF"
        r_part = await client.get("/r", headers={"Range": "bytes=2-7"})
        assert r_part.status == 206
        assert r_part.headers["Content-Range"] == "bytes 2-7/16"
        assert await r_part.read() == b"234567"
        r_suf = await client.get("/r", headers={"Range": "bytes=-4"})
        assert r_suf.status == 206
        assert await r_suf.read() == b"CDEF"
        r_bad = await client.get("/r", headers={"Range": "bytes=99-100"})
        assert r_bad.status == 416

    # 2) Persistent delayed channel bridge post stored in ScheduledPost (case-insensitive match)
    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(username="testbot")
    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(401, "bridge_owner", "Owner")
        await create_bridge(
            session,
            401,
            source_chat_id="@MySourceChannel",
            target_chat_id="@my_dst",
            delay_minutes=15,
        )
        msg = SimpleNamespace(
            chat=SimpleNamespace(id=-100111222333, username="mysourcechannel"),
            message_id=42,
            caption="Hello world",
            text=None,
            photo=[object()],
            video=None,
            document=None,
            audio=None,
        )
        cnt = await process_incoming_channel_post(msg, fake_bot, session)
        assert cnt == 1
        fake_bot.copy_message.assert_not_awaited()
        sp = (await session.execute(select(ScheduledPost))).scalar_one()
        assert sp.job_uid == "brg:-100111222333:42"
        assert sp.status == "pending"
        sp.publish_at = datetime.now(timezone.utc) - timedelta(seconds=5)
        await session.flush()

        pub_cnt = await process_due_scheduled_posts_once(session, fake_bot)
        assert pub_cnt == 1
        assert sp.status == "published"
        fake_bot.copy_message.assert_awaited_once()


def test_security_v2_salted_encryption_and_legacy_compat():
    from cryptography.fernet import Fernet

    from bot.common.security import _derive_fernet_key, decrypt_secret, encrypt_secret

    key = "super-secret-test-key"
    ct1 = encrypt_secret("my-cookie", key)
    ct2 = encrypt_secret("my-cookie", key)
    assert ct1.startswith("v2:") and ct2.startswith("v2:")
    assert ct1 != ct2  # unique random salt per encryption
    assert decrypt_secret(ct1, key) == "my-cookie"

    # Legacy unsalted ciphertext still decrypts cleanly
    legacy = Fernet(_derive_fernet_key(key)).encrypt(b"old-cookie").decode("utf-8")
    assert decrypt_secret(legacy, key) == "old-cookie"


@pytest.mark.asyncio
async def test_autorenew_dataclass_coupon_refund_and_metrics_fail_closed(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:AR_TEST_TOK")
    get_settings.cache_clear()

    from bot.services.purchase_service import purchase_subscription
    from bot.services.retention_service import run_wallet_auto_renew_once

    async with db_session_factory() as session:
        urepo = UserRepository(session)
        wrepo = WalletRepository(session)
        u = await urepo.get_or_create(601, "autorenew_u", "AR User")
        u.presets_json = {"auto_renew_wallet": True}
        plan = SubscriptionPlan(
            slug="ar_plan",
            name_fa="تمدید",
            name_en="Renew",
            duration_days=30,
            price_toman=50_000,
            max_purchases=10,
            purchases_count=0,
        )
        session.add(plan)
        cp = Coupon(code="REFUNDME", discount_percent=50, max_uses=1, used_count=0, is_active=True)
        session.add(cp)
        await session.flush()

        # Insufficient balance must not leak coupon or limited plan stock
        failed = await purchase_subscription(session, u.telegram_id, plan.id, coupon_code="REFUNDME")
        assert failed.ok is False
        await session.refresh(cp)
        await session.refresh(plan)
        assert cp.used_count == 0
        assert plan.purchases_count == 0

        # Expiring sub auto-renew uses PurchaseResult.ok (no AttributeError)
        await wrepo.adjust_balance(u.telegram_id, 100_000, kind="topup")
        session.add(
            UserSubscription(
                user_telegram_id=u.telegram_id,
                plan_id=plan.id,
                status="active",
                expires_at=datetime.now(timezone.utc) + timedelta(hours=6),
            )
        )
        await session.flush()
        renewed_cnt = await run_wallet_auto_renew_once(session, bot=None)
        assert renewed_cnt == 1
        await session.commit()

    # /metrics returns 403 when metrics_token is empty
    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    h = {"X-Telegram-Init-Data": _init_data("123456:AR_TEST_TOK", {"id": 601, "first_name": "AR"})}
    async with TestClient(TestServer(app)) as client:
        assert (await client.get("/metrics")).status == 403
        # Coupon preview rejects missing plan_id instead of fake 100,000 price
        r_prev = await client.post("/api/user/coupons/preview", headers=h, json={"coupon_code": "REFUNDME"})
        assert r_prev.status == 400




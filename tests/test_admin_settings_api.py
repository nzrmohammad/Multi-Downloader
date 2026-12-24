"""Tests for runtime Admin StoreSettings API, RBAC, logo upload, topic test, SMS webhook headers, and /metrics."""
from __future__ import annotations

from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp import FormData
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

from bot.config import get_settings
from bot.db.repositories.wallet_repo import WalletRepository
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def _png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (16, 16), color=(10, 120, 220)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.asyncio
async def test_admin_settings_crud_validation_and_runtime_propagation(db_session_factory, monkeypatch, tmp_path):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    monkeypatch.setenv("ADMIN_CHAT_ID", "-1001234567890")
    get_settings.cache_clear()



    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    app["uploads_dir"] = tmp_path / "uploads"

    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}
    user_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 777, "first_name": "User"})}

    async with TestClient(TestServer(app)) as client:
        # Non-admin denied
        r_forbid = await client.get("/api/admin/settings", headers=user_headers)
        assert r_forbid.status == 403

        # Fetch defaults
        r_get = await client.get("/api/admin/settings", headers=admin_headers)
        assert r_get.status == 200
        init_cfg = (await r_get.json())["settings"]
        assert init_cfg["history_page_size"] == 15

        # Validation: min > max topup rejected
        r_bad_minmax = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={"topup_min_amount": 500_000, "topup_max_amount": 100_000},
        )
        assert r_bad_minmax.status == 400

        # Validation: invalid timezone rejected
        r_bad_tz = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={"timezone": "Invalid/Nowhere"},
        )
        assert r_bad_tz.status == 400

        # Validation: invalid TON address rejected
        r_bad_ton = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={"ton_wallet_address": "not-a-ton-wallet"},
        )
        assert r_bad_ton.status == 400

        # Valid update including runtime SMS, Card, Crypto, Topic, RBAC & Metrics token
        r_save = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={
                "app_name": "MediaPulse Pro",
                "timezone": "Asia/Tehran",
                "history_page_size": 25,
                "card_number": "6219861819547695",
                "card_holder": "Test Holder",
                "card_blubank_color": "blue",
                "card_require_phone_verification": False,
                "card_auto_enabled": True,
                "sms_forwarder_app": "forapp",
                "sms_webhook_secret": "forapp-secret-xyz",
                "crypto_enabled": True,
                "ton_enabled": True,
                "ton_wallet_address": "UQDRW8BgQwwhTvo_Vi9m3j0Bmv2FAn_test1234567890123",
                "ton_rate_toman": 240_000,
                "stars_enabled": True,
                "stars_rate_toman": 2_000,
                "topic_topups": 2,
                "metrics_token": "prom-secret-99",
                "admin_roles": {"777": "superadmin"},
                "platform_maintenance_enabled": True,
                "platform_maintenance_targets": ["instagram"],
                "platform_maintenance_message": "IG slow",
            },
        )
        assert r_save.status == 200
        saved = (await r_save.json())["settings"]
        assert saved["app_name"] == "MediaPulse Pro"
        assert saved["card_bank_name"] == "بلوبانک (سامان)"

        # User /me reflects runtime overrides + delegated superadmin role for 777
        r_me = await client.get("/api/user/me", headers=user_headers)
        assert r_me.status == 200
        me_json = await r_me.json()
        assert me_json["app_name"] == "MediaPulse Pro"
        assert me_json["is_admin"] is True
        assert me_json["admin_role"] == "superadmin"
        assert me_json["wallet"]["card_number"] == "6219861819547695"
        assert me_json["wallet"]["card_require_phone_verification"] is False
        assert me_json["wallet"]["stars_rate_toman"] == 2_000
        assert any(c["coin"] == "TON" for c in me_json["wallet"]["crypto_coins"])
        assert me_json["system_status"]["platform_maintenance_enabled"] is True

        # Delegated sub-admin can also access /api/admin/settings
        r_sub = await client.get("/api/admin/settings", headers=user_headers)
        assert r_sub.status == 200

        # Topic test sends HTML message to ADMIN_CHAT_ID + message_thread_id=2
        r_topic = await client.post(
            "/api/admin/settings/test-topic",
            headers=admin_headers,
            json={"kind": "topups"},
        )
        assert r_topic.status == 200
        assert fake_bot.send_message.called
        assert fake_bot.send_message.call_args.kwargs["message_thread_id"] == 2

        # ForApp X-API-Key header works on bank-sms webhook using runtime DB secret
        async with db_session_factory() as session:
            topup = await WalletRepository(session).create_topup(777, 120_000)
            await session.commit()
            topup_id = topup.id

        r_sms = await client.post(
            "/api/webhooks/bank-sms",
            headers={"X-API-Key": "forapp-secret-xyz"},
            json={"message": "واریز مبلغ 1,200,000 ریال"},
        )
        assert r_sms.status == 200
        sms_json = await r_sms.json()
        assert sms_json["matched"] is True
        assert sms_json["topup_id"] == topup_id

        # Prometheus /metrics respects Bearer token
        r_m_unauth = await client.get("/metrics")
        assert r_m_unauth.status == 401
        r_m_ok = await client.get("/metrics", headers={"Authorization": "Bearer prom-secret-99"})
        assert r_m_ok.status == 200
        assert "mediapulse_users_total" in await r_m_ok.text()

        # Upload and delete store logo
        fd = FormData()
        fd.add_field("file", _png_bytes(), filename="logo.png", content_type="image/png")
        r_logo = await client.post("/api/admin/settings/upload-logo", headers=admin_headers, data=fd)
        assert r_logo.status == 200
        logo_url = (await r_logo.json())["logo_url"]
        assert logo_url.startswith("/media/uploads/store_logo.png")

        r_del_logo = await client.post("/api/admin/settings/delete-logo", headers=admin_headers)
        assert r_del_logo.status == 200

    get_settings.cache_clear()





@pytest.mark.asyncio
async def test_phase2_sales_promotions_referral_loyalty_and_tutorials(db_session_factory, monkeypatch, tmp_path):
    from datetime import timedelta

    from bot.db.models import SubscriptionPlan, utcnow
    from bot.db.repositories.user_repo import UserRepository
    from bot.services.app_settings_service import update_store_settings
    from bot.services.loyalty_service import get_user_loyalty_status
    from bot.services.purchase_service import purchase_subscription
    from bot.services.referral_service import apply_referral_signup

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    app["uploads_dir"] = tmp_path / "uploads"

    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}
    buyer_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 888, "first_name": "Buyer"})}

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(880, full_name="Inviter")
        buyer_user = await UserRepository(session).get_or_create(888, full_name="Buyer")
        await apply_referral_signup(session, buyer_user, 880)
        plan = SubscriptionPlan(
            slug="vip_test_flash",
            name_fa="وی‌آی‌پی تست",
            name_en="VIP Test",
            duration_days=30,
            price_toman=100_000,
            daily_quota=50,
            max_file_mb=2000,
            max_quality="4k",
            is_active=True,
        )
        session.add(plan)
        await session.commit()
        plan_id = plan.id

    async with TestClient(TestServer(app)) as client:
        # 1) Upload and delete tutorial image (converted to WebP)
        fd = FormData()
        fd.add_field("file", _png_bytes(), filename="guide.png", content_type="image/png")
        r_up = await client.post("/api/admin/settings/upload-media", headers=admin_headers, data=fd)
        assert r_up.status == 200
        media_url = (await r_up.json())["url"]
        assert media_url.startswith("/media/uploads/tut_") and media_url.endswith(".webp")

        # 2) Configure Flash Sale, Wallet Happy Hour Bonus, Partner Referral Tiers, Loyalty, Birthday, Tutorials, Proxies
        future_iso = (utcnow() + timedelta(hours=3)).isoformat()
        r_cfg = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={
                "flash_sale_enabled": True,
                "flash_sale_discount_pct": 20,
                "flash_sale_min_price_toman": 50_000,
                "flash_sale_title": "حراج تست",
                "flash_sale_ends_at": future_iso,
                "wallet_bonus_enabled": True,
                "wallet_bonus_percent": 15,
                "wallet_bonus_min_amount": 50_000,
                "wallet_bonus_ends_at": future_iso,
                "referral_enabled": True,
                "referral_commission_percent": 10,
                "referral_renew_commission_enabled": False,
                "referral_partner_tiers_enabled": True,
                "referral_partner_only_paying": False,
                "referral_partner_tiers": [
                    {"min_invites": 1, "percent": 25},
                ],
                "loyalty_enabled": False,
                "birthday": {
                    "enabled": True,
                    "bonus_downloads": 7,
                    "discount_percent": 30,
                    "wallet_bonus_toman": 10_000,
                    "require_paid_order": False,
                    "custom_message": "تولدت مبارک {first_name}! {bonus_downloads} دانلود هدیه",
                },
                "tutorial_channel_url": "https://t.me/mediapulse_guides",
                "visual_tutorials": [
                    {
                        "id": "t_1",
                        "title": "آموزش اول",
                        "tag": "YouTube",
                        "description": "گام اول",
                        "image_url": media_url,
                        "active": True,
                    }
                ],
                "telegram_proxies": [
                    {"id": "px1", "title": "آلمان ۱", "url": "https://t.me/proxy?server=1.2.3.4&port=443&secret=ee12", "active": True},
                    {"id": "px2", "title": "بد", "url": "http://invalid-proxy.example", "active": True},
                ],
            },
        )
        assert r_cfg.status == 200
        cfg_json = (await r_cfg.json())["settings"]
        assert cfg_json["birthday"]["custom_message"].startswith("تولدت مبارک")
        # Invalid proxy URL was dropped by sanitizer
        assert len(cfg_json["telegram_proxies"]) == 1

        # 3) Check /api/user/me exposes active flash_sale, wallet_bonus, tutorials, and valid proxy
        r_me = await client.get("/api/user/me", headers=buyer_headers)
        assert r_me.status == 200
        me_data = await r_me.json()
        assert me_data["flash_sale"]["active"] is True
        assert me_data["flash_sale"]["discount_pct"] == 20
        assert me_data["wallet_bonus"]["active"] is True
        assert me_data["wallet_bonus"]["percent"] == 15
        assert me_data["tutorial_channel_url"] == "https://t.me/mediapulse_guides"
        assert len(me_data["visual_tutorials"]) == 1
        assert len(me_data["telegram_proxies"]) == 1

        # 4) Delete uploaded media cleanly
        r_del = await client.post("/api/admin/settings/delete-media", headers=admin_headers, json={"url": media_url})
        assert r_del.status == 200

    # 5) Wallet Happy Hour bonus credits +15% on approved topup, then Flash Sale + Partner Tier + no-renew check
    async with db_session_factory() as session:
        wrepo = WalletRepository(session)
        topup = await wrepo.create_topup(888, 200_000)
        await wrepo.resolve_topup(topup, approved=True, admin_id=555)
        await session.commit()

        buyer_wallet = await wrepo.get_wallet(888)
        assert buyer_wallet.balance == 230_000  # 200k + 15% happy hour bonus

        # First purchase uses 20% flash sale -> 80,000, loyalty disabled -> 0%, inviter gets 25% partner tier = 20,000
        p1 = await purchase_subscription(session, telegram_id=888, plan_id=plan_id)
        assert p1.ok is True
        assert p1.final_amount == 80_000
        inviter_wallet = await wrepo.get_wallet(880)
        assert inviter_wallet.balance == 20_000

        # Second purchase (renewal) should NOT award commission because referral_renew_commission_enabled=False
        p2 = await purchase_subscription(session, telegram_id=888, plan_id=plan_id)
        assert p2.ok is True
        inviter_wallet_after = await wrepo.get_wallet(880)
        assert inviter_wallet_after.balance == 20_000

        # Loyalty disabled check + re-enabled check with custom tiers
        loy_off = await get_user_loyalty_status(session, 888)
        assert loy_off["enabled"] is False
        assert loy_off["discount_percent"] == 0

        await update_store_settings(
            session,
            {
                "loyalty_enabled": True,
                "loyalty_tiers": [
                    {"id": "bronze", "min_points": 0, "discount_percent": 12},
                ],
            },
        )
        loy_custom = await get_user_loyalty_status(session, 888)
        assert loy_custom["enabled"] is True
        assert loy_custom["discount_percent"] == 12
        await session.commit()

    get_settings.cache_clear()





@pytest.mark.asyncio
async def test_admin_executive_dashboard_endpoint_and_sync(db_session_factory, monkeypatch):
    from bot.db.models import DownloadJob, Order, SubscriptionPlan, utcnow
    from bot.db.repositories.user_repo import UserRepository

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()



    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(990, full_name="Alice")
        plan = SubscriptionPlan(
            slug="pro_dash",
            name_fa="حرفه‌ای",
            name_en="Pro",
            duration_days=30,
            price_toman=150_000,
            daily_quota=100,
            max_file_mb=2000,
            max_quality="4k",
            is_active=True,
        )
        session.add(plan)
        await session.flush()
        session.add(
            Order(
                user_telegram_id=990,
                plan_id=plan.id,
                plan_name="حرفه‌ای",
                amount=150_000,
                status="paid",
            )
        )
        session.add(
            DownloadJob(
                job_uid="dash_job_1",
                user_telegram_id=990,
                source_url="https://youtube.com/watch?v=dQw4w9WgXcQ",
                platform="youtube",
                media_type="video",
                status="done",
                file_size_bytes=52_428_800,
                completed_at=utcnow(),
            )
        )
        await session.commit()

    async with TestClient(TestServer(app)) as client:
        r_dash = await client.get("/api/admin/dashboard", headers=admin_headers)
        assert r_dash.status == 200
        d = await r_dash.json()
        assert d["kpis"]["total_users"] == 1
        assert d["kpis"]["total_downloads"] == 1
        assert d["kpis"]["total_traffic_bytes"] == 52_428_800
        assert d["kpis"]["sales_today_toman"] == 150_000
        assert len(d["sales_7d"]) == 7
        assert len(d["sales_30d"]) == 30
        assert d["platform_share"][0]["id"] == "youtube"
        assert d["top_consumers"]["daily"][0]["label"] == "Alice"

        r_sync = await client.post("/api/admin/ops/sync-dashboard", headers=admin_headers)
        assert r_sync.status == 200
        assert (await r_sync.json())["ok"] is True

    get_settings.cache_clear()





@pytest.mark.asyncio
async def test_admin_user_management_dossier_quota_bulk_and_delete(db_session_factory, monkeypatch):
    from bot.db.models import SubscriptionPlan
    from bot.db.repositories.wallet_repo import WalletRepository

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()



    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with db_session_factory() as session:
        plan = SubscriptionPlan(
            slug="user_mgmt_vip",
            name_fa="ویژه تست",
            name_en="Test VIP",
            duration_days=30,
            price_toman=120_000,
            daily_quota=50,
            max_file_mb=2000,
            max_quality="4k",
            is_active=True,
        )
        session.add(plan)
        await session.commit()
        plan_id = plan.id

    async with TestClient(TestServer(app)) as client:
        # 1) Create user via admin
        r_cr = await client.post(
            "/api/admin/users",
            headers=admin_headers,
            json={"telegram_id": 7001, "full_name": "Sara", "username": "sara_dev", "plan_id": plan_id, "balance_toman": 40_000},
        )
        assert r_cr.status == 200

        # 2) Enriched directory includes quota, balance, plan metadata
        r_list = await client.get("/api/admin/users", headers=admin_headers)
        assert r_list.status == 200
        u_row = next(u for u in (await r_list.json())["users"] if u["telegram_id"] == 7001)
        assert u_row["balance"] == 40_000
        assert u_row["is_paid"] is True
        assert u_row["daily_quota"] == 50

        # 3) Update dossier + extend quota
        r_upd = await client.post(
            "/api/admin/users/7001/update",
            headers=admin_headers,
            json={"email": "sara@example.com", "birth_date_jalali": "1378/02/15"},
        )
        assert r_upd.status == 200

        r_q = await client.post(
            "/api/admin/users/7001/quota",
            headers=admin_headers,
            json={"extend_days": 10, "extra_downloads": 15},
        )
        assert r_q.status == 200
        assert (await r_q.json())["extra_quota_balance"] == 15

        # 4) Fetch full dossier
        r_det = await client.get("/api/admin/users/7001", headers=admin_headers)
        assert r_det.status == 200
        det = await r_det.json()
        assert det["user"]["email"] == "sara@example.com"
        assert det["user"]["days_left"] >= 39

        # 5) Bulk wallet bonus + ban
        r_bulk = await client.post(
            "/api/admin/users/bulk",
            headers=admin_headers,
            json={"telegram_ids": [7001], "action": "gift_wallet", "delta": 25_000},
        )
        assert r_bulk.status == 200

        async with db_session_factory() as session:
            bal = (await WalletRepository(session).get_wallet(7001)).balance
            assert bal == 65_000

        # 6) Clean delete without FK failures
        r_del = await client.delete("/api/admin/users/7001?purge_downloads=1", headers=admin_headers)
        assert r_del.status == 200
        r_gone = await client.get("/api/admin/users/7001", headers=admin_headers)
        assert r_gone.status == 404

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_admin_services_plans_addons_batch_gifts_and_coupons(db_session_factory, monkeypatch):
    from bot.db.models import SubscriptionPlan

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()



    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        # 1) Create two plans, update, reorder, bulk toggle, and delete one
        r_p1 = await client.post(
            "/api/admin/plans",
            headers=admin_headers,
            json={
                "slug": "svc_alpha",
                "name_fa": "سرویس آلفا",
                "description_fa": "توضیح کوتاه",
                "price_toman": 80_000,
                "duration_days": 30,
                "daily_quota": 25,
                "max_file_mb": 1000,
                "max_quality": "1080p",
                "priority_queue": False,
            },
        )
        assert r_p1.status == 200
        p1_id = (await r_p1.json())["id"]

        r_p2 = await client.post(
            "/api/admin/plans",
            headers=admin_headers,
            json={
                "slug": "svc_beta",
                "name_fa": "سرویس بتا",
                "price_toman": 150_000,
                "duration_days": 60,
                "daily_quota": 60,
                "max_file_mb": 2000,
                "max_quality": "4k",
                "priority_queue": True,
            },
        )
        assert r_p2.status == 200
        p2_id = (await r_p2.json())["id"]

        r_upd = await client.post(
            f"/api/admin/plans/{p1_id}/update",
            headers=admin_headers,
            json={"name_fa": "آلفا پلاس", "priority_queue": True, "daily_quota": 40, "description_fa": "ارتقا یافت"},
        )
        assert r_upd.status == 200

        r_reord = await client.post(
            "/api/admin/plans/reorder",
            headers=admin_headers,
            json={"plan_ids": [p2_id, p1_id]},
        )
        assert r_reord.status == 200

        r_list_p = await client.get("/api/admin/plans", headers=admin_headers)
        plans = (await r_list_p.json())["plans"]
        assert [p["id"] for p in plans[:2]] == [p2_id, p1_id]
        p1_row = next(p for p in plans if p["id"] == p1_id)
        assert p1_row["name_fa"] == "آلفا پلاس"
        assert p1_row["priority_queue"] is True
        assert p1_row["daily_quota"] == 40

        r_bulk_off = await client.post("/api/admin/plans/bulk-toggle", headers=admin_headers, json={"is_active": False})
        assert r_bulk_off.status == 200
        plans_off = (await (await client.get("/api/admin/plans", headers=admin_headers)).json())["plans"]
        assert all(not p["is_active"] for p in plans_off)

        r_del_p = await client.delete(f"/api/admin/plans/{p2_id}", headers=admin_headers)
        assert r_del_p.status == 200
        async with db_session_factory() as session:
            assert await session.get(SubscriptionPlan, p2_id) is None

        # 2) AddonPack CRUD
        r_ac = await client.post(
            "/api/admin/addons",
            headers=admin_headers,
            json={"slug": "extra_50", "name_fa": "بسته ۵۰ دانلود", "downloads_count": 50, "price_toman": 45_000},
        )
        assert r_ac.status == 200
        addon_id = (await r_ac.json())["id"]

        r_au = await client.post(
            f"/api/admin/addons/{addon_id}/update",
            headers=admin_headers,
            json={"downloads_count": 75, "price_toman": 55_000},
        )
        assert r_au.status == 200

        r_at = await client.post(f"/api/admin/addons/{addon_id}/toggle", headers=admin_headers)
        assert r_at.status == 200
        assert (await r_at.json())["is_active"] is False

        addons = (await (await client.get("/api/admin/addons", headers=admin_headers)).json())["addons"]
        assert addons[0]["downloads_count"] == 75
        assert addons[0]["is_active"] is False

        r_ad = await client.delete(f"/api/admin/addons/{addon_id}", headers=admin_headers)
        assert r_ad.status == 200
        assert (await (await client.get("/api/admin/addons", headers=admin_headers)).json())["addons"] == []

        # 3) Coupon with expires_days & delete
        r_cc = await client.post(
            "/api/admin/coupons",
            headers=admin_headers,
            json={"code": "REMNA30", "discount_percent": 30, "max_uses": 10, "expires_days": 14},
        )
        assert r_cc.status == 200
        cid = (await r_cc.json())["id"]
        coupons = (await (await client.get("/api/admin/coupons", headers=admin_headers)).json())["coupons"]
        assert coupons[0]["code"] == "REMNA30"
        assert coupons[0]["expires_at"] is not None

        r_cd = await client.delete(f"/api/admin/coupons/{cid}", headers=admin_headers)
        assert r_cd.status == 200

        # 4) Batch gift generation + delete
        r_gb = await client.post(
            "/api/admin/gifts/batch",
            headers=admin_headers,
            json={"prefix": "VIP-", "count": 3, "bonus_downloads": 20, "bonus_days": 5, "max_uses": 2, "expires_days": 30},
        )
        assert r_gb.status == 200
        codes = (await r_gb.json())["codes"]
        assert len(codes) == 3
        assert all(c.startswith("VIP-") for c in codes)

        gifts = (await (await client.get("/api/admin/gifts", headers=admin_headers)).json())["gifts"]
        assert len(gifts) == 3
        r_gt = await client.post(f"/api/admin/gifts/{gifts[0]['id']}/toggle", headers=admin_headers)
        assert r_gt.status == 200
        assert (await r_gt.json())["is_active"] is False

        r_gd = await client.delete(f"/api/admin/gifts/{gifts[0]['id']}", headers=admin_headers)
        assert r_gd.status == 200
        gifts_after = (await (await client.get("/api/admin/gifts", headers=admin_headers)).json())["gifts"]
        assert len(gifts_after) == 2

        # 5) IG Session create & delete
        r_ig_add = await client.post(
            "/api/admin/ig-sessions",
            headers=admin_headers,
            json={"label": "pool-ig-1", "username": "test_ig", "cookies": "sessionid=abc123;"},
        )
        assert r_ig_add.status == 200
        ig_id = (await r_ig_add.json())["id"]
        r_ig_del = await client.delete(f"/api/admin/ig-sessions/{ig_id}", headers=admin_headers)
        assert r_ig_del.status == 200
        ov = await (await client.get("/api/admin/overview", headers=admin_headers)).json()
        assert all(s["id"] != ig_id for s in ov["ig_sessions"])

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_admin_broadcast_campaigns_raffles_csv_and_txid(db_session_factory, monkeypatch):
    from datetime import timedelta

    from bot.db.models import CryptoInvoice, User, utcnow
    from bot.services.finance_ops_service import record_campaign_visit

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with db_session_factory() as session:
        session.add_all([User(telegram_id=8101, full_name="Alice"), User(telegram_id=8102, full_name="Bob")])
        await WalletRepository(session).adjust_balance(8101, 50_000, kind="topup", note="init")
        session.add(
            CryptoInvoice(
                code="CR998877",
                user_telegram_id=8101,
                coin="TON",
                amount_toman=100_000,
                expected_coin_amount="1.250",
                wallet_address="EQDummyTonAddressForTestOnly12345678901234567890123",
                memo="CR998877",
                status="paid",
                tx_hash="ton_hash_verified_01",
                expires_at=utcnow() + timedelta(hours=1),
            )
        )
        await session.commit()

    async with TestClient(TestServer(app)) as client:
        # 1) Segmented broadcast only targets wallet holder (8101)
        r_bc = await client.post(
            "/api/admin/broadcast",
            headers=admin_headers,
            json={"text": "سلام به کیف‌پول‌دارها!", "segment": "wallet"},
        )
        assert r_bc.status == 200
        bc = await r_bc.json()
        assert bc["sent"] == 1
        fake_bot.send_message.assert_called()

        # Reject private SSRF photo URL
        r_bc_ssrf = await client.post(
            "/api/admin/broadcast",
            headers=admin_headers,
            json={"text": "bad", "segment": "all", "photo_url": "http://127.0.0.1/secret.png"},
        )
        assert r_bc_ssrf.status == 400

        # 2) Finance CSV export
        r_csv = await client.get("/api/admin/finance/export.csv?kind=wallet&days=30", headers=admin_headers)
        assert r_csv.status == 200
        csv_text = await r_csv.text()
        assert "AmountToman" in csv_text
        assert "8101" in csv_text

        # 3) Campaigns CRUD & visit tracking
        r_cmp = await client.post(
            "/api/admin/finance/campaigns",
            headers=admin_headers,
            json={"title": "تبلیغ تلگرام", "source": "Telegram", "slug": "tg_promo"},
        )
        assert r_cmp.status == 200
        cmp_id = (await r_cmp.json())["campaign"]["id"]

        async with db_session_factory() as session:
            await record_campaign_visit(session, "tg_promo")
            await session.commit()

        cmps = (await (await client.get("/api/admin/finance/campaigns", headers=admin_headers)).json())["campaigns"]
        assert cmps[0]["clicks"] == 1

        assert (await client.delete(f"/api/admin/finance/campaigns/{cmp_id}", headers=admin_headers)).status == 200

        # 4) Raffles CRUD & Winner Draw
        r_raf = await client.post(
            "/api/admin/finance/raffles",
            headers=admin_headers,
            json={
                "title": "قرعه‌کشی تست",
                "reward_type": "extra_downloads",
                "reward_amount": 10,
                "winners_count": 1,
                "duration_hours": 12,
            },
        )
        assert r_raf.status == 200
        raf_id = (await r_raf.json())["raffle"]["id"]

        r_draw = await client.post(f"/api/admin/finance/raffles/{raf_id}/draw", headers=admin_headers)
        assert r_draw.status == 200
        drawn = (await r_draw.json())["raffle"]
        assert drawn["status"] == "drawn"
        assert len(drawn["winners"]) == 1

        assert (await client.delete(f"/api/admin/finance/raffles/{raf_id}", headers=admin_headers)).status == 200

        # 5) TxID lookup finds DB CryptoInvoice without external HTTP dependency when wallet not configured
        r_tx = await client.post(
            "/api/admin/finance/verify-txid",
            headers=admin_headers,
            json={"txid": "ton_hash_verified_01", "network": "auto"},
        )
        assert r_tx.status == 200
        tx_res = await r_tx.json()
        assert tx_res["found_in_db"] is True
        assert tx_res["invoice"]["code"] == "CR998877"

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_native_opera_and_psiphon_tunnels_fallback_and_quick_add(db_session_factory, monkeypatch):
    from bot.services import proxy_service

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    monkeypatch.setenv("OPERA_PROXY_URL", "http://opera-proxy:18080")
    monkeypatch.setenv("PSIPHON_PROXY_URL", "socks5://psiphon:1080")
    monkeypatch.setenv("WINDSCRIBE_PROXY_URL", "http://windscribe:8888")
    monkeypatch.setenv("NORDVPN_PROXY_URL", "http://nordvpn:8888")
    monkeypatch.setenv("HIDEME_PROXY_URL", "socks5://hideme:1080")
    monkeypatch.setenv("HIDEME2_PROXY_URL", "socks5://hideme-2:1080")
    get_settings.cache_clear()



    # 1) Fallback ordering prefers Opera -> Psiphon -> Windscribe -> NordVPN -> Hide.me 1 -> Hide.me 2 when WARP/OUTBOUND unset and pool empty
    async with db_session_factory() as session:
        p1 = await proxy_service.acquire_healthy_proxy(session)
        assert p1 == "http://opera-proxy:18080"
        p2 = await proxy_service.acquire_healthy_proxy(session, exclude_urls={p1})
        assert p2 == "socks5://psiphon:1080"
        p3 = await proxy_service.acquire_healthy_proxy(session, exclude_urls={p1, p2})
        assert p3 == "http://windscribe:8888"
        p4 = await proxy_service.acquire_healthy_proxy(session, exclude_urls={p1, p2, p3})
        assert p4 == "http://nordvpn:8888"
        p5 = await proxy_service.acquire_healthy_proxy(session, exclude_urls={p1, p2, p3, p4})
        assert p5 == "socks5://hideme:1080"
        p6 = await proxy_service.acquire_healthy_proxy(session, exclude_urls={p1, p2, p3, p4, p5})
        assert p6 == "socks5://hideme-2:1080"

    # 2) Mock network check in API routes for fast deterministic verification
    async def _fake_probe(tunnel_id: str, label: str, url: str, default_url: str) -> dict:
        return {
            "id": tunnel_id,
            "label": label,
            "configured": bool(url),
            "active": tunnel_id == "opera",
            "url": url,
            "default_url": default_url,
            "ip": "1.2.3.4" if tunnel_id == "opera" else "",
            "latency_ms": 42 if tunnel_id == "opera" else None,
        }

    monkeypatch.setattr(proxy_service, "_probe_native_tunnel", _fake_probe)
    monkeypatch.setattr(proxy_service, "check_proxy_health", AsyncMock(return_value={"healthy": True}))

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        r_st = await client.get("/api/admin/proxies/tunnels-status", headers=admin_headers)
        assert r_st.status == 200
        tunnels = (await r_st.json())["tunnels"]
        assert {t["id"] for t in tunnels} == {
            "warp",
            "opera",
            "psiphon",
            "windscribe",
            "nordvpn",
            "hideme",
            "hideme2",
            "lantern",
            "geph",
            "gluetun",
            "gluetun2",
        }
        opera_row = next(t for t in tunnels if t["id"] == "opera")
        assert opera_row["active"] is True

        r_add = await client.post(
            "/api/admin/proxies/quick-add-tunnel",
            headers=admin_headers,
            json={"tunnel_id": "opera"},
        )
        assert r_add.status == 200
        assert (await r_add.json())["proxy"]["url"] == "http://opera-proxy:18080"

        # Calling twice does not create duplicates
        await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "opera"})
        r_ws = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "windscribe"})
        assert r_ws.status == 200
        assert (await r_ws.json())["proxy"]["url"] == "http://windscribe:8888"
        r_nv = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "nordvpn"})
        assert r_nv.status == 200
        assert (await r_nv.json())["proxy"]["url"] == "http://nordvpn:8888"
        r_hm1 = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "hideme"})
        assert r_hm1.status == 200
        assert (await r_hm1.json())["proxy"]["url"] == "socks5://hideme:1080"
        r_hm2 = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "hideme2"})
        assert r_hm2.status == 200
        assert (await r_hm2.json())["proxy"]["url"] == "socks5://hideme-2:1080"
        r_ln = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "lantern"})
        assert r_ln.status == 200
        assert (await r_ln.json())["proxy"]["url"] == "socks5://lantern:1080"
        r_gp = await client.post("/api/admin/proxies/quick-add-tunnel", headers=admin_headers, json={"tunnel_id": "geph"})
        assert r_gp.status == 200
        assert (await r_gp.json())["proxy"]["url"] == "socks5://geph:9909"
        r_list = await client.get("/api/admin/proxies", headers=admin_headers)
        assert len((await r_list.json())["proxies"]) == 7

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_admin_panel_runtime_infra_ai_and_pricing_settings(db_session_factory, monkeypatch):
    from bot.services import proxy_service
    from bot.services.app_settings_service import get_cached_store_settings

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_RUNTIME")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()



    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_RUNTIME", {"id": 555, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        r_upd = await client.post(
            "/api/admin/settings",
            headers=admin_headers,
            json={
                "opera_proxy_url": "http://opera-proxy:18080",
                "psiphon_proxy_url": "socks5://psiphon:1080",
                "windscribe_proxy_url": "http://windscribe:8888",
                "nordvpn_proxy_url": "http://nordvpn:8888",
                "hideme_proxy_url": "socks5://hideme:1080",
                "hideme2_proxy_url": "socks5://hideme-2:1080",
                "lantern_proxy_url": "socks5://lantern:1080",
                "geph_proxy_url": "socks5://geph:9909",
                "toncenter_api_key": "ton_live_key",
                "reseller_fee_toman": 1200,
                "gift_drop_price_per_download_toman": 900,
                "audd_api_token": "audd_live_tok",
                "llm_api_key": "llm_live_key",
                "whisper_api_key": "whisp_live_key",
                "canary_alerts_enabled": True,
                "proxy_cooldown_seconds": 180,
                "ytdlp_sleep_requests": 1.25,
            },
        )
        assert r_upd.status == 200
        saved = (await r_upd.json())["settings"]
        assert saved["opera_proxy_url"] == "http://opera-proxy:18080"
        assert saved["windscribe_proxy_url"] == "http://windscribe:8888"
        assert saved["nordvpn_proxy_url"] == "http://nordvpn:8888"
        assert saved["hideme_proxy_url"] == "socks5://hideme:1080"
        assert saved["hideme2_proxy_url"] == "socks5://hideme-2:1080"
        assert saved["lantern_proxy_url"] == "socks5://lantern:1080"
        assert saved["geph_proxy_url"] == "socks5://geph:9909"
        assert saved["reseller_fee_toman"] == 1200
        assert saved["canary_alerts_enabled"] is True

    # Verify runtime consumers immediately use Admin Panel values without .env edits
    async with db_session_factory() as session:
        chosen = await proxy_service.acquire_healthy_proxy(session)
        assert chosen == "http://opera-proxy:18080"
        fallback = await proxy_service.acquire_healthy_proxy(session, exclude_urls={chosen})
        assert fallback == "socks5://psiphon:1080"

    cached = get_cached_store_settings()
    assert cached.audd_api_token == "audd_live_tok"
    assert cached.llm_api_key == "llm_live_key"
    assert cached.ytdlp_sleep_requests == 1.25

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_admin_ops_cleanup_temp_and_csv_telegram_delivery(db_session_factory, monkeypatch, tmp_path):
    dl_temp = tmp_path / "dl_temp"
    dl_temp.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_OPS")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    monkeypatch.setenv("DOWNLOAD_TEMP_DIR", str(dl_temp))
    get_settings.cache_clear()



    import os
    import time

    orphan_dir = dl_temp / "orphan_job"
    orphan_dir.mkdir(parents=True, exist_ok=True)
    (orphan_dir / "part.bin").write_bytes(b"0" * 4096)
    old_ts = time.time() - 600
    os.utime(orphan_dir, (old_ts, old_ts))

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_OPS", {"id": 555, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        r_clean = await client.post("/api/admin/ops/cleanup-temp", headers=admin_headers)
        assert r_clean.status == 200
        clean_res = await r_clean.json()
        assert clean_res["removed"] == 1
        assert clean_res["freed_mb"] >= 0
        assert not orphan_dir.exists()

        r_csv1 = await client.get("/api/admin/reports/export.csv?deliver=tg", headers=admin_headers)
        assert r_csv1.status == 200
        assert (await r_csv1.json())["sent_to_telegram"] is True

        r_csv2 = await client.get("/api/admin/finance/export.csv?kind=all&days=30&deliver=tg", headers=admin_headers)
        assert r_csv2.status == 200
        assert (await r_csv2.json())["sent_to_telegram"] is True
        assert fake_bot.send_document.call_count == 2

    get_settings.cache_clear()




@pytest.mark.asyncio
async def test_admin_proxy_check_records_error_and_canary_modal_skips_bot_chat(db_session_factory, monkeypatch):
    from bot.services import provider_health, proxy_service

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_POOL_CHECK")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()



    class _FailingClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, *args, **kwargs):
            raise ConnectionRefusedError("socks5 handshake failed")

    monkeypatch.setattr(proxy_service.httpx, "AsyncClient", _FailingClient)

    canary_bot_args: list[object] = []

    async def _fake_canary(session, bot=None, *, probe_fn=None):
        canary_bot_args.append(bot)
        return {
            "youtube": {"ok": True, "detail": "HTTP 200 (95ms)"},
            "instagram": {"ok": False, "detail": "HTTP 403"},
        }

    monkeypatch.setattr(provider_health, "run_synthetic_canary_check", _fake_canary)

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    admin_headers = {
        "X-Telegram-Init-Data": _build_init_data("123456:TEST_POOL_CHECK", {"id": 555, "first_name": "Admin"})
    }

    async with TestClient(TestServer(app)) as client:
        r_add = await client.post(
            "/api/admin/proxies",
            headers=admin_headers,
            json={"url": "socks5://warp:1080", "label": "Cloudflare WARP"},
        )
        assert r_add.status == 200
        pid = (await r_add.json())["proxy"]["id"]

        r_chk = await client.post(f"/api/admin/proxies/{pid}/check", headers=admin_headers)
        assert r_chk.status == 200
        checked = (await r_chk.json())["proxy"]
        assert checked["healthy"] is False
        assert "socks5 handshake failed" in (checked.get("last_error") or "")

        r_canary = await client.post("/api/admin/health/canary", headers=admin_headers)
        assert r_canary.status == 200
        canary_body = await r_canary.json()
        assert canary_body["results"]["youtube"]["ok"] is True
        assert canary_body["results"]["instagram"]["ok"] is False
        assert canary_bot_args == [None]
        assert fake_bot.send_message.call_count == 0

        # Avatar endpoint: 204 when user has no profile photos, 200 image/jpeg when present
        fake_bot.get_user_profile_photos = AsyncMock(return_value=SimpleNamespace(total_count=0, photos=[]))
        r_av_empty = await client.get("/api/admin/users/555/avatar", headers=admin_headers)
        assert r_av_empty.status == 204

        async def _fake_download_file(file_path, destination):
            destination.write(b"\xff\xd8\xff\xe0JPEG")

        fake_bot.get_user_profile_photos = AsyncMock(
            return_value=SimpleNamespace(total_count=1, photos=[[SimpleNamespace(file_id="f1")]])
        )
        fake_bot.get_file = AsyncMock(return_value=SimpleNamespace(file_path="photos/file_0.jpg"))
        fake_bot.download_file = _fake_download_file
        r_av_ok = await client.get("/api/admin/users/777/avatar", headers=admin_headers)
        assert r_av_ok.status == 200
        assert (await r_av_ok.read()).startswith(b"\xff\xd8\xff")

    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_bugfixes_crypto_invoice_dossier_campaigns_idor_and_rbac(db_session_factory, monkeypatch):
    from datetime import timedelta

    from bot.db.models import CryptoInvoice, WatchSubscription, utcnow
    from bot.db.repositories.user_repo import UserRepository
    from bot.services.app_settings_service import update_store_settings
    from bot.services.finance_ops_service import create_campaign, list_campaigns

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_SECURITY")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(1001, "owner_a", "Owner A")
        await UserRepository(session).get_or_create(1002, "user_b", "User B")
        await UserRepository(session).get_or_create(777, "fin_admin", "Finance SubAdmin")
        await update_store_settings(session, {"admin_roles": {"777": "finance"}})

        session.add(
            CryptoInvoice(
                code="CRDEADBE1",
                user_telegram_id=1001,
                coin="TON",
                amount_toman=120000,
                expected_coin_amount="1.250",
                wallet_address="UQTest",
                status="pending",
                expires_at=utcnow() + timedelta(hours=1),
            )
        )
        session.add(
            WatchSubscription(
                user_telegram_id=1001,
                platform="youtube",
                source_url="https://youtube.com/@a",
                label="Owner A Feed",
                is_active=True,
                digest_mode=True,
                filters_json={"pending_digest": [{"url": "https://youtu.be/abc", "title": "A"}]},
            )
        )
        await create_campaign(session, title="Summer Sale", source="Telegram", slug="summer")
        await session.commit()

        # list_campaigns with bot=None must not raise AttributeError for BOT_USERNAME
        campaigns = await list_campaigns(session, bot=None)
        assert len(campaigns) == 1
        assert campaigns[0]["slug"] == "summer"

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.return_value = SimpleNamespace(id=-100999, type="supergroup", username=None)
    fake_bot.get_chat_member.return_value = SimpleNamespace(status="administrator", can_send_messages=True, can_post_messages=True)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    super_headers = {
        "X-Telegram-Init-Data": _build_init_data("123456:TEST_SECURITY", {"id": 555, "first_name": "Super"})
    }
    finance_headers = {
        "X-Telegram-Init-Data": _build_init_data("123456:TEST_SECURITY", {"id": 777, "first_name": "Fin"})
    }
    owner_a_headers = {
        "X-Telegram-Init-Data": _build_init_data("123456:TEST_SECURITY", {"id": 1001, "first_name": "A"})
    }
    user_b_headers = {
        "X-Telegram-Init-Data": _build_init_data("123456:TEST_SECURITY", {"id": 1002, "first_name": "B"})
    }

    async with TestClient(TestServer(app)) as client:
        # 1) User dossier with CryptoInvoice succeeds and returns inv.code
        r_det = await client.get("/api/admin/users/1001", headers=super_headers)
        assert r_det.status == 200
        txs = (await r_det.json())["transactions"]
        assert any(tx["ref"] == "CRDEADBE1" for tx in txs)

        # 2) GroupConfig IDOR blocked: User B cannot overwrite Owner A's group
        r_g1 = await client.post(
            "/api/user/groups",
            headers=owner_a_headers,
            json={"chat_id": -100999, "allowed_platforms": ["youtube"]},
        )
        assert r_g1.status == 200
        r_g2 = await client.post(
            "/api/user/groups",
            headers=user_b_headers,
            json={"chat_id": -100999, "allowed_platforms": ["tiktok"]},
        )
        assert r_g2.status == 403

        # 3) Watcher digest flush scoped to caller only
        r_fl = await client.post("/api/user/watchers/1/flush-digest", headers=user_b_headers)
        assert r_fl.status == 200
        assert (await r_fl.json())["sent"] == 0

        # 4) RBAC: finance subadmin can read overview/plans, blocked from superadmin bulk/delete/broadcast
        assert (await client.get("/api/admin/overview", headers=finance_headers)).status == 200
        assert (await client.get("/api/admin/plans", headers=finance_headers)).status == 200
        assert (
            await client.post(
                "/api/admin/users/bulk",
                headers=finance_headers,
                json={"telegram_ids": [1001], "action": "ban"},
            )
        ).status == 403
        assert (await client.delete("/api/admin/users/1001", headers=finance_headers)).status == 403
        assert (
            await client.post(
                "/api/admin/broadcast",
                headers=finance_headers,
                json={"text": "hi", "segment": "all"},
            )
        ).status == 403

    get_settings.cache_clear()








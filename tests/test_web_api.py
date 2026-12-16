"""Integration tests for aiohttp Mini App & Admin APIs and SMS webhook."""
from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.wallet_repo import WalletRepository
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_web_api_me_admin_toggle_and_sms_webhook(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    monkeypatch.setenv("CARD_AUTO_ENABLED", "true")
    monkeypatch.setenv("SMS_WEBHOOK_SECRET", "sms-secret-123")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with TestClient(TestServer(app)) as client:
        # Healthcheck
        r_health = await client.get("/health")
        assert r_health.status == 200

        # Unauthorized without initData
        r_unauth = await client.get("/api/user/me")
        assert r_unauth.status == 401

        # Authenticated admin user
        init_data = _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Mohammad"})
        headers = {"X-Telegram-Init-Data": init_data}
        r_me = await client.get("/api/user/me", headers=headers)
        assert r_me.status == 200
        me_json = await r_me.json()
        assert me_json["is_admin"] is True
        assert len(me_json["providers"]) >= 5

        # Admin overview + toggle provider
        r_ov = await client.get("/api/admin/overview", headers=headers)
        assert r_ov.status == 200
        r_tog = await client.post("/api/admin/providers/spotify/toggle", headers=headers)
        assert r_tog.status == 200
        assert (await r_tog.json())["is_enabled"] is False

        # Disabled provider must be blocked on /api/user/download (403)
        r_disabled = await client.post(
            "/api/user/download",
            headers=headers,
            json={"url": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"},
        )
        assert r_disabled.status == 403

        # Invalid trim bounds must be rejected (400)
        r_trim = await client.post(
            "/api/user/download",
            headers=headers,
            json={
                "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "quality": "720p",
                "trim_start": 50,
                "trim_end": 10,
            },
        )
        assert r_trim.status == 400

        # Auto-proxy config toggle, WARP status check & 0-delta wallet validation
        r_acfg = await client.post("/api/admin/proxies/auto-config", headers=headers, json={"enabled": True})
        assert r_acfg.status == 200
        assert (await r_acfg.json())["auto_config"]["enabled"] is True
        r_warp = await client.get("/api/admin/proxies/warp-status", headers=headers)
        assert r_warp.status == 200
        assert (await r_warp.json())["warp"]["configured"] is False
        r_zero_w = await client.post("/api/admin/users/555/wallet", headers=headers, json={"delta": 0})
        assert r_zero_w.status == 400

        # Create pending topup and auto-approve via bank SMS webhook
        async with db_session_factory() as session:
            topup = await WalletRepository(session).create_topup(555, 150_000)
            await session.commit()
            topup_id = topup.id

        r_sms = await client.post(
            "/api/webhooks/bank-sms",
            headers={"X-SMS-Secret": "sms-secret-123"},
            json={"text": "واریز مبلغ 1,500,000 ریال به حساب شما"},
        )
        assert r_sms.status == 200
        sms_json = await r_sms.json()
        assert sms_json["matched"] is True
        assert sms_json["topup_id"] == topup_id

        # Email settings validation & persistence
        r_bad_email = await client.post("/api/user/settings", headers=headers, json={"email": "not-an-email"})
        assert r_bad_email.status == 400
        r_ok_email = await client.post("/api/user/settings", headers=headers, json={"email": "Moh@Example.COM"})
        assert r_ok_email.status == 200
        r_me2 = await client.get("/api/user/me", headers=headers)
        assert (await r_me2.json())["user"]["email"] == "moh@example.com"

    get_settings.cache_clear()

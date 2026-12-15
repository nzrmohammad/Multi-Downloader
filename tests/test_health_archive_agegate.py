"""Tests for Provider Outage Monitor, Archive Channel mirroring, and 18+ Age Gate."""
from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.downloaders.registry import get_registry
from bot.services.age_gate import verify_jalali_age_18_plus
from bot.services.download_orchestrator import mirror_to_archive_channel
from bot.services.provider_health import (
    record_provider_failure,
    record_provider_success,
    reset_provider_health,
)
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_jalali_age_18_plus_verification():
    ok, fmt, _ = verify_jalali_age_18_plus("۱۳۸۰/۰۴/۱۵")
    assert ok is True
    assert fmt == "1380/04/15"

    underage, _, msg = verify_jalali_age_18_plus("1398/01/01")
    assert underage is False
    assert "۱۸" in msg

    invalid, _, _ = verify_jalali_age_18_plus("not-a-date")
    assert invalid is False


@pytest.mark.asyncio
async def test_provider_outage_monitor_and_archive_mirror(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[600]")
    monkeypatch.setenv("ADMIN_CHAT_ID", "-100999")
    monkeypatch.setenv("ARCHIVE_CHANNEL_ID", "-100888")
    monkeypatch.setenv("ADULT_ENABLED", "true")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    async with db_session_factory() as session:
        await get_registry().sync_db_configs(session)
        await session.commit()

        assert await record_provider_failure(session, "tiktok", "err1", bot=fake_bot) == "healthy"
        assert await record_provider_failure(session, "tiktok", "err2", bot=fake_bot) == "degraded"
        assert await record_provider_failure(session, "tiktok", "err3", bot=fake_bot) == "down"
        assert fake_bot.send_message.called

        await record_provider_success(session, "tiktok")
        await session.commit()

    await mirror_to_archive_channel(
        fake_bot,
        "video",
        "FILE_ID_XYZ",
        "instagram",
        601,
        "Cool Reel",
        1024 * 512,
        "https://instagram.com/reel/abc",
    )
    assert fake_bot.send_video.called

    # Test Age Gate + Outage Report & Admin Health Reset APIs
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    async with TestClient(TestServer(app)) as client:
        user_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 601})}
        admin_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 600})}

        # Blocked before age verification
        r_block = await client.post(
            "/api/user/analyze",
            headers=user_hdr,
            json={"url": "https://www.pornhub.com/view_video.php?viewkey=ph123"},
        )
        assert r_block.status == 403

        # Verify age 18+
        r_age = await client.post("/api/user/verify-age", headers=user_hdr, json={"birth_date": "1379/02/10"})
        assert r_age.status == 200

        # Report outage & admin reset
        r_rep = await client.post(
            "/api/user/providers/instagram/report-outage",
            headers=user_hdr,
            json={"note": "Reels timeout"},
        )
        assert r_rep.status == 200
        r_rst = await client.post("/api/admin/providers/instagram/reset-health", headers=admin_hdr)
        assert r_rst.status == 200

    async with db_session_factory() as session:
        assert await reset_provider_health(session, "instagram") is True

    get_settings.cache_clear()

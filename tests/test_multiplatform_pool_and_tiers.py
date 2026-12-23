"""Tests for multi-platform cookie pool anti-ban limits and 7-tier customizable plans."""
from __future__ import annotations

from datetime import timedelta
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.models import utcnow
from bot.downloaders.session_pool import InstagramSessionManager, write_netscape_cookies
from bot.services.app_settings_service import update_store_settings
from bot.services.quota_service import EffectiveEntitlements, resolve_entitlements
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_netscape_cookie_writer_platform_domains(tmp_path):
    yt_out = write_netscape_cookies("yt_token", tmp_path / "yt.txt", platform="youtube")
    assert ".youtube.com" in yt_out.read_text(encoding="utf-8")

    tw_out = write_netscape_cookies("tw_token", tmp_path / "tw.txt", platform="twitter")
    assert ".x.com" in tw_out.read_text(encoding="utf-8")


@pytest.mark.asyncio
async def test_multiplatform_pool_filtering_antiban_and_vip_gate(db_session_factory, tmp_path):
    async with db_session_factory() as session:
        mgr = InstagramSessionManager(session)
        yt = await mgr.add_admin_session(
            "yt-1",
            "yt_acc",
            "yt_cookie",
            platform="youtube",
            max_daily_requests=1,
            min_interval_seconds=120,
        )
        await mgr.add_admin_session(
            "ig-1",
            "ig_acc",
            "ig_cookie",
            platform="instagram",
            max_daily_requests=5,
            min_interval_seconds=0,
        )
        await session.commit()

        # Non-Super-VIP+ user cannot use pooled cookies
        denied = await mgr.acquire_for_job(
            tmp_path,
            user_telegram_id=101,
            platform="youtube",
            allow_pooled=False,
        )
        assert denied is None

        # Super-VIP+ user gets YouTube session (never Instagram)
        auth_yt = await mgr.acquire_for_job(
            tmp_path,
            user_telegram_id=101,
            platform="youtube",
            allow_pooled=True,
        )
        assert auth_yt is not None
        assert auth_yt.session_id == yt.id
        assert ".youtube.com" in auth_yt.cookies_file.read_text(encoding="utf-8")

        # Immediately re-acquiring respects daily cap (1/1)
        blocked_cap = await mgr.acquire_for_job(
            tmp_path,
            user_telegram_id=102,
            platform="youtube",
            allow_pooled=True,
        )
        assert blocked_cap is None

        # Reset date to yesterday -> daily cap resets, but min_interval_seconds still guards
        yt.last_reset_date = (utcnow() - timedelta(days=1)).date().isoformat()
        await session.commit()
        blocked_interval = await mgr.acquire_for_job(
            tmp_path,
            user_telegram_id=102,
            platform="youtube",
            allow_pooled=True,
        )
        assert blocked_interval is None

        # Past interval -> session becomes available again
        yt.last_used_at = utcnow() - timedelta(seconds=180)
        await session.commit()
        reacquired = await mgr.acquire_for_job(
            tmp_path,
            user_telegram_id=102,
            platform="youtube",
            allow_pooled=True,
        )
        assert reacquired is not None
        assert reacquired.session_id == yt.id


def test_is_platform_allowed_blocks_adult_18_and_unlisted():
    from dataclasses import replace

    ent = EffectiveEntitlements(
        is_paid=False,
        plan_name="رایگان",
        daily_quota=5,
        used_today=0,
        extra_quota_balance=0,
        max_file_mb=50,
        max_quality="480p",
        allow_playlist=False,
        allow_format_convert=False,
        allow_private_ig=False,
        allow_ai_tools=False,
        priority_queue=False,
        remove_watermark_footer=False,
        allowed_platforms=[],
        allow_adult=False,
    )
    assert ent.is_platform_allowed("youtube") is True
    assert ent.is_platform_allowed("adult_18") is False
    assert ent.is_platform_allowed("adult") is False

    restricted = replace(ent, allowed_platforms=["aparat", "instagram"], allow_adult=True)
    assert restricted.is_platform_allowed("aparat") is True
    assert restricted.is_platform_allowed("youtube") is False
    assert restricted.is_platform_allowed("adult_18") is False


@pytest.mark.asyncio
async def test_seed_seven_tiers_and_free_settings_enforcement(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[555]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await update_store_settings(
            session,
            {
                "free_max_quality": "480p",
                "free_allowed_platforms": ["aparat", "instagram"],
            },
        )
        await session.commit()
        ent = await resolve_entitlements(session, 8888)
        assert ent.max_quality == "480p"
        assert ent.is_platform_allowed("aparat") is True
        assert ent.is_platform_allowed("youtube") is False
        assert ent.allow_pooled_cookies is False

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    admin_headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 555, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        r1 = await client.post("/api/admin/plans/seed-7-tiers", headers=admin_headers)
        assert r1.status == 200
        assert (await r1.json())["created"] == 7

        # Idempotent second call
        r2 = await client.post("/api/admin/plans/seed-7-tiers", headers=admin_headers)
        assert r2.status == 200
        assert (await r2.json())["created"] == 0

        # Verify listing returns custom tier fields
        r_list = await client.get("/api/admin/plans", headers=admin_headers)
        assert r_list.status == 200
        plans = (await r_list.json())["plans"]
        assert len(plans) == 7
        tier1 = plans[0]
        assert tier1["max_quality"] == "480p"
        assert tier1["allow_pooled_cookies"] is False

        # Update tier 1 live
        r_upd = await client.post(
            f"/api/admin/plans/{tier1['id']}/update",
            headers=admin_headers,
            json={
                "allow_pooled_cookies": True,
                "allowed_platforms": ["aparat", "youtube"],
            },
        )
        assert r_upd.status == 200

        r_list2 = await client.get("/api/admin/plans", headers=admin_headers)
        updated = next(p for p in (await r_list2.json())["plans"] if p["id"] == tier1["id"])
        assert updated["allow_pooled_cookies"] is True
        assert updated["allowed_platforms"] == ["aparat", "youtube"]

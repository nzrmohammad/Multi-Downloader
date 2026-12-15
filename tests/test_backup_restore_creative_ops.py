"""Tests for Backup & Restore, Creative FFmpeg/Split Tools, Caption Engine, Watcher Filters, Happy Hour, Disk Guard & Audit Log."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from unittest.mock import AsyncMock

import aiohttp
import pytest
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import select

from bot.common.formatting import render_custom_caption
from bot.config import get_settings
from bot.db.models import AdminLog, Coupon, SubscriptionPlan, User
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.media_pipeline import (
    build_audio_fx_filter,
    convert_media,
    split_oversized_file,
)
from bot.services.backup_service import (
    build_encrypted_backup_bytes,
    preview_encrypted_backup,
    restore_encrypted_backup,
)
from bot.services.quota_service import resolve_entitlements, set_happy_hour_config
from bot.services.telemetry_service import enforce_disk_guard
from bot.services.watcher_service import create_watcher, matches_watcher_filters
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_encrypted_backup_preview_merge_and_replace_restore(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:BACKUP_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        user = await UserRepository(session).get_or_create(111, "backup_user", "Backup User")
        await WalletRepository(session).adjust_balance(user.telegram_id, 50_000, kind="topup", note="seed")
        session.add(SubscriptionPlan(slug="vip_bkp", name_fa="VIP", name_en="VIP", price_toman=100_000, duration_days=30))
        session.add(Coupon(code="BKP20", discount_percent=20))
        await session.commit()

        fname, zip_bytes = await build_encrypted_backup_bytes(session, password="my-secret-pass")
        assert fname.endswith(".zip")

    with pytest.raises(ValueError):
        preview_encrypted_backup(zip_bytes, password="wrong-password")

    info = preview_encrypted_backup(zip_bytes, password="my-secret-pass")
    assert info["checksum_verified"] is True
    assert info["counts"]["users"] == 1
    assert info["counts"]["coupons"] == 1
    assert info["counts"]["plans"] == 1

    # Add an extra coupon, then test Merge vs Replace restore
    async with db_session_factory() as session:
        session.add(Coupon(code="TEMP99", discount_percent=10))
        await session.commit()

        merge_res = await restore_encrypted_backup(
            session, zip_bytes, mode="merge", password="my-secret-pass", admin_id=999
        )
        await session.commit()
        assert merge_res["mode"] == "merge"
        assert (await session.execute(select(Coupon).where(Coupon.code == "TEMP99"))).scalar_one_or_none() is not None

        replace_res = await restore_encrypted_backup(
            session, zip_bytes, mode="replace", password="my-secret-pass", admin_id=999
        )
        await session.commit()
        assert replace_res["mode"] == "replace"
        assert replace_res["safety_backup_size"] > 0
        # TEMP99 was not in the snapshot so Replace removed it cleanly
        assert (await session.execute(select(Coupon).where(Coupon.code == "TEMP99"))).scalar_one_or_none() is None
        assert (await session.execute(select(Coupon).where(Coupon.code == "BKP20"))).scalar_one_or_none() is not None
        assert (await session.execute(select(User).where(User.telegram_id == 111))).scalar_one_or_none() is not None

    # Verify HTTP Admin Backup download / preview / restore routes
    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    init_data = _build_init_data("123456:BACKUP_TOKEN", {"id": 999, "first_name": "Admin"})
    headers = {"X-Telegram-Init-Data": init_data}
    async with TestClient(TestServer(app)) as client:
        r_dl = await client.get("/api/admin/backup/download", headers=headers)
        assert r_dl.status == 200
        dl_bytes = await r_dl.read()

        form = aiohttp.FormData()
        form.add_field("file", dl_bytes, filename="bkp.zip", content_type="application/zip")
        r_prev = await client.post("/api/admin/backup/preview", headers=headers, data=form)
        assert r_prev.status == 200
        assert (await r_prev.json())["checksum_verified"] is True

        form2 = aiohttp.FormData()
        form2.add_field("file", dl_bytes, filename="bkp.zip", content_type="application/zip")
        form2.add_field("mode", "merge")
        r_rest = await client.post("/api/admin/backup/restore", headers=headers, data=form2)
        assert r_rest.status == 200
        assert (await r_rest.json())["ok"] is True


@pytest.mark.asyncio
async def test_creative_media_tools_split_and_caption_engine(tmp_path, monkeypatch):
    assert build_audio_fx_filter("vocal_remove") is not None
    assert build_audio_fx_filter("vocal_extract") is not None
    assert build_audio_fx_filter("voice_enhance") is not None

    recorded_cmds: list[list[str]] = []

    async def fake_ffmpeg(args: list[str]) -> None:
        recorded_cmds.append(args)
        out = tmp_path / "dummy_out"
        if args:
            from pathlib import Path

            Path(args[-1]).write_bytes(b"IMG_OR_GIF")
        assert out is not None

    monkeypatch.setattr("bot.downloaders.media_pipeline._run_ffmpeg", fake_ffmpeg)
    monkeypatch.setattr("bot.downloaders.media_pipeline._probe_duration", AsyncMock(return_value=18.0))

    src_vid = tmp_path / "sample.mp4"
    src_vid.write_bytes(b"VIDEO")

    sb_path, sb_type = await convert_media(src_vid, "storyboard", tmp_path)
    assert sb_type == "photo"
    assert sb_path.suffix == ".jpg"
    assert any("tile=3x3" in " ".join(cmd) for cmd in recorded_cmds)

    gif_path, gif_type = await convert_media(src_vid, "gif", tmp_path, gif_caption="Hello World")
    assert gif_type == "animation"
    assert gif_path.suffix == ".gif"
    assert any("Hello World" in " ".join(cmd) for cmd in recorded_cmds)

    # Split oversized file into sequential chunks
    big = tmp_path / "big_movie.mp4"
    big.write_bytes(b"A" * 2560)
    parts = split_oversized_file(big, tmp_path, 1024)
    assert [p.stat().st_size for p in parts] == [1024, 1024, 512]
    assert b"".join(p.read_bytes() for p in parts) == big.read_bytes()

    # Caption Template Engine + link/mention stripping
    cap = render_custom_caption(
        raw_title="Cool Video by @source_page check https://spam.example.com/123",
        platform="youtube",
        bot_username="MediaPulseBot",
        presets={"strip_source_links": True, "caption_template": "{title} [{platform}] -> {bot}"},
    )
    assert "@source_page" not in cap
    assert "https://spam.example.com" not in cap
    assert "Cool Video by check [youtube] -&gt; @MediaPulseBot" in cap


@pytest.mark.asyncio
async def test_watcher_filters_happy_hour_disk_guard_and_audit_api(db_session_factory, tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:OPS_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    monkeypatch.setenv("TIMEZONE", "UTC")
    monkeypatch.setenv("DOWNLOAD_TEMP_DIR", str(tmp_path))
    monkeypatch.setenv("ADMIN_TOPIC_ALERTS", "12")
    monkeypatch.setenv("ADMIN_CHAT_ID", "-100123")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(222, "hh_user", "HH User")
        w_res = await create_watcher(
            session,
            user_telegram_id=222,
            source_url="https://www.youtube.com/playlist?list=PL123456",
            min_duration_sec=60,
            keyword_filter="review",
        )
        assert w_res["ok"] is True
        filters = w_res["watcher"].filters_json
        assert matches_watcher_filters("iPhone 17 Review", 120, filters) is True
        assert matches_watcher_filters("iPhone 17 Review", 30, filters) is False
        assert matches_watcher_filters("Random Vlog", 300, filters) is False

        # Happy Hour quota window (02:00 - 07:00 UTC)
        await set_happy_hour_config(session, enabled=True, start_hour=2, end_hour=7, mode="free")
        session.add(AdminLog(admin_telegram_id=999, action="test_action", target="sys", details={}))
        await session.commit()

        ent_in = await resolve_entitlements(session, 222, now=datetime(2026, 6, 1, 3, 30, tzinfo=timezone.utc))
        ent_out = await resolve_entitlements(session, 222, now=datetime(2026, 6, 1, 14, 0, tzinfo=timezone.utc))
        assert ent_in.happy_hour_active is True
        assert ent_in.daily_quota == 0  # Free unlimited inside Happy Hour!
        assert ent_out.happy_hour_active is False
        assert ent_out.daily_quota == 3

    # Disk Auto-Guard purges stale folders & alerts admin
    stale = tmp_path / "job_old1"
    stale.mkdir()
    os.utime(stale, (1000, 1000))
    fake_bot = AsyncMock()
    guard_res = await enforce_disk_guard(bot=fake_bot, threshold_pct=0.0, max_age_minutes=1)
    assert guard_res["triggered"] is True
    assert guard_res["purged_dirs"] >= 1
    assert not stale.exists()
    fake_bot.send_message.assert_awaited()

    # Happy Hour & Audit Log Admin APIs
    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    init_data = _build_init_data("123456:OPS_TOKEN", {"id": 999, "first_name": "Admin"})
    headers = {"X-Telegram-Init-Data": init_data}
    async with TestClient(TestServer(app)) as client:
        r_hh = await client.post(
            "/api/admin/happy-hour",
            headers=headers,
            json={"enabled": True, "start_hour": 1, "end_hour": 6, "mode": "half"},
        )
        assert r_hh.status == 200
        assert (await r_hh.json())["mode"] == "half"

        r_logs = await client.get("/api/admin/audit-logs", headers=headers)
        assert r_logs.status == 200
        logs_body = await r_logs.json()
        assert any(item["action"] == "set_happy_hour" for item in logs_body["logs"])

"""Tests for Anti-Ban Fallback Engine, In-Flight Dedup, Canary Check, Power-User Tools, Range CDN, and Daily Streak."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer
from sqlalchemy import select

from bot.common.helpers import extract_all_urls
from bot.config import get_settings
from bot.db.models import Coupon, DownloadJob
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import DownloadContext, DownloadRequest
from bot.downloaders.registry import get_registry
from bot.downloaders.ytdlp_helper import run_ytdlp_pipeline
from bot.services.cloud_export_service import build_signed_export_url
from bot.services.dedup_service import (
    DedupResult,
    build_dedup_key,
    is_dedup_eligible,
    register_inflight_leader,
    resolve_inflight_leader,
    wait_for_inflight_leader,
)
from bot.services.provider_health import run_synthetic_canary_check
from bot.services.streak_service import record_daily_activity
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_ytdlp_pipeline_fails_over_to_fallback_engine(tmp_path, monkeypatch):
    fallback_file = tmp_path / "fallback_video.mp4"
    fallback_file.write_bytes(b"FAKE_MP4")

    async def boom(*args, **kwargs):
        raise RuntimeError("HTTP Error 403: Forbidden")

    async def ok_fallback(*args, **kwargs):
        return fallback_file, {"title": "Recovered Video", "uploader": "Cobalt Fallback", "duration": 12}

    async def passthrough_convert(raw_path: Path, target_format: str, work_dir: Path, **kwargs):
        return raw_path, "video"

    monkeypatch.setattr("bot.downloaders.ytdlp_helper.download_with_ytdlp", boom)
    monkeypatch.setattr("bot.downloaders.fallback_engine.fetch_via_fallback", ok_fallback)
    monkeypatch.setattr("bot.downloaders.ytdlp_helper.convert_media", passthrough_convert)
    monkeypatch.setattr("bot.downloaders.ytdlp_helper.download_thumbnail", AsyncMock(return_value=None))

    ctx = DownloadContext(work_dir=tmp_path)
    req = DownloadRequest(url="https://www.youtube.com/watch?v=dQw4w9WgXcQ", quality="720p", target_format="original")

    async def noop_progress(pct: int, stage: str) -> None:
        return None

    res = await run_ytdlp_pipeline(
        req.url,
        req,
        ctx,
        noop_progress,
        format_spec="best",
        default_title="YT",
    )
    assert res.file_path == fallback_file
    assert res.title == "Recovered Video"
    assert res.media_type == "video"


@pytest.mark.asyncio
async def test_inflight_dedup_coordinator_and_repo_exclusion(db_session_factory):
    async with db_session_factory() as session:
        repo = DownloadRepository(session)
        await repo.create_job(
            job_uid="leader1",
            user_telegram_id=101,
            platform="youtube",
            source_url="https://youtu.be/abc",
            quality="720p",
            target_format="original",
        )
        await repo.create_job(
            job_uid="follower1",
            user_telegram_id=102,
            platform="youtube",
            source_url="https://youtu.be/abc",
            quality="720p",
            target_format="original",
        )
        await repo.create_job(
            job_uid="adult1",
            user_telegram_id=103,
            platform="adult_18",
            source_url="https://example.com/18",
            quality="best",
            target_format="original",
        )
        await session.commit()

        found = await repo.find_inflight_duplicate("youtube", "https://youtu.be/abc", "720p", "original", "follower1")
        assert found is not None
        assert found.job_uid == "leader1"

        assert await repo.find_inflight_duplicate("adult_18", "https://example.com/18", "best", "original", "other") is None

    assert is_dedup_eligible("youtube", {}) is True
    assert is_dedup_eligible("adult_18", {}) is False
    assert is_dedup_eligible("youtube", {"watermark_text": "@mych"}) is False

    key = build_dedup_key("youtube", "https://youtu.be/abc", "720p", "original")
    assert register_inflight_leader(key) is True
    assert register_inflight_leader(key) is False  # Already claimed

    async def finish_leader():
        await asyncio.sleep(0.05)
        resolve_inflight_leader(
            key,
            DedupResult(telegram_file_id="TG_FID_SHARED", media_type="video", file_size_bytes=4200, title="Shared"),
        )

    task = asyncio.create_task(finish_leader())
    shared = await wait_for_inflight_leader(db_session_factory, "leader1", key, timeout_sec=2.0)
    await task
    assert shared is not None
    assert shared.telegram_file_id == "TG_FID_SHARED"


@pytest.mark.asyncio
async def test_synthetic_canary_health_check(db_session_factory):
    async with db_session_factory() as session:
        await get_registry().sync_db_configs(session)
        await session.commit()

        async def fake_probe(url: str):
            if "youtube.com" in url:
                return False, "HTTP 503 Blocked"
            return True, "HTTP 200"

        fake_bot = AsyncMock()
        results = await run_synthetic_canary_check(session, bot=fake_bot, probe_fn=fake_probe)
        await session.commit()

        assert results["youtube"]["ok"] is False
        assert results["instagram"]["ok"] is True

        yt_cfg = await SessionPoolRepository(session).get_provider("youtube")
        assert yt_cfg is not None
        assert yt_cfg.consecutive_failures == 1


@pytest.mark.asyncio
async def test_canary_check_deletes_previous_alert_message(db_session_factory, monkeypatch):
    from bot.services.provider_health import _LAST_CANARY_MSG_IDS

    _LAST_CANARY_MSG_IDS.clear()
    monkeypatch.setattr(get_settings(), "ADMIN_CHAT_ID", -100777888)

    async def always_fail_probe(url: str):
        if "reddit.com" in url:
            return False, "HTTP 403"
        return True, "HTTP 200"

    async with db_session_factory() as session:
        await get_registry().sync_db_configs(session)
        await session.commit()

        fake_bot = AsyncMock()
        fake_bot.send_message.side_effect = [SimpleNamespace(message_id=101), SimpleNamespace(message_id=102)]

        await run_synthetic_canary_check(session, bot=fake_bot, probe_fn=always_fail_probe)
        await run_synthetic_canary_check(session, bot=fake_bot, probe_fn=always_fail_probe)
        fake_bot.delete_message.assert_awaited_once_with(-100777888, 101)
        assert _LAST_CANARY_MSG_IDS[-100777888] == 102


def test_extract_all_urls_deduplicates_and_cleans_tracking():
    raw = (
        "Check these out:\n"
        "https://www.instagram.com/reel/ABC/?igsh=xyz123\n"
        "https://www.instagram.com/reel/ABC/?utm_source=ig\n"
        "https://youtu.be/dQw4w9WgXcQ?si=track99,\n"
    )
    urls = extract_all_urls(raw, limit=10)
    assert urls == [
        "https://www.instagram.com/reel/ABC/",
        "https://youtu.be/dQw4w9WgXcQ",
    ]


@pytest.mark.asyncio
async def test_public_export_supports_http_range_partial_content(db_session_factory, monkeypatch, tmp_path):
    monkeypatch.setenv("BOT_TOKEN", "123456:RANGE_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[777]")
    monkeypatch.setenv("WEB_APP_URL", "https://tma.example.com")
    get_settings.cache_clear()

    payload_bytes = b"0123456789ABCDEF"
    cached_file = tmp_path / "cached.mp4"
    cached_file.write_bytes(payload_bytes)
    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    monkeypatch.setattr("bot.web.routes_user._ensure_cached_telegram_file", AsyncMock(return_value=cached_file))

    async with db_session_factory() as session:
        await DownloadRepository(session).create_job(
            job_uid="jobrange1",
            user_telegram_id=777,
            platform="youtube",
            source_url="https://youtu.be/range",
            quality="720p",
            target_format="mp4",
        )
        job = (await session.execute(select(DownloadJob).where(DownloadJob.job_uid == "jobrange1"))).scalar_one()
        job.telegram_file_id = "TG_FILE_1"
        job.media_type = "video"
        job.status = "done"
        await session.commit()

    signed = build_signed_export_url("jobrange1")
    rel_url = "/" + signed.split("://", 1)[1].split("/", 1)[1]

    async with TestClient(TestServer(app)) as client:
        r_full = await client.get(rel_url)
        assert r_full.status == 200
        assert r_full.headers.get("Accept-Ranges") == "bytes"
        assert await r_full.read() == payload_bytes

        r_part = await client.get(rel_url, headers={"Range": "bytes=4-9"})
        assert r_part.status == 206
        assert r_part.headers.get("Content-Range") == "bytes 4-9/16"
        assert await r_part.read() == b"456789"

        r_bad = await client.get(rel_url, headers={"Range": "bytes=999-1005"})
        assert r_bad.status == 416


@pytest.mark.asyncio
async def test_daily_streak_milestones_and_me_api(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:STREAK_TOKEN")
    monkeypatch.setenv("TIMEZONE", "UTC")
    get_settings.cache_clear()

    base = datetime.now(timezone.utc) - timedelta(days=29)
    fake_bot = AsyncMock()

    async with db_session_factory() as session:
        user = await UserRepository(session).get_or_create(888, "streak_user", "Streak User")
        # Consecutive 30 days
        rewards = []
        for day_idx in range(30):
            res = await record_daily_activity(
                session,
                user,
                bot=fake_bot,
                now=base + timedelta(days=day_idx),
            )
            if res["reward"]:
                rewards.append(res["reward"])
        await session.commit()

        assert [r["milestone_days"] for r in rewards] == [3, 7, 30]
        assert user.extra_quota_balance == 3 + 10 + 50  # 63 extra downloads!
        coupon_code = rewards[-1]["coupon_code"]
        assert coupon_code is not None
        coupon = (await session.execute(select(Coupon).where(Coupon.code == coupon_code))).scalar_one()
        assert coupon.discount_percent == 30
        assert coupon.max_uses == 1

    # Verify /api/user/me exposes streak object
    app = create_web_app(session_factory=db_session_factory, bot=SimpleNamespace(me=AsyncMock()), cache=None)
    init_data = _build_init_data("123456:STREAK_TOKEN", {"id": 888, "first_name": "Streak"})
    async with TestClient(TestServer(app)) as client:
        r_me = await client.get("/api/user/me", headers={"X-Telegram-Init-Data": init_data})
        assert r_me.status == 200
        body = await r_me.json()
        assert body["streak"]["days"] == 30
        assert body["streak"]["best"] == 30
        assert body["streak"]["latest_coupon"] is not None

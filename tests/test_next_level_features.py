"""Tests for direct file downloader, multi-force-join sponsors, gift codes, milestones, audio FX, and cloud export."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import parse_qs, urlparse

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.media_pipeline import build_audio_fx_filter, convert_media
from bot.downloaders.providers.direct_file import is_safe_public_url
from bot.downloaders.registry import DownloaderRegistry
from bot.services.cloud_export_service import build_signed_export_url, verify_export_token
from bot.services.menu import add_sponsor_channel, delete_sponsor_channel, get_unjoined_channels
from bot.services.referral_service import (
    apply_referral_signup,
    create_gift_code,
    get_referral_summary,
    redeem_gift_code,
)
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_direct_file_fallback_and_ssrf_guard():
    reg = DownloaderRegistry()
    reg.discover_builtin()

    # Social links still resolve to their primary plugin, never shadowed by direct_file
    assert reg.match_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ").platform_id == "youtube"
    # Direct downloadable links fall back cleanly to direct_file
    matched = reg.match_url("https://cdn.example.com/assets/episode_1.mp4?token=abc")
    assert matched is not None
    assert matched.platform_id == "direct_file"

    # SSRF guards block private/loopback/local hosts
    assert is_safe_public_url("http://127.0.0.1/secret.mp4") is False
    assert is_safe_public_url("http://10.0.0.5/backup.zip") is False
    assert is_safe_public_url("http://localhost:8080/test.pdf") is False
    assert is_safe_public_url("ftp://example.com/test.mp4") is False


@pytest.mark.asyncio
async def test_multi_force_join_sponsors(db_session_factory, monkeypatch):
    monkeypatch.setenv("REQUIRED_CHANNEL", "")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    bot = AsyncMock()
    left_member = MagicMock()
    left_member.status = "left"
    joined_member = MagicMock()
    joined_member.status = "member"

    async with db_session_factory() as session:
        sp = await add_sponsor_channel(session, title="Sponsor 1", chat_id="@sponsor_one")
        await session.commit()

        bot.get_chat_member = AsyncMock(return_value=left_member)
        missing = await get_unjoined_channels(bot, 1234, session)
        assert len(missing) == 1
        assert missing[0]["chat_id"] == "@sponsor_one"

        # Admins bypass gate
        assert await get_unjoined_channels(bot, 999, session) == []

        # Joined user passes
        bot.get_chat_member = AsyncMock(return_value=joined_member)
        assert await get_unjoined_channels(bot, 1234, session) == []

        assert await delete_sponsor_channel(session, sp["id"]) is True


@pytest.mark.asyncio
async def test_gift_codes_and_referral_milestones(db_session_factory):
    async with db_session_factory() as session:
        repo = UserRepository(session)
        inviter = await repo.get_or_create(5001, username="hero")
        await create_gift_code(session, "NOWRUZ", bonus_downloads=5, bonus_days=3, max_uses=10)
        await session.commit()

        # Redeem gift code once
        res = await redeem_gift_code(session, 5001, "nowruz")
        assert res["ok"] is True
        await session.refresh(inviter)
        assert inviter.extra_quota_balance == 5

        # Duplicate redemption blocked
        dup = await redeem_gift_code(session, 5001, "NOWRUZ")
        assert dup["ok"] is False

        # Trigger 5-invite referral milestone (+10 extra downloads automatically)
        for i in range(5):
            friend = await repo.get_or_create(6000 + i)
            await apply_referral_signup(session, friend, 5001)
        await session.commit()

        summary = await get_referral_summary(session, 5001, "MediaPulseBot")
        assert summary["invited_count"] == 5
        assert summary["milestones"][0]["reached"] is True
        assert summary["milestones"][0]["claimed"] is True
        await session.refresh(inviter)
        # Initial 5 gift + 5*(3 per invite) + 10 milestone bonus = 30
        assert inviter.extra_quota_balance >= 30


@pytest.mark.asyncio
async def test_audio_fx_and_logo_overlay_pipeline(tmp_path):
    assert "c0-c1" in (build_audio_fx_filter("karaoke") or "")
    assert "asetrate" in (build_audio_fx_filter("nightcore") or "")
    assert "aecho" in (build_audio_fx_filter("slowed_reverb") or "")
    assert "bass=g=8" in (build_audio_fx_filter("bass_boost") or "")

    src = tmp_path / "song.mp3"
    src.write_bytes(b"mp3")
    vid = tmp_path / "clip.mp4"
    vid.write_bytes(b"mp4")
    logo = tmp_path / "logo.png"
    logo.write_bytes(b"png")

    recorded: list[list[str]] = []

    async def _fake_ffmpeg(args: list[str]) -> None:
        recorded.append(args)
        Path(args[-1]).write_bytes(b"out")

    with (
        patch("bot.downloaders.media_pipeline._run_ffmpeg", side_effect=_fake_ffmpeg),
        patch("bot.downloaders.media_pipeline.embed_audio_metadata"),
    ):
        out_audio, mtype_a = await convert_media(src, "mp3", tmp_path, audio_fx="karaoke")
        out_vid, mtype_v = await convert_media(vid, "mp4", tmp_path, overlay_logo_path=logo)

    assert mtype_a == "audio"
    assert mtype_v == "video"
    assert any("pan=stereo" in " ".join(c) for c in recorded)
    assert any("overlay=W-w-16:H-h-16" in " ".join(c) for c in recorded)


@pytest.mark.asyncio
async def test_cloud_export_and_admin_growth_routes(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[111]")
    get_settings.cache_clear()

    signed = build_signed_export_url("job-xyz", ttl_seconds=600)
    qs = parse_qs(urlparse(signed).query)
    assert verify_export_token("job-xyz", qs["exp"][0], qs["sig"][0]) is True
    assert verify_export_token("other-job", qs["exp"][0], qs["sig"][0]) is False

    fake_bot = AsyncMock()
    fake_file = MagicMock()
    fake_file.file_path = "docs/out.mp4"
    fake_bot.get_file = AsyncMock(return_value=fake_file)

    async def _fake_dl(_path, destination):
        destination.write(b"EXPORT-VIDEO")

    fake_bot.download_file = AsyncMock(side_effect=_fake_dl)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(111, username="admin")
        dl = DownloadRepository(session)
        job = await dl.create_job("exp-1", 111, "direct_file", "https://cdn.example.com/a.mp4", target_format="mp4")
        await dl.mark_status(job, "done", progress=100, telegram_file_id="FID_EXP", media_type="video")
        await session.commit()

    async with TestClient(TestServer(app)) as client:
        headers = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 111, "first_name": "Admin"})}

        # Admin creates sponsor + gift code, user redeems
        r_sp = await client.post("/api/admin/sponsors", headers=headers, json={"title": "Main", "chat_id": "@main"})
        assert r_sp.status == 200
        sp_id = (await r_sp.json())["sponsor"]["id"]

        r_gf = await client.post(
            "/api/admin/gifts",
            headers=headers,
            json={"code": "VIPBONUS", "bonus_downloads": 7, "bonus_days": 0},
        )
        assert r_gf.status == 200

        r_redeem = await client.post("/api/user/gifts/redeem", headers=headers, json={"code": "VIPBONUS"})
        assert r_redeem.status == 200
        assert (await r_redeem.json())["bonus_downloads"] == 7

        # Export & signed download URL
        r_exp = await client.post("/api/user/jobs/exp-1/export", headers=headers)
        assert r_exp.status == 200
        dl_url = (await r_exp.json())["download_url"]
        rel_path = dl_url[dl_url.find("/api/public/export/"):]
        r_pub = await client.get(rel_path)
        assert r_pub.status == 200
        assert await r_pub.read() == b"EXPORT-VIDEO"

        r_del_sp = await client.delete(f"/api/admin/sponsors/{sp_id}", headers=headers)
        assert (await r_del_sp.json())["ok"] is True

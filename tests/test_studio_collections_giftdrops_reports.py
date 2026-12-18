"""Tests for Creative Studio, Quality Size Estimator, Collections, Gift Drops, Cloud Sync & Dual-Sided Reporting."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

from bot.config import get_settings
from bot.db.models import MediaCache
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.ytdlp_helper import estimate_quality_sizes
from bot.services.achievements_service import compute_user_badges, render_wrapped_stats_card
from bot.services.cloud_export_service import sync_file_to_cloud_url
from bot.services.creative_studio import (
    article_to_podcast,
    create_photo_slideshow_reel,
    infer_media_tags,
    render_cover_card,
)
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_creative_tags_size_estimator_and_cover_card(tmp_path):
    tags = infer_media_tags("podcasts", "mp3", title="Daily Tech Podcast", duration_sec=45)
    assert "#podcasts" in tags
    assert "#پادکست" in tags
    assert "#موزیک" in tags

    sizes = estimate_quality_sizes({
        "duration": 120,
        "formats": [
            {"height": 1080, "vcodec": "avc1", "acodec": "none", "filesize": 30 * 1024 * 1024},
            {"height": 720, "vcodec": "avc1", "acodec": "none", "filesize": 15 * 1024 * 1024},
            {"vcodec": "none", "acodec": "mp4a", "filesize": 3 * 1024 * 1024},
        ],
    })
    assert sizes["1080p"] == 33.0
    assert sizes["720p"] == 18.0
    assert sizes["audio"] == 3.0

    src_img = tmp_path / "src.jpg"
    Image.new("RGB", (640, 360), (40, 80, 120)).save(src_img)
    out_cover = tmp_path / "cover.jpg"
    render_cover_card(src_img, "MediaPulse Cover", "Subtitle Here", out_cover)
    assert out_cover.exists()
    with Image.open(out_cover) as im:
        assert im.size == (1280, 720)


@pytest.mark.asyncio
async def test_slideshow_reel_and_article_podcast_ssrf(tmp_path, monkeypatch):
    cmds: list[list[str]] = []

    async def fake_ffmpeg(args: list[str]) -> None:
        cmds.append(args)
        Path(args[-1]).write_bytes(b"MP4_REEL")

    monkeypatch.setattr("bot.services.creative_studio._run_ffmpeg", fake_ffmpeg)
    img1 = tmp_path / "1.jpg"
    img2 = tmp_path / "2.jpg"
    Image.new("RGB", (400, 400), (20, 20, 20)).save(img1)
    Image.new("RGB", (400, 400), (60, 60, 60)).save(img2)

    out_mp4 = await create_photo_slideshow_reel([img1, img2], tmp_path, seconds_per_photo=2.5)
    assert out_mp4.exists()
    assert (tmp_path / "slides.txt").exists()

    with pytest.raises(ValueError):
        await article_to_podcast("http://127.0.0.1/secret", tmp_path)

    ssrf_res = await sync_file_to_cloud_url(b"data", "http://169.254.169.254/latest")
    assert ssrf_res["ok"] is False


@pytest.mark.asyncio
async def test_collections_gift_drops_badges_and_dual_reports(db_session_factory, tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:DUAL_REPORT_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        creator = await UserRepository(session).get_or_create(101, "creator", "Creator")
        await UserRepository(session).get_or_create(202, "claimer", "Claimer")
        await WalletRepository(session).adjust_balance(creator.telegram_id, 20_000, kind="topup", note="seed")

        dl_repo = DownloadRepository(session)
        for idx in range(3):
            j = await dl_repo.create_job(
                job_uid=f"job_{idx}",
                user_telegram_id=creator.telegram_id,
                platform="youtube" if idx < 2 else "spotify",
                source_url=f"https://example.com/{idx}",
                quality="720p",
                target_format="mp3" if idx == 2 else "mp4",
                title=f"Track {idx}",
            )
            j.status = "done"
            j.media_type = "audio" if idx == 2 else "video"
            j.telegram_file_id = f"FID_{idx}"
            j.file_size_bytes = 5_000_000

        session.add(
            MediaCache(
                platform="youtube",
                media_key="cached_1",
                quality="720p",
                target_format="mp4",
                media_type="video",
                telegram_file_id="FID_CACHED",
                file_size_bytes=10_000_000,
                title="Popular Cached",
                hits=4,
            )
        )
        await session.commit()

    # Badges & Wrapped card unit check
    badges = compute_user_badges({"audio_downloads": 12, "video_downloads": 2, "streak_best": 7, "completed_downloads": 14})
    earned_ids = {b["id"] for b in badges if b["earned"]}
    assert "music_hunter" in earned_ids
    assert "streak_keeper" in earned_ids
    assert "video_master" not in earned_ids

    wrapped = tmp_path / "wrap.png"
    render_wrapped_stats_card("creator", "MediaPulse", {"completed_downloads": 14, "total_bytes": 15_000_000, "streak_best": 7, "top_platforms": [{"platform": "youtube"}], "badges": badges}, wrapped)
    with Image.open(wrapped) as im:
        assert im.size == (1080, 1080)

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    h_creator = {"X-Telegram-Init-Data": _build_init_data("123456:DUAL_REPORT_TOKEN", {"id": 101, "first_name": "Creator"})}
    h_claimer = {"X-Telegram-Init-Data": _build_init_data("123456:DUAL_REPORT_TOKEN", {"id": 202, "first_name": "Claimer"})}
    h_admin = {"X-Telegram-Init-Data": _build_init_data("123456:DUAL_REPORT_TOKEN", {"id": 999, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        # Collections CRUD + toggle item
        r_col = await client.post("/api/user/collections", headers=h_creator, json={"name": "Car Playlist"})
        assert r_col.status == 200
        col_id = (await r_col.json())["collection"]["id"]

        r_tog = await client.post(f"/api/user/collections/{col_id}/toggle", headers=h_creator, json={"job_uid": "job_0"})
        assert r_tog.status == 200
        assert (await r_tog.json())["added"] is True

        # Gift Drop Create -> Claim -> Double-Claim Blocked
        r_drop = await client.post("/api/user/gift-drops", headers=h_creator, json={"downloads_per_claim": 4, "max_claims": 2})
        assert r_drop.status == 200
        drop_code = (await r_drop.json())["drop"]["code"]

        r_claim = await client.post("/api/user/gift-drops/claim", headers=h_claimer, json={"code": drop_code})
        assert r_claim.status == 200
        assert (await r_claim.json())["downloads_added"] == 4

        r_dup = await client.post("/api/user/gift-drops/claim", headers=h_claimer, json={"code": drop_code})
        assert r_dup.status == 400

        # User Reporting API + CSV + Wrapped PNG
        r_urep = await client.get("/api/user/reports?days=14", headers=h_creator)
        assert r_urep.status == 200
        urep_body = await r_urep.json()
        assert urep_body["completed_downloads"] == 3
        assert urep_body["total_bytes"] == 15_000_000
        assert urep_body["period_avg_bytes"] == 5_000_000
        assert urep_body["period_largest_bytes"] == 5_000_000
        assert urep_body["period_success_rate_pct"] == 100.0
        assert len(urep_body["hourly_series"]) == 24
        assert "iso_date" in urep_body["daily_series"][0]
        assert any(p["platform"] == "youtube" for p in urep_body["period_top_platforms"])

        r_ucsv = await client.get("/api/user/reports/export.csv?days=14", headers=h_creator)
        assert r_ucsv.status == 200
        csv_text = (await r_ucsv.read()).decode("utf-8-sig")
        assert "job_0" in csv_text

        r_card = await client.get("/api/user/reports/card", headers=h_creator)
        assert r_card.status == 200
        card_img = Image.open(BytesIO(await r_card.read()))
        assert card_img.size == (1080, 1080)

        # Admin Detailed Report + CSV Export
        r_arep = await client.get("/api/admin/reports/detailed", headers=h_admin)
        assert r_arep.status == 200
        arep = await r_arep.json()
        assert arep["cache_savings"]["total_cache_hits"] == 3
        assert arep["cache_savings"]["saved_bytes_estimate"] == 30_000_000
        assert any(p["platform"] == "youtube" for p in arep["platform_breakdown"])

        r_acsv = await client.get("/api/admin/reports/export.csv", headers=h_admin)
        assert r_acsv.status == 200
        assert "youtube" in (await r_acsv.read()).decode("utf-8-sig")

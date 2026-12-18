"""Tests for scheduled channel publisher, BG remover, OCR, proxy rotator, telemetry, PWA webcode auth, and trending."""
from __future__ import annotations

from datetime import timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from aiohttp import FormData
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

from bot.config import get_settings
from bot.db.models import SubscriptionPlan, UserSubscription, utcnow
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.services.channel_publisher_service import (
    cancel_scheduled_post,
    list_scheduled_posts,
    process_due_scheduled_posts_once,
    schedule_channel_post,
)
from bot.services.image_tools import remove_image_background
from bot.services.music_search import search_podcasts
from bot.services.proxy_service import (
    acquire_healthy_proxy,
    add_proxy,
    check_proxy_health,
    delete_proxy,
)
from bot.services.telemetry_service import collect_server_telemetry
from bot.web.auth import issue_web_otp_code
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_scheduled_channel_publisher(db_session_factory):
    bot = AsyncMock()
    sent_msg = MagicMock()
    sent_msg.video.file_id = "FID_SENT"
    bot.send_video = AsyncMock(return_value=sent_msg)

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(4401)
        dl = DownloadRepository(session)
        job = await dl.create_job("pub-1", 4401, "youtube", "https://youtu.be/1", title="Clip 1")
        await dl.mark_status(job, "done", progress=100, telegram_file_id="FID_SRC", media_type="video")
        await session.flush()

        res = await schedule_channel_post(
            session,
            user_telegram_id=4401,
            target_chat_id="@mytestchan",
            job_uid="pub-1",
            publish_at=utcnow() - timedelta(minutes=2),
            caption="🔥 Scheduled post!",
        )
        assert res["ok"] is True
        assert len(await list_scheduled_posts(session, 4401)) == 1

        count = await process_due_scheduled_posts_once(session, bot)
        assert count == 1
        assert bot.send_video.await_count == 1
        assert await cancel_scheduled_post(session, res["post"].id, 4401) is False


@pytest.mark.asyncio
async def test_image_background_remover_and_ocr_api(db_session_factory, tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    # Create sample image with solid white border and colorful center pixel
    src = tmp_path / "sample.png"
    out = tmp_path / "cutout.png"
    im = Image.new("RGB", (20, 20), color=(255, 255, 255))
    im.putpixel((10, 10), (200, 20, 20))
    im.save(src, "PNG")

    await remove_image_background(src, out)
    with Image.open(out) as cutout:
        rgba = cutout.convert("RGBA")
        assert rgba.getpixel((0, 0))[3] == 0  # Corner transparent
        assert rgba.getpixel((10, 10))[3] > 200  # Foreground opaque

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(501)
        ai_plan = SubscriptionPlan(
            slug="ai_test",
            name_fa="تست هوش مصنوعی",
            name_en="AI Test",
            duration_days=30,
            price_toman=50_000,
            daily_quota=20,
            max_file_mb=500,
            max_quality="1080p",
            allow_ai_tools=True,
            is_active=True,
        )
        session.add(ai_plan)
        await session.flush()
        session.add(
            UserSubscription(
                user_telegram_id=501,
                plan_id=ai_plan.id,
                expires_at=utcnow() + timedelta(days=30),
                status="active",
            )
        )
        await session.commit()

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    async with TestClient(TestServer(app)) as client:
        free_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 502})}
        free_form = FormData()
        free_form.add_field("file", src.read_bytes(), filename="sample.png", content_type="image/png")
        r_denied = await client.post("/api/user/tools/removebg", headers=free_hdr, data=free_form)
        assert r_denied.status == 403

        hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 501})}
        form = FormData()
        form.add_field("file", src.read_bytes(), filename="sample.png", content_type="image/png")
        r_bg = await client.post("/api/user/tools/removebg", headers=hdr, data=form)
        assert r_bg.status == 200
        assert r_bg.content_type == "image/png"

        with patch("bot.web.routes_user.extract_text_ocr", new=AsyncMock(return_value="Hello World")):
            form2 = FormData()
            form2.add_field("file", src.read_bytes(), filename="sample.png", content_type="image/png")
            r_ocr = await client.post("/api/user/tools/ocr", headers=hdr, data=form2)
            assert r_ocr.status == 200
            assert (await r_ocr.json())["text"] == "Hello World"


@pytest.mark.asyncio
async def test_proxy_rotator_telemetry_pwa_and_discovery(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[777]")
    get_settings.cache_clear()

    # Proxy rotator round-robin & health check
    async with db_session_factory() as session:
        p1 = await add_proxy(session, "http://1.2.3.4:8080", "ProxyA")
        p2 = await add_proxy(session, "socks5://5.6.7.8:1080", "ProxyB")
        await session.commit()

        assert await acquire_healthy_proxy(session) in ("http://1.2.3.4:8080", "socks5://5.6.7.8:1080")

        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_client = AsyncMock()
        mock_client.__aenter__.return_value = mock_client
        mock_client.get = AsyncMock(return_value=mock_resp)
        with patch("bot.services.proxy_service.httpx.AsyncClient", return_value=mock_client):
            checked = await check_proxy_health(session, p1["id"])
            assert checked is not None and checked["healthy"] is True

        assert await delete_proxy(session, p2["id"]) is True

        # Anonymous trending media
        await UserRepository(session).get_or_create(777)
        dl = DownloadRepository(session)
        j = await dl.create_job("tr-1", 777, "youtube", "https://youtu.be/hit", title="Trending Track")
        await dl.mark_status(j, "done", progress=100)
        await session.commit()

    tel = await collect_server_telemetry()
    assert tel["cpu_cores"] >= 1
    assert tel["disk_free_gb"] >= 0

    # Podcast discovery search mock
    pod_resp = MagicMock()
    pod_resp.raise_for_status = MagicMock()
    pod_resp.json.return_value = {
        "results": [
            {
                "collectionId": 999,
                "collectionName": "Tech Podcast",
                "artistName": "Host",
                "collectionViewUrl": "https://podcasts.apple.com/us/podcast/tech/id999",
            }
        ]
    }
    pod_client = AsyncMock()
    pod_client.__aenter__.return_value = pod_client
    pod_client.get = AsyncMock(return_value=pod_resp)
    with patch("bot.services.music_search.httpx.AsyncClient", return_value=pod_client):
        hits = await search_podcasts("tech")
        assert len(hits) == 1
        assert hits[0].kind == "podcast"

    # PWA /webcode OTP -> WebToken authentication
    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    code = await issue_web_otp_code(None, {"id": 777, "first_name": "WebUser"})

    async with TestClient(TestServer(app)) as client:
        r_login = await client.post("/api/auth/webcode", json={"code": code})
        assert r_login.status == 200
        web_token = (await r_login.json())["token"]

        r_me = await client.get("/api/user/me", headers={"Authorization": f"WebToken {web_token}"})
        assert r_me.status == 200
        assert (await r_me.json())["is_admin"] is True

        r_trend = await client.get("/api/user/trending", headers={"Authorization": f"WebToken {web_token}"})
        assert len((await r_trend.json())["trending"]) == 1

        r_manifest = await client.get("/manifest.webmanifest")
        assert r_manifest.status == 200

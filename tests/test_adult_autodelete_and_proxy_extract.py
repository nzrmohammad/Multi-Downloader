"""Tests for 30s adult auto-delete / non-caching / protect_content and rotating proxy use during analyze."""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import DownloadResult, MediaMetadata
from bot.services.download_orchestrator import execute_download_job, schedule_auto_delete_message
from bot.services.proxy_service import add_proxy
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_adult_self_destruct_skips_cache_and_deletes_message(db_session_factory, tmp_path, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADULT_ENABLED", "true")
    monkeypatch.setenv("ADULT_AUTO_DELETE_SECONDS", "30")
    monkeypatch.setenv("DOWNLOAD_TEMP_DIR", str(tmp_path / "dl"))
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(9501)
        await DownloadRepository(session).create_job(
            "adult-job-1",
            9501,
            "adult_18",
            "https://www.pornhub.com/view_video.php?viewkey=ph123",
            media_id="ph123",
            title="18+ Video",
        )
        await session.commit()

    fake_file = tmp_path / "vid.mp4"
    fake_file.write_bytes(b"video-bytes")

    bot = AsyncMock()
    bot_me = MagicMock()
    bot_me.username = "MediaPulseBot"
    bot.me = AsyncMock(return_value=bot_me)
    sent_msg = MagicMock()
    sent_msg.video.file_id = "ADULT_FID"
    sent_msg.message_id = 777
    bot.send_video = AsyncMock(return_value=sent_msg)

    fake_provider = MagicMock()
    fake_provider.platform_id = "adult_18"
    fake_provider.download = AsyncMock(
        return_value=DownloadResult(file_path=fake_file, media_type="video", title="18+ Video")
    )

    scheduled_delays: list[int] = []

    def _capture_schedule(_bot, chat_id, msg_id, delay_seconds):
        scheduled_delays.append(delay_seconds)
        assert chat_id == 9501
        assert msg_id == 777

    with (
        patch("bot.services.download_orchestrator.get_registry") as reg_mock,
        patch("bot.services.download_orchestrator.schedule_auto_delete_message", side_effect=_capture_schedule),
    ):
        reg_mock.return_value.get.return_value = fake_provider
        await execute_download_job("adult-job-1", db_session_factory, bot)

    # Sent with protect_content=True and 30s auto-delete caption + never cached
    assert bot.send_video.call_args.kwargs["protect_content"] is True
    assert "30 ثانیه" in bot.send_video.call_args.kwargs["caption"]
    assert scheduled_delays == [30]

    async with db_session_factory() as session:
        dl = DownloadRepository(session)
        job = await dl.get_by_uid("adult-job-1")
        assert job is not None
        assert job.telegram_file_id is None
        assert await dl.get_cached_media("adult_18", "ph123", "best", "original") is None

    # Verify real background timer deletes message when triggered
    bot.delete_message = AsyncMock()
    assert schedule_auto_delete_message(bot, 9501, 777, delay_seconds=0) is None
    with patch("bot.services.download_orchestrator.asyncio.sleep", new=AsyncMock()):
        task = schedule_auto_delete_message(bot, 9501, 777, delay_seconds=1)
        assert task is not None
        await task
    assert bot.delete_message.await_count == 1


@pytest.mark.asyncio
async def test_analyze_endpoint_rotates_healthy_proxy(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(9502)
        await add_proxy(session, "socks5://9.8.7.6:1080", "YT-Proxy")
        await session.commit()

    captured_proxy: list[str | None] = []
    fake_provider = MagicMock()
    fake_provider.platform_id = "youtube"
    fake_provider.display_name = "YouTube"
    fake_provider.accent_color = "#FF0000"
    fake_provider.requires_age_verification = False
    fake_provider.capabilities.supported_formats = ("original", "mp4", "mp3")

    async def _fake_extract(url: str, ctx):
        captured_proxy.append(ctx.proxy_url)
        return MediaMetadata(platform="youtube", media_id="abc", title="Sample", source_url=url)

    fake_provider.extract = AsyncMock(side_effect=_fake_extract)

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    async with TestClient(TestServer(app)) as client:
        hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 9502})}
        with patch("bot.web.routes_user.get_registry") as reg_mock:
            reg_mock.return_value.match_url.return_value = fake_provider
            r = await client.post("/api/user/analyze", headers=hdr, json={"url": "https://youtu.be/abc"})
            assert r.status == 200

    assert captured_proxy == ["socks5://9.8.7.6:1080"]

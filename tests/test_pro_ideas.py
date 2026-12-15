"""Tests for subtitle burn-in, dual SRT merge, video sticker delivery, auto-watchers, audio stream, and fair queue cap."""
from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import urlencode

import pytest

from bot.config import get_settings
from bot.db.models import WatchSubscription, utcnow
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import MediaMetadata, PlaylistEntry
from bot.downloaders.media_pipeline import build_subtitle_filter, convert_media
from bot.downloaders.ytdlp_helper import merge_dual_srt
from bot.handlers.downloader import QueueCapError, enqueue_download
from bot.services.watcher_service import (
    create_watcher,
    delete_watcher,
    list_watchers,
    process_due_watchers_once,
)
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_dual_srt_merge_and_filter_escaping(tmp_path):
    en_srt = "1\n00:00:01,000 --> 00:00:03,000\nHello world\n\n2\n00:00:04,000 --> 00:00:06,000\nSecond line"
    fa_srt = "1\n00:00:01,000 --> 00:00:03,000\nسلام دنیا\n\n2\n00:00:04,000 --> 00:00:06,000\nخط دوم"
    merged = merge_dual_srt(fa_srt, en_srt)
    assert "سلام دنیا\nHello world" in merged
    assert "خط دوم\nSecond line" in merged

    srt_file = tmp_path / "sub:test.srt"
    srt_file.write_text(merged, encoding="utf-8")
    filt = build_subtitle_filter(srt_file)
    assert filt is not None
    assert filt.startswith("subtitles='")
    assert r"\:" in filt


@pytest.mark.asyncio
async def test_video_sticker_convert_returns_sticker_media_type(tmp_path):
    src = tmp_path / "clip.mp4"
    src.write_bytes(b"fake-video")

    async def _fake_ffmpeg(args: list[str]) -> None:
        Path(args[-1]).write_bytes(b"webm-sticker-bytes")

    with patch("bot.downloaders.media_pipeline._run_ffmpeg", side_effect=_fake_ffmpeg):
        out, mtype = await convert_media(src, "webm_sticker", tmp_path)
    assert mtype == "sticker"
    assert out.suffix == ".webm"
    assert out.exists()


@pytest.mark.asyncio
async def test_fair_share_per_user_queue_cap(db_session_factory):
    bot = MagicMock()
    bot.arq_pool = None
    bot.session_factory = None

    async with db_session_factory() as session:
        user_repo = UserRepository(session)
        await user_repo.get_or_create(7001)
        await session.commit()

        # Default QUEUE_CAP_FREE is 2
        await enqueue_download(bot, session, 7001, "youtube", "https://youtu.be/1", "720p", "mp4")
        await enqueue_download(bot, session, 7001, "youtube", "https://youtu.be/2", "720p", "mp4")

        assert await DownloadRepository(session).count_user_active_jobs(7001) == 2

        with pytest.raises(QueueCapError):
            await enqueue_download(bot, session, 7001, "youtube", "https://youtu.be/3", "720p", "mp4")

        # VIP priority user cap allows 3rd concurrent item (QUEUE_CAP_VIP = 5)
        uid3 = await enqueue_download(
            bot, session, 7001, "youtube", "https://youtu.be/3", "1080p", "mp4", priority=True
        )
        assert uid3


@pytest.mark.asyncio
async def test_watch_subscriptions_crud_and_scheduler(db_session_factory):
    bot = MagicMock()
    bot.arq_pool = None
    bot.session_factory = None

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(8001)
        await session.commit()

        res = await create_watcher(
            session,
            user_telegram_id=8001,
            source_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            label="My Watch",
            interval_hours=6,
        )
        assert res["ok"] is True
        w: WatchSubscription = res["watcher"]
        assert len(await list_watchers(session, 8001)) == 1

        # Force due immediately and trigger process_due_watchers_once
        w.next_run_at = utcnow() - timedelta(minutes=5)
        await session.flush()

        fake_meta = MediaMetadata(
            platform="youtube",
            media_id="dQw4w9WgXcQ",
            title="New Episode",
            source_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            entries=[PlaylistEntry(id="ep_99", title="Episode 99", url="https://www.youtube.com/watch?v=ep99")],
        )
        fake_provider = MagicMock()
        fake_provider.platform_id = "youtube"
        fake_provider.extract = AsyncMock(return_value=fake_meta)

        with patch("bot.services.watcher_service.get_registry") as reg_mock:
            reg_mock.return_value.get.return_value = fake_provider
            triggered = await process_due_watchers_once(session, bot)

        assert triggered == 1
        assert w.last_seen_id == "ep_99"
        assert await delete_watcher(session, w.id, 8001) is True
        assert await list_watchers(session, 8001) == []


@pytest.mark.asyncio
async def test_web_api_watchers_and_audio_stream(db_session_factory, monkeypatch):
    from aiohttp.test_utils import TestClient, TestServer

    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    fake_file = MagicMock()
    fake_file.file_path = "music/track.mp3"
    fake_bot.get_file = AsyncMock(return_value=fake_file)

    async def _fake_dl(_path, destination):
        destination.write(b"ID3-fake-mp3-audio")

    fake_bot.download_file = AsyncMock(side_effect=_fake_dl)
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(9001, username="listener")
        dl = DownloadRepository(session)
        job = await dl.create_job("stream-1", 9001, "soundcloud", "https://soundcloud.com/a/b", target_format="mp3")
        await dl.mark_status(job, "done", progress=100, telegram_file_id="FILE_123", media_type="audio")
        await session.commit()

    async with TestClient(TestServer(app)) as client:
        init_data = _build_init_data("123456:TEST_TOKEN", {"id": 9001, "first_name": "Listener"})
        headers = {"X-Telegram-Init-Data": init_data}

        # Watchers API CRUD
        r_create = await client.post(
            "/api/user/watchers",
            headers=headers,
            json={"source_url": "https://youtu.be/dQw4w9WgXcQ", "label": "Fav", "interval_hours": 12},
        )
        assert r_create.status == 200
        wid = (await r_create.json())["id"]

        r_list = await client.get("/api/user/watchers", headers=headers)
        assert len((await r_list.json())["watchers"]) == 1

        r_del = await client.delete(f"/api/user/watchers/{wid}", headers=headers)
        assert (await r_del.json())["ok"] is True

        # Stream endpoint via ?initData= query auth
        r_stream = await client.get(f"/api/user/jobs/stream-1/stream?{urlencode({'initData': init_data})}")
        assert r_stream.status == 200
        assert r_stream.content_type == "audio/mpeg"
        assert await r_stream.read() == b"ID3-fake-mp3-audio"

        # Wrong owner cannot stream
        other_init = _build_init_data("123456:TEST_TOKEN", {"id": 9999, "first_name": "Other"})
        r_forbidden = await client.get(f"/api/user/jobs/stream-1/stream?{urlencode({'initData': other_init})}")
        assert r_forbidden.status == 404

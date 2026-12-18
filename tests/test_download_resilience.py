"""Unit tests for hardened yt-dlp options, multi-instance fallback, FFmpeg safety, and resilience loops."""
from __future__ import annotations

from pathlib import Path

import pytest
from PIL import Image

from bot.downloaders.base import DownloadContext
from bot.downloaders.fallback_engine import _split_instance_urls
from bot.downloaders.media_pipeline import _even_dims_vf, _normalize_jpeg_cover_bytes
from bot.downloaders.session_pool import InstagramSessionManager
from bot.downloaders.userbot_pool import TelegramUserbotPool
from bot.downloaders.ytdlp_helper import _build_ytdlp_base_opts, is_youtube_url
from bot.services.download_orchestrator import format_download_error, run_with_resilience
from bot.services.proxy_service import add_proxy, is_auth_or_session_error, is_ip_block_error


def test_ytdlp_hardened_opts_and_youtube_clients(tmp_path: Path):
    direct_opts = _build_ytdlp_base_opts(
        target_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        max_filesize_bytes=50 * 1024 * 1024,
    )
    assert direct_opts["source_address"] == "0.0.0.0"  # nosec B104
    assert direct_opts["fragment_retries"] == 10
    assert direct_opts["max_filesize"] == 50 * 1024 * 1024
    assert direct_opts["extractor_args"]["youtube"]["player_client"] == ["android_vr", "ios", "web"]
    assert is_youtube_url("https://youtu.be/dQw4w9WgXcQ")

    cookie_file = tmp_path / "yt_cookies.txt"
    cookie_file.write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")
    proxied_opts = _build_ytdlp_base_opts(
        cookies_file=cookie_file,
        proxy_url="socks5://1.2.3.4:1080",
        target_url="https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    )
    assert "source_address" not in proxied_opts
    assert proxied_opts["proxy"] == "socks5://1.2.3.4:1080"
    assert proxied_opts["extractor_args"]["youtube"]["player_client"] == ["web", "ios"]


def test_proxy_and_auth_error_detection_and_fallback_list():
    assert is_ip_block_error("HTTP Error 429: Too Many Requests")
    assert is_ip_block_error("ERROR: Unable to download webpage: timed out")
    assert is_auth_or_session_error("Instagram sent login_required challenge")
    assert not is_auth_or_session_error("Unsupported URL")
    assert _split_instance_urls(" https://c1.example , https://c2.example ") == [
        "https://c1.example",
        "https://c2.example",
    ]
    assert format_download_error(RuntimeError("Sign in to confirm you're not a bot")) == "Error · Bot Check"


def test_ffmpeg_even_dimensions_and_webp_cover_normalization(tmp_path: Path):
    assert "scale=trunc(iw/2)*2:trunc(ih/2)*2" in _even_dims_vf(None)
    assert _even_dims_vf("drawtext=text='hi'").startswith("drawtext=text='hi',scale=trunc(iw/2)*2")

    webp_path = tmp_path / "cover.jpg"
    Image.new("RGBA", (32, 32), (20, 40, 80, 255)).save(webp_path, format="WEBP")
    jpeg_bytes = _normalize_jpeg_cover_bytes(webp_path)
    assert jpeg_bytes is not None
    assert jpeg_bytes[:2] == b"\xff\xd8"


@pytest.mark.asyncio
async def test_resilience_rotates_proxy_and_fails_over_ig_session(db_session_factory, tmp_path: Path):
    async with db_session_factory() as session:
        await add_proxy(session, "http://8.8.8.8:8080", "p1")
        await add_proxy(session, "http://8.8.4.4:8080", "p2")
        mgr = InstagramSessionManager(session)
        await mgr.save_user_personal_session(901, "expired_personal_sid", "user901")
        pooled = await mgr.add_ig_session_raw if hasattr(mgr, "add_ig_session_raw") else await mgr.add_admin_session(
            "pool-1", "poolacc", "pooled_sid"
        )
        await session.commit()

        attempts: list[tuple[str | None, str | None]] = []

        async def _op(active_ctx: DownloadContext) -> str:
            cookie_val = active_ctx.cookies_file.read_text(encoding="utf-8") if active_ctx.cookies_file else ""
            attempts.append((active_ctx.proxy_url, cookie_val))
            if len(attempts) == 1:
                raise RuntimeError("Instagram: login_required")
            if len(attempts) == 2:
                raise RuntimeError("HTTP Error 429: Too Many Requests")
            return "ok"

        ctx = DownloadContext(work_dir=tmp_path)
        result, used_ig_id = await run_with_resilience(
            session=session,
            platform_id="instagram",
            work_dir=tmp_path,
            user_id=901,
            allow_private_ig=True,
            ctx=ctx,
            operation=_op,
        )
        assert result == "ok"
        assert used_ig_id == pooled.id
        assert len(attempts) == 3
        assert attempts[0][1].strip().endswith("expired_personal_sid")
        assert "pooled_sid" in (attempts[1][1] or "")
        assert attempts[1][0] != attempts[2][0]


@pytest.mark.asyncio
async def test_userbot_pool_marks_failure_and_rotates(db_session_factory):
    async with db_session_factory() as session:
        pool = TelegramUserbotPool(session)
        await pool.add_session("ub-1", "str-1")
        await pool.add_session("ub-2", "str-2")
        await session.commit()

        first = await pool.acquire_with_id()
        assert first is not None
        await pool.report_failure(first[0], "FloodWait 300")
        second = await pool.acquire_with_id(exclude_ids={first[0]})
        assert second is not None
        assert second[0] != first[0]


@pytest.mark.asyncio
async def test_partial_cleanup_dedup_canonicalization_and_user_error_filter(db_session_factory, tmp_path: Path):
    from unittest.mock import AsyncMock

    from bot.downloaders.providers.direct_file import sanitize_filename
    from bot.downloaders.registry import get_registry
    from bot.downloaders.ytdlp_helper import cleanup_partial_files
    from bot.services.dedup_service import build_dedup_key
    from bot.services.provider_health import is_user_caused_error, record_provider_failure

    # 1. Partial yt-dlp artifacts are scrubbed cleanly
    part = tmp_path / "abc.mp4.part"
    ytdl = tmp_path / "abc.mp4.ytdl"
    done = tmp_path / "abc.mp4"
    part.write_bytes(b"123")
    ytdl.write_bytes(b"456")
    done.write_bytes(b"ok")
    cleanup_partial_files(tmp_path)
    assert not part.exists()
    assert not ytdl.exists()
    assert done.exists()

    # 2. Canonical YouTube dedup key matches watch vs shortlink
    assert build_dedup_key("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30", "720p", "original") == (
        build_dedup_key("youtube", "https://youtu.be/dQw4w9WgXcQ?si=xyz", "720p", "original")
    )
    assert sanitize_filename("../../etc/passwd") == "passwd"

    # 3. User-caused errors do not trip provider health alarms
    assert is_user_caused_error("ERROR: Video unavailable. This video has been removed")
    async with db_session_factory() as session:
        await get_registry().sync_db_configs(session)
        await session.commit()
        bot = AsyncMock()
        for _ in range(4):
            status = await record_provider_failure(session, "youtube", "Video unavailable", bot=bot)
            assert status == "healthy"
        assert not bot.send_message.called


@pytest.mark.asyncio
async def test_pinterest_audio_failure_does_not_fallback_to_image(tmp_path: Path, monkeypatch):
    from unittest.mock import AsyncMock

    from bot.downloaders.base import DownloadRequest
    from bot.downloaders.providers.pinterest import PinterestDownloader

    async def boom(*args, **kwargs):
        raise RuntimeError("yt-dlp failed")

    monkeypatch.setattr("bot.downloaders.providers.pinterest.run_ytdlp_pipeline", boom)
    dl = PinterestDownloader()
    with pytest.raises(RuntimeError, match="استخراج صدا"):
        await dl.download(
            DownloadRequest(url="https://www.pinterest.com/pin/123456/", quality="audio", target_format="mp3"),
            DownloadContext(work_dir=tmp_path),
            AsyncMock(),
        )


@pytest.mark.asyncio
async def test_documents_rejects_html_paywall_and_enforces_size_cap(tmp_path: Path):
    import httpx

    from bot.downloaders.providers.direct_file import stream_url_to_file

    def _handler(request: httpx.Request) -> httpx.Response:
        if "html" in str(request.url):
            return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"}, content=b"<html>Login</html>")
        return httpx.Response(200, headers={"content-type": "application/pdf", "content-length": "5000"}, content=b"x" * 5000)

    transport = httpx.MockTransport(_handler)
    async with httpx.AsyncClient(transport=transport) as client:
        with pytest.raises(RuntimeError, match="HTML"):
            await stream_url_to_file(client, "https://example.org/html.pdf", tmp_path / "a.pdf", max_bytes=1024, reject_html=True)
        with pytest.raises(RuntimeError, match="سقف مجاز"):
            await stream_url_to_file(client, "https://example.org/big.pdf", tmp_path / "b.pdf", max_bytes=1024, reject_html=True)


@pytest.mark.asyncio
async def test_twitter_supports_gif_and_adult_html_stream_fallback(tmp_path: Path, monkeypatch):
    from unittest.mock import AsyncMock

    from bot.downloaders.base import DownloadRequest
    from bot.downloaders.providers.adult import AdultMediaDownloader
    from bot.downloaders.providers.twitter import TwitterDownloader

    tw = TwitterDownloader()
    assert "gif" in tw.capabilities.supported_formats

    async def ytdlp_boom(*args, **kwargs):
        raise RuntimeError("403 forbidden")

    async def fake_adult_html(url: str, *, proxy_url=None):
        return ("Sample Adult Title", "https://cdn.example.org/thumb.jpg", ["https://cdn.example.org/video.mp4"])

    async def fake_stream(client, url, dest, **kwargs):
        dest.write_bytes(b"MP4_BYTES")
        return dest

    async def fake_convert(raw_path, target_format, work_dir, **kwargs):
        return raw_path, "video"

    monkeypatch.setattr("bot.downloaders.providers.adult.run_ytdlp_pipeline", ytdlp_boom)
    monkeypatch.setattr("bot.downloaders.providers.adult._extract_adult_html_data", fake_adult_html)
    monkeypatch.setattr("bot.downloaders.providers.adult.stream_url_to_file", fake_stream)
    monkeypatch.setattr("bot.downloaders.providers.adult.download_thumbnail", AsyncMock(return_value=None))
    monkeypatch.setattr("bot.downloaders.providers.adult.convert_media", fake_convert)

    dl = AdultMediaDownloader()
    res = await dl.download(
        DownloadRequest(url="https://www.xvideos.com/video12345/demo", quality="720p", target_format="mp4"),
        DownloadContext(work_dir=tmp_path),
        AsyncMock(),
    )
    assert res.file_path.read_bytes() == b"MP4_BYTES"
    assert res.title == "Sample Adult Title"


def test_error_sanitization_adult_embed_probe_and_twitter_quote():
    from bot.downloaders.providers.adult import AdultMediaDownloader, _adult_probe_urls
    from bot.downloaders.providers.twitter import _normalize_fx_tweet
    from bot.services.download_orchestrator import sanitize_error_for_user

    ph_msg = sanitize_error_for_user(
        "ERROR: [PornHub] ph61236b2a89e8f: Unable to download webpage: HTTP Error 403: Forbidden"
    )
    assert ph_msg == "Error · 403"

    tw_msg = sanitize_error_for_user(
        "ERROR: [twitter] 2133485096229388532: No video could be found in this tweet"
    )
    assert tw_msg == "Error · No Media"

    assert AdultMediaDownloader.display_name == "+18 Media"
    probes = _adult_probe_urls("https://www.pornhub.com/view_video.php?viewkey=ph61236b2a89e8f")
    assert probes[0] == "https://www.pornhub.com/embed/ph61236b2a89e8f"

    norm = _normalize_fx_tweet(
        {
            "id": "123",
            "text": "qt",
            "author": {"screen_name": "u"},
            "quote": {"media": {"videos": [{"url": "https://video.twimg.com/demo.mp4"}]}},
        }
    )
    assert norm is not None
    assert norm["videos"][0]["url"] == "https://video.twimg.com/demo.mp4"


@pytest.mark.asyncio
async def test_resilience_keeps_proxy_and_never_uses_direct_ip(db_session_factory, tmp_path: Path):
    seen_proxies: list[str | None] = []

    async with db_session_factory() as session:
        await add_proxy(session, "socks5://127.0.0.1:40000", "p1")
        await add_proxy(session, "socks5://127.0.0.1:40001", "p2")
        await session.commit()

        async def _op(active_ctx: DownloadContext) -> str:
            seen_proxies.append(active_ctx.proxy_url)
            if active_ctx.proxy_url == "socks5://127.0.0.1:40000":
                raise RuntimeError("HTTP Error 403: Forbidden")
            return "proxy-ok"

        ctx = DownloadContext(work_dir=tmp_path)
        res, _ = await run_with_resilience(
            session=session,
            platform_id="adult_18",
            work_dir=tmp_path,
            user_id=777,
            allow_private_ig=False,
            ctx=ctx,
            operation=_op,
        )
        assert res == "proxy-ok"
        assert None not in seen_proxies


@pytest.mark.asyncio
async def test_resolve_bot_username_retries_and_build_bot_proxy(monkeypatch):
    from types import SimpleNamespace

    from aiogram.exceptions import TelegramNetworkError
    from aiogram.methods import GetMe

    from bot.common.helpers import resolve_bot_username
    from bot.services.download_orchestrator import build_bot_instance

    monkeypatch.setattr("asyncio.sleep", lambda _s: _noop_coro())

    async def _noop_coro():
        return None

    calls = 0

    class _FlakyBot:
        async def me(self):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise TelegramNetworkError(method=GetMe(), message="Connection reset by peer")
            return SimpleNamespace(username="mediapulse_test_bot")

    assert await resolve_bot_username(_FlakyBot()) == "mediapulse_test_bot"
    assert calls == 2

    class _DownBot:
        async def me(self):
            raise TelegramNetworkError(method=GetMe(), message="Connection reset by peer")

    assert await resolve_bot_username(_DownBot()) == ""

    fake_settings = SimpleNamespace(
        TELEGRAM_LOCAL_API_ENABLED=False,
        TELEGRAM_API_URL="",
        TELEGRAM_PROXY_URL="http://gluetun:8888",
        BOT_TOKEN="123456:TEST_TOKEN",
    )
    monkeypatch.setattr("bot.services.download_orchestrator.get_settings", lambda: fake_settings)
    bot = build_bot_instance()
    try:
        assert getattr(bot.session, "_proxy", None) == "http://gluetun:8888"
    finally:
        await bot.session.close()


def test_estimate_quality_sizes_accuracy():
    from bot.downloaders.ytdlp_helper import estimate_quality_sizes

    # Muxed 480p progressive stream should NOT double-count audio or inflate 1080p
    muxed_info = {
        "duration": 3,
        "formats": [
            {"height": 480, "vcodec": "h264", "acodec": "aac", "filesize": 128_000},
            {"vcodec": "none", "acodec": "aac", "filesize": 64_000},
        ],
    }
    sizes = estimate_quality_sizes(muxed_info)
    assert sizes["480p"] == 0.12
    assert sizes["1080p"] == 0.12
    assert sizes["best"] == 0.12
    assert sizes["audio"] == 0.06

    # Bitrate (tbr) fallback when filesize/filesize_approx missing
    bitrate_info = {
        "duration": 10,
        "formats": [
            {"height": 720, "vcodec": "h264", "acodec": "aac", "tbr": 800},
            {"height": 1080, "vcodec": "h264", "acodec": "none", "vbr": 2000},
            {"vcodec": "none", "acodec": "aac", "abr": 128},
        ],
    }
    br_sizes = estimate_quality_sizes(bitrate_info)
    assert br_sizes["720p"] == 0.95
    assert br_sizes["1080p"] == 2.5
    assert br_sizes["audio"] == 0.15

    # Exact vs estimated metadata flags + audio format sizing
    from bot.downloaders.ytdlp_helper import (
        estimate_audio_format_sizes,
        estimate_quality_sizes_with_meta,
    )

    _, mux_exact = estimate_quality_sizes_with_meta(muxed_info)
    assert mux_exact["480p"] is True
    assert mux_exact["best"] is True
    assert mux_exact["audio"] is True

    _, br_exact = estimate_quality_sizes_with_meta(bitrate_info)
    assert br_exact["720p"] is False
    assert br_exact["1080p"] is False

    aud = estimate_audio_format_sizes(180)
    assert aud["mp3"] == 6.9
    assert aud["m4a"] == 5.5
    assert aud["voice"] == 1.4


@pytest.mark.asyncio
async def test_reports_hub_returns_platform_logos_jalali_month_and_masked_leaderboard(db_session_factory):
    from bot.db.models import DownloadJob, User
    from bot.services.reports_service import compute_user_reports_hub

    async with db_session_factory() as session:
        session.add_all([
            User(telegram_id=9001, full_name="Mohammad", username="mohammad_x"),
            User(telegram_id=9002, full_name="Reza", username="reza_dev"),
        ])
        session.add_all([
            DownloadJob(
                job_uid="hub-job-1",
                user_telegram_id=9001,
                platform="twitter",
                source_url="https://x.com/a/status/1",
                title="Clip 1",
                status="done",
                file_size_bytes=2_500_000,
            ),
            DownloadJob(
                job_uid="hub-job-2",
                user_telegram_id=9002,
                platform="youtube",
                source_url="https://youtu.be/xyz",
                title="Vid 2",
                status="done",
                file_size_bytes=8_000_000,
            ),
        ])
        await session.commit()

        hub = await compute_user_reports_hub(session, 9001, month_offset=0)
        assert hub["today"]["count"] == 1
        assert hub["today"]["platforms"][0]["platform"] == "twitter"
        assert len(hub["today"]["slots_2h"]) == 12
        assert len(hub["weekly"]["days"]) == 7
        assert hub["monthly"]["is_current"] is True
        assert hub["monthly"]["can_go_next"] is False
        lb = hub["analytics"]["leaderboard"]["7d"]
        assert lb["rank"] == 2
        assert lb["total_participants"] == 2
        assert lb["entries"][0]["masked_name"] == "R***a"
        assert lb["entries"][1]["is_me"] is True
        assert len(hub["analytics"]["time_of_day"]["today"]) == 4


@pytest.mark.asyncio
async def test_auto_tags_size_accuracy_weekly_digest_and_silence_filter(db_session_factory):
    from bot.db.models import DownloadJob, User
    from bot.downloaders.media_pipeline import build_audio_fx_filter
    from bot.services.download_orchestrator import _build_auto_tags
    from bot.services.reports_service import (
        build_weekly_user_digest_html,
        compute_size_accuracy_by_platform,
    )

    assert build_audio_fx_filter("silence_trim") is not None
    tags = _build_auto_tags("spotify", "audio", "ringtone", 30, from_cache=True)
    assert {"#spotify", "#music", "#short", "#cached"}.issubset(set(tags))

    async with db_session_factory() as session:
        session.add(User(telegram_id=9101, full_name="Sara"))
        session.add(
            DownloadJob(
                job_uid="acc-job-1",
                user_telegram_id=9101,
                platform="twitter",
                source_url="https://x.com/u/status/99",
                title="Sample",
                status="done",
                file_size_bytes=2 * 1024 * 1024,
                options_json={"predicted_size_mb": 2.2, "from_cache": True},
            )
        )
        await session.commit()

        acc = await compute_size_accuracy_by_platform(session)
        assert acc and acc[0]["platform"] == "twitter"
        assert acc[0]["avg_error_pct"] == 10.0

        digest = await build_weekly_user_digest_html(session, 9101)
        assert "MediaPulse" in digest
        assert "TWITTER" in digest


@pytest.mark.asyncio
async def test_happy_hour_defer_micro_packs_pool_alerts_and_inline(db_session_factory):
    from datetime import UTC, datetime

    from bot.db.models import IGSession
    from bot.handlers.inline import _result_id
    from bot.services.addons_and_reseller import list_addon_packs
    from bot.services.provider_health import check_pool_expiry_alerts
    from bot.services.quota_service import next_happy_hour_start_utc

    ref = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)
    nxt = next_happy_hour_start_utc({"enabled": True, "start_hour": 2}, now=ref, tz_name="UTC")
    assert nxt.hour == 2 and nxt > ref
    assert _result_id("mc", "123:abc").startswith("mc_")

    async with db_session_factory() as session:
        packs = await list_addon_packs(session)
        slugs = {p.slug for p in packs}
        assert {"pack-20", "pack-100", "micro-audio-50", "micro-4k-15"}.issubset(slugs)

        session.add(
            IGSession(
                label="ig-expiring",
                username="test_ig",
                encrypted_cookies="enc",
                status="active",
                failure_count=3,
            )
        )
        await session.commit()

        alerts = await check_pool_expiry_alerts(session, bot=None)
        assert any("ig-expiring" in w for w in alerts["ig_warnings"])


@pytest.mark.asyncio
async def test_quiet_hours_and_provider_timeline_24h(db_session_factory):
    from datetime import UTC, datetime

    from bot.db.models import DownloadJob, User
    from bot.services.quota_service import is_in_quiet_hours
    from bot.services.reports_service import compute_provider_timeline_24h

    dt_night = datetime(2026, 6, 1, 2, 0, tzinfo=UTC)
    dt_day = datetime(2026, 6, 1, 14, 0, tzinfo=UTC)
    presets = {"quiet_hours": {"enabled": True, "start_hour": 0, "end_hour": 8}}
    assert is_in_quiet_hours(presets, now=dt_night, tz_name="UTC") is True
    assert is_in_quiet_hours(presets, now=dt_day, tz_name="UTC") is False

    async with db_session_factory() as session:
        session.add(User(telegram_id=9202, full_name="Reza"))
        session.add(
            DownloadJob(
                job_uid="tl-job-1",
                user_telegram_id=9202,
                platform="youtube",
                source_url="https://youtu.be/abc",
                title="Test",
                status="done",
            )
        )
        await session.commit()
        tl = await compute_provider_timeline_24h(session)
        assert tl and tl[0]["platform"] == "youtube"
        assert len(tl[0]["slots"]) == 24
        assert "ok" in tl[0]["slots"]

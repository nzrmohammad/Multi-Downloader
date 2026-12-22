"""Tests for Fernet secret encryption, IG session pool rotation, and TMA initData HMAC."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

import pytest

from bot.common.security import decrypt_secret, encrypt_secret
from bot.downloaders.session_pool import InstagramSessionManager, write_netscape_cookies
from bot.web.auth import verify_telegram_init_data


def _build_init_data(bot_token: str, user_obj: dict) -> str:
    auth_date = str(int(time.time()))
    params = {
        "auth_date": auth_date,
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user_obj, separators=(",", ":")),
    }
    check_str = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    sig = hmac.new(secret, check_str.encode("utf-8"), hashlib.sha256).hexdigest()
    params["hash"] = sig
    return urlencode(params)


def test_fernet_roundtrip():
    cipher = encrypt_secret("my-secret-sessionid", "super-secret-passphrase")
    assert cipher != "my-secret-sessionid"
    assert decrypt_secret(cipher, "super-secret-passphrase") == "my-secret-sessionid"
    with pytest.raises(ValueError):
        decrypt_secret(cipher, "wrong-passphrase")


def test_netscape_cookie_writer(tmp_path):
    out = write_netscape_cookies("123456%3Aabcdef%3A27", tmp_path / "c.txt")
    content = out.read_text(encoding="utf-8")
    assert "# Netscape HTTP Cookie File" in content
    assert ".instagram.com" in content
    assert "sessionid\t123456%3Aabcdef%3A27" in content


def test_tma_init_data_verification():
    token = "123456:TEST_BOT_TOKEN"
    init_data = _build_init_data(token, {"id": 777, "username": "mohammad"})
    user = verify_telegram_init_data(init_data, token)
    assert user is not None
    assert user["id"] == 777
    assert verify_telegram_init_data(init_data, "999:WRONG_TOKEN") is None


@pytest.mark.asyncio
async def test_ig_session_pool_rotation_and_cooldown(db_session_factory, tmp_path):
    async with db_session_factory() as session:
        mgr = InstagramSessionManager(session)
        s1 = await mgr.add_admin_session("ig-1", "acc1", "session_one", "socks5://127.0.0.1:1080")
        s2 = await mgr.add_admin_session("ig-2", "acc2", "session_two", None)
        await session.commit()

        auth1 = await mgr.acquire_for_job(tmp_path, user_telegram_id=500)
        assert auth1 is not None
        assert auth1.session_id == s1.id
        assert auth1.cookies_file.exists()

        # Report checkpoint/error on s1 -> next acquire must pick s2
        await mgr.report_failure(s1.id, "checkpoint_required")
        auth2 = await mgr.acquire_for_job(tmp_path, user_telegram_id=500)
        assert auth2 is not None
        assert auth2.session_id == s2.id


@pytest.mark.asyncio
async def test_direct_file_redirect_ssrf_guard(monkeypatch):
    import socket

    import httpx

    from bot.downloaders.providers.direct_file import _assert_safe_redirect_target

    def fake_getaddrinfo(host, port, *a, **kw):
        if host == "cdn.example.com":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]
        raise socket.gaierror("mocked")

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    await _assert_safe_redirect_target(httpx.Request("GET", "https://cdn.example.com/video.mp4"))
    with pytest.raises(ValueError):
        await _assert_safe_redirect_target(httpx.Request("GET", "http://127.0.0.1:8080/internal"))
    with pytest.raises(ValueError):
        await _assert_safe_redirect_target(httpx.Request("GET", "http://169.254.169.254/latest/meta-data"))


@pytest.mark.asyncio
async def test_convert_media_mp4_privacy_clean_not_skipped(tmp_path, monkeypatch):
    from bot.downloaders import media_pipeline

    src = tmp_path / "sample.mp4"
    src.write_bytes(b"mp4-bytes")
    cleaned = tmp_path / "sample_clean.mp4"
    cleaned.write_bytes(b"clean-bytes")
    called = []

    async def fake_strip(path, work_dir):
        called.append(path)
        return cleaned

    monkeypatch.setattr(media_pipeline, "strip_media_metadata", fake_strip)
    out_path, mtype = await media_pipeline.convert_media(src, "mp4", tmp_path, privacy_clean=True)
    assert called == [src]
    assert out_path == cleaned
    assert mtype == "video"


@pytest.mark.asyncio
async def test_profile_referral_commission_uses_config(db_session_factory, monkeypatch):
    from types import SimpleNamespace

    from bot.handlers import plans
    from bot.services import app_settings_service

    captured: list[str] = []

    async def fake_render(bot, user, user_repo, text, markup):
        captured.append(text)

    monkeypatch.setattr(plans, "render_menu", fake_render)
    fake_settings = app_settings_service.get_settings().model_copy(update={"REFERRAL_COMMISSION_PERCENT": 25})
    monkeypatch.setattr(app_settings_service, "get_settings", lambda: fake_settings)

    class FakeBot:
        async def me(self):
            return SimpleNamespace(username="TestBot")

    class FakeCall:
        from_user = SimpleNamespace(id=9191, username="tester")

        async def answer(self, *a, **kw):
            return None

    async with db_session_factory() as session:
        await plans.show_profile(FakeCall(), FakeBot(), session)

    assert len(captured) == 1
    assert "25٪ پورسانت کیف پول" in captured[0]
    assert "TestBot?start=ref_9191" in captured[0]


@pytest.mark.asyncio
async def test_proxy_circuit_breaker_cooldown_and_outbound_fallback(db_session_factory, monkeypatch):
    from bot.services import proxy_service

    monkeypatch.setenv("OUTBOUND_PROXY_URL", "socks5://127.0.0.1:40000")
    proxy_service.get_settings.cache_clear()
    try:
        async with db_session_factory() as session:
            await proxy_service.add_proxy(session, "http://10.1.1.1:8080", "p1")
            await proxy_service.add_proxy(session, "http://10.1.1.2:8080", "p2")
            await session.commit()

            assert proxy_service.is_ip_block_error("ERROR: HTTP Error 429: Too Many Requests") is True
            assert proxy_service.is_ip_block_error("Unsupported URL") is False

            await proxy_service.report_proxy_outcome(
                session, "http://10.1.1.1:8080", success=False, error_msg="429 rate limit"
            )
            await session.commit()

            picked = await proxy_service.acquire_healthy_proxy(session)
            assert picked == "http://10.1.1.2:8080"

            await proxy_service.report_proxy_outcome(
                session, "http://10.1.1.2:8080", success=False, error_msg="403 Forbidden"
            )
            await session.commit()

            # Both pool proxies quarantined -> OUTBOUND_PROXY_URL takes over cleanly
            fallback_proxy = await proxy_service.acquire_healthy_proxy(session)
            assert fallback_proxy == "socks5://127.0.0.1:40000"
    finally:
        monkeypatch.delenv("OUTBOUND_PROXY_URL", raising=False)
        proxy_service.get_settings.cache_clear()


def test_ytdlp_base_opts_sets_antiban_throttling_and_headers():
    from bot.downloaders.ytdlp_helper import _build_ytdlp_base_opts

    opts = _build_ytdlp_base_opts(proxy_url="socks5://127.0.0.1:40000")
    assert opts["proxy"] == "socks5://127.0.0.1:40000"
    assert opts["socket_timeout"] == 30
    assert opts["retries"] >= 3
    assert opts["extractor_retries"] >= 3
    assert opts["sleep_interval_requests"] > 0
    assert "Chrome/" in opts["http_headers"]["User-Agent"]


@pytest.mark.asyncio
async def test_auto_proxy_harvester_and_warp_check(db_session_factory, monkeypatch):
    import socket

    import httpx

    from bot.services import proxy_service

    parsed = proxy_service._parse_proxy_candidates(
        "# comment\n127.0.0.1:8080\n192.168.1.5:1080\n45.77.12.34:1080\nhttp://95.11.22.33:3128\n",
        default_scheme="socks5",
    )
    assert parsed == ["socks5://45.77.12.34:1080", "http://95.11.22.33:3128"]

    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *a, **kw: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))],
    )

    class FakeResp:
        def __init__(self, status_code: int, text: str):
            self.status_code = status_code
            self.text = text

        def raise_for_status(self):
            return None

    class FakeAsyncClient:
        def __init__(self, *a, **kw):
            self.proxy = kw.get("proxy")

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **kw):
            if "cdn-cgi/trace" in url:
                return FakeResp(200, "fl=10f\nip=104.28.1.2\nwarp=on\ncolo=FRA\n")
            if self.proxy == "socks5://45.77.12.34:1080":
                return FakeResp(200, "ok")
            if self.proxy:
                return FakeResp(503, "fail")
            return FakeResp(200, "45.77.12.34:1080\n88.1.2.3:1080\n")

    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setenv("WARP_PROXY_URL", "socks5://warp:1080")
    proxy_service.get_settings.cache_clear()
    try:
        async with db_session_factory() as session:
            await proxy_service.add_proxy(session, "http://66.1.1.1:8080", "manual-node")
            res = await proxy_service.auto_fetch_and_verify_proxies(
                session, feed_urls=["https://example.com/proxies.txt"]
            )
            await session.commit()
            assert res["verified_count"] == 1
            assert res["warp"]["active"] is True
            assert res["warp"]["colo"] == "FRA"
            # Manual proxy must remain preserved alongside newly fetched auto proxy
            urls = {p["url"] for p in res["proxies"]}
            assert "http://66.1.1.1:8080" in urls
            assert "socks5://45.77.12.34:1080" in urls
    finally:
        monkeypatch.delenv("WARP_PROXY_URL", raising=False)
        proxy_service.get_settings.cache_clear()


@pytest.mark.asyncio
async def test_platform_aware_proxy_scoring(db_session_factory):
    from bot.services import proxy_service

    async with db_session_factory() as session:
        await proxy_service.add_proxy(session, "http://10.10.0.1:8888", label="Tunnel A")
        await proxy_service.add_proxy(session, "http://10.10.0.2:8888", label="Tunnel B")

        # Record YouTube successes on Tunnel B and Instagram successes on Tunnel A
        for _ in range(3):
            await proxy_service.report_proxy_outcome(
                session, "http://10.10.0.2:8888", success=True, platform="youtube"
            )
            await proxy_service.report_proxy_outcome(
                session, "http://10.10.0.1:8888", success=True, platform="instagram"
            )

        best_yt = await proxy_service.acquire_healthy_proxy(session, platform="youtube")
        best_ig = await proxy_service.acquire_healthy_proxy(session, platform="instagram")
        assert best_yt == "http://10.10.0.2:8888"
        assert best_ig == "http://10.10.0.1:8888"

        # Recording a failure quarantines Tunnel B while preserving its platform stats
        await proxy_service.report_proxy_outcome(
            session, "http://10.10.0.2:8888", success=False, error_msg="HTTP 429", platform="youtube"
        )
        fallback_yt = await proxy_service.acquire_healthy_proxy(session, platform="youtube")
        assert fallback_yt == "http://10.10.0.1:8888"

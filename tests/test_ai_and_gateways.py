"""Tests for Pro AI tools (Shazam recognition, Whisper SRT) and Stars/Crypto gateways."""
from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services import audio_recognition, crypto_gateway, transcription
from bot.services.transcription import format_srt_timestamp, segments_to_srt
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_srt_formatting():
    assert format_srt_timestamp(0.0) == "00:00:00,000"
    assert format_srt_timestamp(65.25) == "00:01:05,250"
    srt = segments_to_srt(
        [
            {"start": 0.0, "end": 2.5, "text": "سلام به همه"},
            {"start": 2.5, "end": 5.0, "text": "خوش آمدید"},
        ]
    )
    assert "1\n00:00:00,000 --> 00:00:02,500\nسلام به همه" in srt
    assert "2\n00:00:02,500 --> 00:00:05,000\nخوش آمدید" in srt


@pytest.mark.asyncio
async def test_recognize_song_audd_mocked(tmp_path, monkeypatch):
    monkeypatch.setenv("AUDD_API_TOKEN", "test-audd-token")
    get_settings.cache_clear()

    sample_mp3 = tmp_path / "clip.mp3"
    sample_mp3.write_bytes(b"ID3fake")

    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "status": "success",
                "result": {
                    "title": "Taghdir",
                    "artist": "Shadmehr Aghili",
                    "album": "Taghdir",
                    "spotify": {"external_urls": {"spotify": "https://open.spotify.com/track/123"}},
                },
            }

    class FakeClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return None

        async def post(self, *a, **kw):
            return FakeResp()

    monkeypatch.setattr(audio_recognition.httpx, "AsyncClient", FakeClient)
    track = await audio_recognition.recognize_song(sample_mp3, tmp_path)
    assert track is not None
    assert track.title == "Taghdir"
    assert track.artist == "Shadmehr Aghili"
    assert track.spotify_url == "https://open.spotify.com/track/123"
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_transcribe_media_mocked(tmp_path, monkeypatch):
    monkeypatch.setenv("WHISPER_API_KEY", "sk-test-whisper")
    get_settings.cache_clear()

    fake_audio = tmp_path / "voice.ogg"
    fake_audio.write_bytes(b"OggS")

    async def fake_prep(inp, work_dir):
        out = work_dir / "speech.mp3"
        out.write_bytes(b"ID3")
        return out

    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "text": "این یک تست تبدیل گفتار است",
                "language": "fa",
                "segments": [{"start": 0.0, "end": 3.2, "text": "این یک تست تبدیل گفتار است"}],
            }

    class FakeClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return None

        async def post(self, *a, **kw):
            return FakeResp()

    monkeypatch.setattr(transcription, "prepare_speech_audio", fake_prep)
    monkeypatch.setattr(transcription.httpx, "AsyncClient", FakeClient)

    res = await transcription.transcribe_media(fake_audio, tmp_path)
    assert "تبدیل گفتار" in res.text
    assert "00:00:00,000 --> 00:00:03,200" in res.srt_content
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_crypto_invoice_and_watcher_plus_stars_api(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("CRYPTO_ENABLED", "true")
    monkeypatch.setenv("TON_WALLET_ADDRESS", "UQTestWalletAddress123")
    monkeypatch.setenv("TON_RATE_TOMAN", "500000")
    monkeypatch.setenv("STARS_ENABLED", "true")
    monkeypatch.setenv("STARS_RATE_TOMAN", "1500")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(888, "cryptouser")
        inv = await crypto_gateway.create_crypto_invoice(session, 888, "TON", 500_000)
        assert inv.coin == "TON"
        assert inv.memo == inv.code
        assert inv.expected_coin_amount == "1.000"
        await session.commit()

        from decimal import Decimal

        async def fake_ton_txs(addr, api_key=""):
            return [{"hash": "tonhash_abc123", "amount": Decimal("1.000"), "memo": inv.memo}]

        monkeypatch.setattr(crypto_gateway, "_fetch_ton_incoming", fake_ton_txs)
        paid = await crypto_gateway.poll_crypto_invoices_once(session, bot=None)
        assert paid == 1
        wallet = await WalletRepository(session).get_wallet(888)
        assert wallet.balance == 500_000

    # Test Mini App endpoints for Stars & Crypto invoice creation
    fake_bot = AsyncMock()
    fake_bot.create_invoice_link = AsyncMock(return_value="https://t.me/$fake_stars_invoice")
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with TestClient(TestServer(app)) as client:
        hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 888})}
        r_stars = await client.post("/api/user/wallet/stars-invoice", headers=hdr, json={"stars": 100})
        assert r_stars.status == 200
        assert (await r_stars.json())["toman_credit"] == 150_000

        r_crypto = await client.post("/api/user/wallet/crypto-invoice", headers=hdr, json={"coin": "TON", "amount_toman": 250000})
        assert r_crypto.status == 200
        assert (await r_crypto.json())["coin"] == "TON"

    get_settings.cache_clear()

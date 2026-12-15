"""Tests for Add-on Packs, Reseller API, Analytics, PDF export, and AI Summary."""
from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.media_pipeline import images_to_pdf
from bot.services import transcription
from bot.services.addons_and_reseller import buy_addon_pack, create_reseller_key, list_addon_packs
from bot.services.quota_service import consume_extra_quota_if_needed, resolve_entitlements
from bot.services.reports_service import compute_analytics_summary, format_nightly_report_html
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_images_to_pdf_creates_valid_pdf(tmp_path):
    img1 = tmp_path / "p1.png"
    img2 = tmp_path / "p2.png"
    Image.new("RGB", (64, 64), (255, 0, 0)).save(img1)
    Image.new("RGB", (64, 64), (0, 255, 0)).save(img2)

    out_pdf = images_to_pdf([img1, img2], tmp_path / "album.pdf")
    assert out_pdf.exists()
    assert out_pdf.read_bytes().startswith(b"%PDF")


@pytest.mark.asyncio
async def test_summarize_transcript_mocked(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "sk-llm-test")
    get_settings.cache_clear()

    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "• نکته اول\n• نکته دوم"}}]}

    class FakeClient:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return None

        async def post(self, *a, **kw):
            return FakeResp()

    monkeypatch.setattr(transcription.httpx, "AsyncClient", FakeClient)
    out = await transcription.summarize_transcript("This is a long video transcript.", lang="fa")
    assert "نکته اول" in out
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_addon_pack_reseller_api_and_analytics(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[700]")
    monkeypatch.setenv("FREE_DAILY_QUOTA", "0")
    monkeypatch.setenv("RESELLER_FEE_TOMAN", "500")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(701, "partner")
        await WalletRepository(session).adjust_balance(701, 100_000, kind="topup", note="seed")
        packs = await list_addon_packs(session)
        pack20 = next(p for p in packs if p.slug == "pack-20")

        res = await buy_addon_pack(session, 701, pack20.id)
        assert res["ok"] is True
        assert res["extra_quota_balance"] == 20

        # Simulate exhausted daily quota -> extra_quota_balance unlocks download & decrements
        ent = await resolve_entitlements(session, 701)
        ent.daily_quota = 3
        ent.used_today = 3
        assert ent.can_download is True
        await consume_extra_quota_if_needed(session, 701, ent)
        ent2 = await resolve_entitlements(session, 701)
        assert ent2.extra_quota_balance == 19

        _, raw_key = await create_reseller_key(session, 701, "MyChannelBot")
        await session.commit()

    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with TestClient(TestServer(app)) as client:
        # Unauthorized reseller call
        r_bad = await client.post("/api/v1/reseller/download", json={"url": "https://youtu.be/abc123"})
        assert r_bad.status == 401

        # Authorized reseller download deducts fee and queues job
        r_ok = await client.post(
            "/api/v1/reseller/download",
            headers={"X-API-Key": raw_key},
            json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "quality": "720p"},
        )
        assert r_ok.status == 200
        dl_json = await r_ok.json()
        assert dl_json["fee_toman"] == 500
        assert dl_json["job_uid"]

        # Admin analytics endpoint
        admin_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 700})}
        r_an = await client.get("/api/admin/analytics", headers=admin_hdr)
        assert r_an.status == 200
        an_json = await r_an.json()
        assert len(an_json["daily_series"]) == 7

    async with db_session_factory() as session:
        summary = await compute_analytics_summary(session, days=7)
        html_report = format_nightly_report_html(summary)
        assert "گزارش جامع شبانه سیستم" in html_report

    get_settings.cache_clear()

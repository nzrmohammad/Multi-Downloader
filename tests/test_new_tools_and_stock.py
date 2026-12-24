"""Tests for stock search service, Reader-Mode article PDF, new API routes, and PWA Share Target."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from pathlib import Path
from unittest.mock import AsyncMock
from urllib.parse import urlencode

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.services.media_tools_service import render_article_to_pdf
from bot.services.stock_search_service import search_free_stock
from bot.web.server import create_web_app


def _init_data(bot_token: str, user_obj: dict) -> str:
    pairs = {
        "auth_date": str(int(time.time())),
        "user": json.dumps(user_obj, separators=(",", ":")),
    }
    check = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    pairs["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(pairs)


def test_pwa_manifest_has_share_target_and_extension_files_exist():
    manifest = json.loads(Path("frontend/public/manifest.webmanifest").read_text(encoding="utf-8"))
    assert "share_target" in manifest
    assert manifest["share_target"]["params"]["url"] == "share_url"
    ext = json.loads(Path("browser_extension/manifest.json").read_text(encoding="utf-8"))
    assert ext["manifest_version"] == 3
    assert Path("browser_extension/popup.html").is_file()
    assert Path("browser_extension/popup.js").is_file()


@pytest.mark.asyncio
async def test_stock_search_and_article_pdf_endpoints(db_session_factory, monkeypatch, tmp_path):
    monkeypatch.setenv("BOT_TOKEN", "123456:STOCK_TOK")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(501, "stock_u", "Stock User")
        unconfigured = await search_free_stock(session, "sunset")
        assert unconfigured["ok"] is False
        assert "configured" in unconfigured
        await session.commit()

    # Local raw-text Reader-Mode PDF works without external network
    pdf_path, title = await render_article_to_pdf(
        "Hello World\n\nThis is a clean MediaPulse reader-mode PDF export test.",
        tmp_path,
        title="Test Article",
    )
    assert title == "Test Article"
    assert pdf_path.is_file()
    assert pdf_path.read_bytes().startswith(b"%PDF")

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    h = {"X-Telegram-Init-Data": _init_data("123456:STOCK_TOK", {"id": 501, "first_name": "S"})}
    async with TestClient(TestServer(app)) as client:
        r_stk = await client.get("/api/user/stock/search?q=ocean", headers=h)
        assert r_stk.status == 400
        assert (await r_stk.json())["ok"] is False

        r_pdf = await client.post(
            "/api/user/studio/article-pdf",
            headers=h,
            json={"input": "Simple article body text for PDF.", "title": "ReaderDoc"},
        )
        assert r_pdf.status == 200
        assert r_pdf.headers["Content-Type"].startswith("application/pdf")
        assert (await r_pdf.read()).startswith(b"%PDF")

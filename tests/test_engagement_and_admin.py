"""Tests for Lucky Wheel, Pay-for-Me links, Tickets, Admin CRUD, Backups, Auto-Renew & Alembic."""
from __future__ import annotations

import io
import json
import zipfile
from datetime import timedelta
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer
from alembic.config import Config

from alembic import command
from bot.common.security import decrypt_secret
from bot.config import get_settings
from bot.db.models import utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.backup_service import build_encrypted_backup_bytes
from bot.services.engagement_service import (
    create_shared_payment_link,
    settle_shared_payment_link,
    spin_lucky_wheel,
)
from bot.services.scheduler import run_expiry_and_autorenew_once
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_lucky_wheel_paylink_autorenew_and_backup(db_session_factory):
    async with db_session_factory() as session:
        user_repo = UserRepository(session)
        sub_repo = SubscriptionRepository(session)
        wallet_repo = WalletRepository(session)
        await sub_repo.ensure_default_plans()

        u1 = await user_repo.get_or_create(2001, "creator")
        _ = await user_repo.get_or_create(2002, "payer")

        # Lucky wheel once per day
        spin1 = await spin_lucky_wheel(session, u1.telegram_id)
        assert spin1["ok"] is True
        spin2 = await spin_lucky_wheel(session, u1.telegram_id)
        assert spin2["ok"] is False

        # Shared Pay-for-Me link
        plans = await sub_repo.list_plans()
        plus = next(p for p in plans if p.slug == "plus-monthly")
        link_res = await create_shared_payment_link(session, u1.telegram_id, plus.id)
        assert link_res["ok"] is True

        await wallet_repo.adjust_balance(2002, 200_000, kind="topup", note="seed")
        settled = await settle_shared_payment_link(session, link_res["code"], 2002)
        assert settled["ok"] is True
        assert settled["new_balance"] == 200_000 - plus.price_toman

        # Force subscription near expiry with auto_renew=True and test scheduler pass
        active = await sub_repo.get_active_subscription(u1.telegram_id)
        assert active is not None
        sub, _ = active
        sub.auto_renew = True
        sub.expires_at = utcnow() - timedelta(minutes=1)
        await wallet_repo.adjust_balance(u1.telegram_id, plus.price_toman + 10_000, kind="topup")
        await session.commit()

        stats = await run_expiry_and_autorenew_once(session, bot=None)
        assert stats["renewed"] == 1

        # Encrypted backup roundtrip
        fname, zbytes = await build_encrypted_backup_bytes(session)
        assert fname.endswith(".zip")
        with zipfile.ZipFile(io.BytesIO(zbytes), "r") as zf:
            enc = zf.read("backup_encrypted.fernet").decode("utf-8")
        raw = decrypt_secret(enc, get_settings().SESSION_ENCRYPTION_KEY)
        parsed = json.loads(raw)
        assert len(parsed["users"]) >= 2


@pytest.mark.asyncio
async def test_admin_crud_tickets_and_userbots(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[900]")
    get_settings.cache_clear()

    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)

    async with TestClient(TestServer(app)) as client:
        admin_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 900})}
        user_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 901, "username": "ali"})}

        # User bootstrap + ticket submit
        assert (await client.get("/api/user/me", headers=user_hdr)).status == 200
        r_tk = await client.post(
            "/api/user/tickets",
            headers=user_hdr,
            json={"subject": "مشکل دانلود", "message": "لینک اسپاتیفای باز نمیشه"},
        )
        assert r_tk.status == 200
        ticket_id = (await r_tk.json())["ticket_id"]

        # Admin replies to ticket
        r_rep = await client.post(
            f"/api/admin/tickets/{ticket_id}/reply",
            headers=admin_hdr,
            json={"reply": "بررسی و رفع شد"},
        )
        assert r_rep.status == 200

        # Admin creates plan + coupon
        r_plan = await client.post(
            "/api/admin/plans",
            headers=admin_hdr,
            json={"slug": "ultra-90", "name_fa": "اولترا ۹۰ روزه", "price_toman": 490000, "duration_days": 90},
        )
        assert r_plan.status == 200

        # Lucky wheel status & spin API contract (prizes list + winning slice index + today_win)
        wheel_hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 902, "username": "wheel_user"})}
        assert (await client.get("/api/user/me", headers=wheel_hdr)).status == 200
        r_w0 = await client.get("/api/user/wheel", headers=wheel_hdr)
        assert r_w0.status == 200
        w0 = await r_w0.json()
        assert w0["can_spin"] is True
        assert len(w0["prizes"]) == 6
        assert w0["today_win"] is None

        r_spin = await client.post("/api/user/wheel/spin", headers=wheel_hdr, json={})
        assert r_spin.status == 200
        spin_data = await r_spin.json()
        assert 0 <= spin_data["prize_index"] < 6
        assert spin_data["next_spin_seconds"] > 0

        r_w1 = await client.get("/api/user/wheel", headers=wheel_hdr)
        w1 = await r_w1.json()
        assert w1["can_spin"] is False
        assert w1["today_win"]["prize_index"] == spin_data["prize_index"]

        r_cp = await client.post(
            "/api/admin/coupons",
            headers=admin_hdr,
            json={"code": "VIP50", "discount_percent": 50},
        )
        assert r_cp.status == 200

        # Admin manages user wallet & ban
        r_users = await client.get("/api/admin/users?q=ali", headers=admin_hdr)
        assert len((await r_users.json())["users"]) == 1

        r_w = await client.post("/api/admin/users/901/wallet", headers=admin_hdr, json={"delta": 25000})
        assert (await r_w.json())["balance"] == 25000

        # Admin adds and deletes TG Userbot
        r_ub = await client.post(
            "/api/admin/tg-userbots",
            headers=admin_hdr,
            json={"label": "ub-main", "session_string": "1BQANOTE_FAKE_SESSION"},
        )
        ub_id = (await r_ub.json())["id"]
        r_del = await client.delete(f"/api/admin/tg-userbots/{ub_id}", headers=admin_hdr)
        assert r_del.status == 200

    get_settings.cache_clear()


def test_alembic_upgrade_head_on_fresh_sqlite(tmp_path, monkeypatch):
    db_path = tmp_path / "alembic_fresh.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    get_settings.cache_clear()

    from alembic.script import ScriptDirectory

    cfg = Config("alembic.ini")
    scripts = ScriptDirectory.from_config(cfg)
    for rev in scripts.walk_revisions():
        assert len(rev.revision) <= 32, f"Alembic revision ID exceeds VARCHAR(32): {rev.revision}"
    command.upgrade(cfg, "head")
    assert db_path.exists()
    get_settings.cache_clear()


def test_resolve_admin_tma_url_uses_separate_admin_path(monkeypatch):
    from bot.handlers.admin import _resolve_admin_tma_url

    monkeypatch.setenv("WEB_APP_URL", "https://dl.example.com/")
    get_settings.cache_clear()
    assert _resolve_admin_tma_url() == "https://dl.example.com/admin"

    monkeypatch.setenv("WEB_APP_URL", "")
    get_settings.cache_clear()
    assert _resolve_admin_tma_url() == ""
    get_settings.cache_clear()

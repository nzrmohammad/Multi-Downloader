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
from bot.db.models import SubscriptionPlan, utcnow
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


@pytest.mark.asyncio
async def test_alembic_rebases_legacy_revision_gracefully(tmp_path, monkeypatch):
    import sqlite3

    from bot.db.base import create_engine_and_session, init_db
    from bot.db.migrate import upgrade_head

    db_path = tmp_path / "alembic_legacy.db"
    conn = sqlite3.connect(db_path)
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, telegram_id BIGINT UNIQUE)")
    conn.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)")
    conn.execute("INSERT INTO alembic_version VALUES ('0013_user_gifts')")
    conn.commit()
    conn.close()

    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path}")
    get_settings.cache_clear()
    await upgrade_head()
    engine, _ = create_engine_and_session(f"sqlite+aiosqlite:///{db_path}")
    await init_db(engine)
    await engine.dispose()

    conn = sqlite3.connect(db_path)
    cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    rev = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
    conn.close()
    assert "email" in cols
    from alembic.script import ScriptDirectory

    expected_head = ScriptDirectory.from_config(Config("alembic.ini")).get_current_head()
    assert rev == expected_head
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


@pytest.mark.asyncio
async def test_peer_wallet_transfer_gifts_and_group_packet(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[900]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        u_repo = UserRepository(session)
        await u_repo.get_or_create(9001, username="sender_user", full_name="Sender")
        await u_repo.get_or_create(9002, username="friend_user", full_name="Friend")
        await WalletRepository(session).adjust_balance(9001, 300_000, kind="topup", note="seed")
        plan = SubscriptionPlan(
            slug="extra_gift_test",
            name_fa="اکسترا",
            name_en="Extra",
            price_toman=65_000,
            duration_days=15,
            daily_quota=30,
        )
        session.add(plan)
        await session.flush()
        plan_id = plan.id
        await session.commit()

    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    h_sender = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 9001, "username": "sender_user"})}
    h_friend = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 9002, "username": "friend_user"})}

    async with TestClient(TestServer(app)) as client:
        # 1) Direct Wallet Transfer (rejected if self, succeeds to @friend_user)
        r_self = await client.post("/api/user/wallet/transfer", headers=h_sender, json={"recipient": "@sender_user", "amount": 20_000})
        assert r_self.status == 400

        r_tx = await client.post(
            "/api/user/wallet/transfer",
            headers=h_sender,
            json={"recipient": "@friend_user", "amount": 50_000, "note": "تسویه"},
        )
        assert r_tx.status == 200
        tx_data = await r_tx.json()
        assert tx_data["new_balance"] == 250_000

        # 2) Direct Subscription Plan Gift -> activates Extra on friend_user
        r_plan_gift = await client.post(
            "/api/user/gifts/send",
            headers=h_sender,
            json={
                "gift_type": "plan",
                "delivery_mode": "direct",
                "plan_id": plan_id,
                "recipient": "9002",
                "note": "نوش جان!",
            },
        )
        assert r_plan_gift.status == 200
        assert (await r_plan_gift.json())["new_balance"] == 185_000

        me_friend = await (await client.get("/api/user/me", headers=h_friend)).json()
        assert me_friend["wallet"]["balance"] == 50_000
        assert me_friend["entitlements"]["is_paid"] is True

        # 3) Group Lucky Packet -> create with 2 people, equal split (20k total -> 10k claim)
        r_pkt = await client.post(
            "/api/user/gifts/send",
            headers=h_sender,
            json={
                "gift_type": "group_packet",
                "amount_toman": 20_000,
                "max_claims": 2,
                "split_mode": "equal",
                "note": "عیدی گروه",
            },
        )
        assert r_pkt.status == 200
        pkt_code = (await r_pkt.json())["code"]

        # Sent gifts history lists both
        r_hist = await client.get("/api/user/gifts/sent", headers=h_sender)
        assert r_hist.status == 200
        assert len((await r_hist.json())["gifts"]) >= 2

        # Friend claims packet code via unified /api/user/gifts/redeem endpoint -> +10k
        r_claim = await client.post("/api/user/gifts/redeem", headers=h_friend, json={"code": pkt_code})
        assert r_claim.status == 200
        assert (await r_claim.json())["amount_toman"] == 10_000

        # Double claim rejected
        r_dup = await client.post("/api/user/gifts/redeem", headers=h_friend, json={"code": pkt_code})
        assert r_dup.status == 400
    get_settings.cache_clear()


@pytest.mark.asyncio
async def test_referral_qr_wheel_quests_and_report_periods(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(9055, username="qr_user", full_name="QR User")
        await session.commit()

    fake_bot = AsyncMock()
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 9055, "username": "qr_user"})}

    async with TestClient(TestServer(app)) as client:
        r_qr = await client.get("/api/user/referral/qr", headers=hdr)
        assert r_qr.status == 200
        assert r_qr.content_type == "image/png"
        qr_bytes = await r_qr.read()
        assert qr_bytes.startswith(b"\x89PNG")

        r_wheel = await client.get("/api/user/wheel", headers=hdr)
        assert r_wheel.status == 200
        wheel_data = await r_wheel.json()
        assert len(wheel_data["weekly_quests"]) == 3

        r_rep = await client.get("/api/user/reports?days=7", headers=hdr)
        assert r_rep.status == 200
        rep_data = await r_rep.json()
        assert rep_data["days"] == 7
        assert len(rep_data["daily_series"]) == 7
        assert "period_downloads" in rep_data
    get_settings.cache_clear()

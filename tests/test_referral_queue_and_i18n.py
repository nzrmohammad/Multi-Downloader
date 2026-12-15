"""Tests for Telegram-ID referrals, queue transparency/cancellation, SQLite WAL, and bilingual i18n."""
from __future__ import annotations

from pathlib import Path

import pytest
from sqlalchemy import text

from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.locales import t
from bot.locales.en import EN
from bot.locales.fa import FA
from bot.services.referral_service import (
    apply_referral_signup,
    get_referral_leaderboard,
    get_referral_summary,
)


@pytest.mark.asyncio
async def test_referral_signup_bonus_and_guards(db_session_factory):
    async with db_session_factory() as session:
        repo = UserRepository(session)
        inviter = await repo.get_or_create(1001, username="inviter", full_name="Inviter One")
        friend = await repo.get_or_create(2002, username="friend", full_name="Friend Two")
        await session.commit()

        # Self-referral is blocked
        assert await apply_referral_signup(session, inviter, 1001) is False

        # Valid referral awards signup bonus to inviter
        assert await apply_referral_signup(session, friend, 1001) is True
        await session.commit()

        await session.refresh(inviter)
        await session.refresh(friend)
        assert friend.referred_by_id == 1001
        assert inviter.extra_quota_balance >= 3

        # Duplicate attribution is ignored
        assert await apply_referral_signup(session, friend, 1001) is False

        summary = await get_referral_summary(session, 1001, bot_username="MediaPulseBot")
        assert summary["telegram_id"] == 1001
        assert summary["invited_count"] == 1
        assert summary["invite_link"] == "https://t.me/MediaPulseBot?start=ref_1001"

        board = await get_referral_leaderboard(session, limit=5)
        assert len(board) == 1
        assert board[0]["telegram_id"] == 1001
        assert board[0]["invited_count"] == 1


@pytest.mark.asyncio
async def test_download_queue_positions_and_cancel(db_session_factory):
    async with db_session_factory() as session:
        user_repo = UserRepository(session)
        await user_repo.get_or_create(3003)
        await user_repo.get_or_create(4004)
        dl_repo = DownloadRepository(session)

        await dl_repo.create_job("job-a", 3003, "youtube", "https://youtu.be/a", title="A")
        await dl_repo.create_job("job-b", 4004, "tiktok", "https://tiktok.com/@x/video/1", title="B")
        await session.commit()

        positions = await dl_repo.get_queue_positions()
        assert positions["job-a"] == 1
        assert positions["job-b"] == 2
        assert await dl_repo.count_active_jobs() == 2

        # Wrong owner cannot cancel
        assert await dl_repo.cancel_job("job-a", 4004) is False

        # Owner can cancel queued job and quota count excludes cancelled
        assert await dl_repo.cancel_job("job-a", 3003) is True
        await session.commit()

        assert await dl_repo.count_active_jobs() == 1
        assert await dl_repo.count_today_usage(3003) == 0

        # Already cancelled cannot cancel again
        assert await dl_repo.cancel_job("job-a", 3003) is False


@pytest.mark.asyncio
async def test_sqlite_wal_pragma_enabled(db_session_factory):
    async with db_session_factory() as session:
        mode = (await session.execute(text("PRAGMA journal_mode;"))).scalar_one()
        assert str(mode).lower() == "wal"


def test_bilingual_bot_and_frontend_i18n_parity():
    assert set(FA.keys()) == set(EN.keys())
    assert "MediaPulse" in t("en", "welcome", app_name="MediaPulse")
    assert "MediaPulse" in t("fa", "welcome", app_name="MediaPulse")

    i18n_ts = Path(__file__).resolve().parents[1] / "frontend" / "src" / "lib" / "i18n.ts"
    assert i18n_ts.is_file()
    content = i18n_ts.read_text(encoding="utf-8")
    assert "export function createT" in content
    assert "referral_title" in content
    assert "queue_cancel" in content

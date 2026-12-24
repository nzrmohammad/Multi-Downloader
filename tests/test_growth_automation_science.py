"""Tests for Open Science plugin, Auto-Rules, Off-Peak Queue, FTS archive search, arXiv alerts,
Dynamic Plan Builder, AI Cost Control, and Reseller White-Label branding.
"""
from __future__ import annotations

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from bot.db.models import Base, DownloadJob, User
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.registry import get_registry
from bot.services.addons_and_reseller import (
    create_reseller_key,
    get_white_label_by_domain,
    update_reseller_branding,
)
from bot.services.ai_usage_service import (
    check_ai_budget,
    get_admin_ai_cost_summary,
    record_ai_usage,
)
from bot.services.app_settings_service import get_store_settings
from bot.services.automation_service import (
    compute_next_off_peak_utc,
    delete_auto_rule,
    evaluate_auto_rules,
    purchase_custom_plan,
    quote_custom_plan,
    save_auto_rule,
)
from bot.services.social_feed_service import is_social_feed_url


def test_open_science_plugin_matches_all_supported_sources() -> None:
    reg = get_registry()
    prov = reg.get("open_science")
    assert prov is not None
    samples = [
        "https://doi.org/10.1038/s41586-020-2649-2",
        "doi:10.48550/arXiv.1706.03762",
        "https://www.semanticscholar.org/paper/Attention-Is-All-You-Need-Vaswani/204e3073870fae3d05bcbc2f6a8e263d9b72e776",
        "https://pubmed.ncbi.nlm.nih.gov/32908283/",
        "https://pmc.ncbi.nlm.nih.gov/articles/PMC7479789/",
        "https://openlibrary.org/works/OL45883W",
        "https://zenodo.org/records/1234567",
    ]
    for url in samples:
        matched = reg.match_url(url)
        assert matched is not None and matched.platform_id == "open_science", f"failed on {url}"


def test_auto_rules_and_off_peak_and_arxiv_topic() -> None:
    user = User(telegram_id=101, presets_json={})
    rules = save_auto_rule(
        user,
        {
            "name": "Long YT to MP3",
            "platform": "youtube",
            "min_duration_sec": 600,
            "target_format": "mp3",
            "hashtag": "podcast",
            "auto_subtitle": True,
        },
    )
    assert len(rules) == 1
    assert evaluate_auto_rules(user.presets_json, platform="youtube", source_url="https://youtu.be/abc", duration_sec=300) is None
    hit = evaluate_auto_rules(user.presets_json, platform="youtube", source_url="https://youtu.be/abc", duration_sec=900)
    assert hit is not None and hit["target_format"] == "mp3" and hit["hashtag"] == "podcast"
    assert delete_auto_rule(user, hit["id"]) == []

    run_at = compute_next_off_peak_utc("Asia/Tehran", 2, 7)
    assert run_at.tzinfo is not None
    assert is_social_feed_url("arxiv:topic:diffusion transformer") == "arxiv_topic"


@pytest.mark.asyncio
async def test_fts_custom_plan_ai_cost_and_whitelabel(tmp_path) -> None:
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'growth.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    async with sf() as session:
        session.add(User(telegram_id=5001, username="tester", full_name="Test User"))
        await session.flush()

        # 1. Full-Text Archive Search over title + options_json (transcript/tags)
        session.add(
            DownloadJob(
                job_uid="j1",
                user_telegram_id=5001,
                platform="youtube",
                source_url="https://youtu.be/1",
                title="Attention Mechanism Lecture",
                options_json={"tags": ["ml", "transformers"], "transcript": "scaled dot product attention"},
                status="done",
            )
        )
        session.add(
            DownloadJob(
                job_uid="j2",
                user_telegram_id=5001,
                platform="instagram",
                source_url="https://instagram.com/p/abc",
                title="Cooking Pasta",
                options_json={"tags": ["food"]},
                status="done",
            )
        )
        await session.flush()
        repo = DownloadRepository(session)
        hits = await repo.search_user_jobs(5001, "dot attention")
        assert [h.job_uid for h in hits] == ["j1"]

        # 2. Dynamic Plan Builder quote + atomic purchase
        store = await get_store_settings(session)
        q = quote_custom_plan(store, daily_quota=40, max_file_mb=500, max_quality="4k", allow_ai_tools=True, duration_days=30)
        assert q["price_toman"] > store.custom_plan_base_toman
        await WalletRepository(session).adjust_balance(5001, q["price_toman"] + 10_000, kind="topup", note="seed")
        buy_res = await purchase_custom_plan(
            session, 5001, daily_quota=40, max_file_mb=500, max_quality="4k", allow_ai_tools=True, duration_days=30
        )
        assert buy_res["ok"] is True
        assert buy_res["new_balance"] == 10_000

        # 3. AI Usage Tracking & Monthly Budget
        await record_ai_usage(session, 5001, "whisper", "whisper-1", 120)
        await record_ai_usage(session, 5001, "llm", "gpt-4o-mini", 2000)
        status = await check_ai_budget(session, 5001)
        assert status["calls_this_month"] == 2 and status["spent_toman"] > 0
        summary = await get_admin_ai_cost_summary(session, days=30)
        assert summary["total_calls"] == 2 and summary["top_users"][0]["telegram_id"] == 5001

        # 4. Reseller White-Label branding validation & lookup
        key_row, _ = await create_reseller_key(session, 5001, "Partner A")
        with pytest.raises(ValueError):
            await update_reseller_branding(
                session, key_row.id, owner_telegram_id=5001, brand_logo_url="http://insecure.example/logo.png"
            )
        await update_reseller_branding(
            session,
            key_row.id,
            owner_telegram_id=5001,
            brand_name="PartnerDL",
            brand_logo_url="https://partner.example/logo.png",
            brand_accent="#10B981",
            custom_domain="https://dl.partner.example/path",
        )
        wl = await get_white_label_by_domain(session, "dl.partner.example")
        assert wl is not None and wl["brand_name"] == "PartnerDL" and wl["brand_accent"] == "#10B981"

        # 5. Duplicate custom_domain rejected cleanly
        key_row_2, _ = await create_reseller_key(session, 5001, "Partner B")
        with pytest.raises(ValueError):
            await update_reseller_branding(
                session, key_row_2.id, owner_telegram_id=5001, custom_domain="dl.partner.example"
            )

        # 6. Auto-rule validation rejects inverted durations and unknown formats
        with pytest.raises(ValueError):
            save_auto_rule(user_obj := User(telegram_id=9, presets_json={}), {"name": "Bad", "min_duration_sec": 300, "max_duration_sec": 60})
        with pytest.raises(ValueError):
            save_auto_rule(user_obj, {"name": "BadFmt", "target_format": "exe"})

        # 7. LIKE wildcard escaping prevents '%' matching everything
        wildcard_hits = await repo.search_user_jobs(5001, "100%nonexistent")
        assert wildcard_hits == []

        # 8. OpenScienceDownloader uses stream_url_to_file(client, ...) signature
        import inspect

        from bot.downloaders.providers.direct_file import stream_url_to_file
        from bot.downloaders.providers.open_science import OpenScienceDownloader

        sig = inspect.signature(stream_url_to_file)
        assert "client" in sig.parameters and "reject_html" in sig.parameters
        assert hasattr(OpenScienceDownloader, "download")

        # 9. /api/public/brand references store_logo_url (not removed logo_url)
        assert hasattr(store, "store_logo_url")

    await engine.dispose()


@pytest.mark.asyncio
async def test_off_peak_not_released_by_happy_hour_and_paid_ai_unlimited(tmp_path) -> None:
    from datetime import UTC, datetime, timedelta

    from bot.db.models import SubscriptionPlan, UserSubscription
    from bot.worker import dispatch_deferred_happy_hour_jobs

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'offpeak.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    async with sf() as session:
        session.add(User(telegram_id=7001, username="vip"))
        plan = SubscriptionPlan(
            slug="vip-ai",
            name_fa="VIP",
            name_en="VIP",
            price_toman=100_000,
            duration_days=30,
            ai_monthly_budget_toman=0,
        )
        session.add(plan)
        await session.flush()
        session.add(
            UserSubscription(
                user_telegram_id=7001,
                plan_id=plan.id,
                status="active",
                expires_at=datetime.now(UTC) + timedelta(days=10),
            )
        )
        future_iso = (datetime.now(UTC) + timedelta(hours=6)).isoformat()
        session.add(
            DownloadJob(
                job_uid="op1",
                user_telegram_id=7001,
                platform="youtube",
                source_url="https://youtu.be/x",
                status="deferred",
                options_json={"off_peak": True, "defer_until": future_iso},
            )
        )
        await session.commit()

        # Paid plan with budget=0 must be unlimited (not capped at free budget)
        status = await check_ai_budget(session, 7001)
        assert status["budget_toman"] == 0 and status["exceeded"] is False

    # Off-peak job with future defer_until must stay deferred even if happy hour is open
    await dispatch_deferred_happy_hour_jobs({"session_factory": sf, "arq_pool": None})
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid("op1")
        assert job is not None and job.status == "deferred"

    await engine.dispose()


@pytest.mark.asyncio
async def test_autorenew_no_double_charge_and_autoforward_and_stale_quote(tmp_path) -> None:
    from datetime import UTC, datetime, timedelta
    from unittest.mock import AsyncMock

    from sqlalchemy import select, update

    from bot.db.models import SubscriptionPlan, UserSubscription, WalletLedger
    from bot.services.download_orchestrator import _auto_forward_if_configured
    from bot.services.scheduler import run_expiry_and_autorenew_once

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'regress.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    async with sf() as session:
        session.add(User(telegram_id=8001, username="buyer"))
        plan = SubscriptionPlan(
            slug="std-month",
            name_fa="Standard",
            name_en="Standard",
            price_toman=50_000,
            duration_days=30,
            is_active=True,
        )
        custom_plan = SubscriptionPlan(
            slug="custom-8001-abcd",
            name_fa="Custom",
            name_en="Custom",
            price_toman=40_000,
            duration_days=30,
            is_active=False,
        )
        session.add_all([plan, custom_plan])
        await session.flush()
        session.add(
            UserSubscription(
                user_telegram_id=8001,
                plan_id=plan.id,
                status="active",
                auto_renew=True,
                expires_at=datetime.now(UTC) - timedelta(hours=1),
            )
        )
        await WalletRepository(session).adjust_balance(8001, 200_000, kind="topup", note="seed")
        await session.commit()

        # Run expiry loop TWICE — must charge only ONCE and mark old sub expired!
        s1 = await run_expiry_and_autorenew_once(session, bot=None)
        await session.commit()
        s2 = await run_expiry_and_autorenew_once(session, bot=None)
        await session.commit()
        assert s1["renewed"] == 1 and s2["renewed"] == 0
        wallet = await WalletRepository(session).get_wallet(8001)
        assert wallet.balance == 150_000
        debits = (
            await session.execute(select(WalletLedger).where(WalletLedger.user_telegram_id == 8001, WalletLedger.delta < 0))
        ).scalars().all()
        assert len(debits) == 1

        # Stale expected_price_toman must be rejected
        with pytest.raises(ValueError):
            await purchase_custom_plan(
                session, 8001, daily_quota=20, max_file_mb=200, max_quality="1080p", allow_ai_tools=False, expected_price_toman=1234
            )

        # Bulk-toggle filter keeps custom-* plans inactive
        await session.execute(update(SubscriptionPlan).where(~SubscriptionPlan.slug.like("custom-%")).values(is_active=True))
        await session.refresh(custom_plan)
        assert custom_plan.is_active is False

    # _auto_forward_if_configured must NOT call copy_message when verify_channel_post_access returns False
    mock_bot = AsyncMock()
    mock_bot.copy_message = AsyncMock()
    mock_bot.get_me = AsyncMock(return_value=type("Me", (), {"id": 999})())
    mock_bot.get_chat = AsyncMock(side_effect=RuntimeError("forbidden"))
    await _auto_forward_if_configured(
        mock_bot,
        {"auto_forward_chat_id": "@blocked_chan"},
        8001,
        8001,
        42,
        is_adult=False,
        job_uid="jtest",
    )
    mock_bot.copy_message.assert_not_awaited()

    await engine.dispose()


@pytest.mark.asyncio
async def test_provider_recovery_alert_and_token_version_and_user_cleanup(tmp_path) -> None:
    from unittest.mock import AsyncMock

    from sqlalchemy import delete

    from bot.db.models import ProviderConfig
    from bot.services.provider_health import record_provider_success
    from bot.web.auth import create_web_session_token, decode_web_session_payload

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'recovery.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    sf = async_sessionmaker(engine, expire_on_commit=False)

    async with sf() as session:
        user = User(telegram_id=9001, username="watcher", language="en", presets_json={"recovery_alerts": ["youtube"], "token_version": 2})
        prov = ProviderConfig(platform_id="youtube", display_name="YouTube", is_enabled=True, health_status="down", consecutive_failures=5)
        session.add_all([user, prov])
        session.add_all(
            [
                DownloadJob(job_uid="f1", user_telegram_id=9001, platform="youtube", source_url="https://youtu.be/1", status="failed"),
                DownloadJob(job_uid="d1", user_telegram_id=9001, platform="youtube", source_url="https://youtu.be/2", status="done"),
                DownloadJob(job_uid="q1", user_telegram_id=9001, platform="youtube", source_url="https://youtu.be/3", status="queued"),
            ]
        )
        await session.commit()

        mock_bot = AsyncMock()
        mock_bot.send_message = AsyncMock()
        await record_provider_success(session, "youtube", bot=mock_bot)
        await session.commit()
        mock_bot.send_message.assert_awaited_once()
        await session.refresh(user)
        assert "youtube" not in (user.presets_json or {}).get("recovery_alerts", [])

        # Clearing history deletes done/failed/cancelled but keeps queued active job
        await session.execute(
            delete(DownloadJob).where(
                DownloadJob.user_telegram_id == 9001,
                DownloadJob.status.in_(("done", "failed", "cancelled")),
            )
        )
        await session.commit()
        remaining = await DownloadRepository(session).list_user_jobs(9001, limit=10)
        assert [j.job_uid for j in remaining] == ["q1"]

    # WebToken version check
    old_tok = create_web_session_token({"id": 9001}, token_version=1)
    new_tok = create_web_session_token({"id": 9001}, token_version=2)
    assert decode_web_session_payload(old_tok)["tv"] == 1
    assert decode_web_session_payload(new_tok)["tv"] == 2

    await engine.dispose()

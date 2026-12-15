"""Tests for Social-to-Channel Auto-Publisher (Twitter/X + RSS + Digest + Moderation + Bundles + Webhook) and Access Gate (Maintenance, Drain, Invite-Only, Waitlist, VIP-only, Cooldown)."""

from __future__ import annotations

import json
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.models import SubscriptionPlan, UserSubscription, WatchSubscription, utcnow
from bot.db.repositories.user_repo import UserRepository
from bot.middlewares.access_gate import AccessGateMiddleware
from bot.services.access_policy_service import (
    check_and_touch_cooldown,
    create_invite_code,
    decide_waitlist,
    is_user_invite_authorized,
    redeem_access_invite_code,
    request_waitlist_entry,
    subscribe_maintenance_notify,
    update_access_policy,
)
from bot.services.social_feed_service import (
    _parse_rss_or_atom,
    _parse_x_syndication_html,
    is_social_feed_url,
)
from bot.services.watcher_service import (
    create_watcher,
    decide_moderation_item,
    flush_watcher_digests_once,
    install_channel_bundle,
    list_pending_moderation,
    process_due_watchers_once,
)
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_social_feed_parsers_x_syndication_and_rss():
    assert is_social_feed_url("https://x.com/OpenAI") == "twitter_profile"
    assert is_social_feed_url("https://twitter.com/elonmusk?lang=en") == "twitter_profile"
    assert is_social_feed_url("https://example.org/blog/feed/") == "rss_feed"
    assert is_social_feed_url("https://x.com/user/status/12345") is None

    next_payload = {
        "props": {
            "pageProps": {
                "timeline": {
                    "entries": [
                        {"content": {"tweet": {"id_str": "1", "full_text": "RT @someone ignored", "retweeted_status": {"id_str": "0"}}}},
                        {
                            "content": {
                                "tweet": {
                                    "id_str": "2",
                                    "full_text": "GPT launch video #AI",
                                    "extended_entities": {
                                        "media": [
                                            {
                                                "video_info": {
                                                    "variants": [
                                                        {"content_type": "video/mp4", "bitrate": 832000, "url": "https://video.twimg.com/hi.mp4"},
                                                        {"content_type": "video/mp4", "bitrate": 256000, "url": "https://video.twimg.com/lo.mp4"},
                                                    ]
                                                }
                                            }
                                        ]
                                    },
                                }
                            }
                        },
                    ]
                }
            }
        }
    }
    html_doc = f'<html><script id="__NEXT_DATA__" type="application/json">{json.dumps(next_payload)}</script></html>'
    posts = _parse_x_syndication_html(html_doc, "OpenAI", exclude_retweets=True)
    assert len(posts) == 1
    assert posts[0]["id"] == "2"
    assert posts[0]["media_url"] == "https://video.twimg.com/hi.mp4"
    assert posts[0]["has_media"] is True

    rss_xml = """<rss><channel><item><title>AI Paper Released</title><link>https://example.com/1</link><guid>g1</guid></item></channel></rss>"""
    rss_items = _parse_rss_or_atom(rss_xml)
    assert len(rss_items) == 1
    assert rss_items[0]["title"] == "AI Paper Released"
    assert rss_items[0]["url"] == "https://example.com/1"


@pytest.mark.asyncio
async def test_social_watcher_moderation_digest_bundles_and_webhook(db_session_factory, monkeypatch):
    webhook_calls: list[tuple[str, dict]] = []

    async def fake_fetch(url: str, *, exclude_retweets: bool = True):
        return (
            "twitter_profile",
            [
                {
                    "id": "tw_100",
                    "title": "New AI Model",
                    "text": "New AI Model released",
                    "url": "https://x.com/OpenAI/status/100",
                    "media_url": "https://video.twimg.com/clip.mp4",
                    "has_media": True,
                    "is_retweet": False,
                }
            ],
        )

    async def fake_webhook(url: str, payload: dict):
        webhook_calls.append((url, payload))
        return {"ok": True}

    monkeypatch.setattr("bot.services.watcher_service.fetch_social_feed_items", fake_fetch)
    monkeypatch.setattr("bot.services.watcher_service.push_job_to_export_webhook", fake_webhook)
    monkeypatch.setattr("bot.services.watcher_service.translate_caption", AsyncMock(return_value="مدل هوش مصنوعی جدید منتشر شد"))

    bot = AsyncMock()
    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(101, "owner", "Owner")
        plan = SubscriptionPlan(
            slug="pro_social",
            name_fa="پرو",
            name_en="Pro",
            price_toman=100_000,
            duration_days=30,
            daily_quota=0,
            max_quality="4k",
            max_file_mb=2000,
        )
        session.add(plan)
        await session.flush()
        session.add(
            UserSubscription(
                user_telegram_id=101,
                plan_id=plan.id,
                expires_at=utcnow() + timedelta(days=30),
                status="active",
            )
        )
        await update_access_policy(session, global_webhook_url="https://hooks.example.com/n8n")

        # 1-click Bundle install
        installed = await install_channel_bundle(
            session,
            101,
            "ai_news",
            target_chat_id="@ai_chan",
            auto_translate=True,
            require_moderation=True,
        )
        assert len(installed) >= 2

        # Due moderation watcher
        installed[0].next_run_at = utcnow() - timedelta(minutes=5)
        # Digest watcher
        d_res = await create_watcher(
            session,
            101,
            source_url="https://hnrss.org/frontpage",
            label="HN Digest",
            target_chat_id="@digest_chan",
            digest_mode=True,
        )
        assert d_res["ok"] is True
        d_watcher: WatchSubscription = d_res["watcher"]
        d_watcher.next_run_at = utcnow() - timedelta(minutes=5)
        await session.flush()

        triggered = await process_due_watchers_once(session, bot)
        assert triggered == 2
        assert len(webhook_calls) >= 2
        assert webhook_calls[0][0] == "https://hooks.example.com/n8n"
        assert webhook_calls[0][1]["event"] == "social_capture"

        pending = await list_pending_moderation(session, 101)
        assert len(pending) == 1
        assert "مدل هوش مصنوعی" in pending[0].caption

        # Approve moderation -> dispatches video to @ai_chan
        ok = await decide_moderation_item(session, 101, pending[0].id, approve=True, bot=bot)
        assert ok is True
        bot.send_video.assert_awaited_once()
        assert bot.send_video.await_args.args[0] == "@ai_chan"

        # Flush Digest -> posts summary to @digest_chan
        flushed = await flush_watcher_digests_once(session, bot)
        assert flushed == 1
        assert "@digest_chan" in [call.args[0] for call in bot.send_message.await_args_list]


@pytest.mark.asyncio
async def test_access_gate_maintenance_invite_waitlist_drain_and_api(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:GATE_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    bot = AsyncMock()
    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(101, "user1", "User 1")
        await UserRepository(session).get_or_create(999, "admin", "Admin")

        # 1) Maintenance mode + Notify-Me auto-resume
        await update_access_policy(session, maintenance_mode=True, maintenance_eta="15:00", maintenance_message="Upgrading DB")
        cnt = await subscribe_maintenance_notify(session, 101)
        assert cnt == 1

        # Middleware blocks regular user during maintenance
        mw = AccessGateMiddleware()
        next_handler = AsyncMock()
        user_msg = SimpleNamespace(from_user=SimpleNamespace(id=101), text="https://youtu.be/abc", answer=AsyncMock())
        await mw(next_handler, user_msg, {"session": session})
        next_handler.assert_not_awaited()
        user_msg.answer.assert_awaited_once()
        assert "15:00" in user_msg.answer.await_args.args[0]

        # Admin bypasses middleware cleanly
        admin_msg = SimpleNamespace(from_user=SimpleNamespace(id=999), text="/start", answer=AsyncMock())
        await mw(next_handler, admin_msg, {"session": session})
        next_handler.assert_awaited_once()

        # Disabling maintenance auto-notifies subscriber 101
        await update_access_policy(session, bot=bot, maintenance_mode=False)
        bot.send_message.assert_awaited_once()
        assert bot.send_message.await_args.args[0] == 101

        # 2) Invite-only + Waitlist + Invite code redemption + User cap
        await update_access_policy(session, invite_only=True)
        assert await is_user_invite_authorized(session, 101) is False

        wl = await request_waitlist_entry(session, 101, note="Please let me in")
        assert wl.status == "pending"

        inv = await create_invite_code(session, creator_telegram_id=999, max_uses=2, is_admin=True)
        res_redeem = await redeem_access_invite_code(session, 101, inv.code)
        assert res_redeem["ok"] is True
        assert await is_user_invite_authorized(session, 101) is True

        # Waitlist approve path for user 202
        await UserRepository(session).get_or_create(202, "user2", "User 2")
        await request_waitlist_entry(session, 202)
        await decide_waitlist(session, 202, approved=True, bot=bot)
        assert await is_user_invite_authorized(session, 202) is True

        # Anti-spam cooldown helper
        assert check_and_touch_cooldown(777, 30) == 0
        assert check_and_touch_cooldown(777, 30) > 0
        assert check_and_touch_cooldown(999, 30) == 0  # admin exempt
        await session.commit()

    # 3) HTTP Admin & User API checks
    app = create_web_app(session_factory=db_session_factory, bot=bot, cache=None)
    h_user = {"X-Telegram-Init-Data": _build_init_data("123456:GATE_TOKEN", {"id": 101, "first_name": "User 1"})}
    h_admin = {"X-Telegram-Init-Data": _build_init_data("123456:GATE_TOKEN", {"id": 999, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        # Turn on Drain Mode via Admin API
        p_upd = await client.post("/api/admin/access-policy", headers=h_admin, json={"drain_mode": True, "invite_only": False})
        assert p_upd.status == 200
        assert (await p_upd.json())["policy"]["drain_mode"] is True

        # User download must be rejected with 503 while Drain Mode is active
        dl_rej = await client.post("/api/user/download", headers=h_user, json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
        assert dl_rej.status == 503

        # Switch Drain off, VIP-only on -> rejected with 403 for non-VIP
        await client.post("/api/admin/access-policy", headers=h_admin, json={"drain_mode": False, "vip_only_mode": True})
        dl_vip = await client.post("/api/user/download", headers=h_user, json={"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"})
        assert dl_vip.status == 403

        # Reset flags & test Bundles + User Invite Code cap HTTP endpoints
        await client.post("/api/admin/access-policy", headers=h_admin, json={"vip_only_mode": False})
        b_res = await client.get("/api/user/watchers/bundles", headers=h_user)
        assert b_res.status == 200
        assert len((await b_res.json())["bundles"]) >= 3

        inv_gen = await client.post("/api/user/invites", headers=h_user)
        assert inv_gen.status == 200
        assert (await inv_gen.json())["code"].startswith("INV-")

        me_res = await client.get("/api/user/me", headers=h_user)
        assert me_res.status == 200
        me_json = await me_res.json()
        assert "system_status" in me_json
        assert me_json["system_status"]["vip_only_mode"] is False


@pytest.mark.asyncio
async def test_instagram_profile_live_story_bio_and_per_username_customization(db_session_factory, monkeypatch):
    from bot.downloaders.providers.instagram import InstagramDownloader
    from bot.downloaders.registry import DownloaderRegistry
    from bot.services.social_feed_service import parse_instagram_profile_payload

    # Direct URL registry & social feed parser both handle bare instagram.com/<username>
    reg = DownloaderRegistry()
    reg.register(InstagramDownloader())
    assert reg.match_url("https://www.instagram.com/nasa/").platform_id == "instagram"
    assert reg.match_url("https://instagram.com/cristiano?igsh=abc").platform_id == "instagram"
    assert is_social_feed_url("https://instagram.com/nasa") == "instagram_profile"
    assert is_social_feed_url("ig:@nasa") == "instagram_profile"

    # Snapshot parser test (post + story + live + bio)
    snap_v1 = parse_instagram_profile_payload(
        "nasa",
        {
            "id": "528817151",
            "full_name": "NASA",
            "biography": "Explore the universe",
            "is_live": True,
            "live_broadcast_id": "live_9001",
            "edge_owner_to_timeline_media": {
                "edges": [
                    {
                        "node": {
                            "id": "post_1",
                            "shortcode": "CxABC123",
                            "is_video": True,
                            "edge_media_to_caption": {"edges": [{"node": {"text": "Mars Rover Clip"}}]},
                        }
                    }
                ]
            },
        },
        {
            "items": [
                {"pk": "st_500", "video_versions": [{"url": "https://cdn.ig.com/st500.mp4"}]}
            ]
        },
    )
    assert snap_v1["is_live"] is True
    assert snap_v1["live_id"] == "live_9001"
    assert snap_v1["latest_post"]["url"] == "https://www.instagram.com/p/CxABC123/"
    assert snap_v1["latest_story"]["id"] == "st_500"

    snap_v2 = dict(snap_v1)
    snap_v2["bio_hash"] = "changed_hash_99"
    snap_v2["biography"] = "New Bio Updated"
    current_snap = [snap_v1]

    monkeypatch.setattr(
        "bot.services.watcher_service.fetch_instagram_profile_snapshot",
        AsyncMock(side_effect=lambda *a, **kw: current_snap[0]),
    )
    enqueued_mock = AsyncMock()
    monkeypatch.setattr("bot.services.watcher_service.enqueue_download", enqueued_mock)

    bot = AsyncMock()
    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(303, "igowner", "IG Owner")
        w_res = await create_watcher(
            session,
            303,
            source_url="ig:@nasa",
            target_chat_id="@nasa_updates",
            ig_watch_posts=True,
            ig_watch_stories=True,
            ig_notify_live=True,
            ig_notify_bio=True,
            ig_notify_only=True,
            ig_custom_alert="🚨 خبر داغ NASA!",
        )
        assert w_res["ok"] is True
        w: WatchSubscription = w_res["watcher"]
        assert w.platform == "instagram_profile"
        assert w.source_url == "https://www.instagram.com/nasa/"
        w.next_run_at = utcnow() - timedelta(minutes=5)
        await session.flush()

        # First run triggers Live + Story + Post notifications (notify_only=True => 0 downloads)
        hits1 = await process_due_watchers_once(session, bot)
        assert hits1 == 3
        enqueued_mock.assert_not_awaited()
        sent_texts = [call.args[1] for call in bot.send_message.await_args_list]
        assert any("همین الان لایو شد" in txt and "🚨 خبر داغ NASA!" in txt for txt in sent_texts)
        assert any("استوری جدید" in txt for txt in sent_texts)
        assert any("پست/ریلز جدید" in txt for txt in sent_texts)

        # Second run with bio change -> triggers ONLY bio alert (no duplicate live/story/post alerts)
        bot.send_message.reset_mock()
        current_snap[0] = snap_v2
        w.next_run_at = utcnow() - timedelta(minutes=5)
        hits2 = await process_due_watchers_once(session, bot)
        assert hits2 == 1
        assert "تغییر بیوگرافی" in bot.send_message.await_args.args[1]

        # Watcher #2 with auto-download & stories disabled
        w2_res = await create_watcher(
            session,
            303,
            source_url="https://www.instagram.com/spacex/",
            ig_watch_posts=True,
            ig_watch_stories=False,
            ig_notify_live=False,
            ig_notify_only=False,
        )
        assert w2_res["ok"] is True
        w2: WatchSubscription = w2_res["watcher"]
        w2.next_run_at = utcnow() - timedelta(minutes=5)
        await session.flush()
        hits3 = await process_due_watchers_once(session, bot)
        assert hits3 == 1
        enqueued_mock.assert_awaited_once()
        await session.commit()

    # Customize per-username settings via Mini App API
    monkeypatch.setenv("BOT_TOKEN", "123456:IG_TOKEN")
    get_settings.cache_clear()
    app = create_web_app(session_factory=db_session_factory, bot=bot, cache=None)
    h = {"X-Telegram-Init-Data": _build_init_data("123456:IG_TOKEN", {"id": 303, "first_name": "IG Owner"})}
    async with TestClient(TestServer(app)) as client:
        r = await client.post(
            f"/api/user/watchers/{w.id}/config",
            headers=h,
            json={"ig_notify_live": False, "ig_custom_alert": "هشدار ویرایش‌شده"},
        )
        assert r.status == 200
        body = await r.json()
        assert body["filters"]["ig_notify_live"] is False
        assert body["filters"]["ig_custom_alert"] == "هشدار ویرایش‌شده"


@pytest.mark.asyncio
async def test_ban_and_rate_limit_middlewares_unwrap_update(db_session_factory):
    from datetime import datetime, timezone

    from aiogram.types import Chat, Message, Update
    from aiogram.types import User as TgUser

    from bot.middlewares.ban_check import BanCheckMiddleware
    from bot.middlewares.rate_limit import RateLimitMiddleware

    tg_user = TgUser(id=505, is_bot=False, first_name="Banned")
    msg = Message(
        message_id=1,
        date=datetime.now(timezone.utc),
        chat=Chat(id=505, type="private"),
        from_user=tg_user,
        text="hello",
    )
    upd = Update(update_id=1, message=msg)

    # Rate limit blocks 2nd Update within window
    rl = RateLimitMiddleware(max_events=1, window_seconds=60.0)
    nxt = AsyncMock()
    ans = AsyncMock()
    object.__setattr__(msg, "answer", ans)
    await rl(nxt, upd, {})
    await rl(nxt, upd, {})
    assert nxt.await_count == 1
    assert ans.await_count == 1

    # BanCheck blocks banned user's Update cleanly
    async with db_session_factory() as session:
        u = await UserRepository(session).get_or_create(505, "banned", "Banned")
        u.is_banned = True
        await session.flush()

        nxt2 = AsyncMock()
        ans2 = AsyncMock()
        object.__setattr__(msg, "answer", ans2)
        bc = BanCheckMiddleware()
        await bc(nxt2, upd, {"session": session})
        nxt2.assert_not_awaited()
        ans2.assert_awaited_once()


@pytest.mark.asyncio
async def test_channel_target_delivery_and_api_error_middleware(db_session_factory, monkeypatch, tmp_path):

    from bot.db.repositories.download_repo import DownloadRepository
    from bot.downloaders.base import DownloadResult
    from bot.services.download_orchestrator import execute_download_job

    async def fake_resolve_or_dl(req, ctx, progress_cb):
        out = tmp_path / "chan.mp4"
        out.write_bytes(b"VID")
        return DownloadResult(file_path=out, media_type="video", title="Channel Video")

    bot = AsyncMock()
    bot.me.return_value = SimpleNamespace(username="MediaPulseBot")
    sent_msg = SimpleNamespace(video=SimpleNamespace(file_id="CHAN_FID_1"), message_id=88)
    bot.send_video.return_value = sent_msg

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(707, "chanowner", "Chan Owner")
        await DownloadRepository(session).create_job(
            job_uid="chan_job_1",
            user_telegram_id=707,
            platform="youtube",
            source_url="https://youtu.be/chan1",
            quality="best",
            target_format="original",
            media_id="chan1",
            title="Channel Test",
            options_json={"reply_chat_id": "@my_public_channel"},
        )
        await session.commit()

    class FakeProvider:
        platform_id = "youtube"
        requires_age_verification = False

        async def download(self, req, ctx, progress_cb):
            return await fake_resolve_or_dl(req, ctx, progress_cb)

    monkeypatch.setattr("bot.services.download_orchestrator.get_registry", lambda: SimpleNamespace(get=lambda pid: FakeProvider()))
    monkeypatch.setattr("bot.services.download_orchestrator.mirror_to_archive_channel", AsyncMock())
    monkeypatch.setenv("DOWNLOAD_TEMP_DIR", str(tmp_path))
    monkeypatch.setenv("BOT_TOKEN", "123456:ERR_TOKEN")
    get_settings.cache_clear()

    await execute_download_job(job_uid="chan_job_1", session_factory=db_session_factory, bot=bot)
    bot.send_video.assert_awaited_once()
    assert bot.send_video.await_args.args[0] == "@my_public_channel"

    # API error middleware returns clean 400 JSON on malformed request payload
    app = create_web_app(session_factory=db_session_factory, bot=bot, cache=None)
    h = {"X-Telegram-Init-Data": _build_init_data("123456:ERR_TOKEN", {"id": 707, "first_name": "Chan Owner"})}
    async with TestClient(TestServer(app)) as client:
        bad = await client.post(
            "/api/user/collections/not_an_int/publish",
            headers={**h, "Content-Type": "application/json"},
            data="{bad json",
        )
        assert bad.status == 400
        err_json = await bad.json()
        assert err_json["ok"] is False

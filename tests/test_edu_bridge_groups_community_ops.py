"""Tests for Academy/Docs downloaders, arXiv search, Channel Bridge, Per-Group rules, Community Mixes, and Admin Queue/Speedtest."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp.test_utils import TestClient, TestServer

from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.user_repo import UserRepository
from bot.downloaders.base import DownloadContext, DownloadRequest
from bot.downloaders.providers.academy_edu import AcademyEduDownloader
from bot.downloaders.providers.documents import DocumentsDownloader
from bot.downloaders.registry import DownloaderRegistry
from bot.services.channel_bridge_service import create_bridge, process_incoming_channel_post
from bot.services.group_config_service import evaluate_group_policy, upsert_group_config
from bot.services.music_search import search_edu_docs
from bot.services.quota_service import EffectiveEntitlements
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


@pytest.mark.asyncio
async def test_academy_and_documents_plugins_and_arxiv_search(tmp_path, monkeypatch):
    reg = DownloaderRegistry()
    reg.register(AcademyEduDownloader())
    reg.register(DocumentsDownloader())

    assert reg.match_url("https://vimeo.com/123456789").platform_id == "academy_edu"
    assert reg.match_url("https://www.ted.com/talks/example_talk").platform_id == "academy_edu"
    assert reg.match_url("https://www.coursera.org/learn/ml-course").platform_id == "academy_edu"
    assert reg.match_url("https://arxiv.org/abs/2401.12345").platform_id == "documents"
    assert reg.match_url("https://example.org/files/paper.epub").platform_id == "documents"

    doc_plugin = DocumentsDownloader()
    ctx = DownloadContext(work_dir=tmp_path)
    meta = await doc_plugin.extract("https://arxiv.org/abs/2401.12345", ctx)
    assert meta.source_url == "https://arxiv.org/pdf/2401.12345.pdf"
    assert meta.title == "arxiv_2401.12345.pdf"

    # SSRF internal URL must be blocked
    with pytest.raises(ValueError):
        await doc_plugin.download(
            DownloadRequest(url="http://127.0.0.1/secret.pdf"),
            ctx,
            AsyncMock(),
        )

    fake_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <id>http://arxiv.org/abs/2405.00001v1</id>
        <title>Attention &amp; Beyond</title>
        <author><name>Jane Researcher</name></author>
      </entry>
    </feed>"""

    class FakeResp:
        text = fake_xml

        def raise_for_status(self):
            return None

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, url, **kwargs):
            return FakeResp()

    monkeypatch.setattr("bot.services.music_search.httpx.AsyncClient", FakeClient)
    hits = await search_edu_docs("attention", limit=5)
    assert len(hits) == 1
    assert hits[0].kind == "docs"
    assert hits[0].title == "Attention & Beyond"
    assert hits[0].artist == "Jane Researcher"
    assert hits[0].url == "http://arxiv.org/pdf/2405.00001v1.pdf"


@pytest.mark.asyncio
async def test_channel_bridge_and_group_config_policies(db_session_factory):
    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(101, "owner", "Owner")
        await create_bridge(
            session,
            101,
            source_chat_id="-100111",
            target_chat_id="@target_chan",
            caption_template="{title}\nvia @TargetBrand",
            strip_links=True,
        )

        # Simulate incoming channel post with a foreign link
        msg = SimpleNamespace(
            chat=SimpleNamespace(id=-100111, username=None),
            message_id=42,
            text="Check https://spam.example.com for details",
            caption=None,
            photo=None,
            video=None,
            document=None,
            audio=None,
        )
        bot = AsyncMock()
        bot.me.return_value = SimpleNamespace(username="MediaPulseBot")
        forwarded = await process_incoming_channel_post(msg, bot, session)
        assert forwarded == 1
        bot.send_message.assert_awaited_once()
        sent_text = bot.send_message.await_args.args[1]
        assert "spam.example.com" not in sent_text
        assert "@TargetBrand" in sent_text

        # Per-group rules
        await upsert_group_config(
            session,
            chat_id=-100999,
            owner_telegram_id=101,
            allowed_platforms=["youtube", "spotify"],
            max_file_mb=50,
            vip_only=True,
            admin_tag="#vip_group",
            is_enabled=True,
        )
        def _ent(is_paid: bool) -> EffectiveEntitlements:
            return EffectiveEntitlements(
                plan_name="Pro" if is_paid else "Free",
                is_paid=is_paid,
                daily_quota=0 if is_paid else 5,
                used_today=0,
                extra_quota_balance=0,
                max_file_mb=500 if is_paid else 50,
                max_quality="1080p" if is_paid else "720p",
                allow_playlist=is_paid,
                allow_format_convert=is_paid,
                allow_private_ig=is_paid,
                allow_ai_tools=is_paid,
                priority_queue=is_paid,
                remove_watermark_footer=is_paid,
            )

        free_ent = _ent(False)
        ok, err, _ = await evaluate_group_policy(session, -100999, "youtube", free_ent)
        assert ok is False
        assert "VIP" in (err or "")

        paid_ent = _ent(True)
        ok2, err2, _ = await evaluate_group_policy(session, -100999, "instagram", paid_ent)
        assert ok2 is False
        assert "youtube" in (err2 or "")

        ok3, err3, meta = await evaluate_group_policy(session, -100999, "youtube", paid_ent)
        assert ok3 is True
        assert err3 is None
        assert meta["max_file_mb"] == 50
        assert meta["admin_tag"] == "#vip_group"

        await upsert_group_config(session, chat_id=-100999, owner_telegram_id=101, is_enabled=False)
        ok4, err4, _ = await evaluate_group_policy(session, -100999, "youtube", paid_ent)
        assert ok4 is False
        assert "غیرفعال" in (err4 or "")


@pytest.mark.asyncio
async def test_community_mixes_bridges_groups_and_admin_ops_api(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:OPS_TOKEN")
    monkeypatch.setenv("ADMIN_IDS", "[999]")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(101, "creator", "Creator")
        await UserRepository(session).get_or_create(202, "voter", "Voter")
        job = await DownloadRepository(session).create_job(
            job_uid="ops_job_1",
            user_telegram_id=101,
            platform="youtube",
            source_url="https://youtu.be/abc",
            quality="720p",
            target_format="mp4",
            title="Ops Test Video",
        )
        job.status = "downloading"
        job.progress = 40
        await session.commit()

    class FakeSpeedClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def get(self, url, **kwargs):
            return SimpleNamespace(status_code=200)

    monkeypatch.setattr("bot.services.proxy_service.httpx.AsyncClient", FakeSpeedClient)
    monkeypatch.setattr("bot.services.download_orchestrator.execute_download_job", AsyncMock())

    fake_bot = AsyncMock()
    fake_bot.get_me.return_value = SimpleNamespace(id=999999)
    fake_bot.get_chat.side_effect = lambda ref: SimpleNamespace(
        id=ref if isinstance(ref, int) else -100555,
        type="channel" if isinstance(ref, str) and ref.startswith("@") else "supergroup",
        username=ref.lstrip("@") if isinstance(ref, str) and ref.startswith("@") else None,
    )
    fake_bot.get_chat_member.return_value = SimpleNamespace(
        status="administrator", can_post_messages=True, can_send_messages=True
    )
    app = create_web_app(session_factory=db_session_factory, bot=fake_bot, cache=None)
    h1 = {"X-Telegram-Init-Data": _build_init_data("123456:OPS_TOKEN", {"id": 101, "first_name": "Creator"})}
    h2 = {"X-Telegram-Init-Data": _build_init_data("123456:OPS_TOKEN", {"id": 202, "first_name": "Voter"})}
    ha = {"X-Telegram-Init-Data": _build_init_data("123456:OPS_TOKEN", {"id": 999, "first_name": "Admin"})}

    async with TestClient(TestServer(app)) as client:
        # Community Mix publish + list + upvote + public slug
        c_res = await client.post("/api/user/collections", headers=h1, json={"name": "Study Mix"})
        col_id = (await c_res.json())["collection"]["id"]

        pub = await client.post(f"/api/user/collections/{col_id}/publish", headers=h1, json={"is_public": True})
        assert pub.status == 200
        pub_data = await pub.json()
        assert pub_data["is_public"] is True
        slug = pub_data["share_slug"]

        comm = await client.get("/api/user/collections/community", headers=h2)
        assert comm.status == 200
        mixes = (await comm.json())["mixes"]
        assert any(m["id"] == col_id for m in mixes)

        up1 = await client.post(f"/api/user/collections/{col_id}/upvote", headers=h2)
        assert (await up1.json())["upvotes"] == 1
        up2 = await client.post(f"/api/user/collections/{col_id}/upvote", headers=h2)
        assert (await up2.json())["upvotes"] == 0

        mix_pub = await client.get(f"/api/public/mix/{slug}")
        assert mix_pub.status == 200
        assert (await mix_pub.json())["mix"]["name"] == "Study Mix"

        # Bridges & Groups HTTP CRUD
        b_add = await client.post(
            "/api/user/bridges",
            headers=h1,
            json={"source_chat_id": "@src_ch", "target_chat_id": "@dst_ch", "strip_links": True},
        )
        assert b_add.status == 200
        bid = (await b_add.json())["id"]
        assert len((await (await client.get("/api/user/bridges", headers=h1)).json())["bridges"]) == 1
        assert (await (await client.post(f"/api/user/bridges/{bid}/toggle", headers=h1)).json())["is_active"] is False
        assert (await (await client.delete(f"/api/user/bridges/{bid}", headers=h1)).json())["ok"] is True

        g_up = await client.post(
            "/api/user/groups",
            headers=h1,
            json={"chat_id": "-100777", "allowed_platforms": ["youtube"], "max_file_mb": 120, "vip_only": True},
        )
        assert g_up.status == 200
        groups = (await (await client.get("/api/user/groups", headers=h1)).json())["groups"]
        assert groups[0]["chat_id"] == -100777
        assert groups[0]["vip_only"] is True

        # Admin Proxy Speedtest & ARQ Queue Inspector + Cancel/Retry
        sp = await client.post("/api/admin/proxies/speedtest", headers=ha)
        assert sp.status == 200
        sp_data = await sp.json()
        assert sp_data["direct_healthy"] is True
        assert len(sp_data["history"]) >= 1

        q_res = await client.get("/api/admin/ops/queue", headers=ha)
        assert q_res.status == 200
        q_data = await q_res.json()
        assert q_data["active_count"] >= 1
        assert any(j["job_uid"] == "ops_job_1" for j in q_data["jobs"])

        c_job = await client.post("/api/admin/ops/jobs/ops_job_1/cancel", headers=ha)
        assert c_job.status == 200
        assert (await c_job.json())["status"] == "cancelled"

        r_job = await client.post("/api/admin/ops/jobs/ops_job_1/retry", headers=ha)
        assert r_job.status == 200
        assert (await r_job.json())["status"] == "queued"

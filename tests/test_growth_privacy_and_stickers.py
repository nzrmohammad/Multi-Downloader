"""Tests for ZIP bundler, privacy EXIF scrub, magnet bridge, auto sticker packs, Team plans, Loyalty tiers & Winback."""
from __future__ import annotations

import zipfile
from datetime import timedelta
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from aiogram.exceptions import TelegramBadRequest
from aiohttp.test_utils import TestClient, TestServer
from PIL import Image

from bot.common.helpers import sanitize_url_tracking
from bot.config import get_settings
from bot.db.models import UserSubscription, utcnow
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.base import DownloadContext, DownloadRequest
from bot.downloaders.media_pipeline import bundle_files_zip, strip_media_metadata
from bot.downloaders.providers.torrent import MagnetTorrentDownloader
from bot.services.loyalty_service import get_user_loyalty_status
from bot.services.purchase_service import purchase_subscription
from bot.services.quota_service import resolve_entitlements
from bot.services.retention_service import run_winback_offers_once
from bot.services.sticker_pack_service import add_sticker_to_user_pack, build_user_pack_name
from bot.services.team_service import add_team_member, list_team_members, remove_team_member
from bot.web.server import create_web_app
from tests.test_security_and_session_pool import _build_init_data


def test_url_tracking_sanitizer_and_fonts_present():
    cleaned = sanitize_url_tracking("https://www.instagram.com/reel/ABC123/?igsh=xyz&utm_source=ig_web")
    assert cleaned == "https://www.instagram.com/reel/ABC123/"

    yt_cleaned = sanitize_url_tracking("https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=track123&utm_medium=share")
    assert yt_cleaned == "https://www.youtube.com/watch?v=dQw4w9WgXcQ"

    root = Path(__file__).resolve().parents[1]
    html = (root / "frontend" / "index.html").read_text(encoding="utf-8")
    tokens_css = (root / "frontend" / "src" / "styles" / "tokens.css").read_text(encoding="utf-8")
    assert "Vazirmatn" in html
    assert "Lalezar" not in html
    assert "Dastkhat" in tokens_css
    assert (root / "frontend" / "src" / "assets" / "fonts" / "Dastkhat-Variable.woff2").is_file()


@pytest.mark.asyncio
async def test_zip_bundler_and_exif_privacy_scrubber(tmp_path):
    img_path = tmp_path / "photo.jpg"
    im = Image.new("RGB", (16, 16), color=(10, 20, 30))
    exif = im.getexif()
    exif[0x010F] = "SecretPhoneBrand"
    im.save(img_path, format="JPEG", exif=exif)

    stripped = await strip_media_metadata(img_path, tmp_path)
    assert stripped.exists()
    with Image.open(stripped) as clean_im:
        assert 0x010F not in clean_im.getexif()

    f2 = tmp_path / "track.mp3"
    f2.write_bytes(b"mp3-bytes")
    out_zip = tmp_path / "bundle.zip"
    bundle_files_zip([stripped, f2], out_zip)
    with zipfile.ZipFile(out_zip) as zf:
        names = zf.namelist()
        assert len(names) == 2
        assert any("photo_clean.jpg" in n for n in names)


@pytest.mark.asyncio
async def test_magnet_torrent_downloader(tmp_path):
    prov = MagnetTorrentDownloader()
    assert prov.matches("magnet:?xt=urn:btih:0123456789ABCDEF0123456789ABCDEF01234567&dn=Sample+Movie")
    meta = await prov.extract("magnet:?xt=urn:btih:0123456789ABCDEF&dn=Sample+Movie", DownloadContext(work_dir=tmp_path))
    assert meta.title == "Sample Movie"

    # When aria2c is missing on host, raises clear runtime error
    with patch("shutil.which", return_value=None):
        with pytest.raises(RuntimeError, match="aria2c"):
            await prov.download(
                DownloadRequest(url="magnet:?xt=urn:btih:0123456789ABCDEF"),
                DownloadContext(work_dir=tmp_path),
                AsyncMock(),
            )


@pytest.mark.asyncio
async def test_auto_sticker_pack_creator_adds_or_creates(tmp_path):
    webm = tmp_path / "clip.webm"
    webm.write_bytes(b"webm")

    bot = AsyncMock()
    bot_me = MagicMock()
    bot_me.username = "MediaPulseBot"
    bot.me = AsyncMock(return_value=bot_me)

    pack_name = build_user_pack_name(4242, "MediaPulseBot")
    assert pack_name == "mp4242_by_MediaPulseBot"

    # First call fails add_sticker_to_set -> falls back to create_new_sticker_set
    bot.add_sticker_to_set = AsyncMock(
        side_effect=TelegramBadRequest(method=MagicMock(), message="STICKERSET_INVALID")
    )
    bot.create_new_sticker_set = AsyncMock(return_value=True)

    url = await add_sticker_to_user_pack(bot, 4242, "Ali", webm)
    assert url == "https://t.me/addstickers/mp4242_by_MediaPulseBot"
    assert bot.create_new_sticker_set.await_count == 1


@pytest.mark.asyncio
async def test_team_sharing_loyalty_discount_and_winback(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        u_repo = UserRepository(session)
        s_repo = SubscriptionRepository(session)
        w_repo = WalletRepository(session)
        dl_repo = DownloadRepository(session)

        await s_repo.ensure_default_plans()
        plans = await s_repo.list_plans()
        paid_plan = next(p for p in plans if p.price_toman > 0)

        await u_repo.get_or_create(100, username="owner")
        await u_repo.get_or_create(200, username="teammate")
        await u_repo.get_or_create(300, username="churned")

        # Give owner 25 completed downloads -> Silver Loyalty (5% discount)
        for i in range(25):
            j = await dl_repo.create_job(f"dl-{i}", 100, "youtube", f"https://youtu.be/{i}")
            await dl_repo.mark_status(j, "done", progress=100)

        loyalty = await get_user_loyalty_status(session, 100)
        assert loyalty["tier"] == "silver"
        assert loyalty["discount_percent"] == 5

        await w_repo.adjust_balance(100, paid_plan.price_toman, kind="manual")
        purchase = await purchase_subscription(session, 100, paid_plan.id)
        assert purchase.ok is True
        # Final amount received 5% loyalty discount automatically
        assert purchase.final_amount < paid_plan.price_toman

        # Share with teammate 200
        res_team = await add_team_member(session, 100, 200)
        assert res_team["ok"] is True
        assert len(await list_team_members(session, 100)) == 1

        ent_member = await resolve_entitlements(session, 200)
        assert ent_member.is_paid is True
        assert ent_member.is_team_member is True

        assert await remove_team_member(session, 100, 200) is True
        ent_after = await resolve_entitlements(session, 200)
        assert ent_after.is_paid is False

        # Churned subscription expired 10 days ago triggers Winback coupon
        old_sub = UserSubscription(
            user_telegram_id=300,
            plan_id=paid_plan.id,
            status="expired",
            starts_at=utcnow() - timedelta(days=40),
            expires_at=utcnow() - timedelta(days=10),
        )
        session.add(old_sub)
        await session.commit()

        fake_bot = AsyncMock()
        sent = await run_winback_offers_once(session, fake_bot)
        assert sent == 1
        assert await run_winback_offers_once(session, fake_bot) == 0  # 30-day cooldown prevents repeat


@pytest.mark.asyncio
async def test_team_api_endpoints(db_session_factory, monkeypatch):
    monkeypatch.setenv("BOT_TOKEN", "123456:TEST_TOKEN")
    get_settings.cache_clear()

    async with db_session_factory() as session:
        await UserRepository(session).get_or_create(8801)
        s_repo = SubscriptionRepository(session)
        await s_repo.ensure_default_plans()
        paid = next(p for p in await s_repo.list_plans() if p.price_toman > 0)
        await s_repo.activate_plan(8801, paid)
        await session.commit()

    app = create_web_app(session_factory=db_session_factory, bot=AsyncMock(), cache=None)
    async with TestClient(TestServer(app)) as client:
        hdr = {"X-Telegram-Init-Data": _build_init_data("123456:TEST_TOKEN", {"id": 8801})}
        r_add = await client.post("/api/user/team", headers=hdr, json={"member_telegram_id": 8802})
        assert r_add.status == 200
        r_list = await client.get("/api/user/team", headers=hdr)
        assert len((await r_list.json())["members"]) == 1
        r_del = await client.delete("/api/user/team/8802", headers=hdr)
        assert (await r_del.json())["ok"] is True

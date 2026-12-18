"""Partner / Reseller HTTP API authenticated via X-API-Key."""
from __future__ import annotations

import shutil
import uuid

from aiohttp import web

from bot.config import get_settings
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.base import DownloadContext
from bot.downloaders.registry import get_registry
from bot.handlers.downloader import enqueue_download
from bot.services.addons_and_reseller import authenticate_reseller_key
from bot.services.proxy_service import acquire_healthy_proxy


def setup_reseller_routes(app: web.Application) -> None:
    app.router.add_post("/api/v1/reseller/analyze", handle_reseller_analyze)
    app.router.add_post("/api/v1/reseller/download", handle_reseller_download)


async def _require_reseller(request: web.Request):
    raw_key = request.headers.get("X-API-Key") or ""
    sf = request.app["session_factory"]
    async with sf() as session:
        row = await authenticate_reseller_key(session, raw_key)
        await session.commit()
        return row


async def handle_reseller_analyze(request: web.Request) -> web.Response:
    key_row = await _require_reseller(request)
    if key_row is None:
        return web.json_response({"ok": False, "error": "Invalid API Key"}, status=401)
    body = await request.json()
    url = str(body.get("url") or "").strip()
    provider = get_registry().match_url(url)
    if provider is None:
        return web.json_response({"ok": False, "error": "Unsupported URL"}, status=400)

    settings = get_settings()
    sf = request.app["session_factory"]
    async with sf() as session:
        from bot.services.app_settings_service import get_store_settings

        store = await get_store_settings(session)
        if provider.requires_age_verification and not store.adult_enabled:
            return web.json_response({"ok": False, "error": "Service disabled"}, status=403)
        proxy_url = await acquire_healthy_proxy(session)

    work_dir = settings.temp_dir_path / f"reseller_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        meta = await provider.extract(url, DownloadContext(work_dir=work_dir, proxy_url=proxy_url))
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
    return web.json_response(
        {
            "ok": True,
            "platform": meta.platform,
            "title": meta.title,
            "thumbnail_url": meta.thumbnail_url,
            "duration_sec": meta.duration_sec,
            "qualities": [{"id": q.id, "label": q.label} for q in meta.qualities],
        }
    )


async def handle_reseller_download(request: web.Request) -> web.Response:
    key_row = await _require_reseller(request)
    if key_row is None:
        return web.json_response({"ok": False, "error": "Invalid API Key"}, status=401)

    body = await request.json()
    url = str(body.get("url") or "").strip()
    quality = str(body.get("quality") or "best")
    target_format = str(body.get("target_format") or "original")
    provider = get_registry().match_url(url)
    if provider is None:
        return web.json_response({"ok": False, "error": "Unsupported URL"}, status=400)
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        from bot.services.app_settings_service import get_store_settings

        store = await get_store_settings(session)
        if provider.requires_age_verification and not store.adult_enabled:
            return web.json_response({"ok": False, "error": "Service disabled"}, status=403)
        wallet_repo = WalletRepository(session)
        fee = store.reseller_fee_toman
        if fee > 0:
            try:
                await wallet_repo.adjust_balance(
                    key_row.user_telegram_id,
                    -fee,
                    kind="reseller_api",
                    reference=f"key:{key_row.id}",
                    note=f"API request ({provider.platform_id})",
                )
            except ValueError:
                return web.json_response({"ok": False, "error": "Insufficient reseller wallet balance"}, status=402)
        job_uid = await enqueue_download(
            bot=bot,
            session=session,
            user_id=key_row.user_telegram_id,
            platform=provider.platform_id,
            url=url,
            quality=quality,
            target_format=target_format,
            enforce_cap=False,
        )
        await session.commit()
    return web.json_response({"ok": True, "job_uid": job_uid, "fee_toman": fee})

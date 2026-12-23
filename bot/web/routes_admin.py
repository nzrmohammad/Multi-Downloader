"""Admin API endpoints & Bank SMS Auto-Approval webhook."""
from __future__ import annotations

import asyncio
import hmac
import json
import logging
import secrets
import time
from datetime import timedelta
from html import escape
from io import BytesIO
from pathlib import Path
from typing import Any

from aiogram.types import BufferedInputFile
from aiohttp import web
from sqlalchemy import select

from bot.common.helpers import resolve_bot_username
from bot.config import get_settings
from bot.db.models import (
    AddonPack,
    AdminLog,
    Coupon,
    DownloadJob,
    GiftCode,
    GiftRedemption,
    IGSession,
    Order,
    SubscriptionPlan,
    SupportTicket,
    TGUserbotSession,
    TopupRequest,
    UserSubscription,
    utcnow,
)
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import InstagramSessionManager
from bot.downloaders.userbot_pool import TelegramUserbotPool
from bot.services.admin_notifier import notify_admin_topic
from bot.services.app_settings_service import (
    TOPIC_ATTR_MAP,
    TOPIC_TEST_LABELS,
    get_store_settings,
    update_store_settings,
)
from bot.services.backup_service import (
    build_encrypted_backup_bytes,
    preview_encrypted_backup,
    restore_encrypted_backup,
)
from bot.services.bank_bins import lookup_bank_name
from bot.services.bank_sms_parser import parse_deposit_sms
from bot.services.birthday_service import (
    DEFAULT_BIRTHDAY_TEMPLATE,
    get_birthday_reward_config,
    set_birthday_reward_config,
)
from bot.services.engagement_service import list_tickets
from bot.services.finance_ops_service import (
    build_finance_csv,
    create_campaign,
    create_raffle,
    delete_campaign,
    delete_raffle,
    draw_raffle_winners,
    execute_broadcast,
    list_broadcast_targets,
    list_campaigns,
    list_raffles,
    resolve_broadcast_photo,
    verify_crypto_txid,
)
from bot.services.menu import add_sponsor_channel, delete_sponsor_channel, get_sponsor_channels
from bot.services.nobitex_service import fetch_live_crypto_rates, sync_crypto_rates_once
from bot.services.provider_health import reset_provider_health
from bot.services.proxy_service import (
    add_proxy,
    auto_fetch_and_verify_proxies,
    check_native_tunnels_status,
    check_proxy_health,
    check_warp_status,
    delete_proxy,
    get_auto_proxy_config,
    get_proxy_latency_history,
    list_proxies,
    quick_register_native_tunnel,
    run_server_speedtest,
    set_auto_proxy_config,
)
from bot.services.quota_service import get_happy_hour_config, set_happy_hour_config
from bot.services.referral_service import create_gift_code, list_gift_codes
from bot.services.reports_service import (
    build_admin_report_csv,
    compute_analytics_summary,
    compute_dashboard_analytics,
    compute_detailed_admin_report,
    format_nightly_report_html,
)
from bot.services.retention_service import run_winback_offers_once
from bot.services.telemetry_service import cleanup_temp_dir_detailed, collect_server_telemetry
from bot.services.user_admin_service import (
    delete_admin_user,
    execute_bulk_user_action,
    extend_user_quota_or_plan,
    get_admin_user_detail,
    list_admin_users_enriched,
    update_admin_user_profile,
)
from bot.web.auth import read_part_limited, require_admin_access

_logger = logging.getLogger(__name__)
_BACKGROUND_TASKS: set[asyncio.Task[Any]] = set()


def _track_bg_task(coro: Any) -> asyncio.Task[Any]:
    task = asyncio.create_task(coro)
    _BACKGROUND_TASKS.add(task)

    def _done(t: asyncio.Task[Any]) -> None:
        _BACKGROUND_TASKS.discard(t)
        if not t.cancelled() and t.exception() is not None:
            _logger.error("Admin background task failed: %s", t.exception())

    task.add_done_callback(_done)
    return task


def setup_admin_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/overview", handle_overview)
    app.router.add_post("/api/admin/providers/{platform_id}/toggle", handle_toggle_provider)
    app.router.add_post("/api/admin/providers/{platform_id}/reset-health", handle_reset_provider_health)
    app.router.add_post("/api/admin/ig-sessions", handle_add_ig_session)
    app.router.add_post("/api/admin/ig-sessions/{session_id}/reset", handle_reset_ig_session)
    app.router.add_delete("/api/admin/ig-sessions/{session_id}", handle_delete_ig_session)
    app.router.add_post("/api/admin/tg-userbots", handle_add_tg_userbot)
    app.router.add_delete("/api/admin/tg-userbots/{bot_id}", handle_delete_tg_userbot)
    app.router.add_post("/api/admin/topups/{topup_id}/decide", handle_decide_topup)

    # Plans, Addons, Coupons, Users, Tickets & Broadcast CRUD
    app.router.add_get("/api/admin/plans", handle_list_plans)
    app.router.add_post("/api/admin/plans", handle_create_plan)
    app.router.add_post("/api/admin/plans/bulk-toggle", handle_bulk_toggle_plans)
    app.router.add_post("/api/admin/plans/reorder", handle_reorder_plans)
    app.router.add_post("/api/admin/plans/seed-7-tiers", handle_seed_seven_tiers)
    app.router.add_post("/api/admin/plans/{plan_id}/toggle", handle_toggle_plan)
    app.router.add_post("/api/admin/plans/{plan_id}/update", handle_update_plan)
    app.router.add_delete("/api/admin/plans/{plan_id}", handle_delete_plan)
    app.router.add_get("/api/admin/addons", handle_list_addons)
    app.router.add_post("/api/admin/addons", handle_create_addon)
    app.router.add_post("/api/admin/addons/{addon_id}/toggle", handle_toggle_addon)
    app.router.add_post("/api/admin/addons/{addon_id}/update", handle_update_addon)
    app.router.add_delete("/api/admin/addons/{addon_id}", handle_delete_addon)
    app.router.add_get("/api/admin/birthday-config", handle_get_birthday_config)
    app.router.add_post("/api/admin/birthday-config", handle_set_birthday_config)
    app.router.add_get("/api/admin/coupons", handle_list_coupons)
    app.router.add_post("/api/admin/coupons", handle_create_coupon)
    app.router.add_post("/api/admin/coupons/{coupon_id}/toggle", handle_toggle_coupon)
    app.router.add_delete("/api/admin/coupons/{coupon_id}", handle_delete_coupon)
    app.router.add_get("/api/admin/gifts", handle_list_gifts)
    app.router.add_post("/api/admin/gifts", handle_create_gift)
    app.router.add_post("/api/admin/gifts/batch", handle_create_gift_batch)
    app.router.add_post("/api/admin/gifts/{gift_id}/toggle", handle_toggle_gift)
    app.router.add_delete("/api/admin/gifts/{gift_id}", handle_delete_gift)
    app.router.add_get("/api/admin/sponsors", handle_list_sponsors)
    app.router.add_post("/api/admin/sponsors", handle_add_sponsor)
    app.router.add_delete("/api/admin/sponsors/{sponsor_id}", handle_delete_sponsor)
    app.router.add_post("/api/admin/retention/run", handle_run_winback)
    app.router.add_get("/api/admin/proxies", handle_list_proxies)
    app.router.add_post("/api/admin/proxies", handle_add_proxy)
    app.router.add_delete("/api/admin/proxies/{proxy_id}", handle_delete_proxy)
    app.router.add_post("/api/admin/proxies/{proxy_id}/check", handle_check_proxy)
    app.router.add_post("/api/admin/proxies/speedtest", handle_proxy_speedtest)
    app.router.add_post("/api/admin/proxies/auto-fetch", handle_proxy_auto_fetch)
    app.router.add_post("/api/admin/proxies/auto-config", handle_proxy_auto_config)
    app.router.add_get("/api/admin/proxies/warp-status", handle_warp_status)
    app.router.add_get("/api/admin/proxies/tunnels-status", handle_native_tunnels_status)
    app.router.add_post("/api/admin/proxies/quick-add-tunnel", handle_quick_add_tunnel)
    app.router.add_get("/api/admin/ops/queue", handle_admin_queue_inspector)
    app.router.add_post("/api/admin/ops/jobs/{job_uid}/retry", handle_admin_retry_job)
    app.router.add_post("/api/admin/ops/jobs/{job_uid}/cancel", handle_admin_cancel_job)
    app.router.add_get("/api/admin/telemetry", handle_admin_telemetry)
    app.router.add_post("/api/admin/telemetry/cleanup", handle_cleanup_temp)
    app.router.add_post("/api/admin/ops/cleanup-temp", handle_cleanup_temp)
    app.router.add_post("/api/admin/health/canary", handle_run_canary_check)
    app.router.add_post("/api/admin/health/canary/{platform_id}/proxies", handle_run_canary_proxy_matrix)
    app.router.add_get("/api/admin/backup/download", handle_admin_backup_download)
    app.router.add_post("/api/admin/backup/preview", handle_admin_backup_preview)
    app.router.add_post("/api/admin/backup/restore", handle_admin_backup_restore)
    app.router.add_get("/api/admin/happy-hour", handle_get_happy_hour)
    app.router.add_post("/api/admin/happy-hour", handle_set_happy_hour)
    app.router.add_get("/api/admin/audit-logs", handle_list_audit_logs)
    app.router.add_get("/api/admin/users", handle_list_users)
    app.router.add_post("/api/admin/users", handle_create_user)
    app.router.add_post("/api/admin/users/bulk", handle_bulk_users)
    app.router.add_get("/api/admin/users/{tg_id}", handle_get_user_detail)
    app.router.add_get("/api/admin/users/{tg_id}/avatar", handle_get_user_avatar)
    app.router.add_post("/api/admin/users/{tg_id}/update", handle_update_user_profile)
    app.router.add_post("/api/admin/users/{tg_id}/quota", handle_extend_user_quota)
    app.router.add_delete("/api/admin/users/{tg_id}", handle_delete_user)
    app.router.add_post("/api/admin/users/{tg_id}/ban", handle_toggle_ban)
    app.router.add_post("/api/admin/users/{tg_id}/wallet", handle_adjust_user_wallet)
    app.router.add_post("/api/admin/users/{tg_id}/grant-plan", handle_grant_user_plan)
    app.router.add_get("/api/admin/tickets", handle_admin_list_tickets)
    app.router.add_post("/api/admin/tickets/{ticket_id}/reply", handle_admin_reply_ticket)
    app.router.add_post("/api/admin/broadcast", handle_broadcast)
    app.router.add_get("/api/admin/analytics", handle_admin_analytics)
    app.router.add_get("/api/admin/dashboard", handle_admin_dashboard)
    app.router.add_post("/api/admin/ops/sync-dashboard", handle_admin_sync_dashboard)
    app.router.add_get("/api/admin/reports/detailed", handle_admin_detailed_report)
    app.router.add_get("/api/admin/reports/export.csv", handle_admin_export_csv)
    app.router.add_get("/api/admin/finance/export.csv", handle_finance_export_csv)
    app.router.add_get("/api/admin/finance/campaigns", handle_list_campaigns)
    app.router.add_post("/api/admin/finance/campaigns", handle_create_campaign)
    app.router.add_delete("/api/admin/finance/campaigns/{campaign_id}", handle_delete_campaign)
    app.router.add_get("/api/admin/finance/raffles", handle_list_raffles)
    app.router.add_post("/api/admin/finance/raffles", handle_create_raffle)
    app.router.add_post("/api/admin/finance/raffles/{raffle_id}/draw", handle_draw_raffle)
    app.router.add_delete("/api/admin/finance/raffles/{raffle_id}", handle_delete_raffle)
    app.router.add_post("/api/admin/finance/verify-txid", handle_verify_crypto_txid)
    app.router.add_post("/api/admin/reports/send-nightly", handle_send_nightly_report)
    app.router.add_get("/api/admin/access-policy", handle_get_access_policy)
    app.router.add_post("/api/admin/access-policy", handle_update_access_policy)
    app.router.add_post("/api/admin/access-policy/invites", handle_admin_create_invite)
    app.router.add_post("/api/admin/access-policy/waitlist/{tg_id}/decide", handle_admin_decide_waitlist)
    app.router.add_get("/api/admin/settings", handle_get_admin_settings)
    app.router.add_post("/api/admin/settings", handle_update_admin_settings)
    app.router.add_post("/api/admin/settings/test-topic", handle_test_admin_topic)
    app.router.add_post("/api/admin/settings/upload-logo", handle_upload_store_logo)
    app.router.add_post("/api/admin/settings/delete-logo", handle_delete_store_logo)
    app.router.add_post("/api/admin/settings/upload-media", handle_upload_admin_media)
    app.router.add_post("/api/admin/settings/delete-media", handle_delete_admin_media)
    app.router.add_get("/api/admin/settings/crypto-rates", handle_get_crypto_rates)
    app.router.add_post("/api/admin/settings/sync-rates", handle_sync_crypto_rates)

    app.router.add_post("/api/webhooks/bank-sms", handle_bank_sms_webhook)


async def handle_overview(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    sf = request.app["session_factory"]
    async with sf() as session:
        user_repo = UserRepository(session)
        dl_repo = DownloadRepository(session)
        wallet_repo = WalletRepository(session)
        pool_repo = SessionPoolRepository(session)

        await get_registry().sync_db_configs(session)
        provider_rows = await pool_repo.list_providers()
        providers_db = {p.platform_id: p.is_enabled for p in provider_rows}
        health_db = {p.platform_id: p.health_status for p in provider_rows}
        ig_sessions = await pool_repo.list_ig_sessions()
        tg_bots = await pool_repo.list_tg_userbots()
        pending_topups = await wallet_repo.list_topups(status="pending", limit=30)
        stats = await dl_repo.platform_stats()
        total_users = await user_repo.count_users()
        await session.commit()

    return web.json_response(
        {
            "ok": True,
            "total_users": total_users,
            "platform_stats": stats,
            "providers": get_registry().describe_all(providers_db, health_map=health_db, include_adult=True),
            "ig_sessions": [
                {
                    "id": s.id,
                    "label": s.label,
                    "platform": getattr(s, "platform", "instagram") or "instagram",
                    "username": s.username,
                    "proxy_url": s.proxy_url,
                    "status": s.status,
                    "request_count": s.request_count,
                    "max_daily_requests": getattr(s, "max_daily_requests", 25),
                    "used_today": getattr(s, "used_today", 0),
                    "min_interval_seconds": getattr(s, "min_interval_seconds", 45),
                    "failure_count": s.failure_count,
                    "last_error": s.last_error,
                }
                for s in ig_sessions
            ],
            "tg_userbots": [
                {
                    "id": b.id,
                    "label": b.label,
                    "phone_hint": b.phone_hint,
                    "status": b.status,
                }
                for b in tg_bots
            ],
            "pending_topups": [
                {
                    "id": t.id,
                    "user_telegram_id": t.user_telegram_id,
                    "amount": t.amount,
                    "method": t.method,
                    "tracking_code": t.tracking_code,
                    "created_at": t.created_at.isoformat(),
                }
                for t in pending_topups
            ],
        }
    )


async def handle_toggle_provider(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    platform_id = request.match_info["platform_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = SessionPoolRepository(session)
        cfg = await repo.get_provider(platform_id)
        if cfg is None:
            return web.json_response({"ok": False, "error": "پلاگین یافت نشد."}, status=404)
        cfg.is_enabled = not cfg.is_enabled
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="toggle_provider",
                target=platform_id,
                details={"is_enabled": cfg.is_enabled},
            )
        )
        await session.commit()
        enabled = cfg.is_enabled
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "platform_id": platform_id, "is_enabled": enabled})


async def handle_reset_provider_health(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    platform_id = request.match_info["platform_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await reset_provider_health(session, platform_id)
        await session.commit()
    if not ok:
        return web.json_response({"ok": False, "error": "پلاگین یافت نشد."}, status=404)
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_add_ig_session(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    label = str(body.get("label") or "").strip()
    username = str(body.get("username") or "").strip()
    cookies = str(body.get("cookies") or "").strip()
    proxy_url = str(body.get("proxy_url") or "").strip() or None
    platform = str(body.get("platform") or "instagram").strip().lower()[:32]
    max_daily = max(0, int(body.get("max_daily_requests") or 25))
    min_interval = max(0, int(body.get("min_interval_seconds") or 45))
    if not (label and username and cookies):
        return web.json_response({"ok": False, "error": "نام، یوزرنیم و کوکی الزامی است."}, status=400)

    sf = request.app["session_factory"]
    async with sf() as session:
        row = await InstagramSessionManager(session).add_admin_session(
            label,
            username,
            cookies,
            proxy_url,
            platform=platform,
            max_daily_requests=max_daily,
            min_interval_seconds=min_interval,
        )
        await session.commit()
    return web.json_response({"ok": True, "id": row.id})


async def handle_reset_ig_session(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    session_id = int(request.match_info["session_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        sessions = await SessionPoolRepository(session).list_ig_sessions()
        target = next((s for s in sessions if s.id == session_id), None)
        if target is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        target.status = "healthy"
        target.cooldown_until = None
        target.last_error = None
        await session.commit()
    return web.json_response({"ok": True})


async def handle_delete_ig_session(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    await require_admin_access(request, "superadmin_only")
    session_id = int(request.match_info["session_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        await session.execute(delete(IGSession).where(IGSession.id == session_id))
        await session.commit()
    return web.json_response({"ok": True})


async def handle_add_tg_userbot(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    label = str(body.get("label") or "").strip()
    session_string = str(body.get("session_string") or "").strip()
    phone_hint = str(body.get("phone_hint") or "").strip() or None
    if not (label and session_string):
        return web.json_response({"ok": False, "error": "نام و session_string الزامی است."}, status=400)

    sf = request.app["session_factory"]
    async with sf() as session:
        row = await TelegramUserbotPool(session).add_session(label, session_string, phone_hint)
        await session.commit()
    return web.json_response({"ok": True, "id": row.id})


async def handle_decide_topup(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "topups")
    topup_id = int(request.match_info["topup_id"])
    body = await request.json()
    approved = bool(body.get("approved"))

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        wallet_repo = WalletRepository(session)
        topup = await wallet_repo.get_topup(topup_id)
        if topup is None:
            return web.json_response({"ok": False, "error": "درخواست یافت نشد."}, status=404)
        if topup.status != "pending":
            return web.json_response({"ok": False, "error": "قبلاً تعیین وضعیت شده است."}, status=400)
        await wallet_repo.resolve_topup(topup, approved=approved, admin_id=int(admin["id"]))
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="decide_topup",
                target=str(topup_id),
                details={"approved": approved, "amount": topup.amount},
            )
        )
        await session.commit()

    try:
        msg = (
            f"✅ <b>شارژ #{topup_id} تایید شد!</b> (+{topup.amount:,} تومان)"
            if approved
            else f"❌ <b>درخواست شارژ #{topup_id} رد شد.</b>"
        )
        await bot.send_message(topup.user_telegram_id, msg, parse_mode="HTML")
    except Exception:
        pass
    return web.json_response({"ok": True})


async def handle_bank_sms_webhook(request: web.Request) -> web.Response:
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
    if not store.card_auto_enabled or not store.sms_webhook_secret:
        return web.json_response({"ok": False, "error": "Auto SMS disabled"}, status=403)
    secret = (
        request.headers.get("X-SMS-Secret")
        or request.headers.get("X-API-Key")
        or request.headers.get("X-SMS-Token")
        or request.query.get("secret", "")
    )
    if not secret or not hmac.compare_digest(secret, store.sms_webhook_secret):
        return web.json_response({"ok": False, "error": "Invalid secret"}, status=401)

    body = await request.json()
    raw_text = str(body.get("text") or body.get("message") or "")
    parsed = parse_deposit_sms(raw_text)
    if parsed is None:
        return web.json_response({"ok": True, "matched": False, "reason": "not_a_deposit"})

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    matched_id: int | None = None
    async with sf() as session:
        res = await session.execute(
            select(TopupRequest)
            .where(
                TopupRequest.status == "pending",
                TopupRequest.amount == parsed.amount_toman,
            )
            .order_by(TopupRequest.created_at.asc())
        )
        candidates = list(res.scalars().all())
        if len(candidates) == 1:
            target = candidates[0]
            await WalletRepository(session).resolve_topup(target, approved=True, admin_note="Auto SMS match")
            await session.commit()
            matched_id = target.id
            try:
                await bot.send_message(
                    target.user_telegram_id,
                    f"⚡ <b>واریز شما به‌صورت خودکار تایید شد!</b>\n💰 مبلغ: <b>{target.amount:,} تومان</b>",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    await notify_admin_topic(
        bot,
        "ADMIN_TOPIC_SMS_LOGS",
        f"📩 <b>پیامک بانکی دریافت شد</b>\n"
        f"💰 مبلغ تشخیص‌داده‌شده: <b>{parsed.amount_toman:,} تومان</b>\n"
        f"🔗 وضعیت تطبیق: {f'✅ تایید خودکار فیش #{matched_id}' if matched_id else '⚠️ بدون تطبیق یکتا'}",
    )
    return web.json_response({"ok": True, "matched": bool(matched_id), "topup_id": matched_id})


async def handle_delete_tg_userbot(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    bot_id = int(request.match_info["bot_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await session.execute(select(TGUserbotSession).where(TGUserbotSession.id == bot_id))
        row = res.scalar_one_or_none()
        if row is not None:
            await session.delete(row)
            await session.commit()
    return web.json_response({"ok": True})


def _parse_allowed_platforms(raw: str | None) -> list[str]:
    text = (raw or "").strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(x).strip().lower() for x in parsed if str(x).strip()]
    except Exception:
        pass
    return []


def _dump_allowed_platforms(val: object) -> str:
    if val is None or val == "" or val == []:
        return ""
    if isinstance(val, list):
        cleaned = list(dict.fromkeys(str(x).strip().lower() for x in val if str(x).strip()))
        return json.dumps(cleaned) if cleaned else ""
    if isinstance(val, str):
        items = list(dict.fromkeys(x.strip().lower() for x in val.split(",") if x.strip()))
        return json.dumps(items) if items else ""
    return ""


_SEVEN_TIER_PRESETS: tuple[dict, ...] = (
    {
        "slug": "tier1-lite",
        "name_fa": "سطح ۱ · لایت",
        "name_en": "Tier 1 · Lite",
        "price_toman": 49000,
        "duration_days": 30,
        "daily_quota": 10,
        "max_file_mb": 150,
        "max_quality": "480p",
        "allow_playlist": False,
        "allow_format_convert": False,
        "allow_private_ig": False,
        "allow_ai_tools": False,
        "priority_queue": False,
        "remove_watermark_footer": False,
        "allowed_platforms": ["aparat", "instagram", "tiktok", "youtube", "direct_file"],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": False,
        "allow_adult": False,
        "badge_text": "",
        "sort_order": 1,
    },
    {
        "slug": "tier2-basic",
        "name_fa": "سطح ۲ · پایه",
        "name_en": "Tier 2 · Basic",
        "price_toman": 89000,
        "duration_days": 30,
        "daily_quota": 20,
        "max_file_mb": 300,
        "max_quality": "720p",
        "allow_playlist": False,
        "allow_format_convert": True,
        "allow_private_ig": False,
        "allow_ai_tools": False,
        "priority_queue": False,
        "remove_watermark_footer": True,
        "allowed_platforms": ["aparat", "instagram", "tiktok", "youtube", "twitter", "pinterest", "direct_file", "soundcloud"],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": False,
        "allow_adult": False,
        "badge_text": "اقتصادی",
        "sort_order": 2,
    },
    {
        "slug": "tier3-plus",
        "name_fa": "سطح ۳ · پلاس",
        "name_en": "Tier 3 · Plus",
        "price_toman": 139000,
        "duration_days": 30,
        "daily_quota": 40,
        "max_file_mb": 500,
        "max_quality": "720p",
        "allow_playlist": True,
        "allow_format_convert": True,
        "allow_private_ig": False,
        "allow_ai_tools": False,
        "priority_queue": False,
        "remove_watermark_footer": True,
        "allowed_platforms": [
            "aparat", "instagram", "tiktok", "youtube", "ytmusic", "twitter",
            "pinterest", "facebook", "threads", "soundcloud", "spotify", "direct_file",
        ],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": False,
        "allow_adult": False,
        "badge_text": "",
        "sort_order": 3,
    },
    {
        "slug": "tier4-pro",
        "name_fa": "سطح ۴ · حرفه‌ای",
        "name_en": "Tier 4 · Pro",
        "price_toman": 199000,
        "duration_days": 30,
        "daily_quota": 75,
        "max_file_mb": 1000,
        "max_quality": "1080p",
        "allow_playlist": True,
        "allow_format_convert": True,
        "allow_private_ig": True,
        "allow_ai_tools": False,
        "priority_queue": True,
        "remove_watermark_footer": True,
        "allowed_platforms": [],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": False,
        "allow_adult": False,
        "badge_text": "پرطرفدار",
        "sort_order": 4,
    },
    {
        "slug": "tier5-vip",
        "name_fa": "سطح ۵ · VIP",
        "name_en": "Tier 5 · VIP",
        "price_toman": 289000,
        "duration_days": 30,
        "daily_quota": 150,
        "max_file_mb": 1500,
        "max_quality": "1080p",
        "allow_playlist": True,
        "allow_format_convert": True,
        "allow_private_ig": True,
        "allow_ai_tools": True,
        "priority_queue": True,
        "remove_watermark_footer": True,
        "allowed_platforms": [],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": True,
        "allow_adult": False,
        "badge_text": "حرفه‌ای",
        "sort_order": 5,
    },
    {
        "slug": "tier6-super-vip",
        "name_fa": "سطح ۶ · سوپر VIP",
        "name_en": "Tier 6 · Super VIP",
        "price_toman": 399000,
        "duration_days": 30,
        "daily_quota": 300,
        "max_file_mb": 2000,
        "max_quality": "4k",
        "allow_playlist": True,
        "allow_format_convert": True,
        "allow_private_ig": True,
        "allow_ai_tools": True,
        "priority_queue": True,
        "remove_watermark_footer": True,
        "allowed_platforms": [],
        "allow_pooled_cookies": False,
        "allow_restricted_tg": True,
        "allow_adult": True,
        "badge_text": "",
        "sort_order": 6,
    },
    {
        "slug": "tier7-super-vip-plus",
        "name_fa": "سطح ۷ · سوپر VIP+",
        "name_en": "Tier 7 · Super VIP+",
        "price_toman": 549000,
        "duration_days": 30,
        "daily_quota": 0,
        "max_file_mb": 2000,
        "max_quality": "4k",
        "allow_playlist": True,
        "allow_format_convert": True,
        "allow_private_ig": True,
        "allow_ai_tools": True,
        "priority_queue": True,
        "remove_watermark_footer": True,
        "allowed_platforms": [],
        "allow_pooled_cookies": True,
        "allow_restricted_tg": True,
        "allow_adult": True,
        "badge_text": "پیشنهاد ویژه",
        "sort_order": 7,
    },
)


async def handle_seed_seven_tiers(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    sf = request.app["session_factory"]
    created = 0
    async with sf() as session:
        existing_slugs = set((await session.execute(select(SubscriptionPlan.slug))).scalars().all())
        for preset in _SEVEN_TIER_PRESETS:
            if preset["slug"] in existing_slugs:
                continue
            session.add(
                SubscriptionPlan(
                    slug=preset["slug"],
                    name_fa=preset["name_fa"],
                    name_en=preset["name_en"],
                    price_toman=preset["price_toman"],
                    duration_days=preset["duration_days"],
                    daily_quota=preset["daily_quota"],
                    max_file_mb=preset["max_file_mb"],
                    max_quality=preset["max_quality"],
                    allow_playlist=preset["allow_playlist"],
                    allow_format_convert=preset["allow_format_convert"],
                    allow_private_ig=preset["allow_private_ig"],
                    allow_ai_tools=preset["allow_ai_tools"],
                    priority_queue=preset["priority_queue"],
                    remove_watermark_footer=preset["remove_watermark_footer"],
                    allowed_platforms_json=_dump_allowed_platforms(preset["allowed_platforms"]),
                    allow_pooled_cookies=preset["allow_pooled_cookies"],
                    allow_restricted_tg=preset["allow_restricted_tg"],
                    allow_adult=preset["allow_adult"],
                    badge_text=preset["badge_text"] or None,
                    is_active=True,
                    sort_order=preset["sort_order"],
                )
            )
            created += 1
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "created": created})


async def handle_list_plans(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    sf = request.app["session_factory"]
    async with sf() as session:
        plans = await SubscriptionRepository(session).list_plans(active_only=False)
    return web.json_response(
        {
            "ok": True,
            "plans": [
                {
                    "id": p.id,
                    "slug": p.slug,
                    "name_fa": p.name_fa,
                    "name_en": p.name_en,
                    "description_fa": p.description_fa,
                    "price_toman": p.price_toman,
                    "duration_days": p.duration_days,
                    "daily_quota": p.daily_quota,
                    "max_quality": p.max_quality,
                    "max_file_mb": p.max_file_mb,
                    "allow_playlist": p.allow_playlist,
                    "allow_format_convert": p.allow_format_convert,
                    "allow_private_ig": p.allow_private_ig,
                    "allow_ai_tools": p.allow_ai_tools,
                    "priority_queue": p.priority_queue,
                    "remove_watermark_footer": p.remove_watermark_footer,
                    "allowed_platforms": _parse_allowed_platforms(getattr(p, "allowed_platforms_json", "")),
                    "allow_pooled_cookies": bool(getattr(p, "allow_pooled_cookies", False)),
                    "allow_restricted_tg": bool(getattr(p, "allow_restricted_tg", False)),
                    "allow_adult": bool(getattr(p, "allow_adult", False)),
                    "is_active": p.is_active,
                    "sort_order": p.sort_order,
                    "max_purchases": p.max_purchases,
                    "purchases_count": p.purchases_count,
                    "badge_text": p.badge_text,
                    "original_price_toman": p.original_price_toman,
                    "sale_ends_at": p.sale_ends_at.isoformat() if p.sale_ends_at else None,
                }
                for p in plans
            ],
        }
    )


async def handle_create_plan(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    body = await request.json()
    slug = str(body.get("slug") or "").strip().lower()
    name_fa = str(body.get("name_fa") or "").strip()
    if not (slug and name_fa):
        return web.json_response({"ok": False, "error": "slug و نام فارسی الزامی است."}, status=400)

    raw_max_p = body.get("max_purchases")
    max_purchases = max(1, int(raw_max_p)) if raw_max_p not in (None, "", 0, "0") else None
    raw_orig = body.get("original_price_toman")
    original_price = max(0, int(raw_orig)) if raw_orig not in (None, "", 0, "0") else None
    raw_hours = body.get("sale_hours")
    sale_ends_at = utcnow() + timedelta(hours=max(1, int(raw_hours))) if raw_hours not in (None, "", 0, "0") else None
    badge_text = str(body.get("badge_text") or "").strip()[:48] or None

    sf = request.app["session_factory"]
    async with sf() as session:
        plan = SubscriptionPlan(
            slug=slug,
            name_fa=name_fa,
            name_en=str(body.get("name_en") or name_fa),
            description_fa=str(body.get("description_fa") or ""),
            description_en=str(body.get("description_en") or ""),
            price_toman=max(0, int(body.get("price_toman") or 0)),
            duration_days=max(1, int(body.get("duration_days") or 30)),
            daily_quota=max(0, int(body.get("daily_quota") or 0)),
            max_file_mb=max(10, int(body.get("max_file_mb") or 500)),
            max_quality=str(body.get("max_quality") or "1080p"),
            allow_playlist=bool(body.get("allow_playlist", True)),
            allow_format_convert=bool(body.get("allow_format_convert", True)),
            allow_private_ig=bool(body.get("allow_private_ig", False)),
            allow_ai_tools=bool(body.get("allow_ai_tools", False)),
            priority_queue=bool(body.get("priority_queue", False)),
            remove_watermark_footer=bool(body.get("remove_watermark_footer", True)),
            allowed_platforms_json=_dump_allowed_platforms(body.get("allowed_platforms")),
            allow_pooled_cookies=bool(body.get("allow_pooled_cookies", False)),
            allow_restricted_tg=bool(body.get("allow_restricted_tg", False)),
            allow_adult=bool(body.get("allow_adult", False)),
            is_active=bool(body.get("is_active", True)),
            max_purchases=max_purchases,
            badge_text=badge_text,
            original_price_toman=original_price,
            sale_ends_at=sale_ends_at,
        )
        session.add(plan)
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "id": plan.id})


async def handle_toggle_plan(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    plan_id = int(request.match_info["plan_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        plan = await SubscriptionRepository(session).get_plan(plan_id)
        if plan is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        plan.is_active = not plan.is_active
        await session.commit()
        active = plan.is_active
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "is_active": active})


async def handle_update_plan(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    plan_id = int(request.match_info["plan_id"])
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        plan = await SubscriptionRepository(session).get_plan(plan_id)
        if plan is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        if "name_fa" in body and str(body["name_fa"]).strip():
            plan.name_fa = str(body["name_fa"]).strip()[:96]
            if not (plan.name_en or "").strip():
                plan.name_en = plan.name_fa
        if "name_en" in body and str(body["name_en"]).strip():
            plan.name_en = str(body["name_en"]).strip()[:96]
        if "slug" in body and str(body["slug"]).strip():
            plan.slug = str(body["slug"]).strip().lower()[:48]
        if "description_fa" in body:
            plan.description_fa = str(body.get("description_fa") or "").strip()
        if "price_toman" in body:
            plan.price_toman = max(0, int(body["price_toman"]))
        if "duration_days" in body:
            plan.duration_days = max(1, int(body["duration_days"] or 30))
        if "daily_quota" in body:
            plan.daily_quota = max(0, int(body["daily_quota"] or 0))
        if "max_file_mb" in body:
            plan.max_file_mb = max(10, int(body["max_file_mb"] or 500))
        if "max_quality" in body and str(body["max_quality"]).strip():
            plan.max_quality = str(body["max_quality"]).strip()[:16]
        if "allow_playlist" in body:
            plan.allow_playlist = bool(body["allow_playlist"])
        if "allow_format_convert" in body:
            plan.allow_format_convert = bool(body["allow_format_convert"])
        if "allow_private_ig" in body:
            plan.allow_private_ig = bool(body["allow_private_ig"])
        if "allow_ai_tools" in body:
            plan.allow_ai_tools = bool(body["allow_ai_tools"])
        if "priority_queue" in body:
            plan.priority_queue = bool(body["priority_queue"])
        if "remove_watermark_footer" in body:
            plan.remove_watermark_footer = bool(body["remove_watermark_footer"])
        if "allowed_platforms" in body:
            plan.allowed_platforms_json = _dump_allowed_platforms(body.get("allowed_platforms"))
        if "allow_pooled_cookies" in body:
            plan.allow_pooled_cookies = bool(body["allow_pooled_cookies"])
        if "allow_restricted_tg" in body:
            plan.allow_restricted_tg = bool(body["allow_restricted_tg"])
        if "allow_adult" in body:
            plan.allow_adult = bool(body["allow_adult"])
        if "is_active" in body:
            plan.is_active = bool(body["is_active"])
        if "original_price_toman" in body:
            raw_orig = body["original_price_toman"]
            plan.original_price_toman = max(0, int(raw_orig)) if raw_orig not in (None, "", 0, "0") else None
        if "max_purchases" in body:
            raw_max = body["max_purchases"]
            plan.max_purchases = max(1, int(raw_max)) if raw_max not in (None, "", 0, "0") else None
        if body.get("reset_purchases"):
            plan.purchases_count = 0
        if "badge_text" in body:
            plan.badge_text = str(body.get("badge_text") or "").strip()[:48] or None
        if "sale_hours" in body:
            raw_h = body["sale_hours"]
            plan.sale_ends_at = utcnow() + timedelta(hours=max(1, int(raw_h))) if raw_h not in (None, "", 0, "0") else None
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_bulk_toggle_plans(request: web.Request) -> web.Response:
    from sqlalchemy import update

    await require_admin_access(request, "plans")
    body = await request.json()
    is_active = bool((body or {}).get("is_active", True))
    sf = request.app["session_factory"]
    async with sf() as session:
        await session.execute(update(SubscriptionPlan).values(is_active=is_active))
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "is_active": is_active})


async def handle_reorder_plans(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    body = await request.json()
    plan_ids = [int(x) for x in (body or {}).get("plan_ids") or []]
    sf = request.app["session_factory"]
    async with sf() as session:
        plans = await SubscriptionRepository(session).list_plans(active_only=False)
        by_id = {p.id: p for p in plans}
        for idx, pid in enumerate(plan_ids):
            if pid in by_id:
                by_id[pid].sort_order = idx
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_delete_plan(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    await require_admin_access(request, "plans")
    plan_id = int(request.match_info["plan_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        has_refs = (
            await session.execute(select(Order.id).where(Order.plan_id == plan_id).limit(1))
        ).scalar_one_or_none() or (
            await session.execute(select(UserSubscription.id).where(UserSubscription.plan_id == plan_id).limit(1))
        ).scalar_one_or_none()
        if has_refs:
            return web.json_response(
                {"ok": False, "error": "این پلن دارای سابقه سفارش/اشتراک است؛ به‌جای حذف می‌توانید آن را غیرفعال کنید."},
                status=400,
            )
        await session.execute(delete(SubscriptionPlan).where(SubscriptionPlan.id == plan_id))
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_list_addons(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = (await session.execute(select(AddonPack).order_by(AddonPack.sort_order, AddonPack.id))).scalars().all()
    return web.json_response(
        {
            "ok": True,
            "addons": [
                {
                    "id": a.id,
                    "slug": a.slug,
                    "name_fa": a.name_fa,
                    "name_en": a.name_en,
                    "downloads_count": a.downloads_count,
                    "price_toman": a.price_toman,
                    "is_active": a.is_active,
                    "sort_order": a.sort_order,
                }
                for a in rows
            ],
        }
    )


async def handle_create_addon(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    body = await request.json()
    slug = str(body.get("slug") or "").strip().lower()[:48]
    name_fa = str(body.get("name_fa") or "").strip()[:96]
    if not (slug and name_fa):
        return web.json_response({"ok": False, "error": "slug و نام بسته الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        row = AddonPack(
            slug=slug,
            name_fa=name_fa,
            name_en=str(body.get("name_en") or name_fa).strip()[:96],
            downloads_count=max(1, int(body.get("downloads_count") or 20)),
            price_toman=max(0, int(body.get("price_toman") or 0)),
            is_active=bool(body.get("is_active", True)),
        )
        session.add(row)
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "id": row.id})


async def handle_toggle_addon(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    addon_id = int(request.match_info["addon_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        row = (await session.execute(select(AddonPack).where(AddonPack.id == addon_id))).scalar_one_or_none()
        if row is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        row.is_active = not row.is_active
        await session.commit()
        active = row.is_active
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True, "is_active": active})


async def handle_update_addon(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    addon_id = int(request.match_info["addon_id"])
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        row = (await session.execute(select(AddonPack).where(AddonPack.id == addon_id))).scalar_one_or_none()
        if row is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        if "name_fa" in body and str(body["name_fa"]).strip():
            row.name_fa = str(body["name_fa"]).strip()[:96]
        if "downloads_count" in body:
            row.downloads_count = max(1, int(body["downloads_count"]))
        if "price_toman" in body:
            row.price_toman = max(0, int(body["price_toman"]))
        if "is_active" in body:
            row.is_active = bool(body["is_active"])
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_delete_addon(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    await require_admin_access(request, "plans")
    addon_id = int(request.match_info["addon_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        await session.execute(delete(AddonPack).where(AddonPack.id == addon_id))
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response({"ok": True})


async def handle_get_birthday_config(request: web.Request) -> web.Response:
    from bot.services.birthday_service import get_birthday_reward_config

    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        cfg = await get_birthday_reward_config(session)
    return web.json_response({"ok": True, "config": cfg})


async def handle_set_birthday_config(request: web.Request) -> web.Response:
    from bot.services.birthday_service import set_birthday_reward_config

    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        cfg = await set_birthday_reward_config(
            session,
            enabled=body.get("enabled"),
            bonus_downloads=body.get("bonus_downloads"),
            discount_percent=body.get("discount_percent"),
            wallet_bonus_toman=body.get("wallet_bonus_toman"),
            require_paid_order=body.get("require_paid_order"),
            custom_message=body.get("custom_message"),
        )
        await session.commit()
    return web.json_response({"ok": True, "config": cfg})


async def handle_list_coupons(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = (await session.execute(select(Coupon).order_by(Coupon.created_at.desc()))).scalars().all()
    return web.json_response(
        {
            "ok": True,
            "coupons": [
                {
                    "id": c.id,
                    "code": c.code,
                    "discount_percent": c.discount_percent,
                    "discount_amount": c.discount_amount,
                    "max_uses": c.max_uses,
                    "used_count": c.used_count,
                    "is_active": c.is_active,
                    "expires_at": c.expires_at.isoformat() if c.expires_at else None,
                    "created_at": c.created_at.isoformat(),
                }
                for c in rows
            ],
        }
    )


async def handle_create_coupon(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    body = await request.json()
    code = str(body.get("code") or "").strip().upper()
    if not code:
        return web.json_response({"ok": False, "error": "کد تخفیف الزامی است."}, status=400)
    expires_days = max(0, int(body.get("expires_days") or 0))
    expires_at = utcnow() + timedelta(days=expires_days) if expires_days > 0 else None
    sf = request.app["session_factory"]
    async with sf() as session:
        coupon = Coupon(
            code=code,
            discount_percent=max(0, min(100, int(body.get("discount_percent") or 0))),
            discount_amount=max(0, int(body.get("discount_amount") or 0)),
            max_uses=max(1, int(body.get("max_uses") or 100)),
            expires_at=expires_at,
        )
        session.add(coupon)
        await session.commit()
    return web.json_response({"ok": True, "id": coupon.id})


async def handle_toggle_coupon(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    coupon_id = int(request.match_info["coupon_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        row = (await session.execute(select(Coupon).where(Coupon.id == coupon_id))).scalar_one_or_none()
        if row is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        row.is_active = not row.is_active
        await session.commit()
        active = row.is_active
    return web.json_response({"ok": True, "is_active": active})


async def handle_delete_coupon(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    await require_admin_access(request, "coupons")
    coupon_id = int(request.match_info["coupon_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        await session.execute(delete(Coupon).where(Coupon.id == coupon_id))
        await session.commit()
    return web.json_response({"ok": True})


async def handle_list_users(request: web.Request) -> web.Response:
    await require_admin_access(request, "users_read")
    q = str(request.query.get("q") or "").strip()
    limit = min(500, max(10, int(request.query.get("limit") or 200)))
    sf = request.app["session_factory"]
    async with sf() as session:
        items = await list_admin_users_enriched(session, search=q, limit=limit)
    return web.json_response({"ok": True, "users": items})


async def handle_create_user(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    try:
        tg_id = int(body.get("telegram_id") or 0)
    except (TypeError, ValueError):
        return web.json_response({"ok": False, "error": "شناسه عددی تلگرام معتبر نیست."}, status=400)
    if tg_id <= 0:
        return web.json_response({"ok": False, "error": "شناسه عددی تلگرام باید مثبت باشد."}, status=400)

    username = str(body.get("username") or "").strip().lstrip("@")[:64] or None
    full_name = str(body.get("full_name") or "").strip()[:128] or None
    plan_id = int(body.get("plan_id") or 0) or None
    initial_balance = max(0, int(body.get("balance_toman") or 0))

    sf = request.app["session_factory"]
    async with sf() as session:
        await UserRepository(session).get_or_create(tg_id, username=username, full_name=full_name)
        if plan_id:
            try:
                await extend_user_quota_or_plan(session, tg_id, plan_id=plan_id)
            except ValueError as exc:
                return web.json_response({"ok": False, "error": str(exc)}, status=400)
        if initial_balance > 0:
            await WalletRepository(session).adjust_balance(tg_id, initial_balance, kind="admin_adjust", note="موجودی اولیه ایجاد کاربر")
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="create_user",
                target=str(tg_id),
                details={"plan_id": plan_id, "balance_toman": initial_balance},
            )
        )
        await session.commit()
    return web.json_response({"ok": True})


async def handle_get_user_avatar(request: web.Request) -> web.Response:
    await require_admin_access(request, "users_read")
    try:
        tg_id = int(request.match_info["tg_id"])
    except (TypeError, ValueError):
        return web.Response(status=204)

    cache_map: dict[int, tuple[float, bytes | None]] = request.app.setdefault("_admin_avatar_cache", {})
    now_ts = time.time()
    cached = cache_map.get(tg_id)
    if cached and cached[0] > now_ts:
        if cached[1] is None:
            return web.Response(status=204)
        return web.Response(
            body=cached[1],
            content_type="image/jpeg",
            headers={"Cache-Control": "private, max-age=43200"},
        )

    bot = request.app.get("bot")
    raw_bytes: bytes | None = None
    if bot is not None:
        try:
            photos = await bot.get_user_profile_photos(tg_id, limit=1)
            if getattr(photos, "total_count", 0) > 0 and photos.photos:
                smallest = photos.photos[0][0]
                tg_file = await bot.get_file(smallest.file_id)
                buf = BytesIO()
                await bot.download_file(tg_file.file_path, destination=buf)
                data = buf.getvalue()
                if data:
                    raw_bytes = data
        except Exception:
            raw_bytes = None

    if len(cache_map) >= 500:
        cache_map.clear()
    ttl = 43200.0 if raw_bytes is not None else 1800.0
    cache_map[tg_id] = (now_ts + ttl, raw_bytes)

    if raw_bytes is None:
        return web.Response(status=204)
    return web.Response(
        body=raw_bytes,
        content_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=43200"},
    )


async def handle_get_user_detail(request: web.Request) -> web.Response:
    await require_admin_access(request, "users_read")
    tg_id = int(request.match_info["tg_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        detail = await get_admin_user_detail(session, tg_id)
    if detail is None:
        return web.json_response({"ok": False, "error": "کاربر یافت نشد."}, status=404)
    return web.json_response({"ok": True, **detail})


async def handle_update_user_profile(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "users")
    tg_id = int(request.match_info["tg_id"])
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await update_admin_user_profile(session, tg_id, body or {})
        if user is None:
            return web.json_response({"ok": False, "error": "کاربر یافت نشد."}, status=404)
        session.add(AdminLog(admin_telegram_id=int(admin["id"]), action="update_user_profile", target=str(tg_id), details={}))
        await session.commit()
    return web.json_response({"ok": True})


async def handle_extend_user_quota(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    tg_id = int(request.match_info["tg_id"])
    body = await request.json()
    plan_id = int(body.get("plan_id") or 0) or None
    extend_days = int(body.get("extend_days") or 0)
    extra_downloads = int(body.get("extra_downloads") or 0)
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            res = await extend_user_quota_or_plan(
                session,
                tg_id,
                plan_id=plan_id,
                extend_days=extend_days,
                extra_downloads=extra_downloads,
            )
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="extend_user_quota",
                target=str(tg_id),
                details={"plan_id": plan_id, "extend_days": extend_days, "extra_downloads": extra_downloads},
            )
        )
        await session.commit()
    return web.json_response({"ok": True, **res})


async def handle_delete_user(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    tg_id = int(request.match_info["tg_id"])
    purge = request.query.get("purge_downloads") in ("1", "true", "yes")
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_admin_user(session, tg_id, purge_downloads=purge)
        if not ok:
            return web.json_response({"ok": False, "error": "کاربر یافت نشد."}, status=404)
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="delete_user",
                target=str(tg_id),
                details={"purge_downloads": purge},
            )
        )
        await session.commit()
    return web.json_response({"ok": True})


async def handle_bulk_users(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    telegram_ids = body.get("telegram_ids") or []
    action = str(body.get("action") or "").strip()
    delta = int(body.get("delta") or 0)
    plan_id = int(body.get("plan_id") or 0) or None
    message = str(body.get("message") or "")
    bot = request.app.get("bot")
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            res = await execute_bulk_user_action(
                session,
                telegram_ids,
                action,
                delta=delta,
                plan_id=plan_id,
                message=message,
                bot=bot,
            )
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action=f"bulk_{action}",
                target=f"{len(telegram_ids)} users",
                details={"affected": res["affected"]},
            )
        )
        await session.commit()
    return web.json_response({"ok": True, **res})


async def handle_toggle_ban(request: web.Request) -> web.Response:
    await require_admin_access(request, "users")
    tg_id = int(request.match_info["tg_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_by_telegram_id(tg_id)
        if user is None:
            return web.json_response({"ok": False, "error": "کاربر یافت نشد."}, status=404)
        user.is_banned = not user.is_banned
        await session.commit()
        banned = user.is_banned
    return web.json_response({"ok": True, "is_banned": banned})


async def handle_adjust_user_wallet(request: web.Request) -> web.Response:
    await require_admin_access(request, "wallet")
    tg_id = int(request.match_info["tg_id"])
    body = await request.json()
    delta = int(body.get("delta") or 0)
    if delta == 0:
        return web.json_response({"ok": False, "error": "مقدار تغییر نمی‌تواند صفر باشد."}, status=400)
    note = str(body.get("note") or "تغییر دستی توسط ادمین")
    sf = request.app["session_factory"]
    async with sf() as session:
        w = await WalletRepository(session).adjust_balance(tg_id, delta, kind="admin_adjust", note=note)
        await session.commit()
        bal = w.balance
    return web.json_response({"ok": True, "balance": bal})


async def handle_grant_user_plan(request: web.Request) -> web.Response:
    await require_admin_access(request, "plans")
    tg_id = int(request.match_info["tg_id"])
    body = await request.json()
    plan_id = int(body.get("plan_id") or 0)
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        sub_repo = SubscriptionRepository(session)
        plan = await sub_repo.get_plan(plan_id)
        if plan is None:
            return web.json_response({"ok": False, "error": "پلن یافت نشد."}, status=404)
        await UserRepository(session).get_or_create(tg_id)
        await sub_repo.activate_plan(tg_id, plan)
        await session.commit()
    try:
        await bot.send_message(tg_id, f"🎁 اشتراک <b>{escape(plan.name_fa)}</b> از طرف مدیریت برای شما فعال شد!", parse_mode="HTML")
    except Exception:
        pass
    return web.json_response({"ok": True})


async def handle_admin_list_tickets(request: web.Request) -> web.Response:
    await require_admin_access(request, "tickets")
    sf = request.app["session_factory"]
    async with sf() as session:
        tickets = await list_tickets(session, limit=40)
    return web.json_response(
        {
            "ok": True,
            "tickets": [
                {
                    "id": tk.id,
                    "user_telegram_id": tk.user_telegram_id,
                    "subject": tk.subject,
                    "message": tk.message,
                    "admin_reply": tk.admin_reply,
                    "status": tk.status,
                    "created_at": tk.created_at.isoformat(),
                }
                for tk in tickets
            ],
        }
    )


async def handle_admin_reply_ticket(request: web.Request) -> web.Response:
    await require_admin_access(request, "tickets")
    ticket_id = int(request.match_info["ticket_id"])
    body = await request.json()
    reply = str(body.get("reply") or "").strip()
    if not reply:
        return web.json_response({"ok": False, "error": "متن پاسخ خالی است."}, status=400)
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        tk = (await session.execute(select(SupportTicket).where(SupportTicket.id == ticket_id))).scalar_one_or_none()
        if tk is None:
            return web.json_response({"ok": False, "error": "تیکت یافت نشد."}, status=404)
        tk.admin_reply = reply
        tk.status = "answered"
        tk.resolved_at = utcnow()
        await session.commit()
        target_uid = tk.user_telegram_id
        subj = tk.subject
    try:
        await bot.send_message(
            target_uid,
            f"💬 <b>پاسخ پشتیبانی به تیکت #{ticket_id} ({escape(subj)}):</b>\n\n{escape(reply)}",
            parse_mode="HTML",
        )
    except Exception:
        pass
    return web.json_response({"ok": True})


async def handle_broadcast(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    text = str(body.get("text") or "").strip()
    segment = str(body.get("segment") or "all").strip().lower()
    photo_url = str(body.get("photo_url") or "").strip()
    if not text:
        return web.json_response({"ok": False, "error": "متن پیام خالی است."}, status=400)

    uploads_dir_raw = request.app.get("uploads_dir")
    uploads_dir = Path(uploads_dir_raw) if uploads_dir_raw else Path("data/uploads")
    photo_arg, photo_err = resolve_broadcast_photo(photo_url, uploads_dir)
    if photo_err:
        return web.json_response({"ok": False, "error": photo_err}, status=400)

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        rows = await list_broadcast_targets(session, segment)
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="broadcast",
                target=segment,
                details={"target_count": len(rows), "has_photo": photo_arg is not None},
            )
        )
        await session.commit()

    if len(rows) > 30:
        async def _bg() -> None:
            sent_n, failed_n = await execute_broadcast(bot, rows, text, photo=photo_arg)
            await notify_admin_topic(
                bot,
                "ADMIN_TOPIC_REPORTS",
                f"📣 <b>ارسال همگانی تکمیل شد ({escape(segment)})</b>\n✅ موفق: {sent_n} · ❌ ناموفق: {failed_n}",
            )

        _track_bg_task(_bg())
        return web.json_response({"ok": True, "queued": True, "sent": len(rows), "failed": 0, "target_count": len(rows)})

    sent, failed = await execute_broadcast(bot, rows, text, photo=photo_arg)
    return web.json_response({"ok": True, "queued": False, "sent": sent, "failed": failed, "target_count": len(rows)})


async def handle_admin_analytics(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    sf = request.app["session_factory"]
    async with sf() as session:
        summary = await compute_analytics_summary(session, days=7)
    return web.json_response({"ok": True, **summary})


async def handle_admin_dashboard(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    sf = request.app["session_factory"]
    async with sf() as session:
        dashboard = await compute_dashboard_analytics(session)
    return web.json_response({"ok": True, **dashboard})


async def handle_admin_sync_dashboard(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    sf = request.app["session_factory"]
    async with sf() as session:
        dashboard = await compute_dashboard_analytics(session)
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="sync_dashboard",
                target="analytics",
                details={},
            )
        )
        await session.commit()
    return web.json_response({"ok": True, **dashboard})


async def handle_admin_detailed_report(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    days = max(1, min(90, int(request.query.get("days") or 14)))
    sf = request.app["session_factory"]
    async with sf() as session:
        report = await compute_detailed_admin_report(session, days=days)
    return web.json_response({"ok": True, **report})


async def _csv_response_or_tg(
    request: web.Request,
    *,
    admin_id: int,
    csv_bytes: bytes,
    filename: str,
    caption: str,
) -> web.Response:
    if str(request.query.get("deliver") or "").lower() in ("tg", "telegram", "1", "true"):
        bot = request.app.get("bot")
        if bot is None:
            return web.json_response({"ok": False, "error": "بات متصل نیست."}, status=500)
        try:
            await bot.send_document(
                admin_id,
                BufferedInputFile(csv_bytes, filename=filename),
                caption=caption,
            )
            return web.json_response({"ok": True, "sent_to_telegram": True, "filename": filename})
        except Exception as exc:
            return web.json_response({"ok": False, "error": f"ارسال فایل به تلگرام ناموفق بود: {exc}"}, status=500)
    return web.Response(
        body=csv_bytes,
        content_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def handle_admin_export_csv(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "overview")
    sf = request.app["session_factory"]
    async with sf() as session:
        csv_bytes = await build_admin_report_csv(session)
    return await _csv_response_or_tg(
        request,
        admin_id=int(admin["id"]),
        csv_bytes=csv_bytes,
        filename="mediapulse_admin_report.csv",
        caption="📊 خروجی گزارش CSV پلتفرم‌ها و ترافیک",
    )


async def handle_finance_export_csv(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "topups")
    kind = str(request.query.get("kind") or "all").strip().lower()
    days = max(1, min(3650, int(request.query.get("days") or 30)))
    sf = request.app["session_factory"]
    async with sf() as session:
        csv_bytes = await build_finance_csv(session, kind=kind, days=days)
    return await _csv_response_or_tg(
        request,
        admin_id=int(admin["id"]),
        csv_bytes=csv_bytes,
        filename=f"mediapulse_finance_{kind}_{days}d.csv",
        caption=f"📊 خروجی حسابداری ({kind} · {days} روز اخیر)",
    )


async def handle_list_campaigns(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    async with sf() as session:
        items = await list_campaigns(session, bot=bot)
    return web.json_response({"ok": True, "campaigns": items})


async def handle_create_campaign(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    title = str(body.get("title") or "").strip()
    source = str(body.get("source") or "تلگرام").strip()
    slug = str(body.get("slug") or "").strip() or None
    if not title:
        return web.json_response({"ok": False, "error": "عنوان کمپین الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            item = await create_campaign(session, title=title, source=source, slug=slug)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        await session.commit()
    return web.json_response({"ok": True, "campaign": item})


async def handle_delete_campaign(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    campaign_id = request.match_info["campaign_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        await delete_campaign(session, campaign_id)
        await session.commit()
    return web.json_response({"ok": True})


async def handle_list_raffles(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        items = await list_raffles(session)
    return web.json_response({"ok": True, "raffles": items})


async def handle_create_raffle(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    title = str(body.get("title") or "").strip()
    if not title:
        return web.json_response({"ok": False, "error": "عنوان قرعه‌کشی الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        item = await create_raffle(
            session,
            title=title,
            reward_type=str(body.get("reward_type") or "extra_downloads"),
            reward_amount=int(body.get("reward_amount") or 5),
            winners_count=int(body.get("winners_count") or 3),
            duration_hours=int(body.get("duration_hours") or 24),
        )
        await session.commit()
    return web.json_response({"ok": True, "raffle": item})


async def handle_draw_raffle(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    raffle_id = request.match_info["raffle_id"]
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    async with sf() as session:
        try:
            item = await draw_raffle_winners(session, raffle_id, bot=bot)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        await session.commit()
    return web.json_response({"ok": True, "raffle": item})


async def handle_delete_raffle(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    raffle_id = request.match_info["raffle_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        await delete_raffle(session, raffle_id)
        await session.commit()
    return web.json_response({"ok": True})


async def handle_verify_crypto_txid(request: web.Request) -> web.Response:
    await require_admin_access(request, "topups")
    body = await request.json()
    txid = str(body.get("txid") or "").strip()
    network = str(body.get("network") or "auto").strip()
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            res = await verify_crypto_txid(session, txid=txid, network=network)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
    return web.json_response(res)


async def handle_send_nightly_report(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        summary = await compute_analytics_summary(session, days=7)
    await notify_admin_topic(bot, "ADMIN_TOPIC_REPORTS", format_nightly_report_html(summary))
    return web.json_response({"ok": True})


async def handle_list_gifts(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_gift_codes(session)
    return web.json_response(
        {
            "ok": True,
            "gifts": [
                {
                    "id": g.id,
                    "code": g.code,
                    "bonus_downloads": g.bonus_downloads,
                    "bonus_days": g.bonus_days,
                    "max_uses": g.max_uses,
                    "used_count": g.used_count,
                    "is_active": g.is_active,
                    "expires_at": g.expires_at.isoformat() if g.expires_at else None,
                    "created_at": g.created_at.isoformat(),
                }
                for g in rows
            ],
        }
    )


async def handle_create_gift(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    body = await request.json()
    code = str(body.get("code") or "").strip().upper()
    if not code:
        return web.json_response({"ok": False, "error": "کد هدیه الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        row = await create_gift_code(
            session,
            code=code,
            bonus_downloads=int(body.get("bonus_downloads") or 0),
            bonus_days=int(body.get("bonus_days") or 0),
            max_uses=int(body.get("max_uses") or 100),
        )
        await session.commit()
    return web.json_response({"ok": True, "id": row.id})


async def handle_create_gift_batch(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    body = await request.json()
    prefix = str(body.get("prefix") or "GIFT-").strip().upper()[:16]
    count = max(1, min(50, int(body.get("count") or 5)))
    bonus_downloads = max(0, int(body.get("bonus_downloads") or 0))
    bonus_days = max(0, int(body.get("bonus_days") or 0))
    max_uses = max(1, int(body.get("max_uses") or 1))
    expires_days = max(0, int(body.get("expires_days") or 0))
    expires_at = utcnow() + timedelta(days=expires_days) if expires_days > 0 else None

    if bonus_downloads <= 0 and bonus_days <= 0:
        return web.json_response({"ok": False, "error": "حداقل تعداد دانلود یا روز هدیه را مشخص کنید."}, status=400)

    created_codes: list[str] = []
    sf = request.app["session_factory"]
    async with sf() as session:
        for _ in range(count):
            code = f"{prefix}{secrets.token_hex(3).upper()}"
            row = GiftCode(
                code=code,
                bonus_downloads=bonus_downloads,
                bonus_days=bonus_days,
                max_uses=max_uses,
                expires_at=expires_at,
            )
            session.add(row)
            created_codes.append(code)
        await session.commit()
    return web.json_response({"ok": True, "codes": created_codes})


async def handle_toggle_gift(request: web.Request) -> web.Response:
    await require_admin_access(request, "coupons")
    gift_id = int(request.match_info["gift_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        row = (await session.execute(select(GiftCode).where(GiftCode.id == gift_id))).scalar_one_or_none()
        if row is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        row.is_active = not row.is_active
        await session.commit()
        active = row.is_active
    return web.json_response({"ok": True, "is_active": active})


async def handle_delete_gift(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    await require_admin_access(request, "coupons")
    gift_id = int(request.match_info["gift_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        await session.execute(delete(GiftRedemption).where(GiftRedemption.gift_code_id == gift_id))
        await session.execute(delete(GiftCode).where(GiftCode.id == gift_id))
        await session.commit()
    return web.json_response({"ok": True})


async def handle_list_sponsors(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        channels = await get_sponsor_channels(session)
    return web.json_response({"ok": True, "sponsors": channels})


async def handle_add_sponsor(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    chat_id = str(body.get("chat_id") or "").strip()
    if not chat_id:
        return web.json_response({"ok": False, "error": "آیدی کانال الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        item = await add_sponsor_channel(
            session,
            title=str(body.get("title") or chat_id),
            chat_id=chat_id,
            invite_link=str(body.get("invite_link") or ""),
        )
        await session.commit()
    return web.json_response({"ok": True, "sponsor": item})


async def handle_delete_sponsor(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sponsor_id = request.match_info["sponsor_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_sponsor_channel(session, sponsor_id)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_run_winback(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        sent = await run_winback_offers_once(session, bot)
        await session.commit()
    return web.json_response({"ok": True, "sent": sent})


async def handle_list_proxies(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        proxies = await list_proxies(session)
        auto_cfg = await get_auto_proxy_config(session)
    return web.json_response({"ok": True, "proxies": proxies, "auto_config": auto_cfg})


async def handle_proxy_auto_fetch(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await auto_fetch_and_verify_proxies(session)
        await session.commit()
    return web.json_response({"ok": True, **res})


async def handle_proxy_auto_config(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        cfg = await set_auto_proxy_config(session, enabled=bool(body.get("enabled", False)))
        await session.commit()
    return web.json_response({"ok": True, "auto_config": cfg})


async def handle_warp_status(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        warp = await check_warp_status(session=session)
    return web.json_response({"ok": True, "warp": warp})


async def handle_native_tunnels_status(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    probe_defaults = str(request.query.get("probe_defaults") or "") in ("1", "true", "yes")
    sf = request.app["session_factory"]
    async with sf() as session:
        tunnels = await check_native_tunnels_status(session=session, probe_defaults=probe_defaults)
    return web.json_response({"ok": True, "tunnels": tunnels})


async def handle_quick_add_tunnel(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    tunnel_id = str(body.get("tunnel_id") or "").strip().lower()
    custom_url = str(body.get("url") or "").strip()
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            item = await quick_register_native_tunnel(session, tunnel_id, custom_url=custom_url)
            await session.commit()
        return web.json_response({"ok": True, "proxy": item})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_add_proxy(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            item = await add_proxy(session, url=str(body.get("url") or ""), label=str(body.get("label") or ""))
            await session.commit()
        return web.json_response({"ok": True, "proxy": item})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_delete_proxy(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    pid = request.match_info["proxy_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_proxy(session, pid)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_check_proxy(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    pid = request.match_info["proxy_id"]
    sf = request.app["session_factory"]
    async with sf() as session:
        item = await check_proxy_health(session, pid)
        await session.commit()
    if item is None:
        return web.json_response({"ok": False, "error": "پروکسی یافت نشد."}, status=404)
    return web.json_response({"ok": True, "proxy": item})


async def handle_admin_telemetry(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    tel = await collect_server_telemetry(cache=request.app.get("cache"))
    return web.json_response({"ok": True, **tel})


async def handle_cleanup_temp(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    removed, freed_mb = await asyncio.to_thread(cleanup_temp_dir_detailed)
    return web.json_response({"ok": True, "removed": removed, "freed_mb": freed_mb})


async def handle_run_canary_check(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    from bot.services.provider_health import run_synthetic_canary_check

    sf = request.app["session_factory"]
    async with sf() as session:
        # Manual Mini App check renders inside a modal without sending chat spam
        results = await run_synthetic_canary_check(session, bot=None)
        await session.commit()
    return web.json_response({"ok": True, "results": results})


async def handle_run_canary_proxy_matrix(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    from bot.services.provider_health import run_platform_proxy_matrix

    platform_id = request.match_info.get("platform_id", "").strip().lower()
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            report = await run_platform_proxy_matrix(session, platform_id)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
    return web.json_response({"ok": True, **report})


async def _read_backup_multipart(request: web.Request) -> tuple[bytes, str, str]:
    reader = await request.multipart()
    file_bytes = b""
    mode = "merge"
    password = ""
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name == "file":
            file_bytes = await read_part_limited(
                part,
                max_bytes=25 * 1024 * 1024,
                err_msg="حداکثر حجم مجاز بکاپ 25 مگابایت است.",
            )
        elif part.name == "mode":
            mode = (await part.text()).strip().lower() or "merge"
        elif part.name == "password":
            password = (await part.text()).strip()
    if not file_bytes:
        raise ValueError("فایل بکاپ (.zip) انتخاب نشده است.")
    return file_bytes, mode, password


async def handle_admin_backup_download(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    password = (request.query.get("password") or "").strip() or None
    sf = request.app["session_factory"]
    async with sf() as session:
        fname, payload = await build_encrypted_backup_bytes(session, password=password)
    return web.Response(
        body=payload,
        content_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


async def handle_admin_backup_preview(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    try:
        zip_bytes, _, password = await _read_backup_multipart(request)
        info = preview_encrypted_backup(zip_bytes, password=password or None)
        return web.json_response({"ok": True, **info})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_admin_backup_restore(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    try:
        zip_bytes, mode, password = await _read_backup_multipart(request)
        sf = request.app["session_factory"]
        async with sf() as session:
            result = await restore_encrypted_backup(
                session,
                zip_bytes,
                mode=mode,
                password=password or None,
                admin_id=int(admin["id"]),
            )
            await session.commit()
        return web.json_response({"ok": True, **result})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_get_happy_hour(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        cfg = await get_happy_hour_config(session)
    return web.json_response({"ok": True, **cfg})


async def handle_set_happy_hour(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        cfg = await set_happy_hour_config(
            session,
            enabled=bool(body.get("enabled", False)),
            start_hour=int(body.get("start_hour", 2)),
            end_hour=int(body.get("end_hour", 7)),
            mode=str(body.get("mode") or "free"),
        )
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="set_happy_hour",
                target=cfg["mode"],
                details=cfg,
            )
        )
        await session.commit()
    return web.json_response({"ok": True, **cfg})


async def handle_list_audit_logs(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    q = (request.query.get("q") or "").strip().lower()
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = (
            await session.execute(select(AdminLog).order_by(AdminLog.created_at.desc()).limit(100))
        ).scalars().all()
    if q:
        rows = [
            r
            for r in rows
            if q in (r.action or "").lower()
            or q in (r.target or "").lower()
            or q in str(r.admin_telegram_id)
        ]
    rows = rows[:50]
    return web.json_response(
        {
            "ok": True,
            "logs": [
                {
                    "id": row.id,
                    "admin_telegram_id": row.admin_telegram_id,
                    "action": row.action,
                    "target": row.target,
                    "details": row.details or {},
                    "created_at": row.created_at.isoformat(),
                }
                for row in rows
            ],
        }
    )


async def handle_proxy_speedtest(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await run_server_speedtest(session)
        await session.commit()
    return web.json_response({"ok": True, **res})


async def handle_admin_queue_inspector(request: web.Request) -> web.Response:
    await require_admin_access(request, "overview")
    sf = request.app["session_factory"]
    async with sf() as session:
        dl_repo = DownloadRepository(session)
        active_count = await dl_repo.count_active_jobs()
        jobs = (
            await session.execute(select(DownloadJob).order_by(DownloadJob.created_at.desc()).limit(25))
        ).scalars().all()
        history = await get_proxy_latency_history(session)
    return web.json_response(
        {
            "ok": True,
            "active_count": active_count,
            "proxy_history": history,
            "jobs": [
                {
                    "job_uid": j.job_uid,
                    "user_telegram_id": j.user_telegram_id,
                    "platform": j.platform,
                    "title": j.title or j.source_url,
                    "status": j.status,
                    "progress": j.progress,
                    "error_message": j.error_message,
                    "created_at": j.created_at.isoformat(),
                }
                for j in jobs
            ],
        }
    )


async def handle_admin_retry_job(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        dl_repo = DownloadRepository(session)
        job = await dl_repo.get_by_uid(job_uid)
        if job is None:
            return web.json_response({"ok": False, "error": "جاب یافت نشد."}, status=404)
        await dl_repo.mark_status(job, "queued", progress=0, error_message="")
        session.add(AdminLog(admin_telegram_id=int(admin["id"]), action="retry_job", target=job_uid, details={}))
        await session.commit()

    arq_pool = getattr(bot, "arq_pool", None)
    if arq_pool is not None:
        await arq_pool.enqueue_job("process_download_job", job_uid, None, None, False)
    else:
        import asyncio

        from bot.services.download_orchestrator import execute_download_job

        asyncio.create_task(execute_download_job(job_uid=job_uid, session_factory=sf, bot=bot))
    return web.json_response({"ok": True, "job_uid": job_uid, "status": "queued"})


async def handle_admin_cancel_job(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    async with sf() as session:
        dl_repo = DownloadRepository(session)
        job = await dl_repo.get_by_uid(job_uid)
        if job is None:
            return web.json_response({"ok": False, "error": "جاب یافت نشد."}, status=404)
        if job.status in ("done", "failed", "cancelled"):
            return web.json_response({"ok": False, "error": "این کار قبلاً پایان یافته است."}, status=400)
        from bot.services.quota_service import refund_job_extra_quota_if_needed

        await dl_repo.mark_status(job, "cancelled", error_message="لغو شده توسط ادمین")
        await refund_job_extra_quota_if_needed(session, job)
        session.add(AdminLog(admin_telegram_id=int(admin["id"]), action="cancel_job", target=job_uid, details={}))
        await session.commit()
    return web.json_response({"ok": True, "job_uid": job_uid, "status": "cancelled"})


async def handle_get_access_policy(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import (
        get_access_policy,
        list_invite_codes,
        list_waitlist,
    )

    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        policy = await get_access_policy(session)
        waitlist = await list_waitlist(session, status="pending")
        invites = await list_invite_codes(session)
    return web.json_response(
        {
            "ok": True,
            "policy": policy,
            "waitlist": [
                {"user_telegram_id": w.user_telegram_id, "status": w.status, "note": w.note, "created_at": w.created_at.isoformat()}
                for w in waitlist
            ],
            "invites": [
                {"code": c.code, "max_uses": c.max_uses, "used_count": c.used_count, "is_active": c.is_active}
                for c in invites
            ],
        }
    )


async def handle_update_access_policy(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import update_access_policy

    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        policy = await update_access_policy(
            session,
            bot=bot,
            maintenance_mode=body.get("maintenance_mode"),
            maintenance_message=body.get("maintenance_message"),
            maintenance_eta=body.get("maintenance_eta"),
            drain_mode=body.get("drain_mode"),
            invite_only=body.get("invite_only"),
            vip_only_mode=body.get("vip_only_mode"),
            antispam_cooldown_sec=body.get("antispam_cooldown_sec"),
            global_webhook_url=body.get("global_webhook_url"),
        )
        session.add(AdminLog(admin_telegram_id=int(admin["id"]), action="update_access_policy", target="system", details=body))
        await session.commit()
    return web.json_response({"ok": True, "policy": policy})


async def handle_admin_create_invite(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import create_invite_code

    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        row = await create_invite_code(
            session,
            creator_telegram_id=int(admin["id"]),
            max_uses=int(body.get("max_uses") or 1),
            is_admin=True,
        )
        await session.commit()
    return web.json_response({"ok": True, "code": row.code, "max_uses": row.max_uses})


async def handle_admin_decide_waitlist(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import decide_waitlist

    await require_admin_access(request, "superadmin_only")
    tg_id = int(request.match_info["tg_id"])
    body = await request.json()
    approved = bool(body.get("approved", True))
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        ok = await decide_waitlist(session, tg_id, approved=approved, bot=bot)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_get_admin_settings(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    async with sf() as session:
        store = await get_store_settings(session)
        birthday_cfg = await get_birthday_reward_config(session)
    payload = store.to_dict()
    payload["card_bank_name"] = lookup_bank_name(store.card_number, "fa")
    payload["immutable_admin_ids"] = list(get_settings().ADMIN_IDS)
    payload["bot_username"] = await resolve_bot_username(bot)
    payload["birthday"] = birthday_cfg
    payload["default_birthday_template"] = DEFAULT_BIRTHDAY_TEMPLATE
    return web.json_response({"ok": True, "settings": payload})


async def handle_update_admin_settings(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    if not isinstance(body, dict):
        return web.json_response({"ok": False, "error": "ساختار JSON نامعتبر است."}, status=400)
    birthday_patch = body.pop("birthday", None) if isinstance(body.get("birthday"), dict) else None
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            updated, warnings = await update_store_settings(session, body)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)

        if birthday_patch is not None:
            birthday_cfg = await set_birthday_reward_config(
                session,
                enabled=birthday_patch.get("enabled"),
                bonus_downloads=birthday_patch.get("bonus_downloads"),
                discount_percent=birthday_patch.get("discount_percent"),
                wallet_bonus_toman=birthday_patch.get("wallet_bonus_toman"),
                require_paid_order=birthday_patch.get("require_paid_order"),
                custom_message=birthday_patch.get("custom_message"),
            )
        else:
            birthday_cfg = await get_birthday_reward_config(session)

        sensitive = {"sms_webhook_secret", "metrics_token", "ton_wallet_address", "trx_wallet_address"}
        changed_safe = [k for k in body.keys() if k not in sensitive]
        if birthday_patch is not None:
            changed_safe.append("birthday")
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="update_settings",
                target="store_settings",
                details={"keys": changed_safe, "sensitive_changed": any(k in body for k in sensitive)},
            )
        )
        await session.commit()

    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    payload = updated.to_dict()
    payload["card_bank_name"] = lookup_bank_name(updated.card_number, "fa")
    payload["immutable_admin_ids"] = list(get_settings().ADMIN_IDS)
    payload["birthday"] = birthday_cfg
    payload["default_birthday_template"] = DEFAULT_BIRTHDAY_TEMPLATE
    return web.json_response({"ok": True, "settings": payload, "warnings": warnings})


async def handle_test_admin_topic(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    body = await request.json()
    kind = str((body or {}).get("kind") or "").strip().lower()
    label = TOPIC_TEST_LABELS.get(kind)
    topic_attr = TOPIC_ATTR_MAP.get(kind)
    if not label or not topic_attr:
        return web.json_response({"ok": False, "error": "نوع تاپیک نامعتبر است."}, status=400)

    settings = get_settings()
    bot = request.app.get("bot")
    if not bot or not settings.ADMIN_CHAT_ID:
        return web.json_response(
            {"ok": False, "error": "گروه مدیریت (ADMIN_CHAT_ID) یا ربات پیکربندی نشده است."},
            status=400,
        )

    raw_id = (body or {}).get("topic_id")
    topic_id: int | None = None
    if raw_id is not None and str(raw_id).strip().isdigit():
        parsed = int(str(raw_id).strip())
        if parsed > 0:
            topic_id = parsed
    if topic_id is None:
        sf = request.app["session_factory"]
        async with sf() as session:
            from bot.services.app_settings_service import resolve_topic_id

            topic_id = await resolve_topic_id(session, topic_attr)
    if not topic_id:
        return web.json_response(
            {"ok": False, "error": f"شناسه عددی معتبری برای «{label}» وارد نشده است."},
            status=400,
        )

    msg_text = (
        f"🔔 <b>تست اتصال تاپیک</b>\n"
        f"بخش: <b>{escape(label)}</b>\n"
        f"شناسه تاپیک: <code>{topic_id}</code>"
    )
    try:
        await bot.send_message(
            settings.ADMIN_CHAT_ID,
            msg_text,
            parse_mode="HTML",
            message_thread_id=topic_id,
        )
    except Exception as exc:
        return web.json_response({"ok": False, "error": f"خطا در ارسال به تاپیک {topic_id}: {exc}"}, status=400)
    return web.json_response(
        {"ok": True, "topic_id": topic_id, "message": f"پیام تست به «{label}» ({topic_id}) ارسال شد."}
    )


async def _read_multipart_image(
    request: web.Request,
    *,
    max_bytes: int,
    empty_msg: str,
    size_msg: str,
) -> bytes:
    """Read an uploaded image field from a multipart request within size limits."""
    reader = await request.multipart()
    img_bytes = b""
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name in ("file", "image"):
            img_bytes = await read_part_limited(part, max_bytes=max_bytes, err_msg=size_msg)
    if not img_bytes:
        raise ValueError(empty_msg)
    return img_bytes


async def handle_upload_store_logo(request: web.Request) -> web.Response:
    from PIL import Image, UnidentifiedImageError

    admin = await require_admin_access(request, "superadmin_only")
    try:
        img_bytes = await _read_multipart_image(
            request,
            max_bytes=5 * 1024 * 1024,
            empty_msg="فایل لوگو انتخاب نشده است.",
            size_msg="حجم لوگو نباید بیشتر از 5 مگابایت باشد.",
        )
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)

    uploads_base = Path(request.app.get("uploads_dir") or "data/uploads")

    def _validate_and_save() -> str | None:
        ext_map = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}
        Image.MAX_IMAGE_PIXELS = 25_000_000
        try:
            with Image.open(BytesIO(img_bytes)) as img:
                img.verify()
            with Image.open(BytesIO(img_bytes)) as img:
                fmt = (img.format or "").upper()
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
            return None
        ext = ext_map.get(fmt)
        if not ext:
            return None
        uploads_base.mkdir(parents=True, exist_ok=True)
        for old in uploads_base.glob("store_logo.*"):
            if old.is_file():
                old.unlink(missing_ok=True)
        (uploads_base / f"store_logo.{ext}").write_bytes(img_bytes)
        return ext

    safe_ext = await asyncio.to_thread(_validate_and_save)
    if not safe_ext:
        return web.json_response(
            {"ok": False, "error": "فقط فرمت‌های معتبر PNG، JPEG و WEBP مجاز هستند."},
            status=400,
        )

    logo_url = f"/media/uploads/store_logo.{safe_ext}?v={int(time.time())}"
    sf = request.app["session_factory"]
    async with sf() as session:
        await update_store_settings(session, {"store_logo_url": logo_url})
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="upload_store_logo",
                target="branding",
                details={"logo_url": logo_url},
            )
        )
        await session.commit()
    return web.json_response({"ok": True, "logo_url": logo_url})


async def handle_delete_store_logo(request: web.Request) -> web.Response:
    admin = await require_admin_access(request, "superadmin_only")
    uploads_base = Path(request.app.get("uploads_dir") or "data/uploads")

    def _remove_files() -> None:
        if uploads_base.exists():
            for old in uploads_base.glob("store_logo.*"):
                if old.is_file():
                    old.unlink(missing_ok=True)

    await asyncio.to_thread(_remove_files)
    sf = request.app["session_factory"]
    async with sf() as session:
        await update_store_settings(session, {"store_logo_url": ""})
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="delete_store_logo",
                target="branding",
                details={},
            )
        )
        await session.commit()
    return web.json_response({"ok": True})


async def handle_upload_admin_media(request: web.Request) -> web.Response:
    """Validate, auto-orient, resize, and store an uploaded tutorial image as WebP."""
    from PIL import Image, ImageOps, UnidentifiedImageError

    admin = await require_admin_access(request, "superadmin_only")
    try:
        img_bytes = await _read_multipart_image(
            request,
            max_bytes=8 * 1024 * 1024,
            empty_msg="فایل تصویر انتخاب نشده است.",
            size_msg="حجم تصویر نباید بیشتر از 8 مگابایت باشد.",
        )
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)

    uploads_base = Path(request.app.get("uploads_dir") or "data/uploads")

    def _convert_and_save() -> str | None:
        Image.MAX_IMAGE_PIXELS = 25_000_000
        try:
            with Image.open(BytesIO(img_bytes)) as raw:
                raw.verify()
            with Image.open(BytesIO(img_bytes)) as img:
                oriented = ImageOps.exif_transpose(img)
                if oriented.mode not in ("RGB", "RGBA"):
                    oriented = oriented.convert("RGBA" if "transparency" in oriented.info else "RGB")
                oriented.thumbnail((1280, 2200))
                uploads_base.mkdir(parents=True, exist_ok=True)
                filename = f"tut_{secrets.token_hex(8)}.webp"
                oriented.save(uploads_base / filename, format="WEBP", quality=82, method=4)
                return filename
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
            return None

    filename = await asyncio.to_thread(_convert_and_save)
    if not filename:
        return web.json_response(
            {"ok": False, "error": "فرمت تصویر معتبر نیست (PNG، JPEG یا WEBP مجاز است)."},
            status=400,
        )

    url = f"/media/uploads/{filename}"
    sf = request.app["session_factory"]
    async with sf() as session:
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="upload_tutorial_media",
                target="visual_tutorials",
                details={"url": url},
            )
        )
        await session.commit()
    return web.json_response({"ok": True, "url": url})


async def handle_delete_admin_media(request: web.Request) -> web.Response:
    """Safely remove a previously uploaded tutorial WebP asset."""
    admin = await require_admin_access(request, "superadmin_only")
    body = await request.json()
    raw_url = str((body or {}).get("url") or "").strip().split("?", 1)[0]
    filename = raw_url.rsplit("/", 1)[-1]
    if not (filename.startswith("tut_") and filename.endswith(".webp") and "/" not in filename and "\\" not in filename):
        return web.json_response({"ok": False, "error": "نام فایل نامعتبر است."}, status=400)

    uploads_base = Path(request.app.get("uploads_dir") or "data/uploads").resolve()
    target = (uploads_base / filename).resolve()
    if target.parent != uploads_base:
        return web.json_response({"ok": False, "error": "مسیر فایل غیرمجاز است."}, status=400)

    def _unlink() -> None:
        if target.is_file():
            target.unlink(missing_ok=True)

    await asyncio.to_thread(_unlink)
    sf = request.app["session_factory"]
    async with sf() as session:
        session.add(
            AdminLog(
                admin_telegram_id=int(admin["id"]),
                action="delete_tutorial_media",
                target="visual_tutorials",
                details={"filename": filename},
            )
        )
        await session.commit()
    return web.json_response({"ok": True})


async def handle_get_crypto_rates(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    force = request.query.get("force") in ("1", "true", "yes")
    res = await fetch_live_crypto_rates(force_refresh=force)
    return web.json_response(res)


async def handle_sync_crypto_rates(request: web.Request) -> web.Response:
    await require_admin_access(request, "superadmin_only")
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await sync_crypto_rates_once(session, force=True)
        await session.commit()
    return web.json_response(res)



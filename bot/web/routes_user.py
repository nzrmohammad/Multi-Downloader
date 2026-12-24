"""User API endpoints for Telegram Mini App (Analyze, Download, Library, Wallet, Plans, SSE)."""
from __future__ import annotations

import asyncio
import contextlib
import hashlib
import html
import io
import re
import shutil
import uuid
from pathlib import Path
from typing import Any

from aiohttp import web

from bot.common.helpers import (
    expand_short_url,
    sanitize_url_tracking,
)
from bot.common.helpers import (
    resolve_bot_username as _resolve_bot_username,
)
from bot.config import get_settings
from bot.db.repositories.download_repo import DownloadRepository
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.downloaders.base import DownloadContext
from bot.downloaders.registry import get_registry
from bot.downloaders.session_pool import InstagramSessionManager
from bot.handlers.downloader import QueueCapError, enqueue_download
from bot.handlers.payment_stars import create_stars_invoice_link
from bot.services.addons_and_reseller import (
    buy_addon_pack,
    create_reseller_key,
    list_addon_packs,
    list_reseller_keys,
)
from bot.services.admin_notifier import notify_admin_topic
from bot.services.age_gate import verify_jalali_age_18_plus
from bot.services.app_settings_service import (
    get_active_flash_sale,
    get_active_wallet_bonus,
    get_store_settings,
    resolve_admin_role,
)
from bot.services.bank_bins import lookup_bank_name
from bot.services.birthday_service import (
    claim_birthday_gift,
    get_user_birthday_summary,
    parse_and_validate_jalali_birthdate,
)
from bot.services.channel_publisher_service import (
    cancel_scheduled_post,
    list_scheduled_posts,
    schedule_channel_post,
)
from bot.services.cloud_export_service import (
    build_signed_export_url,
    push_job_to_export_webhook,
    sync_file_to_cloud_url,
    verify_export_token,
)
from bot.services.crypto_gateway import create_crypto_invoice, get_enabled_crypto_coins_async
from bot.services.download_orchestrator import (
    format_download_error,
    run_with_resilience,
    sanitize_error_for_user,
    send_cached_or_file,
)
from bot.services.engagement_service import (
    create_shared_payment_link,
    create_support_ticket,
    get_wheel_status,
    list_tickets,
    spin_lucky_wheel,
)
from bot.services.image_tools import extract_text_ocr, remove_image_background
from bot.services.loyalty_service import get_user_loyalty_status
from bot.services.music_search import search_music
from bot.services.provider_health import report_user_outage
from bot.services.purchase_service import compute_coupon_discount, purchase_subscription
from bot.services.quota_service import resolve_entitlements
from bot.services.referral_service import (
    get_referral_leaderboard,
    get_referral_summary,
    redeem_gift_code,
)
from bot.services.team_service import add_team_member, list_team_members, remove_team_member
from bot.services.watcher_service import create_watcher, delete_watcher, list_watchers
from bot.web.auth import (
    create_web_session_token,
    read_part_limited,
    require_user,
    verify_web_otp_code,
)


def setup_user_routes(app: web.Application) -> None:
    app.router.add_post("/api/auth/webcode", handle_webcode_login)
    app.router.add_get("/api/user/me", handle_me)
    app.router.add_post("/api/user/analyze", handle_analyze)
    app.router.add_post("/api/user/download", handle_download)
    app.router.add_post("/api/user/download-batch", handle_download_batch)
    app.router.add_get("/api/user/music-search", handle_music_search)
    app.router.add_get("/api/user/trending", handle_trending)
    app.router.add_get("/api/user/scheduled-posts", handle_list_scheduled_posts)
    app.router.add_post("/api/user/scheduled-posts", handle_create_scheduled_post)
    app.router.add_delete("/api/user/scheduled-posts/{post_id}", handle_delete_scheduled_post)
    app.router.add_post("/api/user/tools/ocr", handle_tool_ocr)
    app.router.add_post("/api/user/tools/removebg", handle_tool_removebg)
    app.router.add_get("/api/user/jobs", handle_list_jobs)
    app.router.add_post("/api/user/jobs/retry-failed", handle_retry_failed_jobs)
    app.router.add_get("/api/user/jobs/{job_uid}", handle_get_job)
    app.router.add_get("/api/user/jobs/{job_uid}/stream", handle_stream_job)
    app.router.add_post("/api/user/jobs/{job_uid}/resend", handle_resend_job)
    app.router.add_post("/api/user/jobs/{job_uid}/reconvert", handle_reconvert_job)
    app.router.add_post("/api/user/jobs/{job_uid}/feedback", handle_job_feedback)
    app.router.add_post("/api/user/jobs/{job_uid}/prioritize", handle_prioritize_job)
    app.router.add_post("/api/user/jobs/{job_uid}/cancel", handle_cancel_job)
    app.router.add_post("/api/user/jobs/{job_uid}/export", handle_export_job)
    app.router.add_post("/api/user/jobs/{job_uid}/cloud-sync", handle_cloud_sync_job)
    app.router.add_get("/api/public/export/{job_uid}", handle_public_export)
    app.router.add_get("/api/user/collections", handle_list_collections)
    app.router.add_post("/api/user/collections", handle_create_collection)
    app.router.add_post("/api/user/collections/{col_id}/toggle", handle_toggle_collection_item)
    app.router.add_post("/api/user/collections/{col_id}/publish", handle_publish_collection)
    app.router.add_post("/api/user/collections/{col_id}/upvote", handle_upvote_collection)
    app.router.add_get("/api/user/collections/community", handle_list_community_collections)
    app.router.add_get("/api/public/mix/{slug}", handle_public_mix)
    app.router.add_delete("/api/user/collections/{col_id}", handle_delete_collection)
    app.router.add_get("/api/user/bridges", handle_list_bridges)
    app.router.add_post("/api/user/bridges", handle_create_bridge)
    app.router.add_post("/api/user/bridges/{bid}/toggle", handle_toggle_bridge)
    app.router.add_delete("/api/user/bridges/{bid}", handle_delete_bridge)
    app.router.add_get("/api/user/groups", handle_list_groups)
    app.router.add_post("/api/user/groups", handle_upsert_group)
    app.router.add_get("/api/user/gift-drops", handle_list_gift_drops)
    app.router.add_post("/api/user/gift-drops", handle_create_gift_drop)
    app.router.add_post("/api/user/gift-drops/claim", handle_claim_gift_drop)
    app.router.add_get("/api/user/reports", handle_user_report)
    app.router.add_get("/api/user/reports/hub", handle_user_reports_hub)
    app.router.add_get("/api/user/reports/export.csv", handle_user_report_csv)
    app.router.add_get("/api/user/reports/card", handle_user_wrapped_card)
    app.router.add_post("/api/user/studio/cover", handle_studio_cover)
    app.router.add_post("/api/user/studio/article-podcast", handle_studio_article_podcast)
    app.router.add_post("/api/user/studio/article-pdf", handle_studio_article_pdf)
    app.router.add_post("/api/user/studio/reel", handle_studio_reel)
    app.router.add_get("/api/user/stock/search", handle_stock_search)
    app.router.add_get("/api/user/archive/search", handle_archive_search)
    app.router.add_get("/api/user/auto-rules", handle_list_auto_rules)
    app.router.add_post("/api/user/auto-rules", handle_save_auto_rule)
    app.router.add_delete("/api/user/auto-rules/{rule_id}", handle_delete_auto_rule)
    app.router.add_post("/api/user/plans/custom-quote", handle_custom_plan_quote)
    app.router.add_post("/api/user/plans/custom-buy", handle_custom_plan_buy)
    app.router.add_get("/api/user/ai/budget", handle_ai_budget)
    app.router.add_post("/api/user/jobs/{job_uid}/run-now", handle_run_deferred_job_now)
    app.router.add_get("/api/user/notifications", handle_user_notifications)
    app.router.add_post("/api/user/sessions/revoke-all", handle_revoke_all_sessions)
    app.router.add_post("/api/user/providers/{platform_id}/watch-recovery", handle_watch_provider_recovery)
    app.router.add_get("/api/user/roadmap", handle_get_roadmap)
    app.router.add_post("/api/user/roadmap/{item_id}/vote", handle_vote_roadmap)
    app.router.add_get("/api/user/orders", handle_user_orders)
    app.router.add_post("/api/user/history/clear", handle_clear_user_history)
    app.router.add_post("/api/user/jobs/clear-failed", handle_clear_failed_jobs)
    app.router.add_get("/api/user/account/export.json", handle_export_user_account)
    app.router.add_post("/api/user/reseller-keys/{key_id}/brand", handle_update_reseller_brand)
    app.router.add_get("/api/public/brand", handle_public_brand)
    app.router.add_post("/api/user/tools/mediainfo", handle_tool_mediainfo)
    app.router.add_post("/api/user/tools/teaser", handle_tool_teaser)
    app.router.add_post("/api/user/ai/summarize", handle_ai_summarize)
    app.router.add_get("/api/user/watchers", handle_list_watchers)
    app.router.add_post("/api/user/watchers", handle_create_watcher)
    app.router.add_post("/api/user/watchers/{watcher_id}/config", handle_update_watcher_config)
    app.router.add_post("/api/user/watchers/{watcher_id}/flush-digest", handle_flush_digest)
    app.router.add_get("/api/user/watchers/bundles", handle_list_bundles)
    app.router.add_post("/api/user/watchers/bundles/{bundle_id}/install", handle_install_bundle)
    app.router.add_get("/api/user/moderation", handle_list_moderation)
    app.router.add_post("/api/user/moderation/{mod_id}/decide", handle_decide_moderation)
    app.router.add_get("/api/user/invites", handle_list_user_invites)
    app.router.add_post("/api/user/invites", handle_create_user_invite)
    app.router.add_post("/api/user/invites/redeem", handle_redeem_user_invite)
    app.router.add_delete("/api/user/watchers/{watcher_id}", handle_delete_watcher)
    app.router.add_get("/api/user/referral", handle_referral_info)
    app.router.add_get("/api/user/referral/qr", handle_referral_qr)
    app.router.add_post("/api/user/gifts/redeem", handle_redeem_gift)
    app.router.add_post("/api/user/gifts/send", handle_send_user_gift)
    app.router.add_get("/api/user/gifts/sent", handle_list_sent_user_gifts)
    app.router.add_get("/api/user/team", handle_list_team)
    app.router.add_post("/api/user/team", handle_add_team_member)
    app.router.add_delete("/api/user/team/{member_id}", handle_remove_team_member)
    app.router.add_post("/api/user/assets", handle_upload_asset)
    app.router.add_delete("/api/user/assets/{kind}", handle_delete_asset)
    app.router.add_post("/api/user/plans/buy", handle_buy_plan)
    app.router.add_post("/api/user/coupons/preview", handle_preview_coupon)
    app.router.add_post("/api/user/addons/buy", handle_buy_addon)
    app.router.add_post("/api/user/reseller-keys", handle_create_reseller_key)
    app.router.add_delete("/api/user/reseller-keys/{key_id}", handle_delete_reseller_key)
    app.router.add_post("/api/user/paylinks", handle_create_paylink)
    app.router.add_post("/api/user/wallet/topup", handle_create_topup)
    app.router.add_post("/api/user/wallet/transfer", handle_wallet_transfer)
    app.router.add_post("/api/user/wallet/stars-invoice", handle_stars_invoice)
    app.router.add_post("/api/user/wallet/crypto-invoice", handle_crypto_invoice)
    app.router.add_post("/api/user/settings", handle_update_settings)
    app.router.add_post("/api/user/verify-age", handle_verify_age)
    app.router.add_post("/api/user/birthday", handle_set_birthday)
    app.router.add_post("/api/user/birthday/claim", handle_claim_birthday_gift)
    app.router.add_post("/api/user/providers/{platform_id}/report-outage", handle_report_outage)
    app.router.add_post("/api/user/ig-cookie", handle_save_ig_cookie)
    app.router.add_get("/api/user/wheel", handle_wheel_status)
    app.router.add_post("/api/user/wheel/spin", handle_wheel_spin)
    app.router.add_get("/api/user/tickets", handle_list_tickets)
    app.router.add_post("/api/user/tickets", handle_create_ticket)
    app.router.add_get("/api/user/progress", handle_progress_sse)


async def handle_me(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    settings = get_settings()
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    cache = request.app.get("cache")

    async with sf() as session:
        user_repo = UserRepository(session)
        sub_repo = SubscriptionRepository(session)
        wallet_repo = WalletRepository(session)
        pool_repo = SessionPoolRepository(session)

        await sub_repo.ensure_default_plans()
        user = await user_repo.get_or_create(
            tg_id,
            tg_user.get("username"),
            f"{tg_user.get('first_name', '')} {tg_user.get('last_name', '')}".strip() or None,
            settings.DEFAULT_LANGUAGE,
        )
        from bot.services.streak_service import record_daily_activity

        streak_res = await record_daily_activity(session, user, bot=bot)
        streak_info = streak_res["streak"]
        store = await get_store_settings(session)
        ent = await resolve_entitlements(session, tg_id)
        wallet = await wallet_repo.get_wallet(tg_id)
        ledger = await wallet_repo.list_ledger(tg_id, limit=store.history_page_size)
        reseller_keys = await list_reseller_keys(session, tg_id)
        crypto_coins = await get_enabled_crypto_coins_async(session)
        admin_role = resolve_admin_role(tg_id, env_admin_ids=settings.ADMIN_IDS, delegated_roles=store.admin_roles)

        bot_uname = await _resolve_bot_username(bot)
        ref_summary = await get_referral_summary(session, tg_id, bot_uname)
        loyalty_info = await get_user_loyalty_status(session, tg_id)
        team_members = await list_team_members(session, tg_id)
        birthday_info = await get_user_birthday_summary(session, user)
        from bot.services.access_policy_service import get_access_policy, is_user_invite_authorized

        access_policy = await get_access_policy(session)
        invite_authorized = await is_user_invite_authorized(session, tg_id)

        # FastCache for semi-static catalog data (plans, add-ons, providers)
        catalog = await cache.get_json("catalog:v1") if cache is not None else None
        if catalog is None:
            plans_rows = await sub_repo.list_plans(active_only=True)
            addons_rows = await list_addon_packs(session)
            provider_rows = await pool_repo.list_providers()
            providers_db = {p.platform_id: p.is_enabled for p in provider_rows}
            health_db = {p.platform_id: p.health_status for p in provider_rows}
            catalog = {
                "plans": [
                    {
                        "id": p.id,
                        "slug": p.slug,
                        "name_fa": p.name_fa,
                        "name_en": p.name_en,
                        "description_fa": p.description_fa,
                        "description_en": p.description_en,
                        "price_toman": p.price_toman,
                        "duration_days": p.duration_days,
                        "daily_quota": p.daily_quota,
                        "max_file_mb": p.max_file_mb,
                        "max_quality": p.max_quality,
                        "allow_playlist": p.allow_playlist,
                        "allow_format_convert": p.allow_format_convert,
                        "allow_private_ig": p.allow_private_ig,
                        "allow_ai_tools": p.allow_ai_tools,
                        "priority_queue": p.priority_queue,
                        "max_purchases": p.max_purchases,
                        "purchases_count": p.purchases_count,
                        "remaining_stock": (
                            max(0, p.max_purchases - p.purchases_count)
                            if p.max_purchases is not None
                            else None
                        ),
                        "badge_text": p.badge_text,
                        "original_price_toman": p.original_price_toman,
                        "sale_ends_at": p.sale_ends_at.isoformat() if p.sale_ends_at else None,
                    }
                    for p in plans_rows
                ],
                "addon_packs": [
                    {
                        "id": a.id,
                        "slug": a.slug,
                        "name_fa": a.name_fa,
                        "name_en": a.name_en,
                        "downloads_count": a.downloads_count,
                        "price_toman": a.price_toman,
                    }
                    for a in addons_rows
                ],
                "providers": get_registry().describe_all(
                    providers_db,
                    health_map=health_db,
                    include_adult=store.adult_enabled,
                ),
            }
            if cache is not None:
                await cache.set_json("catalog:v1", catalog, ttl_seconds=300)

        await session.commit()

    return web.json_response(
        {
            "ok": True,
            "app_name": store.app_name,
            "store_logo_url": store.store_logo_url,
            "invoice_company_name": store.invoice_company_name,
            "support_contact": store.support_contact,
            "support_direct_enabled": store.support_direct_enabled,
            "history_page_size": store.history_page_size,
            "bot_username": bot_uname,
            "is_admin": admin_role is not None,
            "admin_role": admin_role,
            "adult_enabled": store.adult_enabled,
            "user": {
                "telegram_id": user.telegram_id,
                "username": user.username,
                "full_name": user.full_name,
                "phone_number": user.phone_number,
                "phone_verified": bool(user.phone_number),
                "email": user.email,
                "is_age_verified": bool(user.is_age_verified),
                "created_at": user.created_at.isoformat() if user.created_at else None,
                "language": user.language,
                "presets": user.presets_json or {},
                "ui_preferences": user.ui_preferences_json or {},
            },
            "entitlements": {
                "plan_name": ent.plan_name,
                "is_paid": ent.is_paid,
                "daily_quota": ent.daily_quota,
                "used_today": ent.used_today,
                "remaining_today": ent.remaining_today,
                "extra_quota_balance": ent.extra_quota_balance,
                "max_file_mb": ent.max_file_mb,
                "max_quality": ent.max_quality,
                "allow_playlist": ent.allow_playlist,
                "allow_format_convert": ent.allow_format_convert,
                "allow_private_ig": ent.allow_private_ig,
                "allow_ai_tools": ent.allow_ai_tools,
                "priority_queue": ent.priority_queue,
                "is_team_member": ent.is_team_member,
                "happy_hour_active": ent.happy_hour_active,
                "happy_hour_mode": ent.happy_hour_mode,
                "expires_at": ent.expires_at,
            },
            "wallet": {
                "balance": wallet.balance,
                "card_enabled": store.card_enabled,
                "card_number": store.card_number,
                "card_holder": store.card_holder,
                "bank_name": lookup_bank_name(store.card_number, user.language),
                "card_graphical_view_enabled": store.card_graphical_view_enabled,
                "card_template": store.card_template,
                "card_blubank_color": store.card_blubank_color,
                "card_require_phone_verification": store.card_require_phone_verification,
                "card_manual_receipt_enabled": store.card_manual_receipt_enabled,
                "min_topup": store.topup_min_amount,
                "max_topup": store.topup_max_amount,
                "stars_enabled": store.stars_enabled,
                "stars_rate_toman": store.stars_rate_toman,
                "crypto_coins": crypto_coins,
                "ledger": [
                    {
                        "id": entry.id,
                        "delta": entry.delta,
                        "balance_after": entry.balance_after,
                        "kind": entry.kind,
                        "note": entry.note,
                        "created_at": entry.created_at.isoformat(),
                    }
                    for entry in ledger
                ],
            },
            "referral": ref_summary,
            "loyalty": loyalty_info,
            "streak": streak_info,
            "birthday": birthday_info,
            "flash_sale": get_active_flash_sale(store),
            "wallet_bonus": get_active_wallet_bonus(store),
            "ai_summarize_enabled": bool(store.llm_api_key.strip() or store.whisper_api_key.strip()),
            "tutorial_channel_url": store.tutorial_channel_url,
            "visual_tutorials": store.visual_tutorials,
            "telegram_proxies": store.telegram_proxies,
            "system_status": {
                "maintenance_mode": bool(access_policy.get("maintenance_mode")),
                "maintenance_message": str(access_policy.get("maintenance_message") or ""),
                "maintenance_eta": str(access_policy.get("maintenance_eta") or ""),
                "drain_mode": bool(access_policy.get("drain_mode")),
                "invite_only": bool(access_policy.get("invite_only")),
                "invite_authorized": bool(invite_authorized),
                "vip_only_mode": bool(access_policy.get("vip_only_mode")),
                "platform_maintenance_enabled": store.platform_maintenance_enabled,
                "platform_maintenance_targets": store.platform_maintenance_targets,
                "platform_maintenance_message": store.platform_maintenance_message,
            },
            "team_members": team_members,
            "plans": catalog["plans"],
            "providers": catalog["providers"],
            "addon_packs": catalog["addon_packs"],
            "reseller_keys": [
                {
                    "id": k.id,
                    "name": k.name,
                    "key_prefix": k.key_prefix,
                    "requests_count": k.requests_count,
                    "is_active": k.is_active,
                    "brand_name": k.brand_name,
                    "brand_logo_url": k.brand_logo_url,
                    "brand_accent": k.brand_accent,
                    "custom_domain": k.custom_domain,
                }
                for k in reseller_keys
            ],
        }
    )


async def _ensure_provider_allowed(
    session,
    provider,
    user,
    settings,
) -> tuple[int, str] | None:
    """Enforce provider enable switch and 18+ age-verification uniformly."""
    from bot.services.app_settings_service import get_store_settings

    if provider.requires_age_verification:
        store = await get_store_settings(session)
        if not store.adult_enabled:
            return 403, "این بخش غیرفعال است."
        if not user.is_age_verified:
            return 403, "ابتدا تایید سن 18+ را در تنظیمات انجام دهید."
    cfg = await SessionPoolRepository(session).get_provider(provider.platform_id)
    if cfg is not None and not cfg.is_enabled:
        return 403, "این سرویس موقتاً غیرفعال است."
    return None


def _is_caller_admin(tg_id: int, store: Any) -> bool:
    settings = get_settings()
    return (
        resolve_admin_role(
            tg_id,
            env_admin_ids=settings.ADMIN_IDS,
            delegated_roles=getattr(store, "admin_roles", None),
        )
        is not None
    )


async def handle_analyze(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    url = sanitize_url_tracking(str(body.get("url") or "").strip())
    if not url:
        return web.json_response({"ok": False, "error": "لینک وارد نشده است."}, status=400)

    url = await expand_short_url(url)
    provider = get_registry().match_url(url)
    if provider is None:
        return web.json_response({"ok": False, "error": "این پلتفرم پشتیبانی نمی‌شود."}, status=400)

    settings = get_settings()
    cache = request.app.get("cache")
    cache_key = f"analyze:v2:{provider.platform_id}:{hashlib.sha1(url.encode(), usedforsecurity=False).hexdigest()[:20]}"
    sf = request.app["session_factory"]
    cached_meta: dict | None = None
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        store = await get_store_settings(session)
        prov_err = await _ensure_provider_allowed(session, provider, user, settings)
        if prov_err is not None:
            return web.json_response({"ok": False, "error": prov_err[1]}, status=prov_err[0])
        ent = await resolve_entitlements(session, tg_id)
        if not ent.is_platform_allowed(provider.platform_id):
            return web.json_response(
                {
                    "ok": False,
                    "error": f"سرویس {provider.display_name} در پلن «{ent.plan_name}» در دسترس نیست. لطفاً اشتراک خود را ارتقا دهید.",
                    "code": "plan_required",
                },
                status=403,
            )
        if cache is not None and not provider.requires_age_verification:
            try:
                cached_meta = await cache.get_json(cache_key)
            except Exception:
                cached_meta = None
        if cached_meta is None:
            work_dir = settings.temp_dir_path / f"probe_{uuid.uuid4().hex[:8]}"
            work_dir.mkdir(parents=True, exist_ok=True)
            try:
                ctx = DownloadContext(
                    work_dir=work_dir,
                    tg_api_id=settings.TG_API_ID,
                    tg_api_hash=settings.TG_API_HASH,
                )
                meta, _ = await run_with_resilience(
                    session=session,
                    platform_id=provider.platform_id,
                    work_dir=work_dir,
                    user_id=tg_id,
                    allow_private_ig=ent.allow_private_ig,
                    allow_pooled_cookies=ent.allow_pooled_cookies,
                    allow_restricted_tg=ent.allow_restricted_tg,
                    ctx=ctx,
                    operation=lambda active_ctx: provider.extract(url, active_ctx),
                )
                await session.commit()
            except Exception as exc:
                await session.commit()
                payload: dict = {"ok": False, "error": format_download_error(exc)}
                if _is_caller_admin(tg_id, store):
                    payload["admin_error"] = str(exc)[:350]
                return web.json_response(payload, status=400)
            finally:
                shutil.rmtree(work_dir, ignore_errors=True)
            cached_meta = {
                "platform": meta.platform,
                "display_name": provider.display_name,
                "accent_color": provider.accent_color,
                "media_id": meta.media_id,
                "title": meta.title,
                "author": meta.author,
                "thumbnail_url": meta.thumbnail_url,
                "duration_sec": meta.duration_sec,
                "is_playlist": meta.is_playlist,
                "requires_auth": meta.requires_auth,
                "entries": [
                    {
                        "id": e.id,
                        "title": e.title,
                        "url": e.url,
                        "duration_sec": e.duration_sec,
                        "thumbnail_url": e.thumbnail_url,
                    }
                    for e in meta.entries
                ],
                "qualities": [
                    {
                        "id": q.id,
                        "label": q.label,
                        "ext": q.ext,
                        "filesize_mb": q.filesize_mb,
                        "is_exact_size": q.is_exact_size,
                    }
                    for q in meta.qualities
                ],
                "formats": list(provider.capabilities.supported_formats),
            }
            if cache is not None and not provider.requires_age_verification and not meta.requires_auth:
                try:
                    await cache.set_json(cache_key, cached_meta, ttl_seconds=600)
                except Exception:
                    pass

    return web.json_response(
        {
            "ok": True,
            **cached_meta,
            "qualities": [
                {
                    **q,
                    "allowed": ent.is_quality_allowed(q["id"]),
                }
                for q in cached_meta["qualities"]
            ],
        }
    )


async def handle_download(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    url = sanitize_url_tracking(str(body.get("url") or "").strip())
    quality = str(body.get("quality") or "best")
    target_format = str(body.get("target_format") or "original")
    media_id = body.get("media_id")
    title = body.get("title")
    thumbnail_url = body.get("thumbnail_url")
    options_json: dict = {"source": "miniapp"}
    if body.get("predicted_size_mb") is not None:
        try:
            options_json["predicted_size_mb"] = round(float(body["predicted_size_mb"]), 2)
        except (TypeError, ValueError):
            pass
    if body.get("trim_start") is not None:
        try:
            options_json["trim_start"] = max(0, int(body["trim_start"]))
        except (TypeError, ValueError):
            return web.json_response({"ok": False, "error": "زمان شروع برش نامعتبر است."}, status=400)
    if body.get("trim_end") is not None:
        try:
            options_json["trim_end"] = max(0, int(body["trim_end"]))
        except (TypeError, ValueError):
            return web.json_response({"ok": False, "error": "زمان پایان برش نامعتبر است."}, status=400)
    if (
        "trim_start" in options_json
        and "trim_end" in options_json
        and options_json["trim_end"] <= options_json["trim_start"]
    ):
        return web.json_response({"ok": False, "error": "زمان پایان برش باید بزرگ‌تر از زمان شروع باشد."}, status=400)
    if body.get("compress_mb") is not None:
        try:
            options_json["compress_mb"] = max(1, int(body["compress_mb"]))
        except (TypeError, ValueError):
            return web.json_response({"ok": False, "error": "مقدار فشرده‌سازی نامعتبر است."}, status=400)
    if body.get("burn_subtitles"):
        options_json["burn_subtitles"] = True
        options_json["subtitle_langs"] = str(body.get("subtitle_langs") or "fa,en")[:24]
    if body.get("audio_fx") in (
        "karaoke",
        "vocal_remove",
        "vocal_extract",
        "voice_enhance",
        "nightcore",
        "slowed_reverb",
        "bass_boost",
    ):
        options_json["audio_fx"] = body["audio_fx"]
    if body.get("gif_caption"):
        options_json["gif_caption"] = str(body["gif_caption"])[:60]
    if body.get("auto_split"):
        options_json["auto_split"] = True
    if body.get("live_duration_sec") is not None:
        try:
            options_json["live_duration_sec"] = max(10, min(3600, int(body["live_duration_sec"])))
        except (TypeError, ValueError):
            return web.json_response({"ok": False, "error": "مدت ضبط لایو نامعتبر است."}, status=400)
    explicit_privacy = body.get("privacy_clean")
    use_logo_overlay = bool(body.get("use_logo_overlay", False))
    use_intro_outro = bool(body.get("use_intro_outro", False))

    if url:
        url = await expand_short_url(url)
    provider = get_registry().match_url(url)
    if provider is None:
        return web.json_response({"ok": False, "error": "لینک پشتیبانی نمی‌شود."}, status=400)

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    settings = get_settings()
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        prov_err = await _ensure_provider_allowed(session, provider, user, settings)
        if prov_err is not None:
            return web.json_response({"ok": False, "error": prov_err[1]}, status=prov_err[0])
        ent = await resolve_entitlements(session, tg_id)
        from bot.services.access_policy_service import evaluate_download_access_gate

        gate_status, gate_err = await evaluate_download_access_gate(
            session, tg_id, ent, check_maintenance=True, check_invite=True
        )
        if gate_err:
            return web.json_response({"ok": False, "error": gate_err}, status=gate_status)
        if not ent.is_platform_allowed(provider.platform_id):
            return web.json_response(
                {
                    "ok": False,
                    "error": f"سرویس {provider.display_name} در پلن «{ent.plan_name}» در دسترس نیست. لطفاً اشتراک خود را ارتقا دهید.",
                    "code": "plan_required",
                },
                status=403,
            )

        presets = user.presets_json or {}
        pred_mb = options_json.get("predicted_size_mb")
        has_trim = "trim_start" in options_json or "trim_end" in options_json
        compress_target = options_json.get("compress_mb")
        has_valid_compress = compress_target is not None and compress_target <= ent.max_file_mb
        can_auto_split = bool(options_json.get("auto_split") or presets.get("auto_split")) and provider.platform_id != "adult_18"
        if (
            ent.max_file_mb > 0
            and pred_mb is not None
            and pred_mb > ent.max_file_mb
            and not has_trim
            and not has_valid_compress
            and not can_auto_split
        ):
            return web.json_response(
                {
                    "ok": False,
                    "error": (
                        f"حجم تخمینی فایل ({pred_mb:g} MB) از سقف پلن شما ({ent.max_file_mb} MB) بیشتر است. "
                        f"کیفیت پایین‌تر، فرمت MP3 یا فشرده‌سازی زیر {ent.max_file_mb} MB را انتخاب کنید."
                    ),
                },
                status=400,
            )

        if bool(body.get("defer_happy_hour")) or bool(body.get("off_peak")):
            if not ent.is_quality_allowed(quality):
                return web.json_response({"ok": False, "error": f"سقف کیفیت پلن شما {ent.max_quality} است."}, status=403)
            from bot.db.models import DownloadJob
            from bot.services.automation_service import compute_next_off_peak_utc
            from bot.services.quota_service import get_happy_hour_config, next_happy_hour_start_utc

            if bool(body.get("off_peak")):
                store = await get_store_settings(session)
                if not store.off_peak_enabled:
                    return web.json_response({"ok": False, "error": "صف زمان‌بندی شبانه غیرفعال است."}, status=400)
                run_at = compute_next_off_peak_utc(
                    store.timezone, store.off_peak_start_hour, store.off_peak_end_hour
                )
                options_json["off_peak"] = True
            else:
                hh_cfg = await get_happy_hour_config(session)
                run_at = next_happy_hour_start_utc(hh_cfg)
                options_json["defer_happy_hour"] = True
            options_json["defer_until"] = run_at.isoformat()
            deferred_uid = uuid.uuid4().hex[:12]
            session.add(
                DownloadJob(
                    job_uid=deferred_uid,
                    user_telegram_id=tg_id,
                    platform=provider.platform_id,
                    source_url=url,
                    media_id=media_id,
                    title=(title or "")[:250] or None,
                    thumbnail_url=thumbnail_url,
                    quality=quality,
                    target_format=target_format,
                    status="deferred",
                    progress=0,
                    options_json=options_json,
                )
            )
            await session.commit()
            return web.json_response(
                {"ok": True, "deferred": True, "job_uid": deferred_uid, "run_at": run_at.isoformat()}
            )
        if not ent.can_download:
            return web.json_response({"ok": False, "error": "سهمیه روزانه شما تکمیل شده است."}, status=403)
        from bot.services.automation_service import evaluate_auto_rules

        matched_rule = evaluate_auto_rules(
            presets,
            platform=provider.platform_id,
            source_url=url,
            duration_sec=int(options_json.get("duration_sec") or body.get("duration_sec") or 0) or None,
        )
        if matched_rule:
            rule_fmt = str(matched_rule.get("target_format") or "")
            if target_format in ("", "auto", "original") and rule_fmt and (
                rule_fmt == "original" or ent.allow_format_convert
            ):
                target_format = rule_fmt
            if quality in ("", "best") and matched_rule.get("quality"):
                quality = str(matched_rule["quality"])
            if matched_rule.get("hashtag"):
                tags = list(options_json.get("tags") or [])
                ht = str(matched_rule["hashtag"]).lstrip("#")
                if ht and ht not in tags:
                    tags.append(ht)
                options_json["tags"] = tags
            if matched_rule.get("auto_subtitle"):
                options_json["burn_subtitles"] = True
            options_json["matched_auto_rule"] = matched_rule.get("name")
            if matched_rule.get("forward_chat_id"):
                options_json["auto_forward_chat_id"] = str(matched_rule["forward_chat_id"])
        if not ent.is_quality_allowed(quality):
            return web.json_response({"ok": False, "error": f"سقف کیفیت پلن شما {ent.max_quality} است."}, status=403)

        if target_format in ("", "auto"):
            plat_defaults = presets.get("platform_defaults") or {}
            target_format = str(plat_defaults.get(provider.platform_id) or "original")
        strip_caption = bool(presets.get("strip_caption", False))
        if explicit_privacy is not None:
            options_json["privacy_clean"] = bool(explicit_privacy)
        elif presets.get("privacy_clean"):
            options_json["privacy_clean"] = True
        wm = str(presets.get("watermark_text") or "").strip()
        if wm:
            options_json["watermark_text"] = wm
        if use_logo_overlay and presets.get("overlay_logo_path"):
            safe_logo = _resolve_user_asset_path(tg_id, str(presets["overlay_logo_path"]))
            if safe_logo and safe_logo.is_file():
                options_json["overlay_logo_path"] = str(safe_logo)
        if use_intro_outro:
            if presets.get("intro_clip_path"):
                safe_intro = _resolve_user_asset_path(tg_id, str(presets["intro_clip_path"]))
                if safe_intro and safe_intro.is_file():
                    options_json["intro_clip_path"] = str(safe_intro)
            if presets.get("outro_clip_path"):
                safe_outro = _resolve_user_asset_path(tg_id, str(presets["outro_clip_path"]))
                if safe_outro and safe_outro.is_file():
                    options_json["outro_clip_path"] = str(safe_outro)
        try:
            job_uid = await enqueue_download(
                bot=bot,
                session=session,
                user_id=tg_id,
                platform=provider.platform_id,
                url=url,
                quality=quality,
                target_format=target_format,
                media_id=media_id,
                title=title,
                thumbnail_url=thumbnail_url,
                strip_caption=strip_caption,
                options_json=options_json,
                priority=ent.priority_queue,
                lang=user.language or "fa",
                quota_ent=ent,
            )
        except QueueCapError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=429)
        await session.commit()

    return web.json_response({"ok": True, "job_uid": job_uid})


async def handle_ai_summarize(request: web.Request) -> web.Response:
    """Summarize analyzed media metadata/description into 5 concise Persian bullets via configured LLM."""
    from bot.services.ai_usage_service import check_ai_budget, record_ai_usage
    from bot.services.transcription import summarize_transcript

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    denied = await _ensure_ai_tools_access(request, tg_id)
    if denied is not None:
        return denied
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            await check_ai_budget(session, tg_id)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=429)
    body = await request.json()
    if not isinstance(body, dict):
        return web.json_response({"ok": False, "error": "درخواست نامعتبر است."}, status=400)
    title = str(body.get("title") or "").strip()
    author = str(body.get("author") or "").strip()
    platform = str(body.get("platform") or "").strip()
    url = str(body.get("url") or "").strip()
    duration_sec = body.get("duration_sec")
    lang = "en" if str(body.get("lang") or "fa") == "en" else "fa"
    if not title and not url:
        return web.json_response({"ok": False, "error": "اطلاعاتی برای خلاصه‌سازی ارسال نشده است."}, status=400)
    context_text = "\n".join(
        part
        for part in [
            f"Title: {title}" if title else "",
            f"Creator/Channel: {author}" if author else "",
            f"Platform: {platform}" if platform else "",
            f"Duration (sec): {duration_sec}" if duration_sec else "",
            f"URL: {url}" if url else "",
        ]
        if part
    )
    try:
        summary = await summarize_transcript(context_text, lang=lang)
    except RuntimeError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    except Exception:
        return web.json_response({"ok": False, "error": "خطا در ارتباط با سرویس خلاصه‌ساز هوش مصنوعی."}, status=502)
    est_tokens = max(120, (len(context_text) + len(summary)) // 4)
    async with sf() as session:
        store = await get_store_settings(session)
        await record_ai_usage(session, tg_id, "llm", store.llm_model, est_tokens)
        await session.commit()
    return web.json_response({"ok": True, "summary": summary})


async def handle_download_batch(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    items = body.get("items") or []
    target_format = str(body.get("target_format") or "mp3")
    quality = str(body.get("quality") or "mp3")
    if not items:
        return web.json_response({"ok": False, "error": "آیتمی انتخاب نشده است."}, status=400)

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    job_uids: list[str] = []
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        ent = await resolve_entitlements(session, tg_id)
        from bot.services.access_policy_service import evaluate_download_access_gate

        gate_status, gate_err = await evaluate_download_access_gate(
            session, tg_id, ent, check_maintenance=True, check_invite=True
        )
        if gate_err:
            return web.json_response({"ok": False, "error": gate_err}, status=gate_status)
        if not ent.allow_playlist:
            return web.json_response({"ok": False, "error": "دانلود دسته‌ای پلی‌لیست ویژه کاربران اشتراکی است."}, status=403)
        if not ent.can_download:
            return web.json_response({"ok": False, "error": "سهمیه روزانه شما تکمیل شده است."}, status=403)
        if not ent.is_quality_allowed(quality):
            return web.json_response({"ok": False, "error": f"سقف کیفیت پلن شما {ent.max_quality} است."}, status=403)
        settings = get_settings()
        strip_caption = bool((user.presets_json or {}).get("strip_caption", False))
        pack_zip = bool(body.get("pack_zip", False))
        if pack_zip:
            urls: list[str] = []
            for it in items[:15]:
                cand_url = sanitize_url_tracking(str(it.get("url") or "").strip())
                if not cand_url:
                    continue
                cand_prov = get_registry().match_url(cand_url)
                if cand_prov is not None:
                    prov_err = await _ensure_provider_allowed(session, cand_prov, user, settings)
                    if prov_err is not None or not ent.is_platform_allowed(cand_prov.platform_id):
                        continue
                urls.append(cand_url)
            if urls:
                first_prov = get_registry().match_url(urls[0])
                uid = await enqueue_download(
                    bot=bot,
                    session=session,
                    user_id=tg_id,
                    platform=first_prov.platform_id if first_prov else "youtube",
                    url=urls[0],
                    quality=quality,
                    target_format="zip",
                    title=f"Playlist ZIP ({len(urls)} items)",
                    strip_caption=strip_caption,
                    options_json={
                        "source": "miniapp",
                        "batch_urls": urls,
                        "batch_inner_format": target_format,
                        "privacy_clean": bool((user.presets_json or {}).get("privacy_clean", False)),
                    },
                    priority=ent.priority_queue,
                    enforce_cap=False,
                    lang=user.language or "fa",
                    quota_ent=ent,
                )
                job_uids.append(uid)
                await session.commit()
            return web.json_response({"ok": True, "job_uids": job_uids, "count": len(job_uids)})

        for item in items[:25]:
            cur_ent = await resolve_entitlements(session, tg_id)
            if not cur_ent.can_download:
                break
            item_url = sanitize_url_tracking(str(item.get("url") or "").strip())
            provider = get_registry().match_url(item_url)
            if provider is None:
                continue
            prov_err = await _ensure_provider_allowed(session, provider, user, settings)
            if prov_err is not None or not cur_ent.is_platform_allowed(provider.platform_id):
                continue
            uid = await enqueue_download(
                bot=bot,
                session=session,
                user_id=tg_id,
                platform=provider.platform_id,
                url=item_url,
                quality=quality,
                target_format=target_format,
                media_id=item.get("id"),
                title=item.get("title"),
                thumbnail_url=item.get("thumbnail_url"),
                strip_caption=strip_caption,
                options_json={"source": "miniapp"},
                priority=cur_ent.priority_queue,
                enforce_cap=False,
                lang=user.language or "fa",
                quota_ent=cur_ent,
            )
            job_uids.append(uid)
        if job_uids:
            await session.commit()
    return web.json_response({"ok": True, "job_uids": job_uids, "count": len(job_uids)})


async def handle_music_search(request: web.Request) -> web.Response:
    require_user(request)
    q = str(request.query.get("q") or "").strip()
    kind = str(request.query.get("kind") or "music").strip().lower()
    if kind not in ("music", "video", "podcast", "docs"):
        kind = "music"
    if len(q) < 2:
        return web.json_response({"ok": True, "hits": []})
    hits = await search_music(q, limit=6, kind=kind)
    return web.json_response(
        {
            "ok": True,
            "hits": [
                {
                    "id": h.id,
                    "title": h.title,
                    "artist": h.artist,
                    "duration_sec": h.duration_sec,
                    "thumbnail_url": h.thumbnail_url,
                    "url": h.url,
                    "kind": h.kind,
                }
                for h in hits
            ],
        }
    )


async def handle_webcode_login(request: web.Request) -> web.Response:
    body = await request.json()
    code = str(body.get("code") or "").strip()
    user_data = await verify_web_otp_code(
        request.app.get("cache"),
        code,
        client_key=_otp_client_key(request),
    )
    if not user_data:
        return web.json_response({"ok": False, "error": "کد ورود نامعتبر یا منقضی شده است."}, status=401)
    token_ver = 0
    sf = request.app.get("session_factory")
    if sf is not None and user_data.get("id"):
        async with sf() as session:
            u = await UserRepository(session).get_by_telegram_id(int(user_data["id"]))
            if u and isinstance(u.presets_json, dict):
                token_ver = int(u.presets_json.get("token_version") or 0)
    token = create_web_session_token(user_data, token_version=token_ver)
    return web.json_response({"ok": True, "token": token, "user": user_data})


async def handle_trending(request: web.Request) -> web.Response:
    require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        items = await DownloadRepository(session).get_trending_media(days=7, limit=8)
    return web.json_response({"ok": True, "trending": items})


async def handle_list_scheduled_posts(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        posts = await list_scheduled_posts(session, tg_id)
    return web.json_response(
        {
            "ok": True,
            "posts": [
                {
                    "id": p.id,
                    "target_chat_id": p.target_chat_id,
                    "job_uid": p.job_uid,
                    "caption": p.caption,
                    "publish_at": p.publish_at.isoformat(),
                    "status": p.status,
                }
                for p in posts
            ],
        }
    )


async def handle_create_scheduled_post(request: web.Request) -> web.Response:
    from bot.services.channel_publisher_service import verify_channel_post_access

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_target = str(body.get("target_chat_id") or "").strip()
    bot = request.app["bot"]
    ok_access, canonical_chat, access_err = await verify_channel_post_access(bot, raw_target, tg_id)
    if not ok_access:
        return web.json_response({"ok": False, "error": access_err}, status=400)

    sf = request.app["session_factory"]
    async with sf() as session:
        res = await schedule_channel_post(
            session,
            user_telegram_id=tg_id,
            target_chat_id=canonical_chat,
            job_uid=str(body.get("job_uid") or ""),
            delay_minutes=int(body.get("delay_minutes") or 30),
            caption=str(body.get("caption") or ""),
        )
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
        p = res["post"]
    return web.json_response({"ok": True, "id": p.id, "publish_at": p.publish_at.isoformat()})


async def handle_delete_scheduled_post(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    post_id = int(request.match_info["post_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await cancel_scheduled_post(session, post_id, tg_id)
        await session.commit()
    return web.json_response({"ok": ok})


def _serialize_user_job(j: Any, positions: dict[str, int], caller_is_admin: bool) -> dict[str, Any]:
    opts = j.options_json or {}
    return {
        "job_uid": j.job_uid,
        "platform": j.platform,
        "title": j.title or j.source_url,
        "source_url": j.source_url,
        "thumbnail_url": j.thumbnail_url,
        "quality": j.quality,
        "target_format": j.target_format,
        "media_type": j.media_type,
        "status": j.status,
        "progress": j.progress,
        "queue_position": positions.get(j.job_uid),
        "is_priority": bool(opts.get("priority", False)),
        "from_cache": bool(opts.get("from_cache", False)),
        "defer_until": opts.get("defer_until"),
        "duration_sec": opts.get("duration_sec"),
        "original_size_bytes": opts.get("original_size_bytes"),
        "tags": list(opts.get("tags") or []),
        "file_size_bytes": j.file_size_bytes,
        "has_file_id": bool(j.telegram_file_id),
        "error_message": sanitize_error_for_user(j.error_message) if j.error_message else None,
        "admin_error": j.error_message if (caller_is_admin and j.error_message) else None,
        "created_at": j.created_at.isoformat(),
    }


async def handle_retry_failed_jobs(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    bot = request.app.get("bot")
    sf = request.app["session_factory"]
    retried_uids: list[str] = []
    async with sf() as session:
        repo = DownloadRepository(session)
        ent = await resolve_entitlements(session, tg_id)
        jobs = await repo.list_user_jobs(tg_id, limit=30)
        failed_jobs = [j for j in jobs if j.status == "failed" and j.source_url][:10]
        if not failed_jobs:
            return web.json_response({"ok": False, "error": "آیتم ناموفقی برای تلاش مجدد وجود ندارد."}, status=404)
        for j in failed_jobs:
            try:
                uid = await enqueue_download(
                    bot=bot,
                    session=session,
                    user_id=tg_id,
                    platform=j.platform,
                    url=j.source_url,
                    quality=j.quality,
                    target_format=j.target_format,
                    media_id=j.media_id,
                    title=j.title,
                    thumbnail_url=j.thumbnail_url,
                    strip_caption=False,
                    options_json={"source": "retry_failed"},
                    priority=ent.priority_queue,
                )
                retried_uids.append(uid)
            except Exception:
                continue
        await session.commit()
    return web.json_response({"ok": True, "count": len(retried_uids), "job_uids": retried_uids})


async def handle_reconvert_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    body = await request.json()
    target_format = str(body.get("target_format") or "mp3").lower().strip()
    allowed_formats = {"mp3", "m4a", "gif", "video_note", "ringtone", "vertical_9_16", "voice"}
    if target_format not in allowed_formats:
        return web.json_response({"ok": False, "error": "فرمت تبدیل مجاز نیست."}, status=400)
    bot = request.app.get("bot")
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = DownloadRepository(session)
        ent = await resolve_entitlements(session, tg_id)
        src = await repo.get_by_uid(job_uid)
        if src is None or src.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        new_uid = await enqueue_download(
            bot=bot,
            session=session,
            user_id=tg_id,
            platform=src.platform,
            url=src.source_url,
            quality="audio" if target_format in ("mp3", "m4a", "ringtone", "voice") else src.quality,
            target_format=target_format,
            media_id=src.media_id,
            title=src.title,
            thumbnail_url=src.thumbnail_url,
            strip_caption=False,
            options_json={"source": "reconvert", "parent_uid": src.job_uid},
            priority=ent.priority_queue,
        )
        await session.commit()
    return web.json_response({"ok": True, "job_uid": new_uid})


async def handle_list_jobs(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    platform = request.query.get("platform") or None
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
        page_limit = max(5, min(100, int(store.history_page_size or 40)))
        repo = DownloadRepository(session)
        jobs = await repo.list_user_jobs(tg_id, limit=page_limit, platform=platform)
        positions = await repo.get_queue_positions()
    caller_is_admin = _is_caller_admin(tg_id, store)
    return web.json_response(
        {
            "ok": True,
            "active_queue_total": len(positions),
            "jobs": [_serialize_user_job(j, positions, caller_is_admin) for j in jobs],
        }
    )


async def handle_get_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
        repo = DownloadRepository(session)
        job = await repo.get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        positions = await repo.get_queue_positions()
    caller_is_admin = _is_caller_admin(tg_id, store)
    return web.json_response({"ok": True, "job": _serialize_user_job(job, positions, caller_is_admin)})


async def handle_job_feedback(request: web.Request) -> web.Response:
    """Persist quick thumbs up/down feedback on a completed job and alert admins on downvotes."""
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    body = await request.json()
    rating = str(body.get("rating") or "").strip().lower()
    if rating not in ("up", "down"):
        return web.json_response({"ok": False, "error": "امتیاز نامعتبر است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        opts = dict(job.options_json or {})
        opts["feedback"] = rating
        job.options_json = opts
        await session.commit()
        if rating == "down":
            bot = request.app.get("bot")
            await notify_admin_topic(
                bot,
                "ADMIN_TOPIC_ALERTS",
                f"👎 <b>بازخورد منفی دانلود</b>\nسرویس: <b>{html.escape(job.platform)}</b> - کاربر: <code>{tg_id}</code>",
                session=session,
            )
    return web.json_response({"ok": True, "rating": rating})


async def handle_prioritize_job(request: web.Request) -> web.Response:
    """Mark a queued job as priority so it rises in the user's queue view."""
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        if job.status not in ("queued", "pending", "deferred"):
            return web.json_response({"ok": False, "error": "فقط آیتم‌های در صف قابل اولویت‌بندی هستند."}, status=400)
        opts = dict(job.options_json or {})
        opts["priority_boost"] = True
        job.options_json = opts
        await session.commit()
    return web.json_response({"ok": True})


async def handle_cancel_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    async with sf() as session:
        dl_repo = DownloadRepository(session)
        ok = await dl_repo.cancel_job(job_uid, tg_id)
        if not ok:
            return web.json_response({"ok": False, "error": "امکان لغو این کار وجود ندارد."}, status=400)
        from bot.services.quota_service import refund_job_extra_quota_if_needed

        job = await dl_repo.get_by_uid(job_uid)
        if job is not None:
            await refund_job_extra_quota_if_needed(session, job)
        await session.commit()
    return web.json_response({"ok": True})


async def handle_referral_info(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    uname = await _resolve_bot_username(bot)
    async with sf() as session:
        summary = await get_referral_summary(session, tg_id, uname)
        leaders = await get_referral_leaderboard(session, limit=5)
    return web.json_response({"ok": True, **summary, "leaderboard": leaders})


async def _ensure_cached_telegram_file(bot, file_id: str) -> Path:
    """Download Telegram media once into a pruned temp stream cache to avoid per-Range RAM spikes."""
    import time

    cache_dir = get_settings().temp_dir_path / "_stream_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    # Lightweight opportunistic eviction so cache never grows unboundedly
    entries = list(cache_dir.glob("*.bin"))
    if len(entries) > 60:
        cutoff = time.time() - 3600
        for e in sorted(entries, key=lambda p: p.stat().st_mtime):
            if e.stat().st_mtime < cutoff or len(entries) > 80:
                e.unlink(missing_ok=True)
                entries.remove(e)
    digest = hashlib.sha256(file_id.encode("utf-8")).hexdigest()[:32]
    dest = cache_dir / f"{digest}.bin"
    if dest.is_file() and dest.stat().st_size > 0:
        return dest
    tg_file = await bot.get_file(file_id)
    tmp = cache_dir / f"{digest}.{uuid.uuid4().hex[:8]}.part"
    try:
        with tmp.open("wb") as fh:
            await bot.download_file(tg_file.file_path, destination=fh)
        await asyncio.to_thread(tmp.replace, dest)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise
    return dest


def _parse_range_header(range_hdr: str, total: int) -> tuple[int, int] | None:
    if not range_hdr.startswith("bytes="):
        return None
    spec = range_hdr[6:].split(",", 1)[0].strip()
    if "-" not in spec:
        return None
    start_str, end_str = spec.split("-", 1)
    try:
        if start_str == "":
            suffix_len = int(end_str)
            if suffix_len <= 0:
                return None
            start = max(0, total - suffix_len)
            end = max(0, total - 1)
        else:
            start = int(start_str)
            end = int(end_str) if end_str else total - 1
    except ValueError:
        return None
    if start < 0 or end < start or start >= total:
        return None
    return start, min(end, total - 1)


async def serve_file_with_range(
    request: web.Request,
    file_path: Path,
    content_type: str,
    filename: str | None = None,
    chunk_size: int = 65536,
) -> web.StreamResponse:
    """Stream a file from disk in fixed chunks with HTTP 206 Partial Content support."""
    total = file_path.stat().st_size
    headers = {"Accept-Ranges": "bytes", "Content-Type": content_type}
    if filename:
        headers["Content-Disposition"] = f'inline; filename="{filename}"'

    range_hdr = (request.headers.get("Range") or "").strip()
    if range_hdr:
        parsed = _parse_range_header(range_hdr, total)
        if parsed is None:
            return web.Response(status=416, headers={"Content-Range": f"bytes */{total}"})
        start, end = parsed
        headers["Content-Range"] = f"bytes {start}-{end}/{total}"
        status = 206
    else:
        start, end = 0, max(0, total - 1)
        status = 200

    remaining = 0 if total == 0 else (end - start + 1)
    headers["Content-Length"] = str(remaining)
    resp = web.StreamResponse(status=status, headers=headers)
    await resp.prepare(request)

    if remaining > 0:
        with file_path.open("rb") as fh:
            fh.seek(start)
            left = remaining
            while left > 0:
                chunk = fh.read(min(chunk_size, left))
                if not chunk:
                    break
                await resp.write(chunk)
                left -= len(chunk)
    await resp.write_eof()
    return resp


def _infer_content_type(media_type: str | None, target_format: str | None) -> str:
    fmt = (target_format or "").lower()
    mtype = (media_type or "").lower()
    if fmt == "voice" or mtype == "voice":
        return "audio/ogg"
    if fmt == "m4a":
        return "audio/mp4"
    if fmt == "mp3" or mtype == "audio":
        return "audio/mpeg"
    if mtype in ("video", "video_note"):
        return "video/mp4"
    if fmt == "pdf":
        return "application/pdf"
    return "application/octet-stream"


def serve_bytes_with_range(
    request: web.Request,
    payload: bytes,
    content_type: str,
    filename: str | None = None,
) -> web.Response:
    """Serve in-memory bytes with standard HTTP 206 Partial Content Range support."""
    total = len(payload)
    base_headers = {"Accept-Ranges": "bytes"}
    if filename:
        base_headers["Content-Disposition"] = f'inline; filename="{filename}"'

    range_hdr = (request.headers.get("Range") or "").strip()
    if not range_hdr:
        return web.Response(body=payload, content_type=content_type, headers=base_headers)

    if not range_hdr.startswith("bytes="):
        return web.Response(status=416, headers={"Content-Range": f"bytes */{total}"})

    spec = range_hdr[6:].split(",", 1)[0].strip()
    if "-" not in spec:
        return web.Response(status=416, headers={"Content-Range": f"bytes */{total}"})

    start_str, end_str = spec.split("-", 1)
    try:
        if start_str == "":
            suffix_len = int(end_str)
            if suffix_len <= 0:
                raise ValueError("empty suffix")
            start = max(0, total - suffix_len)
            end = max(0, total - 1)
        else:
            start = int(start_str)
            end = int(end_str) if end_str else total - 1
    except ValueError:
        return web.Response(status=416, headers={"Content-Range": f"bytes */{total}"})

    if start < 0 or end < start or start >= total:
        return web.Response(status=416, headers={"Content-Range": f"bytes */{total}"})

    end = min(end, total - 1)
    chunk = payload[start : end + 1]
    headers = {
        **base_headers,
        "Content-Range": f"bytes {start}-{end}/{total}",
        "Content-Length": str(len(chunk)),
    }
    return web.Response(status=206, body=chunk, content_type=content_type, headers=headers)


async def handle_stream_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        if not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "فایل آماده پخش نیست."}, status=400)
        file_id = job.telegram_file_id
        mtype = job.media_type
        fmt = job.target_format

    try:
        cached_path = await _ensure_cached_telegram_file(bot, file_id)
    except Exception as exc:
        return web.json_response({"ok": False, "error": f"خطا در دریافت فایل: {exc}"}, status=502)

    return await serve_file_with_range(request, cached_path, _infer_content_type(mtype, fmt))


async def handle_export_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id or not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "فایل قابل خروجی یافت نشد."}, status=404)
        user = await UserRepository(session).get_or_create(tg_id)
        webhook_url = str((user.presets_json or {}).get("export_webhook_url") or "").strip()

    signed_url = build_signed_export_url(job_uid)
    pushed = False
    if webhook_url:
        push_res = await push_job_to_export_webhook(
            webhook_url,
            {
                "job_uid": job_uid,
                "platform": job.platform,
                "title": job.title or job.source_url,
                "media_type": job.media_type,
                "size_bytes": job.file_size_bytes,
                "download_url": signed_url,
            },
        )
        pushed = bool(push_res.get("ok"))
    return web.json_response({"ok": True, "download_url": signed_url, "webhook_pushed": pushed})


async def handle_public_export(request: web.Request) -> web.Response:
    job_uid = request.match_info["job_uid"]
    exp = request.query.get("exp", "")
    sig = request.query.get("sig", "")
    if not verify_export_token(job_uid, exp, sig):
        return web.json_response({"ok": False, "error": "لینک خروجی نامعتبر یا منقضی است."}, status=403)
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "فایل یافت نشد."}, status=404)
        file_id = job.telegram_file_id
        mtype = job.media_type
        fmt = job.target_format

    try:
        cached_path = await _ensure_cached_telegram_file(bot, file_id)
    except Exception as exc:
        return web.json_response({"ok": False, "error": f"خطا در دریافت فایل: {exc}"}, status=502)
    ext = fmt if fmt and fmt != "original" else ("mp3" if mtype == "audio" else "mp4")
    return await serve_file_with_range(
        request,
        cached_path,
        _infer_content_type(mtype, fmt),
        filename=f"{job_uid}.{ext}",
    )


async def handle_redeem_gift(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_code = str(body.get("code") or "").strip()
    clean = raw_code.upper()
    if "START=GIFT_" in clean:
        clean = clean.split("START=GIFT_", 1)[1].strip()
    elif "START=DROP_" in clean:
        clean = clean.split("START=DROP_", 1)[1].strip()

    sf = request.app["session_factory"]
    async with sf() as session:
        if clean.startswith(("GFT-", "PKT-", "GIFT_")):
            from bot.services.user_gift_service import claim_user_gift

            user = await UserRepository(session).get_or_create(tg_id)
            res = await claim_user_gift(session, user, clean)
        elif clean.startswith(("DROP-", "DROP_")):
            from bot.services.gift_drop_service import claim_gift_drop

            user = await UserRepository(session).get_or_create(tg_id)
            res = await claim_gift_drop(session, user, clean.removeprefix("DROP_"))
            if res.get("ok"):
                res["message"] = f"🎁 +{res['downloads_added']} دانلود به سهمیه اضافه شد!"
        else:
            res = await redeem_gift_code(session, tg_id, raw_code)
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_send_user_gift(request: web.Request) -> web.Response:
    from bot.services.user_gift_service import send_user_gift

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    bot = request.app["bot"]
    sf = request.app["session_factory"]
    bot_uname = await _resolve_bot_username(bot)

    async with sf() as session:
        try:
            res = await send_user_gift(
                session,
                tg_id,
                gift_type=str(body.get("gift_type") or "wallet_credit"),
                delivery_mode=str(body.get("delivery_mode") or "direct"),
                amount_toman=int(body.get("amount_toman") or 0),
                plan_id=int(body["plan_id"]) if body.get("plan_id") else None,
                recipient_query=str(body.get("recipient") or ""),
                max_claims=int(body.get("max_claims") or 1),
                split_mode=str(body.get("split_mode") or "equal"),
                note=str(body.get("note") or ""),
            )
        except ValueError as err:
            return web.json_response({"ok": False, "error": str(err)}, status=400)
        await session.commit()

    if res.get("delivery_mode") in {"link", "packet"}:
        res["share_url"] = f"https://t.me/{bot_uname}?start=gift_{res['code']}" if bot_uname else res["code"]
    elif res.get("recipient_telegram_id") and bot is not None:
        sender_name = html.escape(str(tg_user.get("first_name") or tg_user.get("username") or tg_id))
        note_line = f"\n💌 پیام: <i>{html.escape(res['note'])}</i>" if res.get("note") else ""
        gift_desc = (
            f"🎁 اشتراک <b>{html.escape(str(res['plan_name']))}</b>"
            if res.get("gift_type") == "plan"
            else f"💰 مبلغ <b>{int(res['amount_toman']):,} تومان</b> شارژ کیف پول"
        )
        with contextlib.suppress(Exception):
            await bot.send_message(
                res["recipient_telegram_id"],
                f"🎁 <b>یک هدیه جدید دریافت کردید!</b>\nاز طرف: <b>{sender_name}</b>\n{gift_desc}{note_line}",
                parse_mode="HTML",
            )
    return web.json_response(res)


async def handle_list_sent_user_gifts(request: web.Request) -> web.Response:
    from bot.services.user_gift_service import list_sent_user_gifts

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    bot_uname = await _resolve_bot_username(request.app["bot"])
    sf = request.app["session_factory"]
    async with sf() as session:
        items = await list_sent_user_gifts(session, tg_id, bot_uname)
    return web.json_response({"ok": True, "gifts": items})


async def handle_list_team(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        members = await list_team_members(session, tg_id)
    return web.json_response({"ok": True, "members": members})


async def handle_add_team_member(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_id = str(body.get("member_telegram_id") or "").strip()
    if not raw_id.lstrip("-").isdigit():
        return web.json_response({"ok": False, "error": "شناسه تلگرام معتبر نیست."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await add_team_member(session, tg_id, int(raw_id))
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_remove_team_member(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    member_id = int(request.match_info["member_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await remove_team_member(session, tg_id, member_id)
        await session.commit()
    return web.json_response({"ok": ok})


ALLOWED_USER_PRESET_KEYS = frozenset({
    "auto_best",
    "strip_caption",
    "privacy_clean",
    "data_saver",
    "auto_renew_wallet",
    "quiet_hours",
    "platform_defaults",
    "caption_template",
    "strip_source_links",
    "auto_split",
    "watermark_text",
    "export_webhook_url",
    "cloud_sync_url",
})


def _resolve_user_asset_path(tg_id: int, raw_path: str | None) -> Path | None:
    """Resolve a user brand asset strictly inside data/uploads/<tg_id>/ to prevent path traversal."""
    if not raw_path:
        return None
    user_root = (Path("data") / "uploads" / str(tg_id)).resolve()
    try:
        candidate = Path(str(raw_path)).resolve()
        candidate.relative_to(user_root)
    except (OSError, ValueError):
        return None
    return candidate


def _validate_asset_bytes(kind: str, data_bytes: bytes) -> str | None:
    """Validate uploaded brand asset bytes by magic header / Pillow decoding."""
    if kind == "logo":
        try:
            from PIL import Image

            with Image.open(io.BytesIO(data_bytes)) as im:
                if (im.format or "").upper() not in ("PNG", "WEBP", "JPEG"):
                    return "فقط تصویر PNG/WEBP/JPEG مجاز است."
                im.verify()
        except Exception:
            return "فایل تصویر لوگو معتبر نیست."
        return None
    # intro / outro: MP4/MOV ISO BMFF container starts with 'ftyp' at offset 4
    if len(data_bytes) < 12 or data_bytes[4:8] != b"ftyp":
        return "فایل ویدیو باید فرمت معتبر MP4 باشد."
    return None


def _otp_client_key(request: web.Request) -> str:
    """Derive OTP lockout key; honor proxy IP headers only when connecting peer is loopback."""
    remote = request.remote or "unknown"
    if remote in ("127.0.0.1", "::1"):
        fwd = (request.headers.get("X-Real-IP") or request.headers.get("X-Forwarded-For") or "").split(",", 1)[0].strip()
        if fwd:
            return fwd[:64]
    return remote


_ASSET_KEY_MAP = {
    "logo": ("overlay_logo_path", ".png", 2 * 1024 * 1024),
    "intro": ("intro_clip_path", ".mp4", 15 * 1024 * 1024),
    "outro": ("outro_clip_path", ".mp4", 15 * 1024 * 1024),
}


async def _read_multipart_upload(request: web.Request, max_bytes: int = 16 * 1024 * 1024) -> tuple[str, bytes]:
    reader = await request.multipart()
    kind = ""
    data_bytes = b""
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name == "kind":
            kind = (await part.text()).strip().lower()
        elif part.name == "file":
            data_bytes = await read_part_limited(part, max_bytes=max_bytes)
    return kind, data_bytes


async def handle_upload_asset(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    try:
        kind, data_bytes = await _read_multipart_upload(request)
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=413)

    if kind not in _ASSET_KEY_MAP or not data_bytes:
        return web.json_response({"ok": False, "error": "نوع فایل یا داده نامعتبر است."}, status=400)
    preset_key, ext, max_size = _ASSET_KEY_MAP[kind]
    if len(data_bytes) > max_size:
        return web.json_response({"ok": False, "error": "حجم فایل از سقف مجاز بیشتر است."}, status=413)
    validation_err = _validate_asset_bytes(kind, data_bytes)
    if validation_err:
        return web.json_response({"ok": False, "error": validation_err}, status=400)

    dest_dir = Path("data") / "uploads" / str(tg_id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_file = dest_dir / f"{kind}{ext}"
    await asyncio.to_thread(dest_file.write_bytes, data_bytes)

    sf = request.app["session_factory"]
    async with sf() as session:
        repo = UserRepository(session)
        user = await repo.get_or_create(tg_id)
        await repo.update_presets(user, {preset_key: str(dest_file)})
        await session.commit()
    return web.json_response({"ok": True, "kind": kind, "path": str(dest_file)})


async def _ensure_ai_tools_access(request: web.Request, tg_id: int) -> web.Response | None:
    sf = request.app["session_factory"]
    async with sf() as session:
        ent = await resolve_entitlements(session, tg_id)
    if not ent.allow_ai_tools:
        return web.json_response({"ok": False, "error": "ابزارهای هوش مصنوعی در پلن فعلی شما فعال نیست."}, status=403)
    return None


async def handle_tool_ocr(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    denied = await _ensure_ai_tools_access(request, int(tg_user["id"]))
    if denied is not None:
        return denied
    try:
        _, data_bytes = await _read_multipart_upload(request, max_bytes=10 * 1024 * 1024)
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=413)
    if not data_bytes:
        return web.json_response({"ok": False, "error": "تصویر ارسال نشده است."}, status=400)
    work_dir = get_settings().temp_dir_path / f"ocr_web_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        img = work_dir / "in.jpg"
        await asyncio.to_thread(img.write_bytes, data_bytes)
        txt = await extract_text_ocr(img)
        return web.json_response({"ok": True, "text": txt})
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)




async def handle_tool_removebg(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    denied = await _ensure_ai_tools_access(request, int(tg_user["id"]))
    if denied is not None:
        return denied
    try:
        _, data_bytes = await _read_multipart_upload(request, max_bytes=10 * 1024 * 1024)
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=413)
    if not data_bytes:
        return web.json_response({"ok": False, "error": "تصویر ارسال نشده است."}, status=400)
    work_dir = get_settings().temp_dir_path / f"rmbg_web_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        src = work_dir / "in.png"
        out = work_dir / "out.png"
        await asyncio.to_thread(src.write_bytes, data_bytes)
        await remove_image_background(src, out)
        body_bytes = await asyncio.to_thread(out.read_bytes)
        return web.Response(body=body_bytes, content_type="image/png")
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)




async def handle_delete_asset(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    kind = request.match_info["kind"].strip().lower()
    if kind not in _ASSET_KEY_MAP:
        return web.json_response({"ok": False, "error": "نوع نامعتبر است."}, status=400)
    preset_key, _, _ = _ASSET_KEY_MAP[kind]
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = UserRepository(session)
        user = await repo.get_or_create(tg_id)
        old_path = (user.presets_json or {}).get(preset_key)
        safe_old = _resolve_user_asset_path(tg_id, old_path)
        if safe_old is not None:
            safe_old.unlink(missing_ok=True)
        await repo.update_presets(user, {preset_key: ""})
        await session.commit()
    return web.json_response({"ok": True})


async def handle_list_watchers(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_watchers(session, tg_id)
    return web.json_response(
        {
            "ok": True,
            "watchers": [
                {
                    "id": w.id,
                    "platform": w.platform,
                    "source_url": w.source_url,
                    "label": w.label,
                    "target_format": w.target_format,
                    "target_chat_id": w.target_chat_id,
                    "require_moderation": w.require_moderation,
                    "auto_translate": w.auto_translate,
                    "digest_mode": w.digest_mode,
                    "interval_hours": w.interval_hours,
                    "filters": w.filters_json or {},
                    "last_run_at": w.last_run_at.isoformat() if w.last_run_at else None,
                    "next_run_at": w.next_run_at.isoformat(),
                }
                for w in rows
            ],
        }
    )


async def handle_create_watcher(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    source_url = str(body.get("source_url") or "").strip()
    if not source_url:
        return web.json_response({"ok": False, "error": "لینک الزامی است."}, status=400)
    raw_target = str(body.get("target_chat_id") or "").strip()
    if raw_target:
        from bot.services.channel_publisher_service import verify_channel_post_access

        ok_access, canonical_chat, access_err = await verify_channel_post_access(
            request.app["bot"], raw_target, tg_id
        )
        if not ok_access:
            return web.json_response({"ok": False, "error": access_err}, status=403)
        raw_target = canonical_chat
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await create_watcher(
            session,
            user_telegram_id=tg_id,
            source_url=source_url,
            label=str(body.get("label") or ""),
            interval_hours=int(body.get("interval_hours") or 6),
            target_format=str(body.get("target_format") or "original"),
            min_duration_sec=body.get("min_duration_sec"),
            max_duration_sec=body.get("max_duration_sec"),
            keyword_filter=body.get("keyword_filter"),
            target_chat_id=raw_target,
            require_moderation=bool(body.get("require_moderation", False)),
            auto_translate=bool(body.get("auto_translate", False)),
            digest_mode=bool(body.get("digest_mode", False)),
            media_only=bool(body.get("media_only", False)),
            exclude_retweets=bool(body.get("exclude_retweets", True)),
            ig_watch_posts=bool(body.get("ig_watch_posts", True)),
            ig_watch_stories=bool(body.get("ig_watch_stories", True)),
            ig_notify_live=bool(body.get("ig_notify_live", True)),
            ig_notify_bio=bool(body.get("ig_notify_bio", False)),
            ig_notify_only=bool(body.get("ig_notify_only", False)),
            ig_custom_alert=str(body.get("ig_custom_alert") or ""),
        )
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
        w = res["watcher"]
    return web.json_response({"ok": True, "id": w.id})


async def handle_delete_watcher(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    watcher_id = int(request.match_info["watcher_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_watcher(session, watcher_id, tg_id)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_resend_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        if not job.telegram_file_id or not job.media_type:
            return web.json_response({"ok": False, "error": "فایل کش‌شده برای این آیتم موجود نیست."}, status=400)
        await send_cached_or_file(
            bot,
            tg_id,
            job.media_type,
            job.telegram_file_id,
            caption=f"✨ <b>{html.escape(job.title or 'Media')}</b>",
            title=job.title,
        )
    return web.json_response({"ok": True})


async def handle_buy_plan(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    plan_id = int(body.get("plan_id") or 0)
    coupon = body.get("coupon_code")
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await purchase_subscription(session, tg_id, plan_id, coupon)
        if not res.ok:
            return web.json_response({"ok": False, "error": res.message}, status=400)
        await session.commit()
    cache = request.app.get("cache")
    if cache is not None:
        await cache.delete("catalog:v1")
    return web.json_response(
        {
            "ok": True,
            "message": res.message,
            "order_id": res.order_id,
            "new_balance": res.new_balance,
            "expires_at": res.expires_at,
        }
    )


async def handle_create_topup(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    amount = int(body.get("amount") or 0)
    tracking_code = str(body.get("tracking_code") or "").strip()[:64]
    card_last4 = str(body.get("card_last4") or "").strip()[:4] or None

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        store = await get_store_settings(session)
        if not store.card_enabled or not store.card_manual_receipt_enabled:
            return web.json_response({"ok": False, "error": "درگاه کارت‌به‌کارت در حال حاضر غیرفعال است."}, status=403)
        if amount < store.topup_min_amount or (store.topup_max_amount > 0 and amount > store.topup_max_amount):
            return web.json_response({"ok": False, "error": "مبلغ خارج از بازه مجاز است."}, status=400)
        user = await UserRepository(session).get_or_create(tg_id)
        if store.card_require_phone_verification and not user.phone_number:
            return web.json_response(
                {"ok": False, "error": "ابتدا شماره تماس خود را در ربات تأیید کنید.", "needs_phone": True},
                status=403,
            )
        if store.card_require_phone_verification and store.card_phone_iran_only and user.phone_number:
            digits = "".join(ch for ch in user.phone_number if ch.isdigit())
            if not (digits.startswith("98") or digits.startswith("09")):
                return web.json_response(
                    {"ok": False, "error": "شارژ کارت‌به‌کارت فقط برای شماره‌های ایران (+98) مجاز است."},
                    status=403,
                )
        wallet_repo = WalletRepository(session)
        if await wallet_repo.count_pending_topups(tg_id) >= 3:
            return web.json_response({"ok": False, "error": "حداکثر 3 فیش در انتظار مجاز است."}, status=400)
        topup = await wallet_repo.create_topup(
            telegram_id=tg_id,
            amount=amount,
            method="card_manual",
            tracking_code=tracking_code or None,
            card_last4=card_last4,
        )
        await session.commit()

    await notify_admin_topic(
        bot,
        "ADMIN_TOPIC_TOPUPS",
        f"💳 <b>فیش جدید از مینی‌اپ #{topup.id}</b>\n"
        f"👤 کاربر: <code>{tg_id}</code>\n"
        f"💰 مبلغ: <b>{amount:,} تومان</b>\n"
        f"🧾 پیگیری: <code>{html.escape(str(tracking_code or '—'))}</code>",
    )
    return web.json_response({"ok": True, "topup_id": topup.id})


async def handle_wallet_transfer(request: web.Request) -> web.Response:
    from bot.services.user_gift_service import transfer_wallet_balance

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    bot = request.app["bot"]
    sf = request.app["session_factory"]

    async with sf() as session:
        try:
            res = await transfer_wallet_balance(
                session,
                tg_id,
                str(body.get("recipient") or ""),
                int(body.get("amount") or 0),
                str(body.get("note") or ""),
            )
        except ValueError as err:
            return web.json_response({"ok": False, "error": str(err)}, status=400)
        await session.commit()

    if bot is not None and res.get("recipient_telegram_id"):
        sender_name = html.escape(str(tg_user.get("first_name") or tg_user.get("username") or tg_id))
        note_line = f"\n📝 یادداشت: <i>{html.escape(res['note'])}</i>" if res.get("note") else ""
        with contextlib.suppress(Exception):
            await bot.send_message(
                res["recipient_telegram_id"],
                f"💸 <b>انتقال آنی کیف پول دریافت شد!</b>\n"
                f"👤 از طرف: <b>{sender_name}</b>\n"
                f"💰 مبلغ: <b>{int(res['amount']):,} تومان</b>{note_line}",
                parse_mode="HTML",
            )
    return web.json_response(res)


async def handle_stars_invoice(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
    if not store.stars_enabled or store.stars_rate_toman <= 0:
        return web.json_response({"ok": False, "error": "Telegram Stars غیرفعال است."}, status=403)
    body = await request.json()
    stars = max(1, min(100_000, int(body.get("stars") or 50)))
    bot = request.app["bot"]
    url = await create_stars_invoice_link(
        bot,
        tg_id,
        stars,
        stars_rate_toman=store.stars_rate_toman,
        app_name=store.app_name,
    )
    return web.json_response({"ok": True, "invoice_url": url, "toman_credit": stars * store.stars_rate_toman})


async def handle_crypto_invoice(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    coin = str(body.get("coin") or "TON").upper()
    try:
        amount_toman = int(body.get("amount_toman") or 0)
    except (TypeError, ValueError):
        return web.json_response({"ok": False, "error": "مبلغ نامعتبر است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
        min_amt = max(1_000, store.topup_min_amount or 10_000)
        max_amt = store.topup_max_amount or 0
        if amount_toman < min_amt:
            return web.json_response({"ok": False, "error": f"حداقل مبلغ شارژ {min_amt:,} تومان است."}, status=400)
        if max_amt > 0 and amount_toman > max_amt:
            return web.json_response({"ok": False, "error": f"حداکثر مبلغ شارژ {max_amt:,} تومان است."}, status=400)
        try:
            inv = await create_crypto_invoice(session, tg_id, coin, amount_toman)
        except ValueError as err:
            return web.json_response({"ok": False, "error": str(err)}, status=400)
        await session.commit()
    return web.json_response(
        {
            "ok": True,
            "code": inv.code,
            "coin": inv.coin,
            "amount_toman": inv.amount_toman,
            "expected_coin_amount": inv.expected_coin_amount,
            "wallet_address": inv.wallet_address,
            "memo": inv.memo,
            "expires_at": inv.expires_at.isoformat(),
        }
    )


async def handle_verify_age(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_date = str(body.get("birth_date") or "")
    ok, formatted, msg = verify_jalali_age_18_plus(raw_date, get_settings().TIMEZONE)
    if not ok:
        return web.json_response({"ok": False, "error": msg}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        user.birth_date_jalali = formatted
        user.is_age_verified = True
        await session.commit()
    return web.json_response({"ok": True, "message": msg, "birth_date": formatted})


async def handle_set_birthday(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_date = str(body.get("birth_date") or "")
    ok, formatted, msg = parse_and_validate_jalali_birthdate(raw_date)
    if not ok or formatted is None:
        return web.json_response({"ok": False, "error": msg}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        if user.birth_date_jalali:
            return web.json_response(
                {"ok": False, "error": "تاریخ تولد قبلاً ثبت شده و فقط توسط پشتیبانی قابل تغییر است."},
                status=400,
            )
        user.birth_date_jalali = formatted
        await session.commit()
        summary = await get_user_birthday_summary(session, user)
    return web.json_response({"ok": True, "message": msg, "birth_date": formatted, "birthday": summary})


async def handle_claim_birthday_gift(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    bot = request.app.get("bot")
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        outcome = await claim_birthday_gift(session, user, bot=bot)
        if not outcome.get("ok"):
            return web.json_response({"ok": False, **outcome}, status=400)
        await session.commit()
    return web.json_response(outcome)


async def handle_preview_coupon(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    code = str(body.get("coupon_code") or "").strip().upper()
    plan_id = int(body.get("plan_id") or 0)
    if not code:
        return web.json_response({"ok": False, "error": "کد تخفیف را وارد کنید."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        sub_repo = SubscriptionRepository(session)
        coupon = await sub_repo.get_coupon(code)
        if coupon is None:
            return web.json_response({"ok": False, "error": "کد تخفیف معتبر نیست."}, status=400)
        plan = await sub_repo.get_plan(plan_id) if plan_id > 0 else None
        if plan is None:
            return web.json_response({"ok": False, "error": "پلن انتخاب‌شده یافت نشد."}, status=400)
        discount_amount, err = compute_coupon_discount(plan.price_toman, coupon, telegram_id=tg_id)
        if err:
            return web.json_response({"ok": False, "error": err}, status=400)
    return web.json_response(
        {
            "ok": True,
            "code": coupon.code,
            "discount_percent": coupon.discount_percent,
            "discount_amount": coupon.discount_amount,
            "computed_discount": discount_amount,
        }
    )


async def handle_report_outage(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    platform_id = request.match_info["platform_id"]
    body = await request.json()
    note = str(body.get("note") or "")
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        await report_user_outage(session, platform_id, tg_id, note=note, bot=bot)
        await session.commit()
    return web.json_response({"ok": True, "message": "گزارش خرابی به مدیریت ارسال شد."})


async def handle_update_settings(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = UserRepository(session)
        user = await repo.get_or_create(tg_id)
        if isinstance(body.get("presets"), dict):
            safe_presets = {k: v for k, v in body["presets"].items() if k in ALLOWED_USER_PRESET_KEYS}
            if safe_presets:
                await repo.update_presets(user, safe_presets)
        if isinstance(body.get("ui_preferences"), dict):
            await repo.update_ui_preferences(user, body["ui_preferences"])
        if body.get("language") in ("fa", "en"):
            await repo.set_language(user, body["language"])
        if "email" in body:
            raw_email = str(body.get("email") or "").strip().lower()
            if not raw_email:
                await repo.set_email(user, None)
            else:
                if len(raw_email) > 254 or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", raw_email):
                    return web.json_response({"ok": False, "error": "فرمت ایمیل معتبر نیست."}, status=400)
                existing = await repo.get_by_email(raw_email)
                if existing and existing.telegram_id != user.telegram_id:
                    return web.json_response({"ok": False, "error": "این ایمیل قبلاً ثبت شده است."}, status=400)
                await repo.set_email(user, raw_email)
        await session.commit()
    return web.json_response({"ok": True})


async def handle_save_ig_cookie(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_cookies = str(body.get("cookies") or "").strip()
    ig_username = str(body.get("ig_username") or "").strip() or None
    if not raw_cookies:
        return web.json_response({"ok": False, "error": "کوکی ارسال نشده است."}, status=400)

    sf = request.app["session_factory"]
    async with sf() as session:
        ent = await resolve_entitlements(session, tg_id)
        if not ent.allow_private_ig:
            return web.json_response({"ok": False, "error": "ویژه کاربران پلن Pro است."}, status=403)
        await InstagramSessionManager(session).save_user_personal_session(tg_id, raw_cookies, ig_username)
        await session.commit()
    return web.json_response({"ok": True})


async def handle_buy_addon(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    pack_id = int(body.get("pack_id") or 0)
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await buy_addon_pack(session, tg_id, pack_id)
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_create_reseller_key(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    name = str(body.get("name") or "API Key")
    sf = request.app["session_factory"]
    async with sf() as session:
        row, raw_key = await create_reseller_key(session, tg_id, name)
        await session.commit()
    return web.json_response({"ok": True, "id": row.id, "api_key": raw_key, "key_prefix": row.key_prefix})


async def handle_delete_reseller_key(request: web.Request) -> web.Response:
    from sqlalchemy import select

    from bot.db.models import ResellerApiKey

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    key_id = int(request.match_info["key_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        row = (
            await session.execute(
                select(ResellerApiKey).where(
                    ResellerApiKey.id == key_id,
                    ResellerApiKey.user_telegram_id == tg_id,
                )
            )
        ).scalar_one_or_none()
        if row is not None:
            await session.delete(row)
            await session.commit()
    return web.json_response({"ok": True})


async def handle_create_paylink(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    plan_id = int(body.get("plan_id") or 0)
    coupon_code = str(body.get("coupon_code") or "").strip() or None
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        res = await create_shared_payment_link(session, tg_id, plan_id, coupon_code=coupon_code)
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    bot_uname = await _resolve_bot_username(bot)
    share_url = f"https://t.me/{bot_uname}?start=pay_{res['code']}" if bot_uname else ""
    return web.json_response({"ok": True, **res, "share_url": share_url})


async def handle_wheel_status(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        status = await get_wheel_status(session, tg_id)
    return web.json_response({"ok": True, **status})


async def handle_wheel_spin(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await spin_lucky_wheel(session, tg_id)
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_list_tickets(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        tickets = await list_tickets(session, user_telegram_id=tg_id, limit=20)
    return web.json_response(
        {
            "ok": True,
            "tickets": [
                {
                    "id": tk.id,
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


async def handle_create_ticket(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    subject = str(body.get("subject") or "").strip()
    message = str(body.get("message") or "").strip()
    if not (subject and message):
        return web.json_response({"ok": False, "error": "عنوان و متن پیام الزامی است."}, status=400)

    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        store = await get_store_settings(session)
        tk = await create_support_ticket(session, tg_id, subject, message)
        await session.commit()

    if store.support_direct_enabled:
        await notify_admin_topic(
            bot,
            "ADMIN_TOPIC_SUPPORT",
            f"🎫 <b>تیکت پشتیبانی جدید #{tk.id}</b>\n"
            f"👤 کاربر: <code>{tg_id}</code>\n"
            f"📌 موضوع: <b>{html.escape(subject)}</b>\n"
            f"💬 پیام: {html.escape(message[:500])}",
        )
    return web.json_response({"ok": True, "ticket_id": tk.id})


async def handle_progress_sse(request: web.Request) -> web.StreamResponse:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    resp = web.StreamResponse(
        status=200,
        reason="OK",
        headers={
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )
    await resp.prepare(request)
    cache = request.app.get("cache")
    redis_client = getattr(cache, "redis", None)

    if redis_client is None:
        # Heartbeat only when Redis isn't connected; UI polls /api/user/jobs smoothly
        try:
            await resp.write(b": connected\n\n")
            for _ in range(12):
                await asyncio.sleep(5)
                await resp.write(b": keepalive\n\n")
        except Exception:
            pass
        return resp

    pubsub = redis_client.pubsub()
    await pubsub.subscribe(f"progress:{tg_id}")
    try:
        await resp.write(b": connected\n\n")
        async for msg in pubsub.listen():
            if msg.get("type") == "message":
                data = msg["data"]
                payload = f"data: {data}\n\n".encode()
                await resp.write(payload)
    except Exception:
        pass
    finally:
        with contextlib.suppress(Exception):
            await pubsub.unsubscribe(f"progress:{tg_id}")
        with contextlib.suppress(Exception):
            await pubsub.close()
    return resp


async def handle_list_collections(request: web.Request) -> web.Response:
    from bot.services.collection_service import list_collections

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_collections(session, int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "collections": [
                {
                    "id": c.id,
                    "name": c.name,
                    "job_uids": list(c.job_uids_json or []),
                    "is_public": bool(c.is_public),
                    "share_slug": c.share_slug,
                    "upvotes": int(c.upvotes or 0),
                }
                for c in rows
            ],
        }
    )


async def handle_create_collection(request: web.Request) -> web.Response:
    from bot.services.collection_service import create_collection

    tg_user = require_user(request)
    body = await request.json()
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            col = await create_collection(session, int(tg_user["id"]), str(body.get("name") or ""))
            await session.commit()
        return web.json_response({"ok": True, "collection": {"id": col.id, "name": col.name, "job_uids": []}})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_toggle_collection_item(request: web.Request) -> web.Response:
    from bot.services.collection_service import toggle_collection_item

    tg_user = require_user(request)
    col_id = int(request.match_info["col_id"])
    body = await request.json()
    job_uid = str(body.get("job_uid") or "").strip()
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            res = await toggle_collection_item(session, int(tg_user["id"]), col_id, job_uid)
            await session.commit()
        return web.json_response({"ok": True, **res})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_delete_collection(request: web.Request) -> web.Response:
    from bot.services.collection_service import delete_collection

    tg_user = require_user(request)
    col_id = int(request.match_info["col_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_collection(session, int(tg_user["id"]), col_id)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_list_gift_drops(request: web.Request) -> web.Response:
    from bot.services.gift_drop_service import list_user_gift_drops

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    bot_uname = await _resolve_bot_username(request.app.get("bot"))
    async with sf() as session:
        rows = await list_user_gift_drops(session, int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "drops": [
                {
                    "id": d.id,
                    "code": d.code,
                    "downloads_per_claim": d.downloads_per_claim,
                    "max_claims": d.max_claims,
                    "claimed_count": d.claimed_count,
                    "is_active": d.is_active,
                    "share_url": f"https://t.me/{bot_uname}?start=drop_{d.code}" if bot_uname else d.code,
                }
                for d in rows
            ],
        }
    )


async def handle_create_gift_drop(request: web.Request) -> web.Response:
    from bot.services.gift_drop_service import create_gift_drop

    tg_user = require_user(request)
    body = await request.json()
    sf = request.app["session_factory"]
    bot_uname = await _resolve_bot_username(request.app.get("bot"))
    try:
        async with sf() as session:
            drop = await create_gift_drop(
                session,
                int(tg_user["id"]),
                downloads_per_claim=int(body.get("downloads_per_claim") or 5),
                max_claims=int(body.get("max_claims") or 1),
            )
            await session.commit()
        return web.json_response(
            {
                "ok": True,
                "drop": {
                    "id": drop.id,
                    "code": drop.code,
                    "downloads_per_claim": drop.downloads_per_claim,
                    "max_claims": drop.max_claims,
                    "claimed_count": drop.claimed_count,
                    "is_active": drop.is_active,
                    "share_url": f"https://t.me/{bot_uname}?start=drop_{drop.code}" if bot_uname else drop.code,
                },
            }
        )
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_claim_gift_drop(request: web.Request) -> web.Response:
    from bot.services.gift_drop_service import claim_gift_drop

    tg_user = require_user(request)
    body = await request.json()
    code = str(body.get("code") or "").strip().removeprefix("drop_")
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(int(tg_user["id"]))
        res = await claim_gift_drop(session, user, code)
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_user_report(request: web.Request) -> web.Response:
    from bot.services.reports_service import compute_user_report

    tg_user = require_user(request)
    days = max(1, min(90, int(request.query.get("days") or 14)))
    sf = request.app["session_factory"]
    async with sf() as session:
        report = await compute_user_report(session, int(tg_user["id"]), days=days)
    return web.json_response({"ok": True, **report})


async def handle_user_reports_hub(request: web.Request) -> web.Response:
    from bot.services.reports_service import compute_user_reports_hub

    tg_user = require_user(request)
    raw_offset = (request.query.get("month_offset") or "0").strip()
    try:
        month_offset = int(raw_offset)
    except ValueError:
        month_offset = 0
    sf = request.app["session_factory"]
    async with sf() as session:
        hub = await compute_user_reports_hub(session, int(tg_user["id"]), month_offset=month_offset)
    return web.json_response({"ok": True, **hub})


async def handle_user_report_csv(request: web.Request) -> web.Response:
    from bot.services.reports_service import build_user_jobs_csv

    tg_user = require_user(request)
    raw_days = (request.query.get("days") or "").strip()
    raw_offset = (request.query.get("month_offset") or "").strip()
    month_offset: int | None = None
    if raw_offset:
        try:
            month_offset = int(raw_offset)
        except ValueError:
            month_offset = None
    days = max(1, min(365, int(raw_days))) if raw_days.isdigit() else None
    sf = request.app["session_factory"]
    async with sf() as session:
        csv_bytes = await build_user_jobs_csv(
            session,
            int(tg_user["id"]),
            days=days,
            month_offset=month_offset,
        )
    suffix = f"_m{month_offset}" if month_offset is not None else (f"_{days}d" if days else "")
    return web.Response(
        body=csv_bytes,
        content_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="mediapulse_history{suffix}.csv"'},
    )


async def handle_referral_qr(request: web.Request) -> web.Response:
    from bot.services.qr_encoder import render_qr_png

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    bot_uname = await _resolve_bot_username(request.app.get("bot"))
    target_url = f"https://t.me/{bot_uname}?start=ref_{tg_id}" if bot_uname else f"ref_{tg_id}"

    png_bytes = await asyncio.to_thread(render_qr_png, target_url)
    return web.Response(
        body=png_bytes,
        content_type="image/png",
        headers={"Cache-Control": "private, max-age=300"},
    )


async def handle_user_wrapped_card(request: web.Request) -> web.Response:
    from bot.services.achievements_service import render_wrapped_stats_card
    from bot.services.reports_service import compute_user_report

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    settings = get_settings()
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        report = await compute_user_report(session, tg_id, days=30)

    work_dir = settings.temp_dir_path / f"wrap_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        out_png = work_dir / "wrapped.png"
        label = user.username or user.full_name or str(tg_id)
        await asyncio.to_thread(render_wrapped_stats_card, label, settings.APP_NAME, report, out_png)
        data = out_png.read_bytes()
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)

    return web.Response(
        body=data,
        content_type="image/png",
        headers={"Content-Disposition": 'inline; filename="mediapulse_wrapped.png"'},
    )


async def handle_cloud_sync_job(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info["job_uid"]
    body = await request.json()
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id or not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "آیتم قابل همگام‌سازی یافت نشد."}, status=404)
        user = await UserRepository(session).get_or_create(tg_id)
        target_url = str(body.get("cloud_sync_url") or (user.presets_json or {}).get("cloud_sync_url") or "").strip()
        file_id = job.telegram_file_id
        mtype = job.media_type
        fmt = job.target_format

    cached_path = await _ensure_cached_telegram_file(bot, file_id)
    payload = await asyncio.to_thread(cached_path.read_bytes)
    res = await sync_file_to_cloud_url(payload, target_url, content_type=_infer_content_type(mtype, fmt))
    if not res.get("ok"):
        return web.json_response({"ok": False, "error": res.get("error") or "خطای آپلود"}, status=400)
    return web.json_response({"ok": True, **res})


async def handle_studio_cover(request: web.Request) -> web.Response:
    from bot.services.app_settings_service import get_store_settings
    from bot.services.creative_studio import render_cover_card

    tg_user = require_user(request)
    denied = await _ensure_ai_tools_access(request, int(tg_user["id"]))
    if denied is not None:
        return denied
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
    reader = await request.multipart()
    img_bytes = b""
    title = store.app_name or "MediaPulse"
    subtitle = ""
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name == "file":
            try:
                img_bytes = await read_part_limited(part, max_bytes=10 * 1024 * 1024)
            except ValueError as exc:
                return web.json_response({"ok": False, "error": str(exc)}, status=413)
        elif part.name == "title":
            title = (await part.text()).strip() or title
        elif part.name == "subtitle":
            subtitle = (await part.text()).strip()
    if not img_bytes:
        return web.json_response({"ok": False, "error": "تصویر معتبر (حداکثر 10MB) ارسال کنید."}, status=400)

    work_dir = get_settings().temp_dir_path / f"cover_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        src = work_dir / "src.jpg"
        out = work_dir / "cover_card.jpg"
        await asyncio.to_thread(src.write_bytes, img_bytes)
        await asyncio.to_thread(render_cover_card, src, title, subtitle, out)
        out_bytes = await asyncio.to_thread(out.read_bytes)
        return web.Response(body=out_bytes, content_type="image/jpeg")
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)



async def handle_studio_article_podcast(request: web.Request) -> web.Response:
    from bot.services.creative_studio import article_to_podcast

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    denied = await _ensure_ai_tools_access(request, tg_id)
    if denied is not None:
        return denied
    body = await request.json()
    raw_input = str(body.get("input") or "").strip()
    work_dir = get_settings().temp_dir_path / f"pod_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        mp3_path, script = await article_to_podcast(raw_input, work_dir)
        bot = request.app.get("bot")
        if bot is not None:
            from aiogram.types import FSInputFile

            await bot.send_audio(
                tg_id,
                FSInputFile(str(mp3_path)),
                title="AI Article Podcast",
                caption=f"🎙 <b>پادکست صوتی آماده شد</b>\n\n{script[:300]}...",
                parse_mode="HTML",
            )
        return web.json_response({"ok": True, "preview_script": script[:400]})
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)




async def handle_studio_reel(request: web.Request) -> web.Response:
    from bot.services.creative_studio import create_photo_slideshow_reel

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    denied = await _ensure_ai_tools_access(request, tg_id)
    if denied is not None:
        return denied
    reader = await request.multipart()
    work_dir = get_settings().temp_dir_path / f"reel_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    img_paths: list[Path] = []
    audio_path: Path | None = None
    idx = 0
    try:
        while True:
            part = await reader.next()
            if part is None:
                break
            if part.name == "images":
                try:
                    data = await read_part_limited(part, max_bytes=10 * 1024 * 1024)
                except ValueError as exc:
                    return web.json_response({"ok": False, "error": str(exc)}, status=413)
                if data and idx < 15:
                    p = work_dir / f"img_{idx}.jpg"
                    await asyncio.to_thread(p.write_bytes, data)
                    img_paths.append(p)
                    idx += 1
            elif part.name == "audio":
                try:
                    adata = await read_part_limited(part, max_bytes=20 * 1024 * 1024)
                except ValueError as exc:
                    return web.json_response({"ok": False, "error": str(exc)}, status=413)
                if adata:
                    audio_path = work_dir / "bgm.mp3"
                    await asyncio.to_thread(audio_path.write_bytes, adata)
        if not img_paths:
            return web.json_response({"ok": False, "error": "حداقل یک تصویر ارسال کنید."}, status=400)
        out_mp4 = await create_photo_slideshow_reel(img_paths, work_dir, audio_path=audio_path)
        bot = request.app.get("bot")
        if bot is not None:
            from aiogram.types import FSInputFile

            await bot.send_video(
                tg_id,
                FSInputFile(str(out_mp4)),
                caption="🎬 <b>ریلز اسلایدشو آماده شد!</b>",
                supports_streaming=True,
                parse_mode="HTML",
            )
        mp4_bytes = await asyncio.to_thread(out_mp4.read_bytes)
        return web.Response(body=mp4_bytes, content_type="video/mp4")
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)




async def handle_publish_collection(request: web.Request) -> web.Response:
    from bot.services.collection_service import publish_collection

    tg_user = require_user(request)
    col_id = int(request.match_info["col_id"])
    body = await request.json()
    is_public = bool(body.get("is_public", True))
    sf = request.app["session_factory"]
    async with sf() as session:
        col = await publish_collection(session, int(tg_user["id"]), col_id, is_public)
        if col is None:
            return web.json_response({"ok": False, "error": "پلی‌لیست یافت نشد."}, status=404)
        await session.commit()
    return web.json_response({"ok": True, "is_public": col.is_public, "share_slug": col.share_slug})


async def handle_list_community_collections(request: web.Request) -> web.Response:
    from bot.services.collection_service import list_community_collections

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_community_collections(session, limit=12)
    return web.json_response(
        {
            "ok": True,
            "mixes": [
                {
                    "id": c.id,
                    "name": c.name,
                    "items_count": len(c.job_uids_json or []),
                    "share_slug": c.share_slug,
                    "upvotes": int(c.upvotes or 0),
                    "voted": tg_id in [int(v) for v in (c.voters_json or [])],
                }
                for c in rows
            ],
        }
    )


async def handle_upvote_collection(request: web.Request) -> web.Response:
    from bot.services.collection_service import upvote_collection

    tg_user = require_user(request)
    col_id = int(request.match_info["col_id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await upvote_collection(session, int(tg_user["id"]), col_id)
        if res is None:
            return web.json_response({"ok": False, "error": "پلی‌لیست عمومی یافت نشد."}, status=404)
        await session.commit()
    return web.json_response({"ok": True, **res})


async def handle_public_mix(request: web.Request) -> web.Response:
    from bot.services.collection_service import get_collection_by_slug

    slug = request.match_info["slug"]
    sf = request.app["session_factory"]
    async with sf() as session:
        col = await get_collection_by_slug(session, slug)
        if col is None:
            return web.json_response({"ok": False, "error": "میکس یافت نشد."}, status=404)
    return web.json_response(
        {
            "ok": True,
            "mix": {
                "id": col.id,
                "name": col.name,
                "upvotes": int(col.upvotes or 0),
                "job_uids": list(col.job_uids_json or []),
            },
        }
    )


async def handle_list_bridges(request: web.Request) -> web.Response:
    from bot.services.channel_bridge_service import list_bridges

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_bridges(session, int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "bridges": [
                {
                    "id": b.id,
                    "source_chat_id": b.source_chat_id,
                    "target_chat_id": b.target_chat_id,
                    "caption_template": b.caption_template,
                    "strip_links": b.strip_links,
                    "delay_minutes": b.delay_minutes,
                    "forwarded_count": b.forwarded_count,
                    "is_active": b.is_active,
                }
                for b in rows
            ],
        }
    )


async def handle_create_bridge(request: web.Request) -> web.Response:
    from bot.services.channel_bridge_service import create_bridge
    from bot.services.channel_publisher_service import verify_channel_post_access

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    bot = request.app["bot"]
    src_raw = str(body.get("source_chat_id") or "").strip()
    dst_raw = str(body.get("target_chat_id") or "").strip()
    ok_src, src_canon, err_src = await verify_channel_post_access(bot, src_raw, tg_id)
    if not ok_src:
        return web.json_response({"ok": False, "error": err_src}, status=403)
    ok_dst, dst_canon, err_dst = await verify_channel_post_access(bot, dst_raw, tg_id)
    if not ok_dst:
        return web.json_response({"ok": False, "error": err_dst}, status=403)
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            b = await create_bridge(
                session,
                tg_id,
                source_chat_id=src_canon,
                target_chat_id=dst_canon,
                caption_template=str(body.get("caption_template") or ""),
                strip_links=bool(body.get("strip_links", True)),
                delay_minutes=int(body.get("delay_minutes") or 0),
            )
            await session.commit()
        return web.json_response({"ok": True, "id": b.id})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_toggle_bridge(request: web.Request) -> web.Response:
    from bot.services.channel_bridge_service import toggle_bridge

    tg_user = require_user(request)
    bid = int(request.match_info["bid"])
    sf = request.app["session_factory"]
    async with sf() as session:
        st = await toggle_bridge(session, int(tg_user["id"]), bid)
        if st is None:
            return web.json_response({"ok": False, "error": "یافت نشد."}, status=404)
        await session.commit()
    return web.json_response({"ok": True, "is_active": st})


async def handle_delete_bridge(request: web.Request) -> web.Response:
    from bot.services.channel_bridge_service import delete_bridge

    tg_user = require_user(request)
    bid = int(request.match_info["bid"])
    sf = request.app["session_factory"]
    async with sf() as session:
        ok = await delete_bridge(session, int(tg_user["id"]), bid)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_list_groups(request: web.Request) -> web.Response:
    from bot.services.group_config_service import list_owner_groups

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_owner_groups(session, int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "groups": [
                {
                    "chat_id": g.chat_id,
                    "allowed_platforms": list(g.allowed_platforms_json or []),
                    "max_file_mb": g.max_file_mb,
                    "vip_only": g.vip_only,
                    "admin_tag": g.admin_tag,
                    "is_enabled": g.is_enabled,
                }
                for g in rows
            ],
        }
    )


async def handle_upsert_group(request: web.Request) -> web.Response:
    from bot.services.channel_publisher_service import verify_channel_post_access
    from bot.services.group_config_service import upsert_group_config

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    body = await request.json()
    raw_chat = str(body.get("chat_id") or "").strip()
    if not raw_chat.lstrip("-").isdigit():
        return web.json_response({"ok": False, "error": "شناسه عددی گروه نامعتبر است."}, status=400)
    ok_access, _, access_err = await verify_channel_post_access(request.app["bot"], raw_chat, tg_id)
    if not ok_access:
        return web.json_response({"ok": False, "error": access_err}, status=403)
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            g = await upsert_group_config(
                session,
                chat_id=int(raw_chat),
                owner_telegram_id=tg_id,
                allowed_platforms=body.get("allowed_platforms") or [],
                max_file_mb=int(body.get("max_file_mb") or 100),
                vip_only=bool(body.get("vip_only", False)),
                admin_tag=str(body.get("admin_tag") or ""),
                is_enabled=bool(body.get("is_enabled", True)),
            )
            await session.commit()
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=403)
    return web.json_response({"ok": True, "chat_id": g.chat_id})


async def handle_list_bundles(request: web.Request) -> web.Response:
    from bot.services.social_feed_service import CHANNEL_BUNDLES

    require_user(request)
    return web.json_response({"ok": True, "bundles": list(CHANNEL_BUNDLES)})


async def handle_install_bundle(request: web.Request) -> web.Response:
    from bot.services.watcher_service import install_channel_bundle

    tg_user = require_user(request)
    bundle_id = request.match_info["bundle_id"]
    body = await request.json()
    raw_target = str(body.get("target_chat_id") or "").strip()
    if raw_target:
        from bot.services.channel_publisher_service import verify_channel_post_access

        ok_access, canonical_chat, access_err = await verify_channel_post_access(
            request.app["bot"], raw_target, int(tg_user["id"])
        )
        if not ok_access:
            return web.json_response({"ok": False, "error": access_err}, status=403)
        raw_target = canonical_chat
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            rows = await install_channel_bundle(
                session,
                int(tg_user["id"]),
                bundle_id,
                target_chat_id=raw_target,
                auto_translate=bool(body.get("auto_translate", False)),
                require_moderation=bool(body.get("require_moderation", False)),
                digest_mode=bool(body.get("digest_mode", False)),
            )
            await session.commit()
        return web.json_response({"ok": True, "installed_count": len(rows)})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_list_moderation(request: web.Request) -> web.Response:
    from bot.services.watcher_service import list_pending_moderation

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_pending_moderation(session, int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "items": [
                {
                    "id": it.id,
                    "target_chat_id": it.target_chat_id,
                    "platform": it.platform,
                    "title": it.title,
                    "source_url": it.source_url,
                    "created_at": it.created_at.isoformat(),
                }
                for it in rows
            ],
        }
    )


async def handle_decide_moderation(request: web.Request) -> web.Response:
    from bot.services.watcher_service import decide_moderation_item

    tg_user = require_user(request)
    mod_id = int(request.match_info["mod_id"])
    body = await request.json()
    approve = bool(body.get("approve", True))
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        ok = await decide_moderation_item(session, int(tg_user["id"]), mod_id, approve=approve, bot=bot)
        await session.commit()
    return web.json_response({"ok": ok})


async def handle_flush_digest(request: web.Request) -> web.Response:
    from bot.services.watcher_service import flush_watcher_digests_once

    tg_user = require_user(request)
    raw_wid = request.match_info.get("watcher_id")
    watcher_id = int(raw_wid) if raw_wid and raw_wid.isdigit() else None
    sf = request.app["session_factory"]
    bot = request.app["bot"]
    async with sf() as session:
        sent = await flush_watcher_digests_once(
            session,
            bot,
            watcher_id=watcher_id,
            owner_telegram_id=int(tg_user["id"]),
        )
        await session.commit()
    return web.json_response({"ok": True, "sent": sent})


async def handle_list_user_invites(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import list_invite_codes

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = await list_invite_codes(session, creator_telegram_id=int(tg_user["id"]))
    return web.json_response(
        {
            "ok": True,
            "codes": [
                {"code": c.code, "max_uses": c.max_uses, "used_count": c.used_count, "is_active": c.is_active}
                for c in rows
            ],
        }
    )


async def handle_create_user_invite(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import create_invite_code

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    try:
        async with sf() as session:
            row = await create_invite_code(session, creator_telegram_id=int(tg_user["id"]), is_admin=False)
            await session.commit()
        return web.json_response({"ok": True, "code": row.code})
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_redeem_user_invite(request: web.Request) -> web.Response:
    from bot.services.access_policy_service import redeem_access_invite_code

    tg_user = require_user(request)
    body = await request.json()
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await redeem_access_invite_code(session, int(tg_user["id"]), str(body.get("code") or ""))
        if not res.get("ok"):
            return web.json_response({"ok": False, "error": res.get("error")}, status=400)
        await session.commit()
    return web.json_response(res)


async def handle_update_watcher_config(request: web.Request) -> web.Response:
    from bot.services.watcher_service import update_watcher_config

    tg_user = require_user(request)
    watcher_id = int(request.match_info["watcher_id"])
    body = await request.json()
    target_chat_arg = body.get("target_chat_id")
    if isinstance(target_chat_arg, str) and target_chat_arg.strip():
        from bot.services.channel_publisher_service import verify_channel_post_access

        ok_access, canonical_chat, access_err = await verify_channel_post_access(
            request.app["bot"], target_chat_arg.strip(), int(tg_user["id"])
        )
        if not ok_access:
            return web.json_response({"ok": False, "error": access_err}, status=403)
        target_chat_arg = canonical_chat
    sf = request.app["session_factory"]
    async with sf() as session:
        w = await update_watcher_config(
            session,
            watcher_id,
            int(tg_user["id"]),
            interval_hours=body.get("interval_hours"),
            target_chat_id=target_chat_arg,
            require_moderation=body.get("require_moderation"),
            auto_translate=body.get("auto_translate"),
            digest_mode=body.get("digest_mode"),
            ig_watch_posts=body.get("ig_watch_posts"),
            ig_watch_stories=body.get("ig_watch_stories"),
            ig_notify_live=body.get("ig_notify_live"),
            ig_notify_bio=body.get("ig_notify_bio"),
            ig_notify_only=body.get("ig_notify_only"),
            ig_custom_alert=body.get("ig_custom_alert"),
            keyword_filter=body.get("keyword_filter"),
            exclude_keywords=body.get("exclude_keywords"),
        )
        if w is None:
            return web.json_response({"ok": False, "error": "واچر یافت نشد."}, status=404)
        await session.commit()
    return web.json_response({"ok": True, "id": w.id, "filters": w.filters_json or {}})


async def handle_stock_search(request: web.Request) -> web.Response:
    from bot.services.stock_search_service import search_free_stock

    require_user(request)
    q = str(request.query.get("q") or "").strip()[:120]
    source = str(request.query.get("source") or "all").strip().lower()
    kind = str(request.query.get("kind") or "all").strip().lower()
    try:
        limit = max(1, min(20, int(request.query.get("limit") or 8)))
    except ValueError:
        return web.json_response({"ok": False, "error": "مقدار limit نامعتبر است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await search_free_stock(session, q, source=source, kind=kind, limit=limit)
    status = 200 if res.get("ok") else 400
    return web.json_response(res, status=status)


async def handle_studio_article_pdf(request: web.Request) -> web.Response:
    from bot.services.media_tools_service import render_article_to_pdf

    require_user(request)
    try:
        body = await request.json()
    except Exception:
        return web.json_response({"ok": False, "error": "بدنه JSON نامعتبر است."}, status=400)
    if not isinstance(body, dict):
        return web.json_response({"ok": False, "error": "بدنه JSON نامعتبر است."}, status=400)
    raw_input = str(body.get("input") or "").strip()
    title = str(body.get("title") or "").strip()
    work_dir = get_settings().temp_dir_path / f"artpdf_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        pdf_path, final_title = await render_article_to_pdf(raw_input, work_dir, title=title)
        if pdf_path.stat().st_size > 25 * 1024 * 1024:
            return web.json_response({"ok": False, "error": "حجم PDF بیش از حد مجاز است."}, status=413)
        pdf_bytes = await asyncio.to_thread(pdf_path.read_bytes)
        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", final_title)[:48] or "article"
        return web.Response(
            body=pdf_bytes,
            content_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
        )
    except ValueError as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


async def handle_tool_mediainfo(request: web.Request) -> web.Response:
    from bot.services.media_tools_service import probe_media_info

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    try:
        body = await request.json()
    except Exception:
        return web.json_response({"ok": False, "error": "بدنه JSON نامعتبر است."}, status=400)
    job_uid = str((body or {}).get("job_uid") or "").strip()
    if not job_uid:
        return web.json_response({"ok": False, "error": "شناسه فایل الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id or not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "فایل یافت نشد."}, status=404)
        file_id = job.telegram_file_id
    try:
        cached = await _ensure_cached_telegram_file(request.app["bot"], file_id)
        info = await probe_media_info(cached)
        return web.json_response({"ok": True, "mediainfo": info})
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_tool_teaser(request: web.Request) -> web.Response:
    from bot.services.media_tools_service import create_preview_teaser

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    denied = await _ensure_ai_tools_access(request, tg_id)
    if denied is not None:
        return denied
    try:
        body = await request.json()
        job_uid = str((body or {}).get("job_uid") or "").strip()
        as_gif = bool((body or {}).get("as_gif", False))
        start_sec = max(0, min(86400, int((body or {}).get("start_sec") or 0)))
        duration_sec = max(2, min(30, int((body or {}).get("duration_sec") or 10)))
    except Exception:
        return web.json_response({"ok": False, "error": "پارامترهای درخواست نامعتبر است."}, status=400)
    if not job_uid:
        return web.json_response({"ok": False, "error": "شناسه فایل الزامی است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id or not job.telegram_file_id:
            return web.json_response({"ok": False, "error": "فایل یافت نشد."}, status=404)
        file_id = job.telegram_file_id
    work_dir = get_settings().temp_dir_path / f"teaser_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        cached = await _ensure_cached_telegram_file(request.app["bot"], file_id)
        out_path = await create_preview_teaser(
            cached, work_dir, start_sec=start_sec, duration_sec=duration_sec, as_gif=as_gif
        )
        if out_path.stat().st_size > 25 * 1024 * 1024:
            return web.json_response({"ok": False, "error": "حجم تیزر بیش از حد مجاز است."}, status=413)
        out_bytes = await asyncio.to_thread(out_path.read_bytes)
        ctype = "image/gif" if as_gif else "video/mp4"
        ext = "gif" if as_gif else "mp4"
        return web.Response(
            body=out_bytes,
            content_type=ctype,
            headers={"Content-Disposition": f'attachment; filename="teaser.{ext}"'},
        )
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


async def handle_archive_search(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    q = (request.query.get("q") or "").strip()[:120]
    platform = (request.query.get("platform") or "").strip() or None
    try:
        limit = max(1, min(100, int(request.query.get("limit") or 40)))
    except ValueError:
        limit = 40
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = DownloadRepository(session)
        rows = await repo.search_user_jobs(tg_id, q, platform=platform, limit=limit)
        positions = await repo.get_queue_positions()
        store = await get_store_settings(session)
        caller_is_admin = bool(
            resolve_admin_role(tg_id, env_admin_ids=get_settings().ADMIN_IDS, delegated_roles=store.admin_roles)
        )
    return web.json_response(
        {
            "ok": True,
            "query": q,
            "jobs": [_serialize_user_job(j, positions, caller_is_admin) for j in rows],
        }
    )


async def handle_list_auto_rules(request: web.Request) -> web.Response:
    from bot.services.automation_service import list_auto_rules

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        rules = list_auto_rules(user.presets_json)
    return web.json_response({"ok": True, "rules": rules})


async def handle_save_auto_rule(request: web.Request) -> web.Response:
    from bot.services.automation_service import save_auto_rule
    from bot.services.channel_publisher_service import verify_channel_post_access

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    try:
        body = await request.json()
    except Exception:
        return web.json_response({"ok": False, "error": "درخواست نامعتبر است."}, status=400)
    if not isinstance(body, dict):
        return web.json_response({"ok": False, "error": "درخواست نامعتبر است."}, status=400)
    raw_fwd = str(body.get("forward_chat_id") or "").strip()
    if raw_fwd:
        ok_access, canonical_dest, access_err = await verify_channel_post_access(
            request.app["bot"], raw_fwd, tg_id
        )
        if not ok_access:
            return web.json_response(
                {"ok": False, "error": access_err or "دسترسی ارسال به این کانال تایید نشد."},
                status=403,
            )
        body = {**body, "forward_chat_id": canonical_dest}
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        try:
            rules = save_auto_rule(user, body)
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        await session.commit()
    return web.json_response({"ok": True, "rules": rules})


async def handle_delete_auto_rule(request: web.Request) -> web.Response:
    from bot.services.automation_service import delete_auto_rule

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    rule_id = request.match_info.get("rule_id", "").strip()
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        rules = delete_auto_rule(user, rule_id)
        await session.commit()
    return web.json_response({"ok": True, "rules": rules})


async def handle_custom_plan_quote(request: web.Request) -> web.Response:
    from bot.services.automation_service import quote_custom_plan

    require_user(request)
    try:
        body = await request.json()
        daily_quota = int((body or {}).get("daily_quota") or 20)
        max_file_mb = int((body or {}).get("max_file_mb") or 200)
        max_quality = str((body or {}).get("max_quality") or "1080p")
        allow_ai_tools = bool((body or {}).get("allow_ai_tools", False))
        duration_days = int((body or {}).get("duration_days") or 30)
    except Exception:
        return web.json_response({"ok": False, "error": "پارامترهای نامعتبر."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
        quote = quote_custom_plan(
            store,
            daily_quota=daily_quota,
            max_file_mb=max_file_mb,
            max_quality=max_quality,
            allow_ai_tools=allow_ai_tools,
            duration_days=duration_days,
        )
    return web.json_response({"ok": True, "quote": quote})


async def handle_custom_plan_buy(request: web.Request) -> web.Response:
    from bot.services.automation_service import purchase_custom_plan

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    try:
        body = await request.json()
        if not isinstance(body, dict):
            raise ValueError("درخواست نامعتبر است.")
        daily_quota = int(body.get("daily_quota") or 20)
        max_file_mb = int(body.get("max_file_mb") or 200)
        max_quality = str(body.get("max_quality") or "1080p")
        allow_ai_tools = bool(body.get("allow_ai_tools", False))
        duration_days = int(body.get("duration_days") or 30)
        raw_expected = body.get("expected_price_toman")
        expected_price = int(raw_expected) if raw_expected is not None else None
    except Exception:
        return web.json_response({"ok": False, "error": "پارامترهای نامعتبر."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            res = await purchase_custom_plan(
                session,
                tg_id,
                daily_quota=daily_quota,
                max_file_mb=max_file_mb,
                max_quality=max_quality,
                allow_ai_tools=allow_ai_tools,
                duration_days=duration_days,
                expected_price_toman=expected_price,
            )
            await session.commit()
            return web.json_response(res)
        except ValueError as exc:
            await session.rollback()
            return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def handle_ai_budget(request: web.Request) -> web.Response:
    from bot.services.ai_usage_service import get_user_ai_budget_status

    tg_user = require_user(request)
    sf = request.app["session_factory"]
    async with sf() as session:
        status = await get_user_ai_budget_status(session, int(tg_user["id"]))
    return web.json_response({"ok": True, **status})


async def handle_update_reseller_brand(request: web.Request) -> web.Response:
    from bot.services.addons_and_reseller import update_reseller_branding

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    try:
        key_id = int(request.match_info.get("key_id", "0"))
        body = await request.json()
    except Exception:
        return web.json_response({"ok": False, "error": "درخواست نامعتبر است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        try:
            row = await update_reseller_branding(
                session,
                key_id,
                owner_telegram_id=tg_id,
                brand_name=str((body or {}).get("brand_name") or ""),
                brand_logo_url=str((body or {}).get("brand_logo_url") or ""),
                brand_accent=str((body or {}).get("brand_accent") or ""),
                custom_domain=str((body or {}).get("custom_domain") or ""),
            )
        except ValueError as exc:
            return web.json_response({"ok": False, "error": str(exc)}, status=400)
        if row is None:
            return web.json_response({"ok": False, "error": "کلید Reseller یافت نشد."}, status=404)
        await session.commit()
    return web.json_response(
        {
            "ok": True,
            "brand": {
                "brand_name": row.brand_name,
                "brand_logo_url": row.brand_logo_url,
                "brand_accent": row.brand_accent,
                "custom_domain": row.custom_domain,
            },
        }
    )


async def handle_public_brand(request: web.Request) -> web.Response:
    from bot.services.addons_and_reseller import get_white_label_by_domain

    domain = (request.query.get("domain") or request.host or "").strip()
    sf = request.app["session_factory"]
    async with sf() as session:
        wl = await get_white_label_by_domain(session, domain)
        store = await get_store_settings(session)
    if wl:
        return web.json_response({"ok": True, "white_label": True, **wl})
    return web.json_response(
        {
            "ok": True,
            "white_label": False,
            "brand_name": store.app_name,
            "brand_logo_url": store.store_logo_url,
            "brand_accent": "",
            "custom_domain": "",
        }
    )


_ROADMAP_ITEMS: tuple[dict[str, str], ...] = (
    {"id": "auto_shorts", "title_fa": "برش هوشمند Shorts / Reels", "title_en": "Auto-Highlight Shorts/Reels"},
    {"id": "bilingual_sub", "title_fa": "زیرنویس دوزبانه خودکار", "title_en": "Auto Bilingual Subtitles"},
    {"id": "carousel_gen", "title_fa": "ساخت اسلاید کاروسل از مقاله", "title_en": "Article to Carousel Slides"},
    {"id": "cloud_s3", "title_fa": "اتصال ابری مستقیم S3 / Drive", "title_en": "Direct S3 / Drive Cloud Export"},
    {"id": "pdf_ocr_suite", "title_fa": "ادغام/فشرده‌سازی و OCR PDF", "title_en": "PDF Merge, Compress & OCR"},
)


async def handle_run_deferred_job_now(request: web.Request) -> web.Response:
    from sqlalchemy import update

    from bot.db.models import DownloadJob
    from bot.services.download_orchestrator import execute_download_job

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    job_uid = request.match_info.get("job_uid", "").strip()
    sf = request.app["session_factory"]
    async with sf() as session:
        job = await DownloadRepository(session).get_by_uid(job_uid)
        if job is None or job.user_telegram_id != tg_id:
            return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
        if job.status != "deferred":
            return web.json_response({"ok": False, "error": "این دانلود در حالت معلق نیست."}, status=400)
        ent = await resolve_entitlements(session, tg_id)
        if not ent.can_download:
            return web.json_response({"ok": False, "error": "سهمیه روزانه شما تکمیل شده است."}, status=403)
        if not ent.is_quality_allowed(job.quality):
            return web.json_response({"ok": False, "error": f"سقف کیفیت پلن شما {ent.max_quality} است."}, status=403)
        res = await session.execute(
            update(DownloadJob)
            .where(DownloadJob.job_uid == job_uid, DownloadJob.status == "deferred")
            .values(status="queued")
        )
        await session.commit()
        if res.rowcount != 1:
            return web.json_response({"ok": False, "error": "وضعیت دانلود تغییر کرده است."}, status=409)
    task = asyncio.create_task(
        execute_download_job(
            job_uid=job_uid,
            session_factory=sf,
            bot=request.app["bot"],
            cache=request.app.get("cache"),
        )
    )
    task.add_done_callback(lambda t: t.exception() if not t.cancelled() else None)
    return web.json_response({"ok": True, "job_uid": job_uid, "status": "queued"})


async def handle_user_notifications(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    items: list[dict[str, Any]] = []
    async with sf() as session:
        ledger = await WalletRepository(session).list_ledger(tg_id, limit=10)
        for row in ledger:
            items.append(
                {
                    "id": f"wl_{row.id}",
                    "kind": "wallet",
                    "title": f"{'شارژ / دریافت' if row.delta > 0 else 'کسر'} {abs(row.delta):,} تومان",
                    "body": row.note or row.kind,
                    "created_at": row.created_at.isoformat() if row.created_at else "",
                }
            )
        jobs = await DownloadRepository(session).list_user_jobs(tg_id, limit=10)
        for j in jobs:
            if j.status in ("done", "deferred", "failed"):
                items.append(
                    {
                        "id": f"jb_{j.job_uid}_{j.status}",
                        "kind": "download",
                        "title": (
                            "دانلود کامل شد"
                            if j.status == "done"
                            else ("رزرو صف شبانه/رایگان" if j.status == "deferred" else "خطا در دانلود")
                        ),
                        "body": (j.title or j.platform)[:100],
                        "created_at": j.created_at.isoformat() if j.created_at else "",
                    }
                )
        tickets = await list_tickets(session, tg_id)
        for tk in tickets[:5]:
            if tk.admin_reply:
                items.append(
                    {
                        "id": f"tk_{tk.id}",
                        "kind": "support",
                        "title": f"پاسخ تیکت #{tk.id}",
                        "body": tk.subject[:100],
                        "created_at": tk.created_at.isoformat() if tk.created_at else "",
                    }
                )
    items.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    since = (request.query.get("since") or "").strip()
    unread_count = sum(1 for it in items if since and (it.get("created_at") or "") > since) if since else len(items[:25])
    return web.json_response({"ok": True, "notifications": items[:25], "unread_count": unread_count})


async def handle_revoke_all_sessions(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        presets = dict(user.presets_json or {})
        new_ver = int(presets.get("token_version") or 0) + 1
        presets["token_version"] = new_ver
        user.presets_json = presets
        await session.commit()
    new_tok = create_web_session_token(
        {
            "id": tg_id,
            "username": tg_user.get("username"),
            "first_name": tg_user.get("first_name"),
            "last_name": tg_user.get("last_name"),
        },
        token_version=new_ver,
    )
    return web.json_response({"ok": True, "token_version": new_ver, "web_token": new_tok})


async def handle_watch_provider_recovery(request: web.Request) -> web.Response:
    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    platform_id = request.match_info.get("platform_id", "").strip().lower()[:32]
    if not platform_id:
        return web.json_response({"ok": False, "error": "شناسه پلتفرم نامعتبر است."}, status=400)
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        presets = dict(user.presets_json or {})
        current = [str(x) for x in (presets.get("recovery_alerts") or []) if isinstance(x, str)]
        if platform_id in current:
            current = [x for x in current if x != platform_id]
            subscribed = False
        else:
            current.append(platform_id)
            subscribed = True
        presets["recovery_alerts"] = current[:30]
        user.presets_json = presets
        await session.commit()
    return web.json_response({"ok": True, "platform_id": platform_id, "subscribed": subscribed, "alerts": current[:30]})


async def handle_get_roadmap(request: web.Request) -> web.Response:
    from bot.db.repositories.app_setting_repo import AppSettingRepository

    tg_user = require_user(request)
    tg_id = str(int(tg_user["id"]))
    sf = request.app["session_factory"]
    async with sf() as session:
        raw = await AppSettingRepository(session).get("feature_roadmap_votes", {})
    votes_map: dict[str, list[str]] = raw if isinstance(raw, dict) else {}
    out = []
    for item in _ROADMAP_ITEMS:
        voters = [str(v) for v in (votes_map.get(item["id"]) or [])]
        out.append({**item, "votes": len(voters), "voted": tg_id in voters})
    return web.json_response({"ok": True, "items": out})


async def handle_vote_roadmap(request: web.Request) -> web.Response:
    from bot.db.repositories.app_setting_repo import AppSettingRepository

    tg_user = require_user(request)
    tg_id = str(int(tg_user["id"]))
    item_id = request.match_info.get("item_id", "").strip()
    valid_ids = {i["id"] for i in _ROADMAP_ITEMS}
    if item_id not in valid_ids:
        return web.json_response({"ok": False, "error": "آیتم یافت نشد."}, status=404)
    sf = request.app["session_factory"]
    async with sf() as session:
        repo = AppSettingRepository(session)
        raw = await repo.get("feature_roadmap_votes", {})
        votes_map: dict[str, list[str]] = {
            k: [str(v) for v in vals] for k, vals in (raw.items() if isinstance(raw, dict) else []) if isinstance(vals, list)
        }
        voters = votes_map.get(item_id, [])
        if tg_id in voters:
            voters = [v for v in voters if v != tg_id]
            voted = False
        else:
            voters.append(tg_id)
            voted = True
        votes_map[item_id] = voters
        await repo.set("feature_roadmap_votes", votes_map)
        await session.commit()
    return web.json_response({"ok": True, "item_id": item_id, "votes": len(voters), "voted": voted})


async def handle_user_orders(request: web.Request) -> web.Response:
    from sqlalchemy import select

    from bot.db.models import Order, SubscriptionPlan

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        rows = (
            await session.execute(
                select(Order, SubscriptionPlan.name_fa, SubscriptionPlan.name_en)
                .outerjoin(SubscriptionPlan, Order.plan_id == SubscriptionPlan.id)
                .where(Order.user_telegram_id == tg_id)
                .order_by(Order.created_at.desc())
                .limit(30)
            )
        ).all()
    return web.json_response(
        {
            "ok": True,
            "orders": [
                {
                    "id": o.id,
                    "plan_name_fa": name_fa or "اشتراک",
                    "plan_name_en": name_en or name_fa or "Plan",
                    "amount": o.amount,
                    "discount_amount": o.discount_amount,
                    "coupon_code": o.coupon_code,
                    "status": o.status,
                    "created_at": o.created_at.isoformat() if o.created_at else None,
                }
                for o, name_fa, name_en in rows
            ],
        }
    )


async def handle_clear_user_history(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    from bot.db.models import DownloadJob

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await session.execute(
            delete(DownloadJob).where(
                DownloadJob.user_telegram_id == tg_id,
                DownloadJob.status.in_(("done", "failed", "cancelled")),
            )
        )
        await session.commit()
    return web.json_response({"ok": True, "deleted": int(res.rowcount or 0)})


async def handle_clear_failed_jobs(request: web.Request) -> web.Response:
    from sqlalchemy import delete

    from bot.db.models import DownloadJob

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        res = await session.execute(
            delete(DownloadJob).where(
                DownloadJob.user_telegram_id == tg_id,
                DownloadJob.status == "failed",
            )
        )
        await session.commit()
    return web.json_response({"ok": True, "deleted": int(res.rowcount or 0)})


async def handle_export_user_account(request: web.Request) -> web.Response:
    import json

    from sqlalchemy import select

    from bot.db.models import Order

    tg_user = require_user(request)
    tg_id = int(tg_user["id"])
    sf = request.app["session_factory"]
    async with sf() as session:
        user = await UserRepository(session).get_or_create(tg_id)
        jobs = await DownloadRepository(session).list_user_jobs(tg_id, limit=500)
        ledger = await WalletRepository(session).list_ledger(tg_id, limit=200)
        orders = (
            await session.execute(select(Order).where(Order.user_telegram_id == tg_id).order_by(Order.created_at.desc()).limit(100))
        ).scalars().all()
    payload = {
        "user": {
            "telegram_id": user.telegram_id,
            "username": user.username,
            "language": user.language,
            "email": user.email,
            "presets": user.presets_json or {},
        },
        "jobs": [
            {
                "job_uid": j.job_uid,
                "platform": j.platform,
                "title": j.title,
                "source_url": j.source_url,
                "status": j.status,
                "created_at": j.created_at.isoformat() if j.created_at else None,
            }
            for j in jobs
        ],
        "orders": [
            {"id": o.id, "amount": o.amount, "status": o.status, "created_at": o.created_at.isoformat() if o.created_at else None}
            for o in orders
        ],
        "wallet_ledger": [
            {"delta": row.delta, "kind": row.kind, "note": row.note, "created_at": row.created_at.isoformat() if row.created_at else None}
            for row in ledger
        ],
    }
    return web.Response(
        body=json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8"),
        content_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="mediapulse-account-{tg_id}.json"'},
    )

"""Non-blocking background schedulers for expiry/auto-renew and encrypted backups."""
from __future__ import annotations

import asyncio
import logging
from datetime import timedelta

from aiogram import Bot
from aiogram.types import BufferedInputFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from bot.config import get_settings
from bot.db.models import SubscriptionPlan, UserSubscription, utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.backup_service import build_encrypted_backup_bytes, push_offsite_backup_mirror

logger = logging.getLogger(__name__)


async def run_expiry_and_autorenew_once(session: AsyncSession, bot: Bot | None = None) -> dict[str, int]:
    """Process upcoming expiries (24h reminder), auto-renewals from wallet, and expired accounts."""
    now = utcnow()
    soon = now + timedelta(hours=24)
    stats = {"reminded": 0, "renewed": 0, "expired": 0}

    # 1. Pre-expiry 24h reminder
    res_soon = await session.execute(
        select(UserSubscription, SubscriptionPlan)
        .join(SubscriptionPlan, UserSubscription.plan_id == SubscriptionPlan.id)
        .where(
            UserSubscription.status == "active",
            UserSubscription.expires_at > now,
            UserSubscription.expires_at <= soon,
            UserSubscription.reminded_before_expiry.is_(False),
        )
    )
    for sub, plan in res_soon.all():
        sub.reminded_before_expiry = True
        stats["reminded"] += 1
        if bot is not None:
            try:
                await bot.send_message(
                    sub.user_telegram_id,
                    f"⏳ <b>یادآوری پایان اشتراک</b>\nکمتر از ۲۴ ساعت تا پایان اشتراک <b>{plan.name_fa}</b> باقی مانده است.",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    # 2. Expired subscriptions -> auto-renew if enabled & wallet suffices, else expire
    res_exp = await session.execute(
        select(UserSubscription, SubscriptionPlan)
        .join(SubscriptionPlan, UserSubscription.plan_id == SubscriptionPlan.id)
        .where(
            UserSubscription.status == "active",
            UserSubscription.expires_at <= now,
        )
    )
    wallet_repo = WalletRepository(session)
    sub_repo = SubscriptionRepository(session)
    for sub, plan in res_exp.all():
        if sub.auto_renew and plan.is_active:
            wallet = await wallet_repo.get_wallet(sub.user_telegram_id)
            if wallet.balance >= plan.price_toman:
                try:
                    if plan.price_toman > 0:
                        await wallet_repo.adjust_balance(
                            sub.user_telegram_id,
                            -plan.price_toman,
                            kind="auto_renew",
                            reference=f"plan:{plan.slug}",
                            note=f"تمدید خودکار {plan.name_fa}",
                        )
                    sub.expires_at = now + timedelta(days=plan.duration_days)
                    sub.reminded_before_expiry = False
                    await sub_repo.create_order(sub.user_telegram_id, plan, plan.price_toman)
                    stats["renewed"] += 1
                    if bot is not None:
                        try:
                            await bot.send_message(
                                sub.user_telegram_id,
                                f"🔄 <b>اشتراک {plan.name_fa} به‌صورت خودکار تمدید شد!</b>",
                                parse_mode="HTML",
                            )
                        except Exception:
                            pass
                    continue
                except ValueError:
                    pass

        sub.status = "expired"
        stats["expired"] += 1

    await session.flush()
    return stats


async def expiry_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    while True:
        try:
            async with session_factory() as session:
                await run_expiry_and_autorenew_once(session, bot)
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("expiry_loop error: %s", exc)
        await asyncio.sleep(1800)  # every 30 minutes


async def auto_backup_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.app_settings_service import get_store_settings, resolve_topic_id

    while True:
        await asyncio.sleep(86400)  # every 24 hours
        try:
            settings = get_settings()
            async with session_factory() as session:
                store = await get_store_settings(session)
                topic_backups = await resolve_topic_id(session, "ADMIN_TOPIC_BACKUPS")
                secondary = store.secondary_backup_channel.strip() or (
                    str(settings.BACKUP_CHANNEL_ID) if settings.BACKUP_CHANNEL_ID else ""
                )
                if not (settings.ADMIN_CHAT_ID or secondary or settings.BACKUP_WEBHOOK_URL.strip()):
                    continue
                fname, payload = await build_encrypted_backup_bytes(session)
            if settings.ADMIN_CHAT_ID:
                kwargs: dict = {
                    "caption": "💾 <b>بکاپ خودکار رمزنگاری‌شده دیتابیس</b>",
                    "parse_mode": "HTML",
                }
                if topic_backups:
                    kwargs["message_thread_id"] = topic_backups
                await bot.send_document(
                    settings.ADMIN_CHAT_ID,
                    BufferedInputFile(payload, filename=fname),
                    **kwargs,
                )
            if secondary:
                target_chat: int | str = int(secondary) if secondary.lstrip("-").isdigit() else secondary
                await bot.send_document(
                    target_chat,
                    BufferedInputFile(payload, filename=fname),
                    caption="☁️ Off-site encrypted mirror backup",
                )
            await push_offsite_backup_mirror(fname, payload)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("auto_backup_loop error: %s", exc)


async def crypto_watcher_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.crypto_gateway import poll_crypto_invoices_once

    while True:
        try:
            async with session_factory() as session:
                await poll_crypto_invoices_once(session, bot)
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("crypto_watcher_loop error: %s", exc)
        await asyncio.sleep(45)


async def nightly_report_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.admin_notifier import notify_admin_topic
    from bot.services.reports_service import compute_analytics_summary, format_nightly_report_html

    while True:
        await asyncio.sleep(86400)
        try:
            async with session_factory() as session:
                summary = await compute_analytics_summary(session, days=7)
            await notify_admin_topic(bot, "ADMIN_TOPIC_REPORTS", format_nightly_report_html(summary))
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("nightly_report_loop error: %s", exc)


async def media_watcher_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.watcher_service import flush_watcher_digests_once, process_due_watchers_once

    ticks = 0
    while True:
        try:
            async with session_factory() as session:
                await process_due_watchers_once(session, bot)
                if ticks % 24 == 23:  # flush daily digests every ~6h (24 * 15m)
                    await flush_watcher_digests_once(session, bot)
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("media_watcher_loop error: %s", exc)
        ticks += 1
        await asyncio.sleep(900)  # every 15 minutes


async def retention_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.retention_service import run_winback_offers_once

    while True:
        await asyncio.sleep(43200)  # every 12 hours
        try:
            async with session_factory() as session:
                await run_winback_offers_once(session, bot)
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("retention_loop error: %s", exc)


async def scheduled_publisher_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.channel_publisher_service import process_due_scheduled_posts_once

    while True:
        try:
            async with session_factory() as session:
                await process_due_scheduled_posts_once(session, bot)
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("scheduled_publisher_loop error: %s", exc)
        await asyncio.sleep(60)


async def canary_health_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    from bot.services.app_settings_service import get_store_settings
    from bot.services.provider_health import run_synthetic_canary_check
    from bot.services.telemetry_service import enforce_disk_guard

    while True:
        await asyncio.sleep(3600)  # hourly synthetic canary + disk guard
        try:
            await enforce_disk_guard(bot=bot)
            async with session_factory() as session:
                store = await get_store_settings(session)
                if store.canary_alerts_enabled:
                    await run_synthetic_canary_check(session, bot=bot)
                    await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("canary_health_loop error: %s", exc)


async def birthday_sweep_loop(session_factory: async_sessionmaker[AsyncSession], bot: Bot) -> None:
    """Hourly sweep: award annual Jalali birthday gifts once per user per year."""
    from bot.services.birthday_service import run_birthday_sweep_once

    while True:
        try:
            async with session_factory() as session:
                rewarded = await run_birthday_sweep_once(session, bot=bot)
                if rewarded:
                    await session.commit()
                    logger.info("birthday_sweep_loop rewarded %d user(s)", rewarded)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("birthday_sweep_loop error: %s", exc)
        await asyncio.sleep(3600)


async def auto_proxy_sync_loop(session_factory: async_sessionmaker[AsyncSession]) -> None:
    """Periodically harvest & health-check free rotating proxies when auto-fetch is enabled."""
    from bot.services.proxy_service import auto_fetch_and_verify_proxies, get_auto_proxy_config

    while True:
        await asyncio.sleep(21600)  # every 6 hours
        try:
            async with session_factory() as session:
                cfg = await get_auto_proxy_config(session)
                if cfg.get("enabled"):
                    await auto_fetch_and_verify_proxies(session)
                    await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("auto_proxy_sync_loop error: %s", exc)


async def crypto_rate_sync_loop(session_factory: async_sessionmaker[AsyncSession]) -> None:
    """Periodically sync crypto/USDT rates with Nobitex every 30 minutes when enabled."""
    from bot.services.nobitex_service import sync_crypto_rates_once

    while True:
        await asyncio.sleep(1800)  # every 30 minutes
        try:
            async with session_factory() as session:
                res = await sync_crypto_rates_once(session, force=False)
                if res.get("updated"):
                    await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("crypto_rate_sync_loop error: %s", exc)

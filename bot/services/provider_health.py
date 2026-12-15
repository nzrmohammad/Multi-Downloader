"""Provider health tracking, automatic outage alerts, and user outage reporting."""
from __future__ import annotations

from html import escape

from aiogram import Bot
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import utcnow
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.services.admin_notifier import notify_admin_topic


async def record_provider_success(session: AsyncSession, platform_id: str) -> None:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return
    if cfg.consecutive_failures != 0 or cfg.health_status != "healthy":
        cfg.consecutive_failures = 0
        cfg.health_status = "healthy"
        cfg.last_error = None
        await session.flush()


async def record_provider_failure(
    session: AsyncSession,
    platform_id: str,
    error_msg: str,
    bot: Bot | None = None,
) -> str:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return "healthy"
    cfg.consecutive_failures += 1
    cfg.last_error = error_msg[:250]
    cfg.last_error_at = utcnow()
    prev = cfg.health_status
    if cfg.consecutive_failures >= 3:
        cfg.health_status = "down"
    elif cfg.consecutive_failures >= 2:
        cfg.health_status = "degraded"
    await session.flush()

    if cfg.health_status == "down" and prev != "down" and bot is not None:
        await notify_admin_topic(
            bot,
            "ADMIN_TOPIC_ALERTS",
            f"🚨 <b>هشدار از کار افتادن سرویس: {escape(cfg.display_name)}</b>\n"
            f"تعداد خطاهای متوالی: <b>{cfg.consecutive_failures}</b>\n"
            f"آخرین خطا: <code>{escape(error_msg[:250])}</code>",
        )
    return cfg.health_status


async def report_user_outage(
    session: AsyncSession,
    platform_id: str,
    reporter_id: int,
    note: str = "",
    bot: Bot | None = None,
) -> None:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    name = cfg.display_name if cfg else platform_id
    if cfg is not None and cfg.health_status == "healthy":
        cfg.health_status = "degraded"
        cfg.last_error = note[:250] or "گزارش خرابی توسط کاربر"
        cfg.last_error_at = utcnow()
        await session.flush()
    await notify_admin_topic(
        bot,
        "ADMIN_TOPIC_ALERTS",
        f"📢 <b>گزارش خرابی سرویس توسط کاربر</b>\n"
        f"🔌 سرویس: <b>{escape(name)}</b> (<code>{platform_id}</code>)\n"
        f"👤 گزارش‌دهنده: <code>{reporter_id}</code>\n"
        f"💬 توضیح: <code>{escape(note[:300] or 'عدم دانلود')}</code>",
    )


async def reset_provider_health(session: AsyncSession, platform_id: str) -> bool:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return False
    cfg.health_status = "healthy"
    cfg.consecutive_failures = 0
    cfg.last_error = None
    await session.flush()
    return True


_CANARY_TARGETS: dict[str, str] = {
    "youtube": "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    "instagram": "https://www.instagram.com/",
    "tiktok": "https://www.tiktok.com/",
    "soundcloud": "https://soundcloud.com/",
    "twitter": "https://x.com/",
}


async def default_canary_probe(url: str) -> tuple[bool, str]:
    """Lightweight reachability check for canary targets."""
    import httpx

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
    }
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
            resp = await client.head(url)
            if resp.status_code == 405:
                resp = await client.get(url)
            if resp.status_code < 500:
                return True, f"HTTP {resp.status_code}"
            return False, f"HTTP {resp.status_code}"
    except Exception as exc:
        return False, str(exc)[:180]


async def run_synthetic_canary_check(
    session: AsyncSession,
    bot: Bot | None = None,
    *,
    probe_fn=None,
) -> dict[str, dict[str, str | bool]]:
    """Probe major enabled platforms proactively and alert admins on degradation."""
    probe = probe_fn or default_canary_probe
    configs = await SessionPoolRepository(session).list_providers()
    results: dict[str, dict[str, str | bool]] = {}
    degraded: list[str] = []

    for cfg in configs:
        if not cfg.is_enabled or cfg.platform_id not in _CANARY_TARGETS:
            continue
        ok, detail = await probe(_CANARY_TARGETS[cfg.platform_id])
        results[cfg.platform_id] = {"ok": ok, "detail": detail}
        if ok:
            await record_provider_success(session, cfg.platform_id)
        else:
            await record_provider_failure(session, cfg.platform_id, f"Canary: {detail}", bot=bot)
            degraded.append(f"{cfg.display_name} ({detail})")

    if degraded and bot is not None:
        await notify_admin_topic(
            bot,
            "ADMIN_TOPIC_ALERTS",
            "🧪 <b>هشدار تست سلامت خودکار (Canary Check)</b>\n" + "\n".join(f"• {escape(d)}" for d in degraded),
        )
    return results

"""Provider health tracking, automatic outage alerts, and user outage reporting."""
from __future__ import annotations

from html import escape

from aiogram import Bot
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import utcnow
from bot.db.repositories.session_repo import SessionPoolRepository
from bot.services.admin_notifier import notify_admin_topic

_USER_ERROR_MARKERS: tuple[str, ...] = (
    "حجم فایل",
    "larger than max-filesize",
    "too large",
    "video unavailable",
    "has been removed",
    "does not exist",
    "404 not found",
    "آدرس مجاز نیست",
    "آدرس سند ناامن",
    "ریدایرکت به آدرس شبکه داخلی",
    "پلتفرم پشتیبانی نمی‌شود",
)

_OUTAGE_REPORTERS: dict[str, set[int]] = {}


def is_user_caused_error(error_msg: str) -> bool:
    """Return True when failure comes from a bad/oversized user URL rather than provider downtime."""
    low = (error_msg or "").lower()
    return any(marker in low for marker in _USER_ERROR_MARKERS)


async def notify_provider_recovery(session: AsyncSession, bot: Bot | None, platform_id: str) -> int:
    """Send Telegram DM to users opted into recovery_alerts for `platform_id` and clear their flag."""
    if bot is None:
        return 0
    from sqlalchemy import select

    from bot.db.models import User

    users = (await session.execute(select(User).where(User.is_banned.is_(False)))).scalars().all()
    sent = 0
    for u in users:
        presets = dict(u.presets_json or {})
        alerts = [str(x) for x in (presets.get("recovery_alerts") or []) if isinstance(x, str)]
        if platform_id not in alerts:
            continue
        presets["recovery_alerts"] = [x for x in alerts if x != platform_id]
        u.presets_json = presets
        lang = u.language or "fa"
        msg = (
            f"✅ <b>{platform_id.upper()}</b> is back online and healthy!"
            if lang == "en"
            else f"✅ سرویس <b>{platform_id.upper()}</b> دوباره در دسترس و سالم است!"
        )
        try:
            await bot.send_message(u.telegram_id, msg, parse_mode="HTML")
            sent += 1
        except Exception:
            pass
    if sent:
        await session.flush()
    return sent


async def record_provider_success(session: AsyncSession, platform_id: str, bot: Bot | None = None) -> None:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return
    prev_status = cfg.health_status
    _OUTAGE_REPORTERS.pop(platform_id, None)
    if cfg.consecutive_failures != 0 or cfg.health_status != "healthy":
        cfg.consecutive_failures = 0
        cfg.health_status = "healthy"
        cfg.last_error = None
        await session.flush()
        if prev_status in ("degraded", "down"):
            await notify_provider_recovery(session, bot, platform_id)


async def record_provider_failure(
    session: AsyncSession,
    platform_id: str,
    error_msg: str,
    bot: Bot | None = None,
) -> str:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return "healthy"
    if is_user_caused_error(error_msg):
        return cfg.health_status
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
    reporters = _OUTAGE_REPORTERS.setdefault(platform_id, set())
    reporters.add(reporter_id)
    if len(reporters) > 100:
        reporters.clear()
        reporters.add(reporter_id)
    if cfg is not None and cfg.health_status == "healthy" and len(reporters) >= 2:
        cfg.health_status = "degraded"
        cfg.last_error = note[:250] or "گزارش خرابی توسط کاربران"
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


async def check_pool_expiry_alerts(session: AsyncSession, bot: Bot | None = None) -> dict[str, list[str]]:
    """Detect failing/expiring Instagram cookies and unhealthy proxies and proactively alert admins."""
    from bot.services.proxy_service import list_proxies

    repo = SessionPoolRepository(session)
    ig_warnings: list[str] = []
    for ig in await repo.list_ig_sessions():
        if ig.status != "healthy" or int(ig.failure_count or 0) >= 2:
            ig_warnings.append(f"{ig.label} ({ig.status}, fail={ig.failure_count})")

    proxy_warnings: list[str] = []
    for px in await list_proxies(session):
        if px.get("is_active") and not px.get("healthy", True):
            proxy_warnings.append(str(px.get("label") or px.get("id") or "proxy"))

    if (ig_warnings or proxy_warnings) and bot is not None:
        lines = ["⚠️ <b>هشدار پیشگیرانه کوکی / پروکسی</b>"]
        if ig_warnings:
            lines.append("🍪 سشن‌های اینستاگرام: " + ", ".join(escape(w) for w in ig_warnings[:10]))
        if proxy_warnings:
            lines.append("🌐 پروکسی‌های ناپایدار: " + ", ".join(escape(w) for w in proxy_warnings[:10]))
        await notify_admin_topic(bot, "ADMIN_TOPIC_ALERTS", "\n".join(lines), session=session)

    return {"ig_warnings": ig_warnings, "proxy_warnings": proxy_warnings}


async def reset_provider_health(session: AsyncSession, platform_id: str, bot: Bot | None = None) -> bool:
    cfg = await SessionPoolRepository(session).get_provider(platform_id)
    if cfg is None:
        return False
    prev_status = cfg.health_status
    cfg.health_status = "healthy"
    cfg.consecutive_failures = 0
    cfg.last_error = None
    await session.flush()
    if prev_status in ("degraded", "down"):
        await notify_provider_recovery(session, bot, platform_id)
    return True


_CANARY_TARGETS: dict[str, str] = {
    "youtube": "https://www.youtube.com/watch?v=jNQXAC9IVRw",
    "instagram": "https://www.instagram.com/",
    "tiktok": "https://www.tiktok.com/",
    "soundcloud": "https://soundcloud.com/",
    "twitter": "https://x.com/",
    "reddit": "https://www.reddit.com/",
    "pinterest": "https://www.pinterest.com/",
    "aparat": "https://www.aparat.com/",
    "threads": "https://www.threads.net/",
    "academy_edu": "https://vimeo.com/",
}

_PLATFORM_METHOD_HINTS: dict[str, str] = {
    "youtube": "yt-dlp (Android/Web) + Cobalt/Piped",
    "instagram": "استخر کوکی اینستاگرام + پروکسی چرخشی",
    "tiktok": "yt-dlp + استخراج HTML/پروکسی",
    "soundcloud": "yt-dlp + HLS/MP3 Stream",
    "twitter": "yt-dlp + Syndication API",
    "reddit": "yt-dlp + JSON/Fallback + پروکسی",
    "pinterest": "استخراج مستقیم HTML + yt-dlp",
    "aparat": "پروکسی/مستقیم ایران + yt-dlp",
    "threads": "استخراج Meta HTML + پروکسی",
    "academy_edu": "yt-dlp / Vimeo & Udemy Extractor",
}


def _classify_canary_failure(primary_err: str, secondary_err: str = "") -> str:
    combined = f"{primary_err} {secondary_err}".lower()
    if "403" in combined or "forbidden" in combined or "cloudflare" in combined:
        return "بلاک ضدربات/Cloudflare (HTTP 403) — نیازمند کوکی معتبر یا پروکسی تمیز"
    if "429" in combined or "rate" in combined:
        return "محدودیت نرخ درخواست از این IP (HTTP 429)"
    if "timeout" in combined or "timed out" in combined:
        return "تایم‌اوت و کندی مسیر شبکه یا پروکسی"
    if "socks" in combined or "proxy" in combined or "connect" in combined:
        return "خطای اتصال پروکسی/تونل — بررسی سلامت استخر پروکسی"
    return "عدم پاسخگویی مسیرهای تست‌شده (احتمال محدودیت IP یا تغییر ساختار سایت)"


async def default_canary_probe(url: str, *, proxy_url: str | None = None) -> tuple[bool, str]:
    """Lightweight reachability check for canary targets."""
    from bot.downloaders.providers.direct_file import build_safe_http_client

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
    }
    try:
        async with build_safe_http_client(timeout=8.0, proxy_url=proxy_url, headers=headers) as client:
            resp = await client.head(url)
            if resp.status_code >= 400:
                resp = await client.get(url)
            if resp.status_code < 400:
                return True, f"HTTP {resp.status_code}"
            return False, f"HTTP {resp.status_code}"
    except Exception as exc:
        return False, str(exc)[:180]


_LAST_CANARY_MSG_IDS: dict[int, int] = {}


async def run_synthetic_canary_check(
    session: AsyncSession,
    bot: Bot | None = None,
    *,
    probe_fn=None,
) -> dict[str, dict[str, str | bool]]:
    """Probe major enabled platforms with direct/proxy fallback and detailed diagnostics."""
    from bot.config import get_settings
    from bot.services.proxy_service import acquire_healthy_proxy

    probe = probe_fn or default_canary_probe
    proxy_url = None if probe_fn is not None else await acquire_healthy_proxy(session)
    configs = await SessionPoolRepository(session).list_providers()
    results: dict[str, dict[str, str | bool]] = {}
    degraded: list[str] = []

    for cfg in configs:
        if not cfg.is_enabled or cfg.platform_id not in _CANARY_TARGETS:
            continue
        target_url = _CANARY_TARGETS[cfg.platform_id]
        method_hint = _PLATFORM_METHOD_HINTS.get(cfg.platform_id, "yt-dlp / Direct")
        if probe_fn is not None:
            ok, detail = await probe(target_url)
            route = "تست آزمایشی" if ok else "ناموفق در تست آزمایشی"
            reason = "" if ok else _classify_canary_failure(detail)
        elif proxy_url:
            ok, detail = await probe(target_url, proxy_url=proxy_url)
            if ok:
                route = f"پروکسی/تونل ({proxy_url.split('@')[-1]})"
                reason = ""
            else:
                direct_ok, direct_detail = await probe(target_url, proxy_url=None)
                if direct_ok:
                    ok = True
                    route = "اتصال مستقیم سرور (بدون نیاز به پروکسی)"
                    detail = f"Direct: {direct_detail} | Proxy: {detail}"
                    reason = ""
                else:
                    route = "هیچ‌کدام (پروکسی و مستقیم هر دو ناموفق)"
                    reason = _classify_canary_failure(detail, direct_detail)
                    detail = f"Proxy: {detail} | Direct: {direct_detail}"
        else:
            ok, detail = await probe(target_url, proxy_url=None)
            if ok:
                route = "اتصال مستقیم سرور"
                reason = ""
            else:
                route = "ناموفق در مسیر مستقیم (پروکسی فعالی در استخر نیست)"
                reason = _classify_canary_failure(detail)

        results[cfg.platform_id] = {
            "ok": ok,
            "detail": detail,
            "method": method_hint,
            "route": route,
            "reason": reason,
        }
        if ok:
            await record_provider_success(session, cfg.platform_id)
        else:
            await record_provider_failure(session, cfg.platform_id, f"Canary: {detail}", bot=bot)
            degraded.append(f"{cfg.display_name} ({detail})")

    if bot is not None:
        admin_chat_id = get_settings().ADMIN_CHAT_ID
        prev_msg_id = _LAST_CANARY_MSG_IDS.pop(admin_chat_id, None) if admin_chat_id else None
        if prev_msg_id and admin_chat_id:
            try:
                await bot.delete_message(admin_chat_id, prev_msg_id)
            except Exception:
                pass
        if degraded:
            new_msg_id = await notify_admin_topic(
                bot,
                "ADMIN_TOPIC_ALERTS",
                "🧪 <b>هشدار تست سلامت خودکار (Canary Check)</b>\n" + "\n".join(f"• {escape(d)}" for d in degraded),
            )
            if isinstance(new_msg_id, int) and admin_chat_id:
                _LAST_CANARY_MSG_IDS[admin_chat_id] = new_msg_id
    return results


async def run_platform_proxy_matrix(
    session: AsyncSession,
    platform_id: str,
    *,
    probe_fn=None,
) -> dict:
    """Probe a single canary target through Direct + every active proxy in the pool."""
    import asyncio
    import time

    from bot.services.proxy_service import list_proxies

    pid = (platform_id or "").strip().lower()
    if pid not in _CANARY_TARGETS:
        raise ValueError(f"Unsupported canary platform: {platform_id}")

    target_url = _CANARY_TARGETS[pid]
    probe = probe_fn or default_canary_probe
    proxies = [p for p in await list_proxies(session) if p.get("is_active", True) and p.get("url")]
    sem = asyncio.Semaphore(6)

    async def _timed_probe(url: str | None) -> tuple[bool, str, int]:
        async with sem:
            t0 = time.perf_counter()
            ok, detail = await probe(target_url, proxy_url=url)
            ms = max(1, int((time.perf_counter() - t0) * 1000))
            return ok, detail, ms

    direct_task = _timed_probe(None)
    proxy_tasks = [_timed_probe(str(p["url"])) for p in proxies]
    all_results = await asyncio.gather(direct_task, *proxy_tasks)

    d_ok, d_detail, d_ms = all_results[0]
    routes: list[dict] = []
    for proxy_item, (ok, detail, ms) in zip(proxies, all_results[1:], strict=False):
        raw_url = str(proxy_item["url"])
        display_url = raw_url.split("@")[-1]
        routes.append(
            {
                "id": str(proxy_item.get("id") or display_url),
                "label": str(proxy_item.get("label") or display_url),
                "url": display_url,
                "ok": ok,
                "detail": detail,
                "latency_ms": ms,
                "reason": "" if ok else _classify_canary_failure(detail),
            }
        )

    routes.sort(key=lambda r: (0 if r["ok"] else 1, r["latency_ms"]))
    ok_count = sum(1 for r in routes if r["ok"])
    return {
        "platform_id": pid,
        "target_url": target_url,
        "ok_count": ok_count,
        "total": len(routes),
        "direct": {
            "ok": d_ok,
            "detail": d_detail,
            "latency_ms": d_ms,
            "reason": "" if d_ok else _classify_canary_failure(d_detail),
        },
        "routes": routes,
    }

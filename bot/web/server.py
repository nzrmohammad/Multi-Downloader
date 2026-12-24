"""aiohttp web server for Telegram Mini App API, SSE progress, and SPA static assets."""
from __future__ import annotations

import json
from pathlib import Path

from aiohttp import web

from bot.config import get_settings
from bot.web.routes_admin import setup_admin_routes
from bot.web.routes_reseller import setup_reseller_routes
from bot.web.routes_user import setup_user_routes

DIST_DIR = Path(__file__).parent / "dist"


@web.middleware
async def performance_middleware(request: web.Request, handler):
    resp = await handler(request)
    if request.path.startswith(("/assets/", "/fonts/")) and resp.status == 200:
        resp.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
    elif request.path in ("/", "/manifest.webmanifest", "/sw.js"):
        resp.headers.setdefault("Cache-Control", "no-cache")
    if isinstance(resp, web.Response) and not isinstance(resp, web.FileResponse):
        accept_enc = request.headers.get("Accept-Encoding", "")
        if "gzip" in accept_enc and resp.content_length is not None and resp.content_length > 512:
            resp.enable_compression()
    return resp


@web.middleware
async def cors_middleware(request: web.Request, handler):
    from urllib.parse import urlsplit

    settings = get_settings()
    origin = request.headers.get("Origin", "").rstrip("/")
    parsed = urlsplit(origin) if origin else None
    is_local_origin = bool(
        parsed
        and parsed.scheme in ("http", "https")
        and parsed.hostname in ("localhost", "127.0.0.1")
    )
    allowed = bool(origin) and (origin in settings.trusted_origins_set or is_local_origin)

    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)

    if allowed and origin:
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS"
        resp.headers["Access-Control-Allow-Headers"] = (
            "Content-Type, Authorization, X-Telegram-Init-Data, X-SMS-Secret, X-API-Key"
        )
    return resp


async def handle_health(_: web.Request) -> web.Response:
    return web.json_response({"ok": True, "service": get_settings().APP_NAME})


async def handle_public_status_api(request: web.Request) -> web.Response:
    """Public read-only 24h service health status (zero auth, zero PII)."""
    from bot.db.repositories.session_repo import SessionPoolRepository
    from bot.services.reports_service import compute_provider_timeline_24h

    sf = request.app["session_factory"]
    async with sf() as session:
        providers = await SessionPoolRepository(session).list_providers()
        timeline = await compute_provider_timeline_24h(session)
    t_map = {row["platform"]: row["slots"] for row in timeline}
    items = [
        {
            "platform": p.platform_id,
            "name": p.display_name,
            "status": p.health_status or "healthy",
            "slots": t_map.get(p.platform_id, ["idle"] * 24),
        }
        for p in providers
        if p.is_enabled
    ]
    return web.json_response({"ok": True, "service": get_settings().APP_NAME, "providers": items})


async def handle_public_status_page(request: web.Request) -> web.Response:
    """Lightweight public HTML Status Page reusing compute_provider_timeline_24h."""
    from html import escape

    from bot.db.repositories.session_repo import SessionPoolRepository
    from bot.services.reports_service import compute_provider_timeline_24h

    sf = request.app["session_factory"]
    async with sf() as session:
        providers = [p for p in await SessionPoolRepository(session).list_providers() if p.is_enabled]
        timeline = await compute_provider_timeline_24h(session)
    t_map = {row["platform"]: row["slots"] for row in timeline}
    slot_colors = {"ok": "#34d399", "warn": "#fbbf24", "down": "#fb7185", "idle": "#334155"}
    status_fa = {"healthy": "سالم", "degraded": "ناپایدار", "down": "اختلال"}
    rows_html = []
    for p in providers:
        st = p.health_status or "healthy"
        bars = "".join(
            f'<span style="flex:1;height:14px;border-radius:3px;background:{slot_colors.get(s, "#334155")}"></span>'
            for s in t_map.get(p.platform_id, ["idle"] * 24)
        )
        rows_html.append(
            f'<div style="background:#162034;border:1px solid #334155;border-radius:16px;padding:12px 14px;margin-bottom:10px">'
            f'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px">'
            f'<strong>{escape(p.display_name)}</strong>'
            f'<span style="color:{slot_colors.get("ok" if st == "healthy" else "down" if st == "down" else "warn")};font-weight:700">'
            f'{status_fa.get(st, st)}</span></div>'
            f'<div style="display:flex;gap:3px;direction:ltr">{bars}</div></div>'
        )
    page = (
        f'<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8">'
        f'<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>{escape(get_settings().APP_NAME)} — وضعیت سرویس‌ها</title></head>'
        f'<body style="margin:0;background:#070c17;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px 16px">'
        f'<div style="max-width:560px;margin:0 auto">'
        f'<h1 style="font-size:20px;margin:0 0 6px">{escape(get_settings().APP_NAME)} — وضعیت 24 ساعته سرویس‌ها</h1>'
        f'<p style="color:#a3b3c9;font-size:12px;margin:0 0 18px">سبز: سالم • زرد: ناپایدار • قرمز: اختلال • خاکستری: بدون درخواست</p>'
        f'{"".join(rows_html)}</div></body></html>'
    )
    return web.Response(text=page, content_type="text/html")


async def handle_metrics(request: web.Request) -> web.Response:
    """Prometheus text metrics endpoint protected by StoreSettings.metrics_token when configured."""
    import hmac

    from sqlalchemy import case, func, select

    from bot.db.models import DownloadJob, TopupRequest, User, UserSubscription
    from bot.services.app_settings_service import get_store_settings

    sf = request.app["session_factory"]
    async with sf() as session:
        store = await get_store_settings(session)
        token = store.metrics_token.strip()
        if not token:
            return web.Response(text="Metrics disabled (configure metrics_token)", status=403)
        auth_hdr = request.headers.get("Authorization", "")
        supplied = auth_hdr.removeprefix("Bearer ").strip() if auth_hdr.startswith("Bearer ") else ""
        if not supplied or not hmac.compare_digest(supplied, token):
            return web.Response(text="Unauthorized", status=401)
        total_users = int((await session.execute(select(func.count(User.id)))).scalar_one() or 0)
        active_subs = int(
            (await session.execute(select(func.count(UserSubscription.id)).where(UserSubscription.status == "active"))).scalar_one()
            or 0
        )
        pending_topups = int(
            (await session.execute(select(func.count(TopupRequest.id)).where(TopupRequest.status == "pending"))).scalar_one()
            or 0
        )
        job_counts = (
            await session.execute(
                select(
                    func.coalesce(
                        func.sum(
                            case(
                                (DownloadJob.status.in_(("queued", "downloading", "converting", "uploading")), 1),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                    func.coalesce(func.sum(case((DownloadJob.status == "done", 1), else_=0)), 0),
                )
            )
        ).one()
        queued_jobs = int(job_counts[0] or 0)
        done_jobs = int(job_counts[1] or 0)

    lines = [
        "# HELP mediapulse_users_total Total registered users",
        "# TYPE mediapulse_users_total gauge",
        f"mediapulse_users_total {total_users}",
        "# HELP mediapulse_active_subscriptions Active paid subscriptions",
        "# TYPE mediapulse_active_subscriptions gauge",
        f"mediapulse_active_subscriptions {active_subs}",
        "# HELP mediapulse_pending_topups Pending card-to-card topup requests",
        "# TYPE mediapulse_pending_topups gauge",
        f"mediapulse_pending_topups {pending_topups}",
        "# HELP mediapulse_jobs_active Active download jobs",
        "# TYPE mediapulse_jobs_active gauge",
        f"mediapulse_jobs_active {queued_jobs}",
        "# HELP mediapulse_jobs_done_total Completed download jobs",
        "# TYPE mediapulse_jobs_done_total counter",
        f"mediapulse_jobs_done_total {done_jobs}",
    ]
    return web.Response(text="\n".join(lines) + "\n", content_type="text/plain", charset="utf-8")


async def handle_spa_index(_: web.Request) -> web.StreamResponse:
    index_file = DIST_DIR / "index.html"
    if index_file.exists():
        return web.FileResponse(index_file)
    return web.Response(
        text="<h3>Frontend not built yet. Run: cd frontend && npm run build</h3>",
        content_type="text/html",
    )


async def handle_spa_admin(request: web.Request) -> web.StreamResponse:
    admin_file = DIST_DIR / "admin.html"
    if admin_file.exists():
        return web.FileResponse(admin_file)
    return await handle_spa_index(request)


async def handle_pwa_manifest(_: web.Request) -> web.StreamResponse:
    manifest = DIST_DIR / "manifest.webmanifest"
    if manifest.exists():
        return web.FileResponse(manifest, headers={"Content-Type": "application/manifest+json"})
    return web.json_response({"name": get_settings().APP_NAME, "display": "standalone", "start_url": "/"})


async def handle_pwa_sw(_: web.Request) -> web.StreamResponse:
    sw = DIST_DIR / "sw.js"
    if sw.exists():
        return web.FileResponse(sw, headers={"Content-Type": "application/javascript"})
    return web.Response(text="self.addEventListener('fetch', () => {});", content_type="application/javascript")


@web.middleware
async def api_error_middleware(request: web.Request, handler):
    try:
        return await handler(request)
    except web.HTTPException:
        raise
    except (json.JSONDecodeError, ValueError) as exc:
        if request.path.startswith("/api/"):
            return web.json_response({"ok": False, "error": f"درخواست نامعتبر است: {exc}"}, status=400)
        raise


@web.middleware
async def security_guard_middleware(request: web.Request, handler):
    """Block unauthenticated access to private user upload dirs and enforce is_banned on user APIs."""
    import re

    if request.path.startswith("/media/uploads/"):
        rel = request.path.removeprefix("/media/uploads/").lstrip("/")
        first_seg = rel.split("/", 1)[0]
        if re.fullmatch(r"\d+", first_seg):
            return web.json_response({"ok": False, "error": "Forbidden"}, status=403)
        return await handler(request)

    if request.path.startswith("/api/user/") and not request.path.startswith("/api/user/auth/"):
        from sqlalchemy import select

        from bot.db.models import User
        from bot.web.auth import get_request_user

        req_user = get_request_user(request)
        if req_user and req_user.get("id"):
            sf = request.app.get("session_factory")
            if sf is not None:
                from bot.web.auth import decode_web_session_payload

                auth_hdr = request.headers.get("Authorization", "")
                raw_web_tok = (
                    auth_hdr.removeprefix("WebToken ").strip()
                    if auth_hdr.startswith("WebToken ")
                    else (request.query.get("webToken", "") if request.method == "GET" else "")
                )
                async with sf() as session:
                    row = (
                        await session.execute(
                            select(User.is_banned, User.presets_json).where(User.telegram_id == int(req_user["id"]))
                        )
                    ).one_or_none()
                if row is not None:
                    is_banned, presets = row
                    if is_banned:
                        return web.json_response(
                            {"ok": False, "error": "حساب کاربری شما مسدود شده است."},
                            status=403,
                        )
                    if raw_web_tok:
                        payload = decode_web_session_payload(raw_web_tok)
                        if payload is not None:
                            tok_tv = int(payload.get("tv") or 0)
                            cur_tv = int((presets or {}).get("token_version") or 0) if isinstance(presets, dict) else 0
                            if tok_tv < cur_tv:
                                return web.json_response(
                                    {"ok": False, "error": "نشست وب شما لغو شده است. لطفاً دوباره وارد شوید."},
                                    status=401,
                                )
    return await handler(request)


def create_web_app(session_factory, bot, cache=None) -> web.Application:
    app = web.Application(
        middlewares=[cors_middleware, performance_middleware, security_guard_middleware, api_error_middleware]
    )
    app["session_factory"] = session_factory
    app["bot"] = bot
    app["cache"] = cache
    uploads_dir = Path("data/uploads")
    uploads_dir.mkdir(parents=True, exist_ok=True)
    app["uploads_dir"] = uploads_dir

    app.router.add_get("/health", handle_health)
    app.router.add_get("/api/public/status", handle_public_status_api)
    app.router.add_get("/status", handle_public_status_page)
    app.router.add_get("/metrics", handle_metrics)
    app.router.add_get("/manifest.webmanifest", handle_pwa_manifest)
    app.router.add_get("/sw.js", handle_pwa_sw)
    setup_user_routes(app)
    setup_admin_routes(app)
    setup_reseller_routes(app)

    app.router.add_static("/media/uploads/", uploads_dir, show_index=False)

    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.router.add_static("/assets/", assets_dir, show_index=False)

    fonts_dir = DIST_DIR / "fonts"
    if fonts_dir.exists():
        app.router.add_static("/fonts/", fonts_dir, show_index=False)

    app.router.add_get("/admin", handle_spa_admin)
    app.router.add_get("/admin/{tail:.*}", handle_spa_admin)
    app.router.add_get("/", handle_spa_index)
    app.router.add_get("/{tail:(?!api/|webhook/|health|metrics|status|media/).*}", handle_spa_index)
    return app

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
    if request.path.startswith("/assets/") and resp.status == 200:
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
    settings = get_settings()
    origin = request.headers.get("Origin", "").rstrip("/")
    allowed = origin in settings.trusted_origins_set or origin.startswith("http://localhost") or origin.startswith("http://127.0.0.1")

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


def create_web_app(session_factory, bot, cache=None) -> web.Application:
    app = web.Application(middlewares=[cors_middleware, performance_middleware, api_error_middleware])
    app["session_factory"] = session_factory
    app["bot"] = bot
    app["cache"] = cache

    app.router.add_get("/health", handle_health)
    app.router.add_get("/manifest.webmanifest", handle_pwa_manifest)
    app.router.add_get("/sw.js", handle_pwa_sw)
    setup_user_routes(app)
    setup_admin_routes(app)
    setup_reseller_routes(app)

    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.router.add_static("/assets/", assets_dir, show_index=False)

    fonts_dir = DIST_DIR / "fonts"
    if fonts_dir.exists():
        app.router.add_static("/fonts/", fonts_dir, show_index=False)

    app.router.add_get("/admin", handle_spa_admin)
    app.router.add_get("/admin/{tail:.*}", handle_spa_admin)
    app.router.add_get("/", handle_spa_index)
    app.router.add_get("/{tail:(?!api/|webhook/|health).*}", handle_spa_index)
    return app

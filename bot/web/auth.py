"""Telegram Mini App initData & standalone PWA /webcode HMAC authentication."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import parse_qsl

from aiohttp import web

from bot.config import get_settings

_WEB_OTP_STORE: dict[str, tuple[dict, float]] = {}
_WEB_OTP_FAILS: dict[str, tuple[int, float]] = {}
_WEB_OTP_MAX_ATTEMPTS = 5
_WEB_OTP_LOCKOUT_SECONDS = 300


def _prune_expired_otp_entries(now: float) -> None:
    if len(_WEB_OTP_STORE) > 512:
        for k in [key for key, (_, exp) in _WEB_OTP_STORE.items() if exp < now]:
            _WEB_OTP_STORE.pop(k, None)
    if len(_WEB_OTP_FAILS) > 512:
        for k in [key for key, (_, exp) in _WEB_OTP_FAILS.items() if exp < now]:
            _WEB_OTP_FAILS.pop(k, None)


async def _is_otp_locked(cache, client_key: str) -> bool:
    redis = getattr(cache, "redis", None)
    if redis is not None:
        raw = await redis.get(f"webcode_fail:{client_key}")
        try:
            return int(raw or 0) >= _WEB_OTP_MAX_ATTEMPTS
        except (TypeError, ValueError):
            return False
    entry = _WEB_OTP_FAILS.get(client_key)
    if entry and entry[1] >= time.time():
        return entry[0] >= _WEB_OTP_MAX_ATTEMPTS
    _WEB_OTP_FAILS.pop(client_key, None)
    return False


async def _record_otp_failure(cache, client_key: str) -> None:
    redis = getattr(cache, "redis", None)
    if redis is not None:
        key = f"webcode_fail:{client_key}"
        count = await redis.incr(key)
        if count == 1:
            await redis.expire(key, _WEB_OTP_LOCKOUT_SECONDS)
        return
    now = time.time()
    count, exp = _WEB_OTP_FAILS.get(client_key, (0, 0.0))
    if exp < now:
        _WEB_OTP_FAILS[client_key] = (1, now + _WEB_OTP_LOCKOUT_SECONDS)
    else:
        _WEB_OTP_FAILS[client_key] = (count + 1, exp)


async def _clear_otp_failures(cache, client_key: str) -> None:
    _WEB_OTP_FAILS.pop(client_key, None)
    redis = getattr(cache, "redis", None)
    if redis is not None:
        await redis.delete(f"webcode_fail:{client_key}")


async def issue_web_otp_code(cache, user_data: dict, ttl_seconds: int = 300) -> str:
    """Generate a 6-digit one-time login code for standalone PWA browser login."""
    _prune_expired_otp_entries(time.time())
    code = f"{secrets.randbelow(900000) + 100000}"
    if cache is not None and getattr(cache, "redis", None) is not None:
        await cache.set_json(f"webcode:{code}", user_data, ttl_seconds=ttl_seconds)
    else:
        _WEB_OTP_STORE[code] = (user_data, time.time() + ttl_seconds)
    return code


async def verify_web_otp_code(cache, raw_code: str, client_key: str = "global") -> dict | None:
    code = raw_code.strip()
    if not code or not code.isdigit() or len(code) != 6:
        await _record_otp_failure(cache, client_key)
        return None
    if await _is_otp_locked(cache, client_key):
        return None

    data: dict | None = None
    if cache is not None and getattr(cache, "redis", None) is not None:
        pop_fn = getattr(cache, "pop_json", None)
        if callable(pop_fn):
            data = await pop_fn(f"webcode:{code}")
        else:
            data = await cache.get_json(f"webcode:{code}")
            if data:
                await cache.delete(f"webcode:{code}")
    else:
        entry = _WEB_OTP_STORE.pop(code, None)
        if entry and entry[1] >= time.time():
            data = entry[0]

    if data:
        await _clear_otp_failures(cache, client_key)
        return data
    await _record_otp_failure(cache, client_key)
    return None


async def read_part_limited(part, max_bytes: int, err_msg: str = "حجم فایل زیاد است.") -> bytes:
    """Stream multipart field chunks with an explicit upper bound to prevent memory exhaustion."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await part.read_chunk(size=65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(err_msg)
        chunks.append(chunk)
    return b"".join(chunks)


def create_web_session_token(user_data: dict, ttl_seconds: int = 7 * 86400, token_version: int = 0) -> str:
    payload = {
        "user": user_data,
        "exp": int(time.time()) + ttl_seconds,
        "tv": int(token_version or 0),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    secret = get_settings().SESSION_ENCRYPTION_KEY.encode("utf-8")
    sig = hmac.new(secret, b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def decode_web_session_payload(token: str) -> dict | None:
    if "." not in token:
        return None
    b64, sig = token.rsplit(".", 1)
    secret = get_settings().SESSION_ENCRYPTION_KEY.encode("utf-8")
    expected = hmac.new(secret, b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return None
    try:
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def verify_web_session_token(token: str) -> dict | None:
    payload = decode_web_session_payload(token)
    return payload.get("user") if payload else None


def verify_telegram_init_data(init_data: str, bot_token: str, max_age_seconds: int = 86400) -> dict | None:
    """Validate Telegram WebApp initData signature and return parsed user dict or None."""
    if not init_data or not bot_token:
        return None
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        return None

    auth_date_raw = pairs.get("auth_date", "0")
    if not auth_date_raw.isdigit():
        return None
    auth_ts = int(auth_date_raw)
    now_ts = time.time()
    if now_ts - auth_ts > max_age_seconds or auth_ts > now_ts + 300:
        return None

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, data_check_string.encode("utf-8"), hashlib.sha256).hexdigest()

    if not hmac.compare_digest(received_hash, expected_hash):
        return None

    user_raw = pairs.get("user")
    if not user_raw:
        return None
    try:
        return json.loads(user_raw)
    except json.JSONDecodeError:
        return None


def _allows_query_auth(request: web.Request) -> bool:
    return request.method == "GET" and request.path.endswith(("/stream", "/events", "/download"))


def get_request_user(request: web.Request) -> dict | None:
    auth_hdr = request.headers.get("Authorization", "")
    if auth_hdr.startswith("WebToken "):
        user = verify_web_session_token(auth_hdr.removeprefix("WebToken ").strip())
        if user:
            return user
    init_data = request.headers.get("X-Telegram-Init-Data", "")
    if not init_data and _allows_query_auth(request):
        web_q = request.query.get("webToken", "")
        if web_q:
            user = verify_web_session_token(web_q)
            if user:
                return user
        init_data = request.query.get("initData", "")
    if not init_data:
        return None
    return verify_telegram_init_data(init_data, get_settings().BOT_TOKEN)


def require_user(request: web.Request) -> dict:
    user = get_request_user(request)
    if not user or not user.get("id"):
        raise web.HTTPUnauthorized(
            text=json.dumps({"ok": False, "error": "Unauthorized"}),
            content_type="application/json",
        )
    return user


def require_admin(request: web.Request) -> dict:
    user = require_user(request)
    if int(user["id"]) not in get_settings().ADMIN_IDS:
        raise web.HTTPForbidden(
            text=json.dumps({"ok": False, "error": "Admin access required"}),
            content_type="application/json",
        )
    return user


async def resolve_request_admin_role(request: web.Request, user_id: int) -> str | None:
    """Resolve effective admin RBAC role from .env ADMIN_IDS or delegated StoreSettings."""
    from bot.services.app_settings_service import get_store_settings, resolve_admin_role

    env_ids = get_settings().ADMIN_IDS
    if user_id in env_ids:
        return "superadmin"
    sf = request.app.get("session_factory")
    if sf is None:
        return None
    async with sf() as session:
        store = await get_store_settings(session)
    return resolve_admin_role(user_id, env_admin_ids=env_ids, delegated_roles=store.admin_roles)


async def require_admin_access(request: web.Request, scope: str | None = None) -> dict:
    """Enforce admin RBAC (superadmin from .env or delegated finance/support sub-admin)."""
    from bot.services.app_settings_service import has_admin_permission

    user = require_user(request)
    role = await resolve_request_admin_role(request, int(user["id"]))
    if not has_admin_permission(role, scope):
        raise web.HTTPForbidden(
            text=json.dumps({"ok": False, "error": "Admin access required"}),
            content_type="application/json",
        )
    return {**user, "admin_role": role}

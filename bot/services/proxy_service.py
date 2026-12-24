"""Smart rotating proxy pool with async health checking stored in AppSetting."""
from __future__ import annotations

import asyncio
import ipaddress
import re
import time
import uuid
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import AppSetting
from bot.services.app_settings_service import get_cached_store_settings, get_store_settings

PROXY_SETTING_KEY = "proxy_pool"
PROXY_HISTORY_KEY = "proxy_latency_history"
AUTO_PROXY_CFG_KEY = "auto_proxy_config"
_RR_INDEX = 0
_HOST_PORT_RE = re.compile(
    r"^(?:(?P<scheme>socks5h?|https?)://)?(?P<host>(?:\d{1,3}\.){3}\d{1,3}|[A-Za-z0-9.-]+):(?P<port>\d{2,5})$"
)
_IP_BLOCK_MARKERS = (
    "429",
    "too many requests",
    "not a bot",
    "sign in to confirm",
    "rate limit",
    "rate-limit",
    "http error 403",
    "forbidden",
    "checkpoint",
    "challenge",
    "proxyerror",
    "timed out",
    "timeout",
    "connection reset",
    "connection refused",
    "connection aborted",
    "unable to download webpage",
    "ssl",
    "eof occurred",
    "http error 5",
    "502",
    "503",
    "504",
    "network is unreachable",
    "broken pipe",
)

_AUTH_SESSION_MARKERS = (
    "login_required",
    "login required",
    "checkpoint",
    "challenge",
    "suspended",
    "cookies",
    "not logged in",
    "sign in to confirm",
    "http error 401",
    "unauthorized",
)


def is_ip_block_error(error_text: str | None) -> bool:
    """Detect upstream rate-limits, anti-bot gates, timeouts, and proxy failures eligible for failover."""
    low = (error_text or "").lower()
    return any(marker in low for marker in _IP_BLOCK_MARKERS)


def is_auth_or_session_error(error_text: str | None) -> bool:
    """Detect expired cookies, login walls, or checkpointed session failures."""
    low = (error_text or "").lower()
    return any(marker in low for marker in _AUTH_SESSION_MARKERS)


async def list_proxies(session: AsyncSession) -> list[dict]:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == PROXY_SETTING_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value_json, dict):
        return []
    return list(row.value_json.get("proxies") or [])


async def _save_proxies(session: AsyncSession, proxies: list[dict]) -> None:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == PROXY_SETTING_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=PROXY_SETTING_KEY, value_json={"proxies": proxies}))
    else:
        row.value_json = {"proxies": proxies}
    await session.flush()


async def add_proxy(session: AsyncSession, url: str, label: str = "") -> dict:
    clean = url.strip()
    if not clean.startswith(("http://", "https://", "socks5://", "socks5h://")):
        raise ValueError("فرمت پروکسی باید با http:// یا socks5:// شروع شود.")
    proxies = await list_proxies(session)
    item = {
        "id": uuid.uuid4().hex[:8],
        "url": clean[:255],
        "label": (label.strip() or clean.split("@")[-1])[:48],
        "is_active": True,
        "healthy": True,
        "latency_ms": None,
        "failures": 0,
    }
    proxies.append(item)
    await _save_proxies(session, proxies)
    return item


async def delete_proxy(session: AsyncSession, proxy_id: str) -> bool:
    proxies = await list_proxies(session)
    filtered = [p for p in proxies if p.get("id") != proxy_id]
    if len(filtered) == len(proxies):
        return False
    await _save_proxies(session, filtered)
    return True


async def check_proxy_health(session: AsyncSession, proxy_id: str) -> dict | None:
    proxies = await list_proxies(session)
    target = next((p for p in proxies if p.get("id") == proxy_id), None)
    if target is None:
        return None
    t0 = time.monotonic()
    err_detail = ""
    try:
        async with httpx.AsyncClient(proxy=target["url"], timeout=8.0) as client:
            resp = await client.get("https://api.telegram.org")
            ok = resp.status_code < 500
            if not ok:
                err_detail = f"HTTP {resp.status_code}"
    except Exception as exc:
        ok = False
        err_detail = str(exc)[:100]
    target["healthy"] = ok
    target["latency_ms"] = int((time.monotonic() - t0) * 1000) if ok else None
    target["failures"] = 0 if ok else int(target.get("failures") or 0) + 1
    target["last_error"] = "" if ok else err_detail
    await _save_proxies(session, proxies)
    await _append_latency_sample(
        session,
        proxy_id=proxy_id,
        label=str(target.get("label") or proxy_id),
        healthy=ok,
        latency_ms=target["latency_ms"],
    )
    return target


async def get_proxy_latency_history(session: AsyncSession) -> list[dict]:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == PROXY_HISTORY_KEY))).scalar_one_or_none()
    if row is None or not isinstance(row.value_json, dict):
        return []
    return list(row.value_json.get("samples") or [])


async def _append_latency_sample(
    session: AsyncSession,
    *,
    proxy_id: str,
    label: str,
    healthy: bool,
    latency_ms: int | None,
) -> None:
    samples = await get_proxy_latency_history(session)
    samples.append({
        "ts": datetime.now(timezone.utc).strftime("%H:%M:%S"),
        "proxy_id": proxy_id,
        "label": label[:32],
        "healthy": healthy,
        "latency_ms": latency_ms or 0,
    })
    samples = samples[-30:]
    row = (await session.execute(select(AppSetting).where(AppSetting.key == PROXY_HISTORY_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=PROXY_HISTORY_KEY, value_json={"samples": samples}))
    else:
        row.value_json = {"samples": samples}
    await session.flush()


async def run_server_speedtest(session: AsyncSession) -> dict:
    """Measure direct Telegram API latency + check all configured proxies and record history."""
    t0 = time.monotonic()
    direct_ok = True
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get("https://api.telegram.org")
            direct_ok = resp.status_code < 500
    except Exception:
        direct_ok = False
    direct_ms = int((time.monotonic() - t0) * 1000) if direct_ok else 0
    await _append_latency_sample(
        session,
        proxy_id="direct",
        label="Direct Server",
        healthy=direct_ok,
        latency_ms=direct_ms,
    )
    checked = []
    for p in await list_proxies(session):
        res = await check_proxy_health(session, p["id"])
        if res is not None:
            checked.append(res)
    history = await get_proxy_latency_history(session)
    return {
        "direct_healthy": direct_ok,
        "direct_latency_ms": direct_ms,
        "proxies": checked,
        "history": history,
    }


def _proxy_platform_score(proxy: dict, platform: str) -> float:
    """Laplace-smoothed success rate for a platform (0.5 neutral prior for untested proxies)."""
    stats = proxy.get("platform_stats")
    if not isinstance(stats, dict):
        return 0.5
    entry = stats.get(platform)
    if not isinstance(entry, dict):
        return 0.5
    ok = max(0, int(entry.get("ok") or 0))
    fail = max(0, int(entry.get("fail") or 0))
    return (ok + 1.0) / (ok + fail + 2.0)


async def acquire_healthy_proxy(
    session: AsyncSession,
    *,
    exclude_urls: set[str] | None = None,
    platform: str | None = None,
) -> str | None:
    """Return next healthy rotating proxy URL (platform-scored when stats exist, else Round-Robin)."""
    global _RR_INDEX
    now_ts = time.time()
    excluded = {u.strip() for u in (exclude_urls or set()) if u and u.strip()}
    proxies = await list_proxies(session)
    candidates: list[dict] = []
    recovered = False

    for p in proxies:
        if not p.get("is_active", True):
            continue
        url = str(p.get("url") or "").strip()
        if not url or url in excluded:
            continue
        cooldown_until = float(p.get("cooldown_until") or 0)
        if not p.get("healthy", True):
            if cooldown_until and now_ts >= cooldown_until:
                p["healthy"] = True
                p["cooldown_until"] = 0
                recovered = True
            else:
                continue
        candidates.append(p)

    if recovered:
        await _save_proxies(session, proxies)

    if candidates:
        plat = (platform or "").strip().lower()
        if plat and any(isinstance((c.get("platform_stats") or {}).get(plat), dict) for c in candidates):
            ranked = sorted(candidates, key=lambda c: _proxy_platform_score(c, plat), reverse=True)
            best_score = _proxy_platform_score(ranked[0], plat)
            top_tier = [c for c in ranked if abs(_proxy_platform_score(c, plat) - best_score) < 0.08]
            chosen = top_tier[_RR_INDEX % len(top_tier)]
        else:
            chosen = candidates[_RR_INDEX % len(candidates)]
        _RR_INDEX += 1
        return str(chosen["url"])

    store = await get_store_settings(session)
    for fallback_url in (
        store.warp_proxy_url.strip(),
        store.outbound_proxy_url.strip(),
        store.opera_proxy_url.strip(),
        store.psiphon_proxy_url.strip(),
        store.windscribe_proxy_url.strip(),
        store.nordvpn_proxy_url.strip(),
        store.hideme_proxy_url.strip(),
        store.hideme2_proxy_url.strip(),
        store.lantern_proxy_url.strip(),
        store.geph_proxy_url.strip(),
    ):
        if fallback_url and fallback_url not in excluded:
            return fallback_url
    return None


async def report_proxy_outcome(
    session: AsyncSession,
    proxy_url: str | None,
    *,
    success: bool,
    error_msg: str = "",
    platform: str | None = None,
) -> bool:
    """Circuit-breaker feedback: track per-platform success/failure stats and quarantine blocked proxies."""
    if not proxy_url:
        return False
    clean = proxy_url.strip()
    proxies = await list_proxies(session)
    target = next((p for p in proxies if str(p.get("url") or "").strip() == clean), None)
    if target is None:
        return False

    changed = False
    plat = (platform or "").strip().lower()
    if plat:
        pstats = dict(target.get("platform_stats") or {})
        entry = dict(pstats.get(plat) or {})
        key = "ok" if success else "fail"
        entry[key] = min(10_000, max(0, int(entry.get(key) or 0)) + 1)
        pstats[plat] = entry
        target["platform_stats"] = pstats
        changed = True
    if success:
        if not target.get("healthy", True) or target.get("failures") or target.get("cooldown_until"):
            target["healthy"] = True
            target["failures"] = 0
            target["cooldown_until"] = 0
            changed = True
    else:
        fails = int(target.get("failures") or 0) + 1
        store = await get_store_settings(session)
        base_cd = max(30, int(store.proxy_cooldown_seconds))
        cd_sec = min(base_cd * min(fails, 6), 3600)
        target["failures"] = fails
        target["healthy"] = False
        target["cooldown_until"] = time.time() + cd_sec
        target["last_error"] = (error_msg or "proxy failure")[:120]
        changed = True

    if changed:
        await _save_proxies(session, proxies)
    return True


def _parse_proxy_candidates(raw_text: str, default_scheme: str = "socks5") -> list[str]:
    """Parse raw proxy list lines into validated public proxy URLs."""
    urls: list[str] = []
    seen: set[str] = set()
    for line in (raw_text or "").splitlines():
        token = line.strip().split()[0] if line.strip() else ""
        if not token or token.startswith("#"):
            continue
        m = _HOST_PORT_RE.match(token)
        if not m:
            continue
        host = m.group("host").lower()
        port = int(m.group("port"))
        if port <= 0 or port > 65535 or host in ("localhost", "0.0.0.0"):  # nosec B104
            continue
        try:
            ip = ipaddress.ip_address(host)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
                continue
        except ValueError:
            pass
        scheme = (m.group("scheme") or default_scheme).lower()
        if scheme not in ("http", "https", "socks5", "socks5h"):
            continue
        full = f"{scheme}://{host}:{port}"
        if full not in seen:
            seen.add(full)
            urls.append(full)
    return urls


async def get_auto_proxy_config(session: AsyncSession) -> dict:
    row = (await session.execute(select(AppSetting).where(AppSetting.key == AUTO_PROXY_CFG_KEY))).scalar_one_or_none()
    settings = get_settings()
    store = await get_store_settings(session)
    if row is None or not isinstance(row.value_json, dict):
        return {
            "enabled": bool(settings.AUTO_PROXY_FETCH_ENABLED),
            "warp_proxy_url": store.warp_proxy_url.strip(),
            "max_pool": int(settings.AUTO_PROXY_MAX_POOL),
        }
    return {
        "enabled": bool(row.value_json.get("enabled", settings.AUTO_PROXY_FETCH_ENABLED)),
        "warp_proxy_url": str(row.value_json.get("warp_proxy_url") or store.warp_proxy_url).strip(),
        "max_pool": max(3, min(30, int(row.value_json.get("max_pool") or settings.AUTO_PROXY_MAX_POOL))),
    }


async def set_auto_proxy_config(
    session: AsyncSession,
    *,
    enabled: bool,
) -> dict:
    cfg = await get_auto_proxy_config(session)
    cfg["enabled"] = bool(enabled)
    row = (await session.execute(select(AppSetting).where(AppSetting.key == AUTO_PROXY_CFG_KEY))).scalar_one_or_none()
    if row is None:
        session.add(AppSetting(key=AUTO_PROXY_CFG_KEY, value_json=cfg))
    else:
        row.value_json = cfg
    await session.flush()
    return cfg


async def check_warp_status(warp_url: str | None = None, *, session: AsyncSession | None = None) -> dict:
    """Verify Cloudflare WARP SOCKS5/HTTP tunnel connectivity and warp=on state."""
    fallback_warp = (
        (await get_store_settings(session)).warp_proxy_url
        if session is not None
        else get_cached_store_settings().warp_proxy_url
    )
    proxy = (warp_url or fallback_warp).strip()
    if not proxy:
        return {
            "configured": False,
            "active": False,
            "warp": "off",
            "ip": "",
            "colo": "",
            "latency_ms": None,
            "proxy_url": "",
        }
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(proxy=proxy, timeout=6.0) as client:
            resp = await client.get("https://www.cloudflare.com/cdn-cgi/trace")
            resp.raise_for_status()
            fields: dict[str, str] = {}
            for line in resp.text.splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    fields[k.strip()] = v.strip()
            warp_state = fields.get("warp", "off")
            return {
                "configured": True,
                "active": warp_state in ("on", "plus"),
                "warp": warp_state,
                "ip": fields.get("ip", ""),
                "colo": fields.get("colo", ""),
                "latency_ms": int((time.monotonic() - t0) * 1000),
                "proxy_url": proxy,
            }
    except Exception as exc:
        return {
            "configured": True,
            "active": False,
            "warp": "error",
            "ip": "",
            "colo": "",
            "latency_ms": None,
            "proxy_url": proxy,
            "error": str(exc)[:120],
        }


NATIVE_TUNNEL_DEFAULTS: dict[str, tuple[str, str]] = {
    "warp": ("Cloudflare WARP", "socks5://warp:1080"),
    "opera": ("Opera Proxy", "http://opera-proxy:18080"),
    "psiphon": ("Psiphon Tunnel", "socks5://psiphon:1080"),
    "windscribe": ("Windscribe VPN", "http://windscribe:8888"),
    "nordvpn": ("NordVPN", "http://nordvpn:8888"),
    "hideme": ("Hide.me VPN 1", "socks5://hideme:1080"),
    "hideme2": ("Hide.me VPN 2", "socks5://hideme-2:1080"),
    "lantern": ("Lantern", "socks5://lantern:1080"),
    "geph": ("Geph5", "socks5://geph:9909"),
    "gluetun": ("Gluetun VPN (Proton/1)", "http://gluetun:8888"),
    "gluetun2": ("Gluetun VPN 2", "http://gluetun-2:8888"),
}

_NATIVE_TUNNEL_MARKERS: dict[str, str] = {
    "warp": "warp:",
    "opera": "opera-proxy:",
    "psiphon": "psiphon:",
    "windscribe": "windscribe:",
    "nordvpn": "nordvpn:",
    "hideme": "hideme:",
    "hideme2": "hideme-2:",
    "lantern": "lantern:",
    "geph": "geph:",
    "gluetun": "gluetun:",
    "gluetun2": "gluetun-2:",
}


def _store_tunnel_urls(store) -> dict[str, str]:
    return {
        "warp": store.warp_proxy_url.strip(),
        "opera": store.opera_proxy_url.strip(),
        "psiphon": store.psiphon_proxy_url.strip(),
        "windscribe": store.windscribe_proxy_url.strip(),
        "nordvpn": store.nordvpn_proxy_url.strip(),
        "hideme": store.hideme_proxy_url.strip(),
        "hideme2": store.hideme2_proxy_url.strip(),
        "lantern": store.lantern_proxy_url.strip(),
        "geph": store.geph_proxy_url.strip(),
        "gluetun": store.outbound_proxy_url.strip(),
        "gluetun2": getattr(store, "gluetun2_proxy_url", "").strip(),
    }


async def _probe_native_tunnel(tunnel_id: str, label: str, url: str, default_url: str) -> dict:
    clean = (url or "").strip()
    if not clean:
        return {
            "id": tunnel_id,
            "label": label,
            "configured": False,
            "active": False,
            "url": "",
            "default_url": default_url,
            "ip": "",
            "latency_ms": None,
        }
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(proxy=clean, timeout=8.0) as client:
            resp = await client.get("https://www.cloudflare.com/cdn-cgi/trace")
            resp.raise_for_status()
            fields = dict(line.split("=", 1) for line in resp.text.splitlines() if "=" in line)
            return {
                "id": tunnel_id,
                "label": label,
                "configured": True,
                "active": True,
                "url": clean,
                "default_url": default_url,
                "ip": fields.get("ip", "").strip(),
                "latency_ms": int((time.monotonic() - t0) * 1000),
            }
    except Exception as exc:
        return {
            "id": tunnel_id,
            "label": label,
            "configured": True,
            "active": False,
            "url": clean,
            "default_url": default_url,
            "ip": "",
            "latency_ms": None,
            "error": str(exc)[:120],
        }


async def check_native_tunnels_status(
    *,
    session: AsyncSession | None = None,
    probe_defaults: bool = False,
) -> list[dict]:
    """Probe native sidecar tunnels (WARP, Opera Proxy, Psiphon, Gluetun 1/2) concurrently."""
    store = await get_store_settings(session) if session is not None else get_cached_store_settings()
    pool_urls: list[str] = []
    if session is not None:
        pool_urls = [str(p.get("url") or "").strip() for p in await list_proxies(session) if p.get("url")]

    def _find_pool_url(host_marker: str) -> str:
        return next((u for u in pool_urls if host_marker in u.lower()), "")

    env_urls = _store_tunnel_urls(store)
    configured_map = {
        tid: env_urls[tid] or _find_pool_url(_NATIVE_TUNNEL_MARKERS[tid])
        for tid in NATIVE_TUNNEL_DEFAULTS
    }
    tasks = []
    for tid, (label, default_url) in NATIVE_TUNNEL_DEFAULTS.items():
        target_url = configured_map[tid] or (default_url if probe_defaults else "")
        tasks.append(_probe_native_tunnel(tid, label, target_url, default_url))
    return list(await asyncio.gather(*tasks))


async def quick_register_native_tunnel(session: AsyncSession, tunnel_id: str, custom_url: str = "") -> dict:
    """Register a native sidecar proxy (WARP / Opera / Psiphon / Windscribe / NordVPN / Gluetun) into the pool."""
    tid = (tunnel_id or "").strip().lower()
    if tid not in NATIVE_TUNNEL_DEFAULTS:
        raise ValueError("شناسه تونل معتبر نیست.")
    label, default_url = NATIVE_TUNNEL_DEFAULTS[tid]
    store = await get_store_settings(session)
    env_url = _store_tunnel_urls(store)[tid]
    target_url = (custom_url or env_url or default_url).strip()

    proxies = await list_proxies(session)
    existing = next((p for p in proxies if str(p.get("url") or "").strip() == target_url), None)
    if existing is not None:
        return existing
    item = await add_proxy(session, target_url, label=label)
    await check_proxy_health(session, item["id"])
    return item


async def _probe_candidate_proxy(candidate_url: str, sem: asyncio.Semaphore) -> tuple[str, int] | None:
    async with sem:
        t0 = time.monotonic()
        try:
            async with httpx.AsyncClient(proxy=candidate_url, timeout=4.5) as client:
                resp = await client.get("https://api.telegram.org")
                if resp.status_code < 500:
                    return candidate_url, int((time.monotonic() - t0) * 1000)
        except Exception:
            return None
    return None


async def auto_fetch_and_verify_proxies(
    session: AsyncSession,
    *,
    feed_urls: list[str] | None = None,
    max_candidates: int = 36,
    max_keep: int | None = None,
) -> dict:
    """Harvest proxies from public/custom feeds, probe latency concurrently, and refresh healthy auto pool."""
    from bot.downloaders.providers.direct_file import (
        _assert_safe_redirect_target,
        is_safe_public_url,
    )

    settings = get_settings()
    sources = feed_urls or [u.strip() for u in settings.PROXY_FEED_URLS.split(",") if u.strip()]
    keep_limit = max(3, int(max_keep or settings.AUTO_PROXY_MAX_POOL))

    raw_candidates: list[str] = []
    seen: set[str] = set()
    async with httpx.AsyncClient(
        timeout=10.0,
        follow_redirects=True,
        event_hooks={"request": [_assert_safe_redirect_target]},
    ) as client:
        for src in sources:
            if not await asyncio.to_thread(is_safe_public_url, src):
                continue
            default_scheme = "http" if ("protocol=http" in src.lower() or "http.txt" in src.lower()) else "socks5"
            try:
                resp = await client.get(src, headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"})
                if resp.status_code >= 400:
                    continue
                for cand in _parse_proxy_candidates(resp.text, default_scheme=default_scheme):
                    if cand not in seen:
                        seen.add(cand)
                        raw_candidates.append(cand)
                    if len(raw_candidates) >= max_candidates:
                        break
            except Exception:
                continue
            if len(raw_candidates) >= max_candidates:
                break

    sem = asyncio.Semaphore(12)
    probes = await asyncio.gather(*[_probe_candidate_proxy(u, sem) for u in raw_candidates])
    verified = sorted([r for r in probes if r is not None], key=lambda item: item[1])

    existing = await list_proxies(session)
    manual_proxies = [p for p in existing if p.get("source") != "auto"]
    existing_urls = {str(p.get("url") or "").strip() for p in manual_proxies}

    auto_entries: list[dict] = []
    for cand_url, latency_ms in verified[:keep_limit]:
        if cand_url in existing_urls:
            continue
        auto_entries.append(
            {
                "id": uuid.uuid4().hex[:8],
                "url": cand_url,
                "label": f"Auto-{cand_url.split('://', 1)[-1]}",
                "source": "auto",
                "is_active": True,
                "healthy": True,
                "latency_ms": latency_ms,
                "failures": 0,
            }
        )

    merged = [*manual_proxies, *auto_entries]
    await _save_proxies(session, merged)
    warp_status = await check_warp_status(session=session)
    return {
        "fetched_candidates": len(raw_candidates),
        "verified_count": len(auto_entries),
        "total_pool": len(merged),
        "sources": sources,
        "proxies": merged,
        "warp": warp_status,
    }

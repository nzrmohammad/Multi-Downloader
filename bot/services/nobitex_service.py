"""Live Iranian crypto exchange rate fetcher (Nobitex/Wallex) & anti-spike auto-sync."""
from __future__ import annotations

import logging
import time
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from bot.services.app_settings_service import get_store_settings, update_store_settings

logger = logging.getLogger(__name__)

_RATES_CACHE: dict[str, Any] = {}
_RATES_CACHE_TS: float = 0.0


async def fetch_live_crypto_rates(*, force_refresh: bool = False) -> dict[str, Any]:
    """Fetch live USDT, TON, and TRX prices in Toman from Nobitex with Wallex fallback."""
    global _RATES_CACHE, _RATES_CACHE_TS
    now = time.monotonic()
    if not force_refresh and _RATES_CACHE and (now - _RATES_CACHE_TS < 60.0):
        return _RATES_CACHE

    rates: dict[str, dict[str, Any]] = {
        "usdt": {"price": None, "source": ""},
        "ton": {"price": None, "source": ""},
        "trx": {"price": None, "source": ""},
    }
    errors: list[str] = []

    headers = {
        "User-Agent": "MediaPulse/1.0",
        "Accept": "application/json",
    }

    async with httpx.AsyncClient(timeout=8.0, headers=headers) as client:
        # 1. Nobitex market stats (prices in Rials -> divide by 10 for Toman)
        try:
            resp = await client.get("https://apiv2.nobitex.ir/market/stats")
            if resp.status_code == 200:
                stats = (resp.json() or {}).get("stats") or {}
                for coin, keys in (
                    ("usdt", ("usdt-rls",)),
                    ("ton", ("ton-rls", "gram-rls")),
                    ("trx", ("trx-rls",)),
                ):
                    for k in keys:
                        info = stats.get(k)
                        if info and not info.get("isClosed") and info.get("latest"):
                            price_toman = int(float(info["latest"]) // 10)
                            if price_toman > 0:
                                rates[coin] = {"price": price_toman, "source": "نوبیتکس"}
                                break
        except Exception as exc:
            errors.append(f"nobitex: {exc}")

        # 2. Wallex fallback for any missing coin
        if any(v["price"] is None for v in rates.values()):
            try:
                resp = await client.get("https://api.wallex.ir/v1/markets")
                if resp.status_code == 200:
                    symbols = ((resp.json() or {}).get("result") or {}).get("symbols") or {}
                    for coin, sym_keys in (
                        ("usdt", ("USDTTMN", "USDTIRT")),
                        ("ton", ("TONTMN", "TONIRT")),
                        ("trx", ("TRXTMN", "TRXIRT")),
                    ):
                        if rates[coin]["price"] is not None:
                            continue
                        for sk in sym_keys:
                            item = symbols.get(sk)
                            last_p = (((item or {}).get("stats") or {}).get("lastPrice")) if item else None
                            if last_p:
                                p_val = int(float(last_p))
                                if sk.endswith("IRT"):
                                    p_val = p_val // 10
                                if p_val > 0:
                                    rates[coin] = {"price": p_val, "source": "والکس"}
                                    break
            except Exception as exc:
                errors.append(f"wallex: {exc}")

    ok = any(v["price"] is not None for v in rates.values())
    usdt_p = rates["usdt"]["price"]
    suggested_stars = int(round(usdt_p * 0.015)) if usdt_p else None
    payload: dict[str, Any] = {
        "ok": ok,
        "usdt": rates["usdt"],
        "ton": rates["ton"],
        "trx": rates["trx"],
        "suggested_stars_toman": suggested_stars,
        "errors": errors,
    }
    if ok:
        _RATES_CACHE = payload
        _RATES_CACHE_TS = now
        return payload
    if not force_refresh and _RATES_CACHE and (now - _RATES_CACHE_TS < 300.0):
        return _RATES_CACHE
    return {**payload, "error": "خطا در دریافت نرخ لحظه‌ای از صرافی‌ها"}


def _within_delta_guard(prev_val: int, next_val: int, max_delta_pct: int) -> bool:
    if prev_val <= 0:
        return True
    delta_pct = abs(next_val - prev_val) * 100.0 / prev_val
    return delta_pct <= float(max_delta_pct)


async def sync_crypto_rates_once(session: AsyncSession, *, force: bool = False) -> dict[str, Any]:
    """Update TON/TRX/USDT rates in StoreSettings from live market if enabled & within delta guard."""
    store = await get_store_settings(session)
    if not force and not store.crypto_auto_rate_sync_enabled:
        return {"ok": True, "skipped": True}

    live = await fetch_live_crypto_rates(force_refresh=True)
    if not live.get("ok"):
        return {"ok": False, "error": live.get("error", "rate_fetch_failed")}

    updates: dict[str, Any] = {}
    skipped_spike: list[str] = []
    guard = store.crypto_auto_rate_max_delta_pct

    for key, live_key in (
        ("usdt_rate_toman", "usdt"),
        ("ton_rate_toman", "ton"),
        ("trx_rate_toman", "trx"),
    ):
        new_price = (live.get(live_key) or {}).get("price")
        if not new_price or int(new_price) <= 0:
            continue
        prev_price = int(getattr(store, key, 0) or 0)
        if not force and not _within_delta_guard(prev_price, int(new_price), guard):
            skipped_spike.append(live_key.upper())
            continue
        updates[key] = int(new_price)

    if updates:
        await update_store_settings(session, updates)
    return {"ok": True, "updated": updates, "skipped_spike": skipped_spike, "live": live}

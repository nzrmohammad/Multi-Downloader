"""Cross-platform server telemetry & temp cache cleanup service."""
from __future__ import annotations

import asyncio
import ctypes
import os
import platform
import shutil
import time
from pathlib import Path

from bot.config import get_settings

_LAST_DISK_ALERT_AT: float | None = None


def _memory_stats_mb() -> tuple[int, int]:
    """Return (used_mb, total_mb) on Linux or Windows safely without extra packages."""
    sys_name = platform.system()
    if sys_name == "Linux":
        try:
            meminfo = Path("/proc/meminfo").read_text(encoding="utf-8")
            vals: dict[str, int] = {}
            for line in meminfo.splitlines():
                parts = line.split()
                if len(parts) >= 2 and parts[1].isdigit():
                    vals[parts[0].rstrip(":")] = int(parts[1])
            total_kb = vals.get("MemTotal", 0)
            avail_kb = vals.get("MemAvailable", vals.get("MemFree", 0))
            return max(0, (total_kb - avail_kb) // 1024), total_kb // 1024
        except Exception:
            return 0, 0

    if sys_name == "Windows":
        try:
            class MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat))  # type: ignore[attr-defined]
            total_mb = int(stat.ullTotalPhys // (1024 * 1024))
            used_mb = int((stat.ullTotalPhys - stat.ullAvailPhys) // (1024 * 1024))
            return used_mb, total_mb
        except Exception:
            return 0, 0
    return 0, 0


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total = sum(f.stat().st_size for f in path.rglob("*") if f.is_file())
    return round(total / (1024 * 1024), 2)


async def collect_server_telemetry(cache=None) -> dict:
    settings = get_settings()
    settings.temp_dir_path.mkdir(parents=True, exist_ok=True)
    disk = shutil.disk_usage(settings.temp_dir_path)
    mem_used_mb, mem_total_mb = await asyncio.to_thread(_memory_stats_mb)
    temp_mb = await asyncio.to_thread(_dir_size_mb, settings.temp_dir_path)
    load_1m = round(os.getloadavg()[0], 2) if hasattr(os, "getloadavg") else None

    redis_ok = False
    redis_client = getattr(cache, "redis", None)
    if redis_client is not None:
        try:
            redis_ok = bool(await redis_client.ping())
        except Exception:
            redis_ok = False

    return {
        "cpu_cores": os.cpu_count() or 1,
        "load_1m": load_1m,
        "ram_used_mb": mem_used_mb,
        "ram_total_mb": mem_total_mb,
        "disk_free_gb": round(disk.free / (1024**3), 2),
        "disk_used_pct": round((disk.used / max(disk.total, 1)) * 100, 1),
        "temp_dir_mb": temp_mb,
        "redis_connected": redis_ok,
    }


def cleanup_temp_dir_detailed(min_age_seconds: int = 300) -> tuple[int, float]:
    """Delete leftover temp job subdirectories/files older than min_age_seconds."""
    import time

    temp_dir = get_settings().temp_dir_path
    if not temp_dir.exists():
        return 0, 0.0
    cutoff = time.time() - max(0, min_age_seconds)
    before_mb = _dir_size_mb(temp_dir)
    removed = 0
    for entry in temp_dir.iterdir():
        try:
            if entry.stat().st_mtime > cutoff:
                continue
            if entry.is_dir():
                shutil.rmtree(entry, ignore_errors=True)
                removed += 1
            elif entry.is_file():
                entry.unlink(missing_ok=True)
                removed += 1
        except Exception:
            pass
    after_mb = _dir_size_mb(temp_dir)
    freed_mb = round(max(0.0, before_mb - after_mb), 2)
    return removed, freed_mb


def cleanup_temp_dir_now() -> int:
    """Delete leftover temp job subdirectories and return count removed."""
    removed, _ = cleanup_temp_dir_detailed()
    return removed


async def enforce_disk_guard(
    bot=None,
    *,
    threshold_pct: float = 85.0,
    max_age_minutes: int = 30,
) -> dict:
    """Purge stale temp job folders and notify admins if disk usage crosses threshold."""
    global _LAST_DISK_ALERT_AT
    settings = get_settings()
    settings.temp_dir_path.mkdir(parents=True, exist_ok=True)
    disk = shutil.disk_usage(settings.temp_dir_path)
    used_pct = round((disk.used / max(disk.total, 1)) * 100, 1)
    purged = 0

    if used_pct >= threshold_pct:
        cutoff = time.time() - (max_age_minutes * 60)
        for entry in settings.temp_dir_path.iterdir():
            try:
                if entry.is_dir() and entry.stat().st_mtime < cutoff:
                    shutil.rmtree(entry, ignore_errors=True)
                    purged += 1
            except Exception:
                pass

        now_ts = time.monotonic()
        if bot is not None and (_LAST_DISK_ALERT_AT is None or (now_ts - _LAST_DISK_ALERT_AT) >= 3600):
            from bot.services.admin_notifier import notify_admin_topic

            _LAST_DISK_ALERT_AT = now_ts
            await notify_admin_topic(
                bot,
                "ADMIN_TOPIC_ALERTS",
                f"🚨 <b>هشدار پر شدن فضای دیسک ({used_pct}٪)</b>\n"
                f"🧹 تعداد <b>{purged}</b> پوشه موقت قدیمی پاکسازی شد.\n"
                f"💾 فضای آزاد باقی‌مانده: <b>{round(disk.free / (1024**3), 2)} GB</b>",
            )

    return {"disk_used_pct": used_pct, "triggered": used_pct >= threshold_pct, "purged_dirs": purged}

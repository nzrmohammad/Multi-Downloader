"""Executive analytics, disk telemetry, and nightly admin summary reports."""
from __future__ import annotations

import csv
import io
import shutil
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.formatting import fmt_bytes, fmt_toman
from bot.config import get_settings
from bot.db.models import (
    CryptoInvoice,
    DownloadJob,
    MediaCache,
    Order,
    TopupRequest,
    User,
    UserSubscription,
    utcnow,
)
from bot.services.achievements_service import compute_user_badges


async def compute_analytics_summary(session: AsyncSession, days: int = 7) -> dict:
    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE)
    now_local = datetime.now(tz)
    start_local = (now_local - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    start_utc = start_local.astimezone(timezone.utc)

    total_users = int((await session.execute(select(func.count(User.id)))).scalar_one() or 0)
    active_subs = int(
        (
            await session.execute(
                select(func.count(UserSubscription.id)).where(
                    UserSubscription.status == "active",
                    UserSubscription.expires_at > utcnow(),
                )
            )
        ).scalar_one()
        or 0
    )
    total_revenue = int(
        (await session.execute(select(func.coalesce(func.sum(Order.amount), 0)))).scalar_one() or 0
    )
    approved_topups = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(TopupRequest.amount), 0)).where(TopupRequest.status == "approved")
            )
        ).scalar_one()
        or 0
    )

    jobs_rows = (
        await session.execute(
            select(DownloadJob.platform, DownloadJob.created_at, DownloadJob.file_size_bytes)
            .where(DownloadJob.created_at >= start_utc)
        )
    ).all()

    daily_map: dict[str, int] = {}
    for i in range(days):
        d_str = (start_local + timedelta(days=i)).strftime("%m/%d")
        daily_map[d_str] = 0

    platform_counts: dict[str, int] = {}
    total_bytes = 0
    for plat, created_at, size_b in jobs_rows:
        dt = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        d_str = dt.astimezone(tz).strftime("%m/%d")
        if d_str in daily_map:
            daily_map[d_str] += 1
        platform_counts[plat] = platform_counts.get(plat, 0) + 1
        total_bytes += int(size_b or 0)

    usage = shutil.disk_usage(settings.temp_dir_path)
    return {
        "total_users": total_users,
        "active_subscriptions": active_subs,
        "total_order_revenue_toman": total_revenue,
        "approved_topups_toman": approved_topups,
        "period_downloads": len(jobs_rows),
        "period_traffic_bytes": total_bytes,
        "daily_series": [{"date": k, "count": v} for k, v in daily_map.items()],
        "top_platforms": [
            {"platform": k, "count": v}
            for k, v in sorted(platform_counts.items(), key=lambda x: x[1], reverse=True)
        ],
        "disk_free_gb": round(usage.free / (1024**3), 1),
        "disk_used_pct": round((usage.used / usage.total) * 100, 1) if usage.total else 0.0,
    }


def format_nightly_report_html(summary: dict) -> str:
    top_lines = "\n".join(
        f"• <b>{p['platform']}</b>: {p['count']}" for p in summary["top_platforms"][:5]
    ) or "• هنوز دانلودی ثبت نشده"
    return (
        "📊 <b>گزارش جامع شبانه سیستم</b>\n"
        "━━━━━━━━━━━━━━━━━━\n"
        f"👥 کل کاربران: <b>{summary['total_users']}</b>\n"
        f"💎 اشتراک‌های فعال: <b>{summary['active_subscriptions']}</b>\n"
        f"💰 درآمد فروش پلن: <b>{fmt_toman(summary['total_order_revenue_toman'])} تومان</b>\n"
        f"💳 مجموع شارژهای تاییدشده: <b>{fmt_toman(summary['approved_topups_toman'])} تومان</b>\n"
        f"⬇️ دانلود ۷ روز اخیر: <b>{summary['period_downloads']}</b> ({fmt_bytes(summary['period_traffic_bytes'])})\n"
        f"💾 دیسک سرور: <b>{summary['disk_used_pct']}%</b> مصرف‌شده ({summary['disk_free_gb']} GB آزاد)\n\n"
        f"🔥 <b>محبوب‌ترین پلتفرم‌ها:</b>\n{top_lines}"
    )


async def compute_user_report(session: AsyncSession, telegram_id: int, *, days: int = 14) -> dict:
    """Build detailed personal analytics, 14-day activity series, traffic, and badges."""
    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE or "Asia/Tehran")
    now_local = datetime.now(tz)
    start_local = (now_local - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)

    user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    invited_count = int(
        (await session.execute(select(func.count(User.id)).where(User.referred_by_id == telegram_id))).scalar_one() or 0
    )
    jobs = (
        await session.execute(select(DownloadJob).where(DownloadJob.user_telegram_id == telegram_id))
    ).scalars().all()

    daily_map: dict[str, int] = {(start_local + timedelta(days=i)).strftime("%m/%d"): 0 for i in range(days)}
    plat_stats: dict[str, dict[str, int]] = {}
    completed = 0
    failed = 0
    total_bytes = 0
    period_downloads = 0
    period_completed = 0
    period_bytes = 0
    audio_dl = 0
    video_dl = 0
    podcast_dl = 0

    for j in jobs:
        if j.status == "done":
            completed += 1
        elif j.status == "failed":
            failed += 1
        sz = int(j.file_size_bytes or 0)
        total_bytes += sz
        if j.media_type in ("audio", "voice") or j.target_format in ("mp3", "m4a", "flac", "voice"):
            audio_dl += 1
        elif j.media_type in ("video", "video_note"):
            video_dl += 1
        if j.platform == "podcasts":
            podcast_dl += 1

        p_entry = plat_stats.setdefault(j.platform, {"count": 0, "bytes": 0})
        p_entry["count"] += 1
        p_entry["bytes"] += sz

        dt = j.created_at if j.created_at.tzinfo else j.created_at.replace(tzinfo=timezone.utc)
        d_str = dt.astimezone(tz).strftime("%m/%d")
        if d_str in daily_map:
            daily_map[d_str] += 1
            period_downloads += 1
            period_bytes += sz
            if j.status == "done":
                period_completed += 1

    presets = dict(user.presets_json or {}) if user else {}
    streak_best = max(int(presets.get("streak_days") or 0), int(presets.get("streak_best") or 0))
    total_count = len(jobs)
    success_rate = round((completed / total_count) * 100, 1) if total_count else 100.0

    top_platforms = [
        {"platform": p, "count": v["count"], "bytes": v["bytes"]}
        for p, v in sorted(plat_stats.items(), key=lambda kv: kv[1]["count"], reverse=True)
    ]

    summary = {
        "days": days,
        "total_downloads": total_count,
        "completed_downloads": completed,
        "failed_downloads": failed,
        "period_downloads": period_downloads,
        "period_completed": period_completed,
        "period_bytes": period_bytes,
        "success_rate_pct": success_rate,
        "total_bytes": total_bytes,
        "audio_downloads": audio_dl,
        "video_downloads": video_dl,
        "podcast_downloads": podcast_dl,
        "streak_days": int(presets.get("streak_days") or 0),
        "streak_best": streak_best,
        "invited_count": invited_count,
        "daily_series": [{"date": d, "count": c} for d, c in daily_map.items()],
        "top_platforms": top_platforms,
    }
    summary["badges"] = compute_user_badges(summary)
    return summary


async def build_user_jobs_csv(session: AsyncSession, telegram_id: int) -> bytes:
    """Export user's download history as UTF-8 BOM CSV for spreadsheet apps."""
    rows = (
        await session.execute(
            select(DownloadJob)
            .where(DownloadJob.user_telegram_id == telegram_id)
            .order_by(DownloadJob.created_at.desc())
            .limit(500)
        )
    ).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["JobUID", "Platform", "Title", "Quality", "Format", "Status", "SizeBytes", "SourceURL", "CreatedAt"])
    for j in rows:
        writer.writerow([
            j.job_uid,
            j.platform,
            j.title or "",
            j.quality,
            j.target_format,
            j.status,
            j.file_size_bytes,
            j.source_url,
            j.created_at.isoformat(),
        ])
    return buf.getvalue().encode("utf-8-sig")


async def compute_detailed_admin_report(session: AsyncSession, *, days: int = 14) -> dict:
    """Compute platform bandwidth cost, cache savings, top users, and 14-day revenue/traffic report."""
    base = await compute_analytics_summary(session, days=days)
    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE or "Asia/Tehran")
    start_utc = (datetime.now(tz) - timedelta(days=days - 1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    ).astimezone(timezone.utc)

    jobs = (
        await session.execute(
            select(
                DownloadJob.platform,
                DownloadJob.status,
                DownloadJob.file_size_bytes,
                DownloadJob.user_telegram_id,
            ).where(DownloadJob.created_at >= start_utc)
        )
    ).all()

    plat_map: dict[str, dict[str, int]] = {}
    user_map: dict[int, dict[str, int]] = {}
    for plat, st, sz, uid in jobs:
        b = int(sz or 0)
        pe = plat_map.setdefault(plat, {"total": 0, "done": 0, "failed": 0, "bytes": 0})
        pe["total"] += 1
        if st == "done":
            pe["done"] += 1
        elif st == "failed":
            pe["failed"] += 1
        pe["bytes"] += b

        ue = user_map.setdefault(int(uid), {"downloads": 0, "bytes": 0})
        if st == "done":
            ue["downloads"] += 1
            ue["bytes"] += b

    platform_breakdown = [
        {
            "platform": p,
            "total": v["total"],
            "done": v["done"],
            "failed": v["failed"],
            "success_rate_pct": round((v["done"] / v["total"]) * 100, 1) if v["total"] else 0.0,
            "total_bytes": v["bytes"],
        }
        for p, v in sorted(plat_map.items(), key=lambda kv: kv[1]["bytes"], reverse=True)
    ]

    cache_rows = (await session.execute(select(MediaCache).order_by(MediaCache.hits.desc()).limit(50))).scalars().all()
    total_cache_hits = sum(max(0, c.hits - 1) for c in cache_rows)
    saved_bytes = sum(max(0, c.hits - 1) * int(c.file_size_bytes or 0) for c in cache_rows)

    crypto_paid = (await session.execute(select(CryptoInvoice).where(CryptoInvoice.status == "paid"))).scalars().all()
    crypto_toman = sum(int(inv.amount_toman or 0) for inv in crypto_paid)

    top_users = [
        {"telegram_id": uid, "downloads": u["downloads"], "bytes": u["bytes"]}
        for uid, u in sorted(user_map.items(), key=lambda kv: kv[1]["downloads"], reverse=True)[:10]
    ]

    return {
        **base,
        "platform_breakdown": platform_breakdown,
        "cache_savings": {
            "cached_entries": len(cache_rows),
            "total_cache_hits": total_cache_hits,
            "saved_bytes_estimate": saved_bytes,
            "top_cached": [
                {"platform": c.platform, "title": c.title or c.media_key, "hits": c.hits}
                for c in cache_rows[:5]
            ],
        },
        "revenue_breakdown": {
            "orders_toman": base["total_order_revenue_toman"],
            "topups_toman": base["approved_topups_toman"],
            "crypto_paid_count": len(crypto_paid),
            "crypto_toman": crypto_toman,
        },
        "top_users": top_users,
    }


async def build_admin_report_csv(session: AsyncSession) -> bytes:
    """Export platform breakdown and revenue metrics as UTF-8 BOM CSV."""
    report = await compute_detailed_admin_report(session, days=30)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Platform", "TotalJobs", "Completed", "Failed", "SuccessRatePct", "TrafficBytes"])
    for p in report["platform_breakdown"]:
        writer.writerow([p["platform"], p["total"], p["done"], p["failed"], p["success_rate_pct"], p["total_bytes"]])
    return buf.getvalue().encode("utf-8-sig")

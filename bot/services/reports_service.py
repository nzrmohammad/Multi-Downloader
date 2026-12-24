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
    WalletLedger,
    utcnow,
)
from bot.services.achievements_service import compute_user_badges
from bot.services.app_settings_service import get_store_settings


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
        (
            await session.execute(
                select(func.coalesce(func.sum(Order.amount), 0)).where(Order.status == "paid")
            )
        ).scalar_one()
        or 0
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

    settings.temp_dir_path.mkdir(parents=True, exist_ok=True)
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
        f"⬇️ دانلود 7 روز اخیر: <b>{summary['period_downloads']}</b> ({fmt_bytes(summary['period_traffic_bytes'])})\n"
        f"💾 دیسک سرور: <b>{summary['disk_used_pct']}%</b> مصرف‌شده ({summary['disk_free_gb']} GB آزاد)\n\n"
        f"🔥 <b>محبوب‌ترین پلتفرم‌ها:</b>\n{top_lines}"
    )


_AUDIO_FORMATS = frozenset({"mp3", "m4a", "flac", "ogg", "opus", "wav", "aac", "voice"})
_IMAGE_FORMATS = frozenset({"thumbnail", "storyboard", "gif", "jpg", "jpeg", "png", "webp"})


def _classify_media_kind(media_type: str | None, target_format: str | None) -> str:
    fmt = (target_format or "").lower()
    mtype = (media_type or "").lower()
    if mtype in ("audio", "voice") or fmt in _AUDIO_FORMATS:
        return "audio"
    if mtype in ("photo", "animation", "sticker") or fmt in _IMAGE_FORMATS:
        return "image"
    return "video"


async def compute_user_report(session: AsyncSession, telegram_id: int, *, days: int = 14) -> dict:
    """Build detailed personal analytics, daily/hourly series, period deltas, and badges."""
    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE or "Asia/Tehran")
    now_local = datetime.now(tz)
    start_local = (now_local - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    prev_start_local = start_local - timedelta(days=days)

    user = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    invited_count = int(
        (await session.execute(select(func.count(User.id)).where(User.referred_by_id == telegram_id))).scalar_one() or 0
    )
    jobs = (
        await session.execute(select(DownloadJob).where(DownloadJob.user_telegram_id == telegram_id))
    ).scalars().all()

    daily_buckets: dict[str, dict] = {}
    for i in range(days):
        day_dt = start_local + timedelta(days=i)
        iso_str = day_dt.strftime("%Y-%m-%d")
        daily_buckets[iso_str] = {
            "date": day_dt.strftime("%m/%d"),
            "iso_date": iso_str,
            "count": 0,
            "completed": 0,
            "failed": 0,
            "bytes": 0,
            "_plats": {},
        }

    hourly_buckets = [
        {"hour": h, "label": f"{h:02d}:00", "count": 0, "completed": 0, "failed": 0, "bytes": 0}
        for h in range(24)
    ]

    plat_stats: dict[str, dict[str, int]] = {}
    period_plat_stats: dict[str, dict[str, int]] = {}
    period_format_counts: dict[str, int] = {}
    period_media_ratio = {"video": 0, "audio": 0, "image": 0}

    completed = 0
    failed = 0
    total_bytes = 0
    period_downloads = 0
    period_completed = 0
    period_failed = 0
    period_bytes = 0
    period_sized_sum = 0
    period_sized_count = 0
    period_largest_bytes = 0

    prev_period_downloads = 0
    prev_period_completed = 0
    prev_period_bytes = 0

    audio_dl = 0
    video_dl = 0
    podcast_dl = 0

    for j in jobs:
        is_done = j.status == "done"
        is_failed = j.status == "failed"
        if is_done:
            completed += 1
        elif is_failed:
            failed += 1
        sz = int(j.file_size_bytes or 0)
        total_bytes += sz
        media_kind = _classify_media_kind(j.media_type, j.target_format)
        if media_kind == "audio":
            audio_dl += 1
        elif media_kind == "video":
            video_dl += 1
        if j.platform == "podcasts":
            podcast_dl += 1

        p_entry = plat_stats.setdefault(j.platform, {"count": 0, "bytes": 0})
        p_entry["count"] += 1
        p_entry["bytes"] += sz

        dt = j.created_at if j.created_at.tzinfo else j.created_at.replace(tzinfo=timezone.utc)
        dt_local = dt.astimezone(tz)
        iso_str = dt_local.strftime("%Y-%m-%d")

        if iso_str in daily_buckets:
            bucket = daily_buckets[iso_str]
            bucket["count"] += 1
            bucket["bytes"] += sz
            if is_done:
                bucket["completed"] += 1
            elif is_failed:
                bucket["failed"] += 1
            bucket["_plats"][j.platform] = bucket["_plats"].get(j.platform, 0) + 1

            hr_bucket = hourly_buckets[dt_local.hour]
            hr_bucket["count"] += 1
            hr_bucket["bytes"] += sz
            if is_done:
                hr_bucket["completed"] += 1
            elif is_failed:
                hr_bucket["failed"] += 1

            period_downloads += 1
            period_bytes += sz
            if is_done:
                period_completed += 1
            elif is_failed:
                period_failed += 1
            if sz > 0:
                period_sized_sum += sz
                period_sized_count += 1
                if sz > period_largest_bytes:
                    period_largest_bytes = sz

            pp_entry = period_plat_stats.setdefault(j.platform, {"count": 0, "completed": 0, "bytes": 0})
            pp_entry["count"] += 1
            if is_done:
                pp_entry["completed"] += 1
            pp_entry["bytes"] += sz

            fmt_key = j.target_format or "original"
            period_format_counts[fmt_key] = period_format_counts.get(fmt_key, 0) + 1
            period_media_ratio[media_kind] += 1
        elif prev_start_local <= dt_local < start_local:
            prev_period_downloads += 1
            prev_period_bytes += sz
            if is_done:
                prev_period_completed += 1

    presets = dict(user.presets_json or {}) if user else {}
    streak_best = max(int(presets.get("streak_days") or 0), int(presets.get("streak_best") or 0))
    total_count = len(jobs)
    success_rate = round((completed / total_count) * 100, 1) if total_count else 100.0
    period_success_rate = round((period_completed / period_downloads) * 100, 1) if period_downloads else 0.0
    period_avg_bytes = round(period_sized_sum / period_sized_count) if period_sized_count else 0

    top_platforms = [
        {"platform": p, "count": v["count"], "bytes": v["bytes"]}
        for p, v in sorted(plat_stats.items(), key=lambda kv: kv[1]["count"], reverse=True)
    ]
    period_top_platforms = [
        {"platform": p, "count": v["count"], "completed": v["completed"], "bytes": v["bytes"]}
        for p, v in sorted(period_plat_stats.items(), key=lambda kv: kv[1]["count"], reverse=True)
    ]
    period_formats = [
        {"format": fmt, "count": cnt}
        for fmt, cnt in sorted(period_format_counts.items(), key=lambda kv: kv[1], reverse=True)[:5]
    ]

    daily_series = []
    for bucket in daily_buckets.values():
        plats = bucket.pop("_plats")
        top_plat = max(plats.items(), key=lambda kv: kv[1])[0] if plats else None
        bucket["top_platform"] = top_plat
        daily_series.append(bucket)

    peak_hr_entry = max(hourly_buckets, key=lambda item: item["count"])
    period_peak_hour = peak_hr_entry["label"] if peak_hr_entry["count"] > 0 else None

    summary = {
        "days": days,
        "total_downloads": total_count,
        "completed_downloads": completed,
        "failed_downloads": failed,
        "period_downloads": period_downloads,
        "period_completed": period_completed,
        "period_failed": period_failed,
        "period_bytes": period_bytes,
        "period_success_rate_pct": period_success_rate,
        "period_avg_bytes": period_avg_bytes,
        "period_largest_bytes": period_largest_bytes,
        "period_top_platforms": period_top_platforms,
        "period_formats": period_formats,
        "period_media_ratio": period_media_ratio,
        "period_peak_hour": period_peak_hour,
        "prev_period_downloads": prev_period_downloads,
        "prev_period_completed": prev_period_completed,
        "prev_period_bytes": prev_period_bytes,
        "success_rate_pct": success_rate,
        "total_bytes": total_bytes,
        "audio_downloads": audio_dl,
        "video_downloads": video_dl,
        "podcast_downloads": podcast_dl,
        "streak_days": int(presets.get("streak_days") or 0),
        "streak_best": streak_best,
        "invited_count": invited_count,
        "daily_series": daily_series,
        "hourly_series": hourly_buckets,
        "top_platforms": top_platforms,
    }
    summary["badges"] = compute_user_badges(summary)
    return summary


async def build_user_jobs_csv(
    session: AsyncSession,
    telegram_id: int,
    *,
    days: int | None = None,
    month_offset: int | None = None,
) -> bytes:
    """Export user's download history as UTF-8 BOM CSV for spreadsheet apps."""
    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE or "Asia/Tehran")
    stmt = select(DownloadJob).where(DownloadJob.user_telegram_id == telegram_id)
    if month_offset is not None:
        import jdatetime

        safe_offset = max(-12, min(0, int(month_offset)))
        j_now = jdatetime.date.fromgregorian(date=datetime.now(tz).date())
        sel_jy, sel_jm = _shift_jalali_month(j_now.year, j_now.month, safe_offset)
        next_jy, next_jm = _shift_jalali_month(sel_jy, sel_jm, 1)
        start_g = jdatetime.date(sel_jy, sel_jm, 1).togregorian()
        end_g = jdatetime.date(next_jy, next_jm, 1).togregorian()
        start_utc = datetime(start_g.year, start_g.month, start_g.day, tzinfo=tz).astimezone(timezone.utc)
        end_utc = datetime(end_g.year, end_g.month, end_g.day, tzinfo=tz).astimezone(timezone.utc)
        stmt = stmt.where(DownloadJob.created_at >= start_utc, DownloadJob.created_at < end_utc)
    elif days is not None and days > 0:
        start_local = (datetime.now(tz) - timedelta(days=days - 1)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        stmt = stmt.where(DownloadJob.created_at >= start_local.astimezone(timezone.utc))

    rows = (
        await session.execute(
            stmt.order_by(DownloadJob.created_at.desc()).limit(500)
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

    size_accuracy = await compute_size_accuracy_by_platform(session)
    provider_timeline_24h = await compute_provider_timeline_24h(session)
    return {
        **base,
        "platform_breakdown": platform_breakdown,
        "size_accuracy": size_accuracy,
        "provider_timeline_24h": provider_timeline_24h,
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


def _to_local(dt: datetime, tz: ZoneInfo) -> datetime:
    aware = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return aware.astimezone(tz)


def _media_bucket(media_type: str | None, target_format: str) -> tuple[str, str]:
    mt = (media_type or "").lower()
    fmt = (target_format or "").lower()
    if mt in ("audio", "voice") or fmt in ("mp3", "m4a", "flac", "voice"):
        return ("audio", "صوت و پادکست")
    if mt in ("photo", "sticker"):
        return ("photo", "تصویر و استیکر")
    if mt == "document" or fmt in ("pdf", "txt", "srt"):
        return ("document", "اسناد و زیرنویس")
    if mt in ("video", "video_note"):
        return ("video", "ویدیو")
    return ("other", "سایر")


def _top_consumers_list(
    agg: dict[int, dict[str, int]],
    user_labels: dict[int, str],
    *,
    limit: int = 10,
) -> list[dict]:
    ranked = sorted(agg.items(), key=lambda kv: (kv[1]["bytes"], kv[1]["downloads"]), reverse=True)[:limit]
    return [
        {
            "telegram_id": uid,
            "label": user_labels.get(uid) or f"#{uid}",
            "downloads": stats["downloads"],
            "bytes": stats["bytes"],
        }
        for uid, stats in ranked
    ]


async def compute_dashboard_analytics(session: AsyncSession) -> dict:
    """Compute multi-tab admin telemetry, sales, retention, and traffic charts."""
    store = await get_store_settings(session)
    tz_name = store.timezone or get_settings().TIMEZONE or "Asia/Tehran"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Tehran")

    now_local = datetime.now(tz)
    today_date = now_local.date()
    yesterday_date = today_date - timedelta(days=1)
    start_7_local = (now_local - timedelta(days=6)).replace(hour=0, minute=0, second=0, microsecond=0)
    start_30_local = (now_local - timedelta(days=29)).replace(hour=0, minute=0, second=0, microsecond=0)
    start_30_utc = start_30_local.astimezone(timezone.utc)
    day_24h_utc = utcnow() - timedelta(hours=24)

    # 1) Counts & User Directory Labels
    user_rows = (
        await session.execute(
            select(User.telegram_id, User.full_name, User.username, User.is_banned, User.created_at)
        )
    ).all()
    total_users = len(user_rows)
    banned_count = sum(1 for _, _, _, banned, _ in user_rows if banned)
    user_labels: dict[int, str] = {}
    new_users_7d_map = {(start_7_local + timedelta(days=i)).strftime("%m/%d"): 0 for i in range(7)}
    for tg_id, full_name, uname, _, created_at in user_rows:
        uid = int(tg_id)
        label = (full_name or "").strip() or (f"@{uname}" if uname else f"#{uid}")
        user_labels[uid] = label[:16]
        if created_at:
            dt_l = _to_local(created_at, tz)
            key = dt_l.strftime("%m/%d")
            if dt_l >= start_7_local and key in new_users_7d_map:
                new_users_7d_map[key] += 1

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
    expired_subs = int(
        (
            await session.execute(
                select(func.count(UserSubscription.id)).where(UserSubscription.status != "active")
            )
        ).scalar_one()
        or 0
    )
    pending_topups_count = int(
        (
            await session.execute(select(func.count(TopupRequest.id)).where(TopupRequest.status == "pending"))
        ).scalar_one()
        or 0
    )

    # 2) Orders: 7d/30d Sales, Today Sales, Plan Share, Renewal Ratio
    all_orders = (
        await session.execute(
            select(Order.user_telegram_id, Order.plan_name, Order.amount, Order.created_at).order_by(Order.created_at.asc())
        )
    ).all()
    sales_7d_map = {(start_7_local + timedelta(days=i)).strftime("%m/%d"): {"amount": 0, "count": 0} for i in range(7)}
    sales_30d_map = {(start_30_local + timedelta(days=i)).strftime("%m/%d"): {"amount": 0, "count": 0} for i in range(30)}
    renewals_7d_map = {k: 0 for k in sales_7d_map}
    plan_agg: dict[str, dict[str, int]] = {}
    orders_per_user: dict[int, int] = {}
    seen_buyers: set[int] = set()
    sales_today = 0
    sales_30d = 0

    for uid_raw, plan_name, amount, created_at in all_orders:
        uid = int(uid_raw)
        amt = int(amount or 0)
        is_repeat = uid in seen_buyers
        seen_buyers.add(uid)
        orders_per_user[uid] = orders_per_user.get(uid, 0) + 1
        dt_l = _to_local(created_at, tz)
        d_key = dt_l.strftime("%m/%d")
        if dt_l.date() == today_date:
            sales_today += amt
        if dt_l >= start_30_local:
            sales_30d += amt
            if d_key in sales_30d_map:
                sales_30d_map[d_key]["amount"] += amt
                sales_30d_map[d_key]["count"] += 1
            pe = plan_agg.setdefault(plan_name or "سایر", {"count": 0, "amount": 0})
            pe["count"] += 1
            pe["amount"] += amt
        if dt_l >= start_7_local and d_key in sales_7d_map:
            sales_7d_map[d_key]["amount"] += amt
            sales_7d_map[d_key]["count"] += 1
            if is_repeat:
                renewals_7d_map[d_key] += 1

    paying_users = len(orders_per_user)
    renewed_users = sum(1 for c in orders_per_user.values() if c >= 2)
    renewal_rate_pct = round((renewed_users / paying_users) * 100) if paying_users else 0

    # 3) WalletLedger Payment Methods (last 30 days)
    topup_rows = (
        await session.execute(
            select(WalletLedger.kind, WalletLedger.delta)
            .where(
                WalletLedger.created_at >= start_30_utc,
                WalletLedger.kind.in_(("topup", "crypto", "stars")),
                WalletLedger.delta > 0,
            )
        )
    ).all()
    method_labels = {"topup": "کارت‌به‌کارت", "crypto": "رمزارز (TON/TRX)", "stars": "تلگرام استارز"}
    method_agg: dict[str, dict[str, int]] = {}
    topups_30d = 0
    for kind, delta in topup_rows:
        amt = int(delta or 0)
        topups_30d += amt
        key = "card" if kind == "topup" else kind
        lbl = method_labels.get(kind, kind)
        entry = method_agg.setdefault(key, {"label": lbl, "amount": 0, "count": 0})
        entry["amount"] += amt
        entry["count"] += 1

    # 4) Download Jobs (overall totals + 30d rich slices)
    tot_dl_count, tot_dl_bytes = (
        await session.execute(
            select(func.count(DownloadJob.id), func.coalesce(func.sum(DownloadJob.file_size_bytes), 0)).where(
                DownloadJob.status == "done"
            )
        )
    ).one()

    jobs_30d = (
        await session.execute(
            select(
                DownloadJob.user_telegram_id,
                DownloadJob.platform,
                DownloadJob.media_type,
                DownloadJob.target_format,
                DownloadJob.status,
                DownloadJob.file_size_bytes,
                DownloadJob.created_at,
            ).where(DownloadJob.created_at >= start_30_utc)
        )
    ).all()

    traffic_7d_map = {(start_7_local + timedelta(days=i)).strftime("%m/%d"): {"bytes": 0, "downloads": 0} for i in range(7)}
    peak_today = {h: {"count": 0, "bytes": 0} for h in range(24)}
    peak_yesterday = {h: {"count": 0, "bytes": 0} for h in range(24)}
    plat_agg: dict[str, dict[str, int]] = {}
    media_agg: dict[str, dict[str, int]] = {}
    cons_daily: dict[int, dict[str, int]] = {}
    cons_night: dict[int, dict[str, int]] = {}
    cons_7d: dict[int, dict[str, int]] = {}
    cons_30d: dict[int, dict[str, int]] = {}
    fail_24h: dict[int, dict[str, int]] = {}

    for uid_raw, plat, mtype, tfmt, status, sz_raw, created_at in jobs_30d:
        uid = int(uid_raw)
        sz = int(sz_raw or 0)
        dt_utc = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        dt_l = dt_utc.astimezone(tz)
        d_key = dt_l.strftime("%m/%d")
        d_date = dt_l.date()

        if dt_utc >= day_24h_utc:
            f_entry = fail_24h.setdefault(uid, {"failed": 0, "total": 0})
            f_entry["total"] += 1
            if status == "failed":
                f_entry["failed"] += 1

        if status != "done":
            continue

        # 7d traffic + platform + media share (use last 7d for crisp dashboard trends, fallback 30d share)
        if dt_l >= start_7_local and d_key in traffic_7d_map:
            traffic_7d_map[d_key]["bytes"] += sz
            traffic_7d_map[d_key]["downloads"] += 1
            c7 = cons_7d.setdefault(uid, {"downloads": 0, "bytes": 0})
            c7["downloads"] += 1
            c7["bytes"] += sz
            if 2 <= dt_l.hour < 7:
                cn = cons_night.setdefault(uid, {"downloads": 0, "bytes": 0})
                cn["downloads"] += 1
                cn["bytes"] += sz

        c30 = cons_30d.setdefault(uid, {"downloads": 0, "bytes": 0})
        c30["downloads"] += 1
        c30["bytes"] += sz

        if d_date == today_date:
            peak_today[dt_l.hour]["count"] += 1
            peak_today[dt_l.hour]["bytes"] += sz
            cd = cons_daily.setdefault(uid, {"downloads": 0, "bytes": 0})
            cd["downloads"] += 1
            cd["bytes"] += sz
        elif d_date == yesterday_date:
            peak_yesterday[dt_l.hour]["count"] += 1
            peak_yesterday[dt_l.hour]["bytes"] += sz

        pe = plat_agg.setdefault(plat or "other", {"count": 0, "bytes": 0})
        pe["count"] += 1
        pe["bytes"] += sz

        m_id, m_lbl = _media_bucket(mtype, tfmt)
        me = media_agg.setdefault(m_id, {"label": m_lbl, "count": 0, "bytes": 0})
        me["count"] += 1
        me["bytes"] += sz

    # Top 5 platforms + Other
    sorted_plats = sorted(plat_agg.items(), key=lambda kv: kv[1]["count"], reverse=True)
    platform_share = [
        {"id": p, "label": p.upper(), "count": v["count"], "bytes": v["bytes"]} for p, v in sorted_plats[:5]
    ]
    if len(sorted_plats) > 5:
        other_cnt = sum(v["count"] for _, v in sorted_plats[5:])
        other_b = sum(v["bytes"] for _, v in sorted_plats[5:])
        platform_share.append({"id": "other", "label": "سایر", "count": other_cnt, "bytes": other_b})

    cache_rows = (await session.execute(select(MediaCache.hits, MediaCache.file_size_bytes))).all()
    cache_hits = sum(max(0, int(h or 1) - 1) for h, _ in cache_rows)
    cache_saved = sum(max(0, int(h or 1) - 1) * int(b or 0) for h, b in cache_rows)

    failed_24h_users = [
        {"telegram_id": uid, "label": user_labels.get(uid) or f"#{uid}", "failed": v["failed"], "total": v["total"]}
        for uid, v in sorted(fail_24h.items(), key=lambda kv: kv[1]["failed"], reverse=True)[:8]
        if v["failed"] >= 3
    ]

    best_today_h = max(range(24), key=lambda h: (peak_today[h]["bytes"], peak_today[h]["count"]))
    best_yest_h = max(range(24), key=lambda h: (peak_yesterday[h]["bytes"], peak_yesterday[h]["count"]))

    return {
        "kpis": {
            "total_users": total_users,
            "active_subscriptions": active_subs,
            "total_downloads": int(tot_dl_count or 0),
            "total_traffic_bytes": int(tot_dl_bytes or 0),
            "sales_today_toman": sales_today,
            "sales_30d_toman": sales_30d,
            "topups_30d_toman": topups_30d,
            "pending_topups_count": pending_topups_count,
            "cache_hits": cache_hits,
            "cache_saved_bytes": cache_saved,
        },
        "sales_7d": [{"date": k, **v} for k, v in sales_7d_map.items()],
        "sales_30d": [{"date": k, **v} for k, v in sales_30d_map.items()],
        "plan_share": [
            {"label": lbl, "count": v["count"], "amount": v["amount"]}
            for lbl, v in sorted(plan_agg.items(), key=lambda kv: kv[1]["count"], reverse=True)[:6]
        ],
        "payment_methods": [
            {"id": k, "label": v["label"], "amount": v["amount"], "count": v["count"]}
            for k, v in sorted(method_agg.items(), key=lambda kv: kv[1]["amount"], reverse=True)
        ],
        "peak_hours": {
            "today": [{"hour": f"{h:02d}:00", **peak_today[h]} for h in range(24)],
            "yesterday": [{"hour": f"{h:02d}:00", **peak_yesterday[h]} for h in range(24)],
            "peak_today": f"{best_today_h:02d}:00" if (peak_today[best_today_h]["count"] > 0) else "--:--",
            "peak_yesterday": f"{best_yest_h:02d}:00" if (peak_yesterday[best_yest_h]["count"] > 0) else "--:--",
        },
        "users_vs_renewals_7d": [
            {"date": k, "new_users": new_users_7d_map[k], "renewals": renewals_7d_map[k]}
            for k in new_users_7d_map
        ],
        "platform_share": platform_share,
        "renewal_stats": {
            "rate_pct": renewal_rate_pct,
            "renewed_users": renewed_users,
            "paying_users": paying_users,
            "expired_count": expired_subs,
        },
        "risk_stats": {
            "risk_users_count": banned_count + len(failed_24h_users),
            "banned_count": banned_count,
            "failed_24h_users": failed_24h_users,
        },
        "traffic_7d": [{"date": k, **v} for k, v in traffic_7d_map.items()],
        "media_share": [
            {"id": k, "label": v["label"], "count": v["count"], "bytes": v["bytes"]}
            for k, v in sorted(media_agg.items(), key=lambda kv: kv[1]["count"], reverse=True)
        ],
        "top_consumers": {
            "daily": _top_consumers_list(cons_daily, user_labels),
            "night": _top_consumers_list(cons_night, user_labels),
            "days_7": _top_consumers_list(cons_7d, user_labels),
            "days_30": _top_consumers_list(cons_30d, user_labels),
        },
    }


_JALALI_MONTH_NAMES: tuple[str, ...] = (
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
)
_EN_MONTH_NAMES: tuple[str, ...] = (
    "Farvardin",
    "Ordibehesht",
    "Khordad",
    "Tir",
    "Mordad",
    "Shahrivar",
    "Mehr",
    "Aban",
    "Azar",
    "Dey",
    "Bahman",
    "Esfand",
)
_WEEKDAY_SHORT_FA: dict[int, str] = {5: "ش", 6: "ی", 0: "د", 1: "س", 2: "چ", 3: "پ", 4: "ج"}
_WEEKDAY_FULL_FA: dict[int, str] = {
    5: "شنبه",
    6: "یکشنبه",
    0: "دوشنبه",
    1: "سه‌شنبه",
    2: "چهارشنبه",
    3: "پنجشنبه",
    4: "جمعه",
}
_WEEKDAY_SHORT_EN: dict[int, str] = {0: "Mon", 1: "Tue", 2: "Wed", 3: "Thu", 4: "Fri", 5: "Sat", 6: "Sun"}


def _mask_display_name(full_name: str | None, username: str | None, seed: int) -> str:
    raw = (full_name or "").strip() or (username or "").strip().lstrip("@")
    if not raw:
        return f"U***{abs(seed) % 10}"
    token = raw.split()[0]
    if len(token) <= 2:
        return f"{token[0]}***"
    return f"{token[0]}***{token[-1]}"


def _shift_jalali_month(year: int, month: int, delta: int) -> tuple[int, int]:
    total = (year * 12 + (month - 1)) + delta
    return total // 12, (total % 12) + 1


def _build_platform_list(rows: list[tuple[str, str, int, datetime]]) -> list[dict]:
    agg: dict[str, dict[str, int]] = {}
    for plat, status, sz, _ in rows:
        entry = agg.setdefault(plat or "other", {"count": 0, "completed": 0, "bytes": 0})
        entry["count"] += 1
        if status == "done":
            entry["completed"] += 1
        entry["bytes"] += sz
    return [
        {"platform": p, "count": v["count"], "completed": v["completed"], "bytes": v["bytes"]}
        for p, v in sorted(agg.items(), key=lambda kv: (kv[1]["bytes"], kv[1]["count"]), reverse=True)
    ]


def _pick_top_platform(plats: dict[str, dict[str, int]]) -> str | None:
    if not plats:
        return None
    return max(plats.items(), key=lambda kv: (kv[1]["bytes"], kv[1]["count"]))[0]


def _build_2h_slots(rows: list[tuple[str, str, int, datetime]]) -> list[dict]:
    slots: list[dict] = [
        {"label": f"{h:02d}-{h + 2:02d}", "count": 0, "completed": 0, "failed": 0, "bytes": 0, "_plats": {}}
        for h in range(0, 24, 2)
    ]
    for plat, status, sz, dt_l in rows:
        idx = min(11, dt_l.hour // 2)
        s = slots[idx]
        s["count"] += 1
        s["bytes"] += sz
        if status == "done":
            s["completed"] += 1
        elif status == "failed":
            s["failed"] += 1
        pe = s["_plats"].setdefault(plat or "other", {"count": 0, "bytes": 0})
        pe["count"] += 1
        pe["bytes"] += sz
    for s in slots:
        s["top_platform"] = _pick_top_platform(s.pop("_plats"))
    return slots


def _build_hourly_24(rows: list[tuple[str, str, int, datetime]]) -> dict:
    buckets = [{"hour": h, "label": f"{h:02d}:00", "count": 0, "bytes": 0} for h in range(24)]
    for _, _, sz, dt_l in rows:
        b = buckets[dt_l.hour]
        b["count"] += 1
        b["bytes"] += sz
    peak = max(buckets, key=lambda x: (x["bytes"], x["count"]))
    return {
        "series": buckets,
        "peak_label": peak["label"] if peak["count"] > 0 else None,
        "peak_count": peak["count"],
        "peak_bytes": peak["bytes"],
    }


def _build_time_of_day(hourly_series: list[dict]) -> list[dict]:
    ranges = (
        ("night", 0, 6),
        ("morning", 6, 12),
        ("afternoon", 12, 18),
        ("evening", 18, 24),
    )
    out = []
    tot_b = sum(int(h["bytes"]) for h in hourly_series)
    tot_c = sum(int(h["count"]) for h in hourly_series)
    for q_id, start_h, end_h in ranges:
        sl = hourly_series[start_h:end_h]
        qb = sum(int(h["bytes"]) for h in sl)
        qc = sum(int(h["count"]) for h in sl)
        pct = round((qb / tot_b) * 100) if tot_b > 0 else (round((qc / tot_c) * 100) if tot_c > 0 else 0)
        out.append({"id": q_id, "count": qc, "bytes": qb, "pct": pct})
    return out


def _build_leaderboard_bucket(
    agg: dict[int, dict[str, int]],
    names: dict[int, str],
    my_uid: int,
    *,
    limit: int = 16,
) -> dict:
    ranked = sorted(agg.items(), key=lambda kv: (kv[1]["bytes"], kv[1]["count"]), reverse=True)
    total = len(ranked)
    rank: int | None = None
    my_bytes = 0
    my_count = 0
    for idx, (uid, stats) in enumerate(ranked, start=1):
        if uid == my_uid:
            rank = idx
            my_bytes = stats["bytes"]
            my_count = stats["count"]
            break

    entries = [
        {
            "masked_name": "(شما)" if uid == my_uid else names.get(uid, f"U***{abs(uid) % 10}"),
            "bytes": stats["bytes"],
            "count": stats["count"],
            "is_me": uid == my_uid,
        }
        for uid, stats in ranked[:limit]
    ]
    return {
        "rank": rank,
        "total_participants": total,
        "my_bytes": my_bytes,
        "my_count": my_count,
        "entries": entries,
    }


async def compute_user_reports_hub(
    session: AsyncSession,
    telegram_id: int,
    *,
    month_offset: int = 0,
) -> dict:
    """Compute multi-tab Remna-Hub-style user reports with platform logos, Jalali months, and anonymized leaderboard."""
    import jdatetime

    from bot.services.quota_service import resolve_entitlements

    settings = get_settings()
    tz = ZoneInfo(settings.TIMEZONE or "Asia/Tehran")
    now_local = datetime.now(tz)
    today_date = now_local.date()
    yesterday_date = today_date - timedelta(days=1)

    safe_offset = max(-12, min(0, int(month_offset)))
    j_now = jdatetime.date.fromgregorian(date=now_local.date())
    sel_jy, sel_jm = _shift_jalali_month(j_now.year, j_now.month, safe_offset)
    prev_jy, prev_jm = _shift_jalali_month(sel_jy, sel_jm, -1)
    next_jy, next_jm = _shift_jalali_month(sel_jy, sel_jm, 1)

    month_start_g = jdatetime.date(sel_jy, sel_jm, 1).togregorian()
    next_start_g = jdatetime.date(next_jy, next_jm, 1).togregorian()
    month_days_count = (next_start_g - month_start_g).days

    user_row = (await session.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one_or_none()
    ent = await resolve_entitlements(session, telegram_id)

    # Personal jobs (include options_json for user cache-savings stats)
    my_jobs_raw = (
        await session.execute(
            select(
                DownloadJob.platform,
                DownloadJob.status,
                DownloadJob.file_size_bytes,
                DownloadJob.created_at,
                DownloadJob.options_json,
            ).where(DownloadJob.user_telegram_id == telegram_id)
        )
    ).all()

    cached_count = 0
    cached_saved_bytes = 0
    my_rows: list[tuple[str, str, int, datetime]] = []
    for p, st, sz, ca, opts in my_jobs_raw:
        sz_int = int(sz or 0)
        if st == "done" and isinstance(opts, dict) and opts.get("from_cache"):
            cached_count += 1
            cached_saved_bytes += sz_int
        my_rows.append((p or "other", st or "done", sz_int, _to_local(ca, tz)))

    today_rows = [r for r in my_rows if r[3].date() == today_date]
    yesterday_rows = [r for r in my_rows if r[3].date() == yesterday_date]
    start_7d = today_date - timedelta(days=6)
    weekly_rows = [r for r in my_rows if start_7d <= r[3].date() <= today_date]
    month_rows = [r for r in my_rows if month_start_g <= r[3].date() < next_start_g]
    start_3d = today_date - timedelta(days=2)
    last_3d_rows = [r for r in my_rows if start_3d <= r[3].date() <= today_date]

    def _summarize(rows: list[tuple[str, str, int, datetime]]) -> dict:
        cnt = len(rows)
        done = sum(1 for r in rows if r[1] == "done")
        fail = sum(1 for r in rows if r[1] == "failed")
        tot_b = sum(r[2] for r in rows)
        return {"count": cnt, "completed": done, "failed": fail, "bytes": tot_b}

    # Weekly 7-day bars with top platform
    week_days: list[dict] = []
    for i in range(7):
        d = start_7d + timedelta(days=i)
        day_r = [r for r in weekly_rows if r[3].date() == d]
        summ = _summarize(day_r)
        plat_agg: dict[str, dict[str, int]] = {}
        for plat, _, sz, _ in day_r:
            pe = plat_agg.setdefault(plat, {"count": 0, "bytes": 0})
            pe["count"] += 1
            pe["bytes"] += sz
        week_days.append({
            "iso_date": d.isoformat(),
            "short_fa": _WEEKDAY_SHORT_FA[d.weekday()],
            "short_en": _WEEKDAY_SHORT_EN[d.weekday()],
            "full_fa": _WEEKDAY_FULL_FA[d.weekday()],
            "full_en": _WEEKDAY_SHORT_EN[d.weekday()],
            **summ,
            "top_platform": _pick_top_platform(plat_agg),
        })
    peak_week_day = max(week_days, key=lambda x: (x["bytes"], x["count"])) if week_days else None

    # Monthly week buckets (4-5 weeks of selected Jalali month)
    week_bucket_count = 5 if month_days_count > 28 else 4
    month_weeks: list[dict] = []
    for w_idx in range(week_bucket_count):
        w_start = w_idx * 7
        w_end = month_days_count if w_idx == week_bucket_count - 1 else min(month_days_count, (w_idx + 1) * 7)
        d_start = month_start_g + timedelta(days=w_start)
        d_end = month_start_g + timedelta(days=w_end)
        w_rows = [r for r in month_rows if d_start <= r[3].date() < d_end]
        summ = _summarize(w_rows)
        plat_agg = {}
        for plat, _, sz, _ in w_rows:
            pe = plat_agg.setdefault(plat, {"count": 0, "bytes": 0})
            pe["count"] += 1
            pe["bytes"] += sz
        month_weeks.append({
            "index": w_idx + 1,
            "iso_date": d_start.isoformat(),
            **summ,
            "top_platform": _pick_top_platform(plat_agg),
        })

    # Anonymized global leaderboard (single lightweight query covering last 30d + selected month)
    lb_start_g = min(today_date - timedelta(days=29), month_start_g)
    lb_start_utc = datetime(lb_start_g.year, lb_start_g.month, lb_start_g.day, tzinfo=tz).astimezone(timezone.utc)
    lb_jobs = (
        await session.execute(
            select(
                DownloadJob.user_telegram_id,
                DownloadJob.file_size_bytes,
                DownloadJob.created_at,
            ).where(
                DownloadJob.created_at >= lb_start_utc,
                DownloadJob.status == "done",
            )
        )
    ).all()

    user_ids = {int(uid) for uid, _, _ in lb_jobs}
    masked_names: dict[int, str] = {}
    if user_ids:
        u_rows = (
            await session.execute(
                select(User.telegram_id, User.full_name, User.username).where(User.telegram_id.in_(user_ids))
            )
        ).all()
        for uid, fname, uname in u_rows:
            masked_names[int(uid)] = _mask_display_name(fname, uname, int(uid))

    lb_daily: dict[int, dict[str, int]] = {}
    lb_yest: dict[int, dict[str, int]] = {}
    lb_7d: dict[int, dict[str, int]] = {}
    lb_30d: dict[int, dict[str, int]] = {}
    lb_month: dict[int, dict[str, int]] = {}
    start_30d = today_date - timedelta(days=29)

    for uid_raw, sz_raw, ca in lb_jobs:
        uid = int(uid_raw)
        sz = int(sz_raw or 0)
        d = _to_local(ca, tz).date()
        if d == today_date:
            e = lb_daily.setdefault(uid, {"bytes": 0, "count": 0})
            e["bytes"] += sz
            e["count"] += 1
        elif d == yesterday_date:
            e = lb_yest.setdefault(uid, {"bytes": 0, "count": 0})
            e["bytes"] += sz
            e["count"] += 1
        if start_7d <= d <= today_date:
            e = lb_7d.setdefault(uid, {"bytes": 0, "count": 0})
            e["bytes"] += sz
            e["count"] += 1
        if start_30d <= d <= today_date:
            e = lb_30d.setdefault(uid, {"bytes": 0, "count": 0})
            e["bytes"] += sz
            e["count"] += 1
        if month_start_g <= d < next_start_g:
            e = lb_month.setdefault(uid, {"bytes": 0, "count": 0})
            e["bytes"] += sz
            e["count"] += 1

    peak_today = _build_hourly_24(today_rows)
    peak_yest = _build_hourly_24(yesterday_rows)
    peak_comb = _build_hourly_24(today_rows + yesterday_rows)

    all_summ = _summarize(my_rows)
    presets = dict(user_row.presets_json or {}) if user_row else {}
    j_today = jdatetime.date.fromgregorian(date=today_date)
    j_yest = jdatetime.date.fromgregorian(date=yesterday_date)

    return {
        "today": {
            "date_label": f"{j_today.year}/{j_today.month:02d}/{j_today.day:02d}",
            "iso_date": today_date.isoformat(),
            **_summarize(today_rows),
            "slots_2h": _build_2h_slots(today_rows),
            "platforms": _build_platform_list(today_rows),
        },
        "yesterday": {
            "date_label": f"{j_yest.year}/{j_yest.month:02d}/{j_yest.day:02d}",
            "iso_date": yesterday_date.isoformat(),
            **_summarize(yesterday_rows),
            "slots_2h": _build_2h_slots(yesterday_rows),
            "platforms": _build_platform_list(yesterday_rows),
        },
        "weekly": {
            **_summarize(weekly_rows),
            "peak_day": peak_week_day if (peak_week_day and peak_week_day["count"] > 0) else None,
            "days": week_days,
            "platforms": _build_platform_list(weekly_rows),
        },
        "monthly": {
            "month_offset": safe_offset,
            "month_label_fa": f"{_JALALI_MONTH_NAMES[sel_jm - 1]} {sel_jy}",
            "month_label_en": f"{_EN_MONTH_NAMES[sel_jm - 1]} {sel_jy}",
            "prev_label_fa": _JALALI_MONTH_NAMES[prev_jm - 1],
            "prev_label_en": _EN_MONTH_NAMES[prev_jm - 1],
            "next_label_fa": _JALALI_MONTH_NAMES[next_jm - 1],
            "next_label_en": _EN_MONTH_NAMES[next_jm - 1],
            "is_current": safe_offset == 0,
            "can_go_next": safe_offset < 0,
            **_summarize(month_rows),
            "weeks": month_weeks,
            "platforms": _build_platform_list(month_rows),
        },
        "analytics": {
            "peak_hours": {
                "today": peak_today,
                "yesterday": peak_yest,
                "combined": peak_comb,
            },
            "time_of_day": {
                "today": _build_time_of_day(peak_today["series"]),
                "yesterday": _build_time_of_day(peak_yest["series"]),
                "combined": _build_time_of_day(peak_comb["series"]),
            },
            "forecast": {
                "avg_3d_count": round(len(last_3d_rows) / 3.0, 1),
                "avg_3d_bytes": round(sum(r[2] for r in last_3d_rows) / 3.0),
                "all_time_count": all_summ["count"],
                "all_time_bytes": all_summ["bytes"],
                "success_rate_pct": round((all_summ["completed"] / all_summ["count"]) * 100, 1) if all_summ["count"] else 100.0,
                "streak_days": int(presets.get("streak_days") or 0),
                "streak_best": max(int(presets.get("streak_days") or 0), int(presets.get("streak_best") or 0)),
                "daily_quota": ent.daily_quota,
                "used_today": ent.used_today,
                "remaining_today": ent.remaining_today,
                "extra_quota_balance": ent.extra_quota_balance,
                "expires_at": ent.expires_at if isinstance(ent.expires_at, str) or ent.expires_at is None else ent.expires_at.isoformat(),
            },
            "cache_savings": {
                "cached_count": cached_count,
                "saved_bytes": cached_saved_bytes,
                "hit_rate_pct": round((cached_count / all_summ["completed"]) * 100, 1) if all_summ["completed"] else 0.0,
            },
            "leaderboard": {
                "daily": _build_leaderboard_bucket(lb_daily, masked_names, telegram_id),
                "yesterday": _build_leaderboard_bucket(lb_yest, masked_names, telegram_id),
                "7d": _build_leaderboard_bucket(lb_7d, masked_names, telegram_id),
                "30d": _build_leaderboard_bucket(lb_30d, masked_names, telegram_id),
                "monthly": _build_leaderboard_bucket(lb_month, masked_names, telegram_id),
            },
        },
    }


async def compute_size_accuracy_by_platform(session: AsyncSession, *, limit: int = 500) -> list[dict]:
    """Compare options_json.predicted_size_mb vs actual file_size_bytes per platform for calibration."""
    rows = (
        await session.execute(
            select(DownloadJob.platform, DownloadJob.file_size_bytes, DownloadJob.options_json)
            .where(DownloadJob.status == "done", DownloadJob.file_size_bytes > 0)
            .order_by(DownloadJob.created_at.desc())
            .limit(limit)
        )
    ).all()
    buckets: dict[str, list[float]] = {}
    for plat, actual_bytes, opts in rows:
        if not isinstance(opts, dict):
            continue
        pred = opts.get("predicted_size_mb")
        if pred is None:
            continue
        try:
            pred_mb = float(pred)
        except (TypeError, ValueError):
            continue
        if pred_mb <= 0:
            continue
        actual_mb = float(actual_bytes) / (1024 * 1024)
        if actual_mb <= 0:
            continue
        err_pct = abs(pred_mb - actual_mb) / actual_mb * 100.0
        buckets.setdefault(plat or "other", []).append(min(500.0, err_pct))
    return [
        {
            "platform": p,
            "samples": len(errs),
            "avg_error_pct": round(sum(errs) / len(errs), 1),
        }
        for p, errs in sorted(buckets.items(), key=lambda kv: len(kv[1]), reverse=True)
    ]


async def compute_provider_timeline_24h(session: AsyncSession) -> list[dict]:
    """Return 24 hourly status buckets ('ok'|'warn'|'down'|'idle') per active platform from real job outcomes."""
    now_utc = utcnow()
    since = now_utc - timedelta(hours=24)
    rows = (
        await session.execute(
            select(DownloadJob.platform, DownloadJob.status, DownloadJob.created_at)
            .where(DownloadJob.created_at >= since, DownloadJob.status.in_(("done", "failed")))
        )
    ).all()
    stats: dict[str, dict[int, list[int]]] = {}
    for plat, st, created_at in rows:
        if created_at is None:
            continue
        dt = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
        age_h = int((now_utc - dt).total_seconds() // 3600)
        slot = 23 - max(0, min(23, age_h))
        bucket = stats.setdefault(plat or "other", {}).setdefault(slot, [0, 0])
        if st == "done":
            bucket[0] += 1
        else:
            bucket[1] += 1
    out: list[dict] = []
    for plat, slot_map in sorted(stats.items(), key=lambda kv: sum(d + f for d, f in kv[1].values()), reverse=True)[:8]:
        slots: list[str] = []
        for idx in range(24):
            done_c, fail_c = slot_map.get(idx, (0, 0))
            tot = done_c + fail_c
            if tot == 0:
                slots.append("idle")
            elif fail_c == 0 or (fail_c / tot) < 0.2:
                slots.append("ok")
            elif (fail_c / tot) < 0.6:
                slots.append("warn")
            else:
                slots.append("down")
        out.append({"platform": plat, "slots": slots})
    return out


async def build_weekly_user_digest_html(
    session: AsyncSession,
    telegram_id: int,
    *,
    lang: str = "fa",
    app_name: str | None = None,
) -> str:
    """Render a compact Telegram HTML Weekly Wrapped Digest summarizing a user's last 7 days."""
    from bot.locales.texts import t
    from bot.services.app_settings_service import get_store_settings

    brand = app_name or (await get_store_settings(session)).app_name
    hub = await compute_user_reports_hub(session, telegram_id, month_offset=0)
    wk = hub["weekly"]
    lb = hub["analytics"]["leaderboard"]["7d"]
    top_plat = wk["platforms"][0]["platform"].upper() if wk["platforms"] else "—"
    rank_line = (
        t(lang, "weekly_digest_rank", rank=lb["rank"], total=lb["total_participants"])
        if lb["rank"] is not None
        else ""
    )
    return t(
        lang,
        "weekly_digest_body",
        app_name=brand,
        completed=wk["completed"],
        bytes_fmt=fmt_bytes(wk["bytes"]),
        top_plat=top_plat,
        rank_line=rank_line,
        cached_count=hub["analytics"]["cache_savings"]["cached_count"],
    )

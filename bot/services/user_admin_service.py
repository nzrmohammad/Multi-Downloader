"""Admin user directory, dossier, quota/expiry extension, deletion, and bulk actions."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import (
    ChannelBridgeRule,
    CryptoInvoice,
    DownloadJob,
    GiftDropLink,
    GiftRedemption,
    GroupConfig,
    LibraryCollection,
    LuckyWheelSpin,
    Order,
    PendingModerationItem,
    ResellerApiKey,
    ScheduledPost,
    SharedPaymentLink,
    SubscriptionPlan,
    SupportTicket,
    TeamMember,
    TopupRequest,
    User,
    UserGift,
    UserIGSession,
    UserSubscription,
    WaitlistRequest,
    Wallet,
    WalletLedger,
    WatchSubscription,
    utcnow,
)
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.app_settings_service import get_store_settings
from bot.services.referral_service import resolve_inviter_commission_percent


def _ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def list_admin_users_enriched(
    session: AsyncSession,
    *,
    search: str = "",
    limit: int = 200,
    users_override: list[User] | None = None,
) -> list[dict]:
    """Return enriched admin user directory with wallet, plan, usage, and referral metrics."""
    store = await get_store_settings(session)
    tz_name = store.timezone or get_settings().TIMEZONE or "Asia/Tehran"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = ZoneInfo("Asia/Tehran")

    now_utc = utcnow()
    today_start_utc = datetime.now(tz).replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)

    users = users_override if users_override is not None else await UserRepository(session).list_users(limit=limit, search=search)
    if not users:
        return []

    tg_ids = [u.telegram_id for u in users]

    wallets_rows = (
        await session.execute(select(Wallet.user_telegram_id, Wallet.balance).where(Wallet.user_telegram_id.in_(tg_ids)))
    ).all()
    wallet_map = {int(uid): int(bal or 0) for uid, bal in wallets_rows}

    sub_rows = (
        await session.execute(
            select(UserSubscription, SubscriptionPlan)
            .join(SubscriptionPlan, SubscriptionPlan.id == UserSubscription.plan_id)
            .where(
                UserSubscription.user_telegram_id.in_(tg_ids),
                UserSubscription.status == "active",
                UserSubscription.expires_at > now_utc,
            )
            .order_by(UserSubscription.expires_at.desc())
        )
    ).all()
    sub_map: dict[int, tuple[UserSubscription, SubscriptionPlan]] = {}
    for sub, plan in sub_rows:
        uid = int(sub.user_telegram_id)
        if uid not in sub_map:
            sub_map[uid] = (sub, plan)

    dl_rows = (
        await session.execute(
            select(
                DownloadJob.user_telegram_id,
                func.count(DownloadJob.id),
                func.coalesce(func.sum(DownloadJob.file_size_bytes), 0),
            )
            .where(DownloadJob.user_telegram_id.in_(tg_ids), DownloadJob.status == "done")
            .group_by(DownloadJob.user_telegram_id)
        )
    ).all()
    dl_map = {int(uid): (int(cnt or 0), int(b or 0)) for uid, cnt, b in dl_rows}

    today_rows = (
        await session.execute(
            select(DownloadJob.user_telegram_id, func.count(DownloadJob.id))
            .where(
                DownloadJob.user_telegram_id.in_(tg_ids),
                DownloadJob.created_at >= today_start_utc,
                DownloadJob.status.in_(("queued", "running", "done")),
            )
            .group_by(DownloadJob.user_telegram_id)
        )
    ).all()
    used_today_map = {int(uid): int(cnt or 0) for uid, cnt in today_rows}

    ref_rows = (
        await session.execute(
            select(User.referred_by_id, func.count(User.id))
            .where(User.referred_by_id.in_(tg_ids))
            .group_by(User.referred_by_id)
        )
    ).all()
    ref_map = {int(rid): int(cnt or 0) for rid, cnt in ref_rows if rid is not None}

    items: list[dict] = []
    for u in users:
        uid = int(u.telegram_id)
        active = sub_map.get(uid)
        is_paid = active is not None
        expires_at = _ensure_aware(active[0].expires_at) if active else None
        days_left = max(0, (expires_at - now_utc).days + (1 if (expires_at - now_utc).seconds > 0 else 0)) if expires_at else None
        daily_quota = active[1].daily_quota if active else max(0, store.free_daily_quota + int(u.bonus_daily_downloads or 0))
        used_today = used_today_map.get(uid, 0)
        tot_cnt, tot_bytes = dl_map.get(uid, (0, 0))
        invited_count = ref_map.get(uid, 0)
        commission_pct = (
            await resolve_inviter_commission_percent(session, uid, store=store) if store.referral_enabled else 0
        )

        if u.is_banned:
            status_tag = "banned"
        elif is_paid and days_left is not None and days_left <= 5:
            status_tag = "expiring"
        elif is_paid:
            status_tag = "active"
        else:
            status_tag = "free"

        items.append(
            {
                "telegram_id": uid,
                "username": u.username,
                "full_name": u.full_name,
                "phone_number": u.phone_number,
                "email": u.email,
                "birth_date_jalali": u.birth_date_jalali,
                "is_banned": u.is_banned,
                "balance": wallet_map.get(uid, 0),
                "plan_id": active[1].id if active else None,
                "plan_slug": active[1].slug if active else "free",
                "plan_name": active[1].name_fa if active else "رایگان",
                "is_paid": is_paid,
                "expires_at": expires_at.isoformat() if expires_at else None,
                "days_left": days_left,
                "daily_quota": daily_quota,
                "used_today": used_today,
                "extra_quota_balance": int(u.extra_quota_balance or 0),
                "total_downloads": tot_cnt,
                "total_bytes": tot_bytes,
                "invited_count": invited_count,
                "commission_percent": commission_pct,
                "status_tag": status_tag,
                "created_at": (_ensure_aware(u.created_at) or now_utc).isoformat(),
            }
        )
    return items


async def get_admin_user_detail(session: AsyncSession, tg_id: int) -> dict | None:
    """Build complete user dossier (identity, active plan, downloads, transactions, referrals)."""
    user = await UserRepository(session).get_by_telegram_id(tg_id)
    if user is None:
        return None
    rows = await list_admin_users_enriched(session, users_override=[user])
    summary = rows[0]

    # Recent download jobs
    jobs = (
        await session.execute(
            select(DownloadJob)
            .where(DownloadJob.user_telegram_id == tg_id)
            .order_by(DownloadJob.created_at.desc())
            .limit(20)
        )
    ).scalars().all()
    recent_downloads = [
        {
            "job_uid": j.job_uid,
            "platform": j.platform,
            "title": j.title or j.source_url[:48],
            "quality": j.quality,
            "media_type": j.media_type or "video",
            "status": j.status,
            "file_size_bytes": int(j.file_size_bytes or 0),
            "created_at": (_ensure_aware(j.created_at) or utcnow()).isoformat(),
        }
        for j in jobs
    ]

    # Recent transactions: TopupRequests + CryptoInvoices + Orders
    transactions: list[dict] = []
    topups = (
        await session.execute(
            select(TopupRequest)
            .where(TopupRequest.user_telegram_id == tg_id)
            .order_by(TopupRequest.created_at.desc())
            .limit(15)
        )
    ).scalars().all()
    for tp in topups:
        transactions.append(
            {
                "id": f"tp_{tp.id}",
                "title": "کارت‌به‌کارت آنی" if tp.method == "card_auto" else "واریز کارت‌به‌کارت",
                "amount": int(tp.amount),
                "direction": "in",
                "status": "success" if tp.status == "approved" else "pending" if tp.status == "pending" else "failed",
                "status_label": "تاییدشده" if tp.status == "approved" else "در انتظار" if tp.status == "pending" else "ردشده",
                "ref": tp.tracking_code or f"topup #{tp.id}",
                "created_at": (_ensure_aware(tp.created_at) or utcnow()).isoformat(),
            }
        )

    orders = (
        await session.execute(
            select(Order).where(Order.user_telegram_id == tg_id).order_by(Order.created_at.desc()).limit(15)
        )
    ).scalars().all()
    for ord_row in orders:
        transactions.append(
            {
                "id": f"ord_{ord_row.id}",
                "title": f"خرید اشتراک {ord_row.plan_name}",
                "amount": int(ord_row.amount),
                "direction": "out",
                "status": "success",
                "status_label": "موفق",
                "ref": ord_row.coupon_code or f"order #{ord_row.id}",
                "created_at": (_ensure_aware(ord_row.created_at) or utcnow()).isoformat(),
            }
        )

    crypto_rows = (
        await session.execute(
            select(CryptoInvoice)
            .where(CryptoInvoice.user_telegram_id == tg_id)
            .order_by(CryptoInvoice.created_at.desc())
            .limit(10)
        )
    ).scalars().all()
    for inv in crypto_rows:
        transactions.append(
            {
                "id": f"cr_{inv.id}",
                "title": f"شارژ کریپتو ({inv.coin})",
                "amount": int(inv.amount_toman),
                "direction": "in",
                "status": "success" if inv.status == "paid" else "pending" if inv.status == "pending" else "failed",
                "status_label": "موفق" if inv.status == "paid" else "در انتظار" if inv.status == "pending" else "منقضی",
                "ref": inv.code,
                "created_at": (_ensure_aware(inv.created_at) or utcnow()).isoformat(),
            }
        )

    transactions.sort(key=lambda x: x["created_at"], reverse=True)

    # Referral network summary
    referrer_label: str | None = None
    referrer_id: int | None = user.referred_by_id if user else None
    if referrer_id:
        ref_user = await UserRepository(session).get_by_telegram_id(referrer_id)
        referrer_label = (
            (ref_user.full_name or (f"@{ref_user.username}" if ref_user.username else None) or f"#{referrer_id}")
            if ref_user
            else f"#{referrer_id}"
        )

    invited_ids = list(
        (await session.execute(select(User.telegram_id).where(User.referred_by_id == tg_id))).scalars().all()
    )
    referred_sales = (
        int(
            (
                await session.execute(
                    select(func.coalesce(func.sum(Order.amount), 0)).where(
                        Order.user_telegram_id.in_(invited_ids),
                        Order.status == "paid",
                    )
                )
            ).scalar_one()
            or 0
        )
        if invited_ids
        else 0
    )
    commission_earned = int(
        (
            await session.execute(
                select(func.coalesce(func.sum(WalletLedger.delta), 0)).where(
                    WalletLedger.user_telegram_id == tg_id,
                    WalletLedger.kind == "referral",
                    WalletLedger.delta > 0,
                )
            )
        ).scalar_one()
        or 0
    )

    return {
        "user": summary,
        "recent_downloads": recent_downloads,
        "transactions": transactions[:25],
        "referral": {
            "referrer_id": referrer_id,
            "referrer_label": referrer_label,
            "invited_count": len(invited_ids),
            "referred_sales_toman": referred_sales,
            "commission_earned_toman": commission_earned,
        },
    }


async def update_admin_user_profile(session: AsyncSession, tg_id: int, patch: dict) -> User | None:
    """Update basic editable user profile attributes from admin dossier modal."""
    user = await UserRepository(session).get_by_telegram_id(tg_id)
    if user is None:
        return None
    if "full_name" in patch:
        user.full_name = str(patch.get("full_name") or "").strip()[:128] or None
    if "username" in patch:
        raw_u = str(patch.get("username") or "").strip().lstrip("@")[:64]
        user.username = raw_u or None
    if "email" in patch:
        raw_e = str(patch.get("email") or "").strip()[:254]
        user.email = raw_e or None
    if "phone_number" in patch:
        raw_p = str(patch.get("phone_number") or "").strip()[:32]
        user.phone_number = raw_p or None
    if "birth_date_jalali" in patch:
        raw_b = str(patch.get("birth_date_jalali") or "").strip()[:16]
        user.birth_date_jalali = raw_b or None
    await session.flush()
    return user


async def extend_user_quota_or_plan(
    session: AsyncSession,
    tg_id: int,
    *,
    plan_id: int | None = None,
    extend_days: int = 0,
    extra_downloads: int = 0,
    reset_to_free: bool = False,
) -> dict:
    """Grant/switch subscription plan, revoke back to free, extend days, and/or adjust extra quota."""
    user = await UserRepository(session).get_or_create(tg_id)
    sub_repo = SubscriptionRepository(session)
    activated_plan_name: str | None = None
    revoked_count = 0

    if reset_to_free:
        revoked_count = await sub_repo.revoke_active_subscriptions(tg_id)
    else:
        if plan_id and plan_id > 0:
            plan = await sub_repo.get_plan(plan_id)
            if plan is None:
                raise ValueError("پلن انتخاب‌شده یافت نشد.")
            await sub_repo.activate_plan(tg_id, plan)
            activated_plan_name = plan.name_fa

        if extend_days != 0:
            active = await sub_repo.get_active_subscription(tg_id)
            if active is not None:
                sub = active[0]
                base = max(_ensure_aware(sub.expires_at) or utcnow(), utcnow())
                sub.expires_at = base + timedelta(days=extend_days)
                sub.reminded_before_expiry = False

    if extra_downloads != 0:
        user.extra_quota_balance = max(0, int(user.extra_quota_balance or 0) + int(extra_downloads))

    await session.flush()
    return {
        "activated_plan": activated_plan_name,
        "revoked_subscriptions": revoked_count,
        "extra_quota_balance": user.extra_quota_balance,
    }


async def delete_admin_user(session: AsyncSession, tg_id: int, *, purge_downloads: bool = False) -> bool:
    """Delete a user and dependent DB rows so they can /start fresh without FK errors."""
    user = await UserRepository(session).get_by_telegram_id(tg_id)
    if user is None:
        return False

    # Clear dependent records referencing users.telegram_id
    for model in (
        UserSubscription,
        Wallet,
        UserIGSession,
        ResellerApiKey,
        WatchSubscription,
        GiftRedemption,
        ScheduledPost,
        LibraryCollection,
        ChannelBridgeRule,
        WaitlistRequest,
        WalletLedger,
        TopupRequest,
        Order,
        SupportTicket,
        LuckyWheelSpin,
        CryptoInvoice,
    ):
        await session.execute(delete(model).where(model.user_telegram_id == tg_id))

    await session.execute(
        delete(TeamMember).where(or_(TeamMember.owner_telegram_id == tg_id, TeamMember.member_telegram_id == tg_id))
    )
    await session.execute(delete(GroupConfig).where(GroupConfig.owner_telegram_id == tg_id))
    await session.execute(delete(GiftDropLink).where(GiftDropLink.creator_telegram_id == tg_id))
    await session.execute(delete(PendingModerationItem).where(PendingModerationItem.owner_telegram_id == tg_id))
    await session.execute(delete(SharedPaymentLink).where(SharedPaymentLink.creator_telegram_id == tg_id))
    await session.execute(delete(UserGift).where(UserGift.sender_telegram_id == tg_id))

    if purge_downloads:
        await session.execute(delete(DownloadJob).where(DownloadJob.user_telegram_id == tg_id))

    await session.execute(delete(User).where(User.telegram_id == tg_id))
    await session.flush()
    return True


async def execute_bulk_user_action(
    session: AsyncSession,
    telegram_ids: list[int],
    action: str,
    *,
    delta: int = 0,
    plan_id: int | None = None,
    message: str = "",
    bot=None,
) -> dict:
    """Apply an administrative action cleanly over a target set of users."""
    clean_ids = sorted({int(x) for x in telegram_ids if int(x) > 0})
    if not clean_ids:
        raise ValueError("هیچ کاربری انتخاب نشده است.")

    affected = 0
    if action == "gift_wallet":
        if delta == 0:
            raise ValueError("مبلغ تغییر موجودی باید غیرصفر باشد.")
        wrepo = WalletRepository(session)
        for uid in clean_ids:
            await wrepo.adjust_balance(uid, delta, kind="admin_adjust", note="عملیات گروهی مدیریت")
            affected += 1
    elif action == "grant_plan":
        sub_repo = SubscriptionRepository(session)
        plan = await sub_repo.get_plan(int(plan_id or 0))
        if plan is None:
            raise ValueError("پلن معتبر انتخاب نشده است.")
        for uid in clean_ids:
            await UserRepository(session).get_or_create(uid)
            await sub_repo.activate_plan(uid, plan)
            affected += 1
    elif action in ("ban", "unban"):
        target_state = action == "ban"
        rows = (await session.execute(select(User).where(User.telegram_id.in_(clean_ids)))).scalars().all()
        for u in rows:
            u.is_banned = target_state
            affected += 1
    elif action == "broadcast":
        txt = (message or "").strip()
        if not txt:
            raise ValueError("متن پیام نمی‌تواند خالی باشد.")
        for uid in clean_ids:
            if bot is not None:
                try:
                    await bot.send_message(uid, txt, parse_mode="HTML")
                    affected += 1
                except Exception:
                    pass
    else:
        raise ValueError("عملیات گروهی نامعتبر است.")

    await session.flush()
    return {"affected": affected}

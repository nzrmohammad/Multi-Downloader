"""Peer wallet transfers, direct/link gifts (credit or plan), and group cash packets."""

from __future__ import annotations

import secrets
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import SubscriptionPlan, User, UserGift, utcnow
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.wallet_repo import WalletRepository

MIN_TRANSFER_TOMAN = 5_000
MIN_PACKET_PER_PERSON_TOMAN = 5_000
MIN_PACKET_PEOPLE = 2
MAX_PACKET_PEOPLE = 50


async def resolve_recipient(session: AsyncSession, query: str) -> User | None:
    """Find a registered user by numeric Telegram ID or @username."""
    raw = (query or "").strip()
    if not raw:
        return None
    if raw.lstrip("-").isdigit():
        res = await session.execute(select(User).where(User.telegram_id == int(raw)))
        return res.scalar_one_or_none()
    uname = raw.lstrip("@").strip().lower()
    if not uname:
        return None
    res = await session.execute(select(User).where(func.lower(User.username) == uname))
    return res.scalar_one_or_none()


def _format_user_label(user: User) -> str:
    if user.username:
        return f"@{user.username}"
    return user.full_name or str(user.telegram_id)


def _compute_packet_share(remaining_toman: int, remaining_claims: int, split_mode: str) -> int:
    if remaining_claims <= 1:
        return max(0, remaining_toman)
    if split_mode == "random":
        floor_each = min(1_000, max(1, remaining_toman // remaining_claims))
        reserve = floor_each * (remaining_claims - 1)
        pool = max(1, remaining_toman - reserve)
        avg = max(1, pool // remaining_claims)
        max_bonus = max(1, min(pool - floor_each, avg * 2 - floor_each))
        return floor_each + (secrets.randbelow(max_bonus) if max_bonus > 0 else 0)
    return max(0, remaining_toman // remaining_claims)


async def _gift_limits(session: AsyncSession) -> tuple[int, int]:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    return (
        max(0, store.min_transfer_toman or MIN_TRANSFER_TOMAN),
        max(0, store.min_packet_per_person_toman or MIN_PACKET_PER_PERSON_TOMAN),
    )


async def transfer_wallet_balance(
    session: AsyncSession,
    sender_id: int,
    recipient_query: str,
    amount_toman: int,
    note: str = "",
) -> dict:
    """Atomically transfer Toman balance from sender wallet to another user's wallet."""
    min_transfer, _ = await _gift_limits(session)
    amount = int(amount_toman or 0)
    if amount < min_transfer:
        raise ValueError(f"حداقل مبلغ انتقال {min_transfer:,} تومان است.")

    recipient = await resolve_recipient(session, recipient_query)
    if recipient is None:
        raise ValueError("کاربر گیرنده در ربات یافت نشد. گیرنده باید حداقل یک‌بار ربات را استارت کرده باشد.")
    if recipient.telegram_id == sender_id:
        raise ValueError("امکان انتقال موجودی به حساب خودتان وجود ندارد.")

    clean_note = (note or "").strip()[:200]
    wallet_repo = WalletRepository(session)
    sender_note = f"انتقال به {_format_user_label(recipient)}" + (f": {clean_note}" if clean_note else "")
    receiver_note = f"دریافت انتقال از {sender_id}" + (f": {clean_note}" if clean_note else "")

    try:
        sender_wallet = await wallet_repo.adjust_balance(
            sender_id,
            -amount,
            kind="transfer_out",
            reference=f"to:{recipient.telegram_id}",
            note=sender_note,
        )
    except ValueError as exc:
        raise ValueError(f"موجودی کیف پول شما کافی نیست (نیاز: {amount:,} تومان).") from exc

    await wallet_repo.adjust_balance(
        recipient.telegram_id,
        amount,
        kind="transfer_in",
        reference=f"from:{sender_id}",
        note=receiver_note,
    )
    return {
        "ok": True,
        "amount": amount,
        "recipient_telegram_id": recipient.telegram_id,
        "recipient_label": _format_user_label(recipient),
        "new_balance": sender_wallet.balance,
        "note": clean_note,
    }


async def send_user_gift(
    session: AsyncSession,
    sender_id: int,
    *,
    gift_type: str,
    delivery_mode: str = "direct",
    amount_toman: int = 0,
    plan_id: int | None = None,
    recipient_query: str = "",
    max_claims: int = 1,
    split_mode: str = "equal",
    note: str = "",
) -> dict:
    """Create a peer gift (wallet credit, plan, or group packet) funded from sender wallet."""
    clean_type = (gift_type or "").strip().lower()
    if clean_type not in {"wallet_credit", "plan", "group_packet"}:
        raise ValueError("نوع هدیه نامعتبر است.")

    clean_note = (note or "").strip()[:240]
    wallet_repo = WalletRepository(session)
    sub_repo = SubscriptionRepository(session)

    plan: SubscriptionPlan | None = None
    total_cost = 0
    claims_limit = 1
    clean_mode = "direct" if delivery_mode == "direct" else "link"
    clean_split = "random" if split_mode == "random" else "equal"

    min_transfer, min_packet_per = await _gift_limits(session)
    if clean_type == "wallet_credit":
        total_cost = int(amount_toman or 0)
        if total_cost < min_transfer:
            raise ValueError(f"حداقل مبلغ هدیه {min_transfer:,} تومان است.")
    elif clean_type == "plan":
        if not plan_id:
            raise ValueError("بسته اشتراک انتخاب نشده است.")
        plan = await sub_repo.get_plan(int(plan_id))
        if plan is None or not plan.is_active:
            raise ValueError("بسته اشتراک انتخاب‌شده معتبر نیست.")
        total_cost = int(plan.price_toman)
    else:
        clean_mode = "packet"
        claims_limit = max(MIN_PACKET_PEOPLE, min(MAX_PACKET_PEOPLE, int(max_claims or 5)))
        total_cost = int(amount_toman or 0)
        min_packet = min_packet_per * claims_limit
        if total_cost < min_packet:
            raise ValueError(f"حداقل مبلغ کل پاکت برای {claims_limit} نفر، {min_packet:,} تومان است.")

    recipient: User | None = None
    if clean_mode == "direct":
        recipient = await resolve_recipient(session, recipient_query)
        if recipient is None:
            raise ValueError("کاربر گیرنده در ربات یافت نشد.")
        if recipient.telegram_id == sender_id:
            raise ValueError("امکان ارسال هدیه به خودتان وجود ندارد.")

    if total_cost > 0:
        try:
            sender_wallet = await wallet_repo.adjust_balance(
                sender_id,
                -total_cost,
                kind="gift_sent",
                reference=f"{clean_type}:{clean_mode}",
                note=clean_note or f"ارسال هدیه ({clean_type})",
            )
        except ValueError as exc:
            raise ValueError(f"موجودی کیف پول شما کافی نیست (نیاز: {total_cost:,} تومان).") from exc
    else:
        sender_wallet = await wallet_repo.get_wallet(sender_id)

    prefix = "PKT" if clean_type == "group_packet" else "GFT"
    code = f"{prefix}-{secrets.token_hex(4).upper()}"

    if clean_mode == "direct" and recipient is not None:
        if clean_type == "wallet_credit":
            await wallet_repo.adjust_balance(
                recipient.telegram_id,
                total_cost,
                kind="gift_received",
                reference=f"gift:{code}",
                note=clean_note or f"هدیه کیف پول از کاربر {sender_id}",
            )
        elif clean_type == "plan" and plan is not None:
            await sub_repo.activate_plan(recipient.telegram_id, plan)
            await sub_repo.create_order(
                telegram_id=sender_id,
                plan=plan,
                amount=total_cost,
                coupon_code=f"GIFT:{recipient.telegram_id}:{code}",
            )

        gift = UserGift(
            code=code,
            sender_telegram_id=sender_id,
            gift_type=clean_type,
            delivery_mode="direct",
            recipient_telegram_id=recipient.telegram_id,
            plan_id=plan.id if plan else None,
            amount_toman=total_cost,
            remaining_toman=0,
            max_claims=1,
            claimed_count=1,
            split_mode="equal",
            claimers_json=[{"telegram_id": recipient.telegram_id, "amount": total_cost}],
            note=clean_note,
            status="sent",
            expires_at=None,
        )
        session.add(gift)
        await session.flush()
        return {
            "ok": True,
            "code": gift.code,
            "gift_type": gift.gift_type,
            "delivery_mode": "direct",
            "amount_toman": total_cost,
            "plan_name": plan.name_en or plan.name_fa if plan else None,
            "recipient_telegram_id": recipient.telegram_id,
            "recipient_label": _format_user_label(recipient),
            "new_balance": sender_wallet.balance,
            "note": clean_note,
        }

    gift = UserGift(
        code=code,
        sender_telegram_id=sender_id,
        gift_type=clean_type,
        delivery_mode=clean_mode,
        recipient_telegram_id=None,
        plan_id=plan.id if plan else None,
        amount_toman=total_cost,
        remaining_toman=total_cost,
        max_claims=claims_limit,
        claimed_count=0,
        split_mode=clean_split,
        claimers_json=[],
        note=clean_note,
        status="active",
        expires_at=utcnow() + timedelta(days=7),
    )
    session.add(gift)
    await session.flush()
    return {
        "ok": True,
        "code": gift.code,
        "gift_type": gift.gift_type,
        "delivery_mode": clean_mode,
        "amount_toman": total_cost,
        "max_claims": claims_limit,
        "split_mode": clean_split,
        "plan_name": plan.name_en or plan.name_fa if plan else None,
        "new_balance": sender_wallet.balance,
        "note": clean_note,
    }


async def claim_user_gift(session: AsyncSession, claimer: User, raw_code: str) -> dict:
    """Atomically claim a shareable GFT-/PKT- gift link."""
    clean = (raw_code or "").strip().upper().removeprefix("GIFT_")
    gift = (await session.execute(select(UserGift).where(UserGift.code == clean))).scalar_one_or_none()
    if gift is None or gift.status not in {"active"}:
        return {"ok": False, "error": "این لینک هدیه معتبر نیست یا قبلاً دریافت شده است."}

    if gift.expires_at is not None:
        exp = gift.expires_at if gift.expires_at.tzinfo else gift.expires_at.replace(tzinfo=utcnow().tzinfo)
        if exp <= utcnow():
            gift.status = "expired"
            await session.flush()
            return {"ok": False, "error": "مهلت دریافت این هدیه به پایان رسیده است."}

    if claimer.telegram_id == gift.sender_telegram_id and claimer.telegram_id not in get_settings().ADMIN_IDS:
        return {"ok": False, "error": "نمی‌توانید هدیه ساخته شده توسط خودتان را دریافت کنید."}

    claimers = list(gift.claimers_json or [])
    if any(int(c.get("telegram_id", 0)) == claimer.telegram_id for c in claimers if isinstance(c, dict)):
        return {"ok": False, "error": "شما قبلاً از این هدیه استفاده کرده‌اید."}

    sub_repo = SubscriptionRepository(session)
    plan = None
    if gift.gift_type == "plan" and gift.plan_id:
        plan = await sub_repo.get_plan(gift.plan_id)
        if plan is None:
            return {"ok": False, "error": "بسته مرتبط با این هدیه یافت نشد."}

    remaining_slots = max(1, gift.max_claims - gift.claimed_count)
    share_toman = 0
    if gift.gift_type in {"wallet_credit", "group_packet"}:
        share_toman = _compute_packet_share(gift.remaining_toman, remaining_slots, gift.split_mode)
    new_remaining_toman = max(0, gift.remaining_toman - share_toman)
    new_claimed = gift.claimed_count + 1
    new_status = "claimed" if new_claimed >= gift.max_claims else "active"
    new_claimers = claimers + [{"telegram_id": claimer.telegram_id, "amount": share_toman}]

    res = await session.execute(
        update(UserGift)
        .where(
            UserGift.id == gift.id,
            UserGift.status == "active",
            UserGift.claimed_count == gift.claimed_count,
            UserGift.remaining_toman == gift.remaining_toman,
            UserGift.claimed_count < UserGift.max_claims,
        )
        .values(
            claimed_count=new_claimed,
            remaining_toman=new_remaining_toman,
            status=new_status,
            claimers_json=new_claimers,
        )
    )
    if res.rowcount != 1:
        return {"ok": False, "error": "ظرفیت این هدیه هم‌اکنون تکمیل شد."}

    await session.refresh(gift)
    message = ""
    if gift.gift_type in {"wallet_credit", "group_packet"} and share_toman > 0:
        await WalletRepository(session).adjust_balance(
            claimer.telegram_id,
            share_toman,
            kind="gift_received",
            reference=f"gift:{gift.code}",
            note=gift.note or "دریافت هدیه شانس",
        )
        message = f"🎁 {share_toman:,} تومان به کیف پول شما اضافه شد!"
    elif plan is not None:
        await sub_repo.activate_plan(claimer.telegram_id, plan)
        await sub_repo.create_order(
            telegram_id=gift.sender_telegram_id,
            plan=plan,
            amount=gift.amount_toman,
            coupon_code=f"GIFT:{claimer.telegram_id}:{gift.code}",
        )
        message = f"🎁 اشتراک «{plan.name_en or plan.name_fa}» برای شما فعال شد!"

    return {
        "ok": True,
        "code": gift.code,
        "gift_type": gift.gift_type,
        "amount_toman": share_toman,
        "message": message or "🎁 هدیه با موفقیت دریافت شد!",
        "note": gift.note,
    }


async def list_sent_user_gifts(
    session: AsyncSession,
    sender_id: int,
    bot_username: str = "",
) -> list[dict]:
    """List recent peer gifts created by a user for the Gift modal History tab."""
    res = await session.execute(
        select(UserGift)
        .where(UserGift.sender_telegram_id == sender_id)
        .order_by(UserGift.created_at.desc())
        .limit(25)
    )
    rows = list(res.scalars().all())
    uname = (bot_username or "").lstrip("@").strip()
    out: list[dict] = []
    for g in rows:
        share_url = ""
        if g.delivery_mode in {"link", "packet"}:
            share_url = f"https://t.me/{uname}?start=gift_{g.code}" if uname else g.code
        out.append(
            {
                "id": g.id,
                "code": g.code,
                "gift_type": g.gift_type,
                "delivery_mode": g.delivery_mode,
                "recipient_telegram_id": g.recipient_telegram_id,
                "plan_id": g.plan_id,
                "amount_toman": g.amount_toman,
                "max_claims": g.max_claims,
                "claimed_count": g.claimed_count,
                "split_mode": g.split_mode,
                "status": g.status,
                "note": g.note,
                "share_url": share_url,
                "created_at": g.created_at.isoformat(),
            }
        )
    return out

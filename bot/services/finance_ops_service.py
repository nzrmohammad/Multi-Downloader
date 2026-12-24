"""Admin financial operations: segmented broadcast, CSV accounting export, campaigns, raffles & TxID check."""
from __future__ import annotations

import csv
import io
import ipaddress
import secrets
from datetime import timedelta
from html import escape
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from aiogram import Bot
from aiogram.types import FSInputFile
from sqlalchemy import exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.common.helpers import resolve_bot_username
from bot.config import get_settings
from bot.db.models import (
    AppSetting,
    CryptoInvoice,
    Order,
    TopupRequest,
    User,
    UserSubscription,
    Wallet,
    WalletLedger,
    utcnow,
)
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.app_settings_service import get_store_settings
from bot.services.crypto_gateway import _fetch_ton_incoming, _fetch_trx_incoming
from bot.services.user_admin_service import extend_user_quota_or_plan

CAMPAIGNS_KEY = "admin_campaigns"
RAFFLES_KEY = "admin_raffles"


async def _load_list_setting(session: AsyncSession, key: str) -> list[dict[str, Any]]:
    row = await session.get(AppSetting, key)
    if row is None or not isinstance(row.value_json, dict):
        return []
    items = row.value_json.get("items")
    return list(items) if isinstance(items, list) else []


async def _save_list_setting(session: AsyncSession, key: str, items: list[dict[str, Any]]) -> None:
    row = await session.get(AppSetting, key)
    payload = {"items": items}
    if row is None:
        session.add(AppSetting(key=key, value_json=payload))
    else:
        row.value_json = payload


def _is_safe_public_http_url(raw_url: str) -> bool:
    parsed = urlparse(raw_url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1") or host.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return True
    return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast)


async def list_broadcast_targets(session: AsyncSession, segment: str) -> list[int]:
    """Return non-banned recipient Telegram IDs matching the requested segment."""
    seg = (segment or "all").strip().lower()
    active_sub_exists = exists().where(
        UserSubscription.user_telegram_id == User.telegram_id,
        UserSubscription.status == "active",
        UserSubscription.expires_at > utcnow(),
    )
    stmt = select(User.telegram_id).where(User.is_banned.is_(False))
    if seg == "active":
        stmt = stmt.where(active_sub_exists)
    elif seg == "expired":
        stmt = stmt.where(~active_sub_exists)
    elif seg == "buyers":
        paid_order = exists().where(Order.user_telegram_id == User.telegram_id, Order.status == "paid")
        approved_topup = exists().where(
            TopupRequest.user_telegram_id == User.telegram_id,
            TopupRequest.status == "approved",
        )
        stmt = stmt.where(paid_order | approved_topup)
    elif seg == "wallet":
        stmt = stmt.join(Wallet, Wallet.user_telegram_id == User.telegram_id).where(Wallet.balance > 0)
    res = await session.execute(stmt)
    return [int(x) for x in res.scalars().all()]


def resolve_broadcast_photo(photo_url: str, uploads_dir: Path | None) -> tuple[str | FSInputFile | None, str | None]:
    clean = (photo_url or "").strip()
    if not clean:
        return None, None
    if clean.startswith("/media/uploads/"):
        if uploads_dir is None:
            return None, "مسیر آپلود فایل پیکربندی نشده است."
        rel = clean.removeprefix("/media/uploads/").split("?", 1)[0].strip("/")
        base = uploads_dir.resolve()
        candidate = (base / rel).resolve()
        if not candidate.is_relative_to(base) or not candidate.is_file():
            return None, "فایل تصویر پیوست یافت نشد."
        return FSInputFile(candidate), None
    if not _is_safe_public_http_url(clean):
        return None, "آدرس تصویر معتبر یا عمومی نیست."
    return clean, None


def _csv_safe(value: Any) -> Any:
    """Neutralize spreadsheet formula injection in CSV string cells."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{value}"
    return value


async def execute_broadcast(
    bot: Bot,
    recipient_ids: list[int],
    text: str,
    *,
    photo: str | FSInputFile | None = None,
) -> tuple[int, int]:
    """Send HTML text or photo+caption broadcast sequentially to recipients."""
    sent = 0
    failed = 0
    for uid in recipient_ids:
        try:
            if photo is not None:
                if len(text) > 1024:
                    await bot.send_photo(uid, photo=photo)
                    await bot.send_message(uid, text, parse_mode="HTML")
                else:
                    await bot.send_photo(uid, photo=photo, caption=text, parse_mode="HTML")
            else:
                await bot.send_message(uid, text, parse_mode="HTML")
            sent += 1
        except Exception:
            failed += 1
    return sent, failed


async def build_finance_csv(session: AsyncSession, *, kind: str = "all", days: int = 30) -> bytes:
    """Export topups, orders, and wallet ledger entries as UTF-8 BOM CSV."""
    kind_clean = (kind or "all").strip().lower()
    cutoff = utcnow() - timedelta(days=max(1, min(3650, days)))
    rows_out: list[list[Any]] = []

    if kind_clean in ("all", "topups"):
        topups = (
            await session.execute(
                select(TopupRequest).where(TopupRequest.created_at >= cutoff).order_by(TopupRequest.created_at.desc())
            )
        ).scalars().all()
        for t in topups:
            rows_out.append(
                [
                    f"topup-{t.id}",
                    "Topup",
                    t.user_telegram_id,
                    t.amount,
                    f"{t.method}:{t.status}",
                    t.tracking_code or "",
                    t.created_at.isoformat(),
                ]
            )

    if kind_clean in ("all", "orders"):
        orders = (
            await session.execute(select(Order).where(Order.created_at >= cutoff).order_by(Order.created_at.desc()))
        ).scalars().all()
        for o in orders:
            rows_out.append(
                [
                    f"order-{o.id}",
                    "Order",
                    o.user_telegram_id,
                    o.amount,
                    f"{o.plan_name}:{o.status}",
                    o.coupon_code or "",
                    o.created_at.isoformat(),
                ]
            )

    if kind_clean in ("all", "wallet"):
        ledger = (
            await session.execute(
                select(WalletLedger).where(WalletLedger.created_at >= cutoff).order_by(WalletLedger.created_at.desc())
            )
        ).scalars().all()
        for w in ledger:
            rows_out.append(
                [
                    f"ledger-{w.id}",
                    "Wallet",
                    w.user_telegram_id,
                    w.delta,
                    w.kind,
                    w.reference or w.note,
                    w.created_at.isoformat(),
                ]
            )

    rows_out.sort(key=lambda r: r[6], reverse=True)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "Type", "UserTelegramID", "AmountToman", "StatusOrKind", "Reference", "CreatedAt"])
    writer.writerows([[_csv_safe(c) for c in row] for row in rows_out])
    return buf.getvalue().encode("utf-8-sig")


async def list_campaigns(session: AsyncSession, bot: Bot | None = None) -> list[dict[str, Any]]:
    items = await _load_list_setting(session, CAMPAIGNS_KEY)
    uname = await resolve_bot_username(bot) if bot is not None else ""
    for item in items:
        slug = str(item.get("slug") or "")
        item["share_url"] = f"https://t.me/{uname}?start=cmp_{slug}" if uname else f"?start=cmp_{slug}"
    return items


async def create_campaign(session: AsyncSession, *, title: str, source: str, slug: str | None = None) -> dict[str, Any]:
    clean_slug = (slug or f"c{secrets.token_hex(3)}").strip().lower().replace(" ", "_")[:32]
    items = await _load_list_setting(session, CAMPAIGNS_KEY)
    if any(str(x.get("slug")) == clean_slug for x in items):
        raise ValueError("این اسلاگ کمپین قبلاً ثبت شده است.")
    entry = {
        "id": f"cmp_{secrets.token_hex(4)}",
        "title": title.strip()[:80],
        "source": source.strip()[:64] or "تلگرام",
        "slug": clean_slug,
        "clicks": 0,
        "created_at": utcnow().isoformat(),
    }
    items.insert(0, entry)
    await _save_list_setting(session, CAMPAIGNS_KEY, items)
    return entry


async def delete_campaign(session: AsyncSession, campaign_id: str) -> None:
    items = [x for x in await _load_list_setting(session, CAMPAIGNS_KEY) if str(x.get("id")) != campaign_id]
    await _save_list_setting(session, CAMPAIGNS_KEY, items)


async def record_campaign_visit(session: AsyncSession, slug: str) -> None:
    clean = (slug or "").strip().lower()
    if not clean:
        return
    items = await _load_list_setting(session, CAMPAIGNS_KEY)
    changed = False
    for x in items:
        if str(x.get("slug")).lower() == clean:
            x["clicks"] = int(x.get("clicks") or 0) + 1
            changed = True
            break
    if changed:
        await _save_list_setting(session, CAMPAIGNS_KEY, items)


async def list_raffles(session: AsyncSession) -> list[dict[str, Any]]:
    return await _load_list_setting(session, RAFFLES_KEY)


async def create_raffle(
    session: AsyncSession,
    *,
    title: str,
    reward_type: str,
    reward_amount: int,
    winners_count: int,
    duration_hours: int,
) -> dict[str, Any]:
    rtype = reward_type if reward_type in ("wallet_toman", "extra_downloads", "bonus_days") else "extra_downloads"
    amt = max(1, int(reward_amount))
    wcount = max(1, min(50, int(winners_count)))
    hrs = max(1, min(720, int(duration_hours)))
    now = utcnow()
    entry = {
        "id": f"raf_{secrets.token_hex(4)}",
        "title": title.strip()[:96],
        "reward_type": rtype,
        "reward_amount": amt,
        "winners_count": wcount,
        "duration_hours": hrs,
        "ends_at": (now + timedelta(hours=hrs)).isoformat(),
        "status": "open",
        "winners": [],
        "created_at": now.isoformat(),
    }
    items = await _load_list_setting(session, RAFFLES_KEY)
    items.insert(0, entry)
    await _save_list_setting(session, RAFFLES_KEY, items)
    return entry


async def draw_raffle_winners(session: AsyncSession, raffle_id: str, bot: Bot | None = None) -> dict[str, Any]:
    items = await _load_list_setting(session, RAFFLES_KEY)
    target = next((x for x in items if str(x.get("id")) == raffle_id), None)
    if target is None:
        raise ValueError("قرعه‌کشی یافت نشد.")
    if target.get("status") == "drawn":
        raise ValueError("برندگان این قرعه‌کشی قبلاً انتخاب شده‌اند.")

    users = (
        await session.execute(select(User).where(User.is_banned.is_(False)).order_by(User.created_at.desc()).limit(1000))
    ).scalars().all()
    if not users:
        raise ValueError("کاربر واجد شرایطی برای قرعه‌کشی وجود ندارد.")

    k = min(len(users), max(1, int(target.get("winners_count") or 1)))
    chosen = secrets.SystemRandom().sample(list(users), k)
    rtype = str(target.get("reward_type") or "extra_downloads")
    amt = max(1, int(target.get("reward_amount") or 1))
    wallet_repo = WalletRepository(session)

    winners_meta: list[dict[str, Any]] = []
    reward_label = (
        f"{amt:,} تومان شارژ کیف پول"
        if rtype == "wallet_toman"
        else f"{amt} روز اشتراک هدیه" if rtype == "bonus_days" else f"{amt} دانلود اضافه"
    )
    for u in chosen:
        if rtype == "wallet_toman":
            await wallet_repo.adjust_balance(u.telegram_id, amt, kind="raffle_prize", note=f"قرعه‌کشی: {target['title']}")
        elif rtype == "bonus_days":
            await extend_user_quota_or_plan(session, u.telegram_id, extend_days=amt)
        else:
            u.extra_quota_balance += amt
        winners_meta.append(
            {
                "telegram_id": u.telegram_id,
                "label": u.full_name or (f"@{u.username}" if u.username else f"#{u.telegram_id}"),
            }
        )
        if bot is not None:
            try:
                await bot.send_message(
                    u.telegram_id,
                    f"🎉 <b>تبریک! شما برنده قرعه‌کشی «{escape(str(target['title']))}» شدید!</b>\n"
                    f"🎁 جایزه شما: <b>{reward_label}</b>",
                    parse_mode="HTML",
                )
            except Exception:
                pass

    target["status"] = "drawn"
    target["winners"] = winners_meta
    target["drawn_at"] = utcnow().isoformat()
    await _save_list_setting(session, RAFFLES_KEY, items)
    return target


async def delete_raffle(session: AsyncSession, raffle_id: str) -> None:
    items = [x for x in await _load_list_setting(session, RAFFLES_KEY) if str(x.get("id")) != raffle_id]
    await _save_list_setting(session, RAFFLES_KEY, items)


async def verify_crypto_txid(session: AsyncSession, *, txid: str, network: str = "auto") -> dict[str, Any]:
    """Verify a TxID / Invoice code against CryptoInvoice DB rows and live TON/TRX APIs."""
    raw = (txid or "").strip()
    if not raw:
        raise ValueError("شناسه تراکنش یا کد فاکتور را وارد کنید.")

    inv = (
        await session.execute(
            select(CryptoInvoice).where((CryptoInvoice.tx_hash == raw) | (CryptoInvoice.code == raw.upper()))
        )
    ).scalar_one_or_none()

    inv_data = (
        {
            "id": inv.id,
            "code": inv.code,
            "user_telegram_id": inv.user_telegram_id,
            "coin": inv.coin,
            "amount_toman": inv.amount_toman,
            "expected_coin_amount": inv.expected_coin_amount,
            "status": inv.status,
            "tx_hash": inv.tx_hash,
            "created_at": inv.created_at.isoformat(),
        }
        if inv is not None
        else None
    )

    store = await get_store_settings(session)
    net = (network or "auto").strip().lower()
    if net == "auto":
        # 64-char hex without base64 padding typically corresponds to TRON txID
        if len(raw) == 64 and all(c in "0123456789abcdefABCDEF" for c in raw):
            net = "trx"
        elif inv is not None:
            net = inv.coin.lower()
        else:
            net = "ton"

    onchain_tx: dict[str, Any] | None = None
    onchain_error: str | None = None
    try:
        if net == "ton" and store.ton_wallet_address:
            txs = await _fetch_ton_incoming(store.ton_wallet_address, store.toncenter_api_key or get_settings().TONCENTER_API_KEY)
            hit = next((t for t in txs if t["hash"] == raw), None)
            if hit:
                onchain_tx = {"network": "TON", "hash": hit["hash"], "amount": str(hit["amount"]), "memo": hit["memo"]}
        elif net == "trx" and store.trx_wallet_address:
            txs = await _fetch_trx_incoming(store.trx_wallet_address)
            hit = next((t for t in txs if t["hash"].lower() == raw.lower()), None)
            if hit:
                onchain_tx = {"network": "TRX", "hash": hit["hash"], "amount": str(hit["amount"]), "memo": ""}
        elif net in ("ton", "trx"):
            onchain_error = f"آدرس کیف پول {net.upper()} در تنظیمات مالی ثبت نشده است."
    except Exception as exc:
        onchain_error = f"خطا در استعلام شبکه {net.upper()}: {exc}"

    return {
        "ok": True,
        "network_checked": net.upper(),
        "found_in_db": inv_data is not None,
        "invoice": inv_data,
        "onchain_verified": onchain_tx is not None,
        "onchain_tx": onchain_tx,
        "onchain_error": onchain_error,
    }

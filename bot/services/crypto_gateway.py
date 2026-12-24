"""On-chain Crypto payment gateway (TON via Toncenter & TRX via TronGrid)."""
from __future__ import annotations

import logging
import secrets
from datetime import timedelta
from decimal import ROUND_UP, Decimal

import httpx
from aiogram import Bot
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.models import CryptoInvoice, utcnow
from bot.db.repositories.wallet_repo import WalletRepository
from bot.services.admin_notifier import notify_admin_topic

logger = logging.getLogger(__name__)


def _coins_from_settings(cfg) -> list[dict]:
    if not getattr(cfg, "crypto_enabled", getattr(cfg, "CRYPTO_ENABLED", False)):
        return []
    coins: list[dict] = []
    ton_on = getattr(cfg, "ton_enabled", True)
    ton_addr = str(getattr(cfg, "ton_wallet_address", getattr(cfg, "TON_WALLET_ADDRESS", "")) or "").strip()
    ton_rate = int(getattr(cfg, "ton_rate_toman", getattr(cfg, "TON_RATE_TOMAN", 0)) or 0)
    if ton_on and ton_addr and ton_rate > 0:
        coins.append({"coin": "TON", "rate_toman": ton_rate, "address": ton_addr})

    trx_on = getattr(cfg, "trx_enabled", True)
    trx_addr = str(getattr(cfg, "trx_wallet_address", getattr(cfg, "TRX_WALLET_ADDRESS", "")) or "").strip()
    trx_rate = int(getattr(cfg, "trx_rate_toman", getattr(cfg, "TRX_RATE_TOMAN", 0)) or 0)
    if trx_on and trx_addr and trx_rate > 0:
        coins.append({"coin": "TRX", "rate_toman": trx_rate, "address": trx_addr})
    return coins


def get_enabled_crypto_coins() -> list[dict]:
    from bot.services.app_settings_service import get_cached_store_settings

    return _coins_from_settings(get_cached_store_settings())


async def get_enabled_crypto_coins_async(session: AsyncSession) -> list[dict]:
    from bot.services.app_settings_service import get_store_settings

    store = await get_store_settings(session)
    return _coins_from_settings(store)


async def create_crypto_invoice(session: AsyncSession, telegram_id: int, coin: str, amount_toman: int) -> CryptoInvoice:
    if amount_toman <= 0:
        raise ValueError("مبلغ فاکتور باید بزرگ‌تر از صفر باشد.")
    coin_u = coin.upper().strip()
    coins = {c["coin"]: c for c in await get_enabled_crypto_coins_async(session)}
    if coin_u not in coins:
        raise ValueError(f"ارز {coin_u} در حال حاضر فعال نیست.")

    info = coins[coin_u]
    rate = Decimal(info["rate_toman"])
    base_amt = (Decimal(amount_toman) / rate).quantize(Decimal("0.001"), rounding=ROUND_UP)
    code = f"CR{secrets.token_hex(4).upper()}"

    if coin_u == "TON":
        expected_str = f"{base_amt:.3f}"
        memo = code
    else:
        # TRX matches by unique 6-decimal suffix when no memo is available; avoid active collisions
        used_amounts = {
            str(x)
            for x in (
                await session.execute(
                    select(CryptoInvoice.expected_coin_amount).where(
                        CryptoInvoice.coin == "TRX",
                        CryptoInvoice.status == "pending",
                    )
                )
            ).scalars().all()
        }
        expected_str = ""
        for _ in range(20):
            suffix_num = 100 + secrets.randbelow(9899)
            cand = (base_amt + Decimal(suffix_num) / Decimal(1_000_000)).quantize(Decimal("0.000001"))
            cand_str = f"{cand:.6f}"
            if cand_str not in used_amounts:
                expected_str = cand_str
                break
        if not expected_str:
            raise ValueError("در حال حاضر امکان ساخت فاکتور TRX نیست؛ لحظاتی بعد تلاش کنید.")
        memo = None

    inv = CryptoInvoice(
        code=code,
        user_telegram_id=telegram_id,
        coin=coin_u,
        amount_toman=amount_toman,
        expected_coin_amount=expected_str,
        wallet_address=info["address"],
        memo=memo,
        status="pending",
        expires_at=utcnow() + timedelta(minutes=60),
    )
    session.add(inv)
    await session.flush()
    return inv


async def _fetch_ton_incoming(address: str, api_key: str = "") -> list[dict]:
    headers = {"X-API-Key": api_key} if api_key else {}
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            "https://toncenter.com/api/v2/getTransactions",
            params={"address": address, "limit": 25},
            headers=headers,
        )
        resp.raise_for_status()
        data = resp.json()
    txs = []
    for tx in data.get("result") or []:
        in_msg = tx.get("in_msg") or {}
        val_nano = int(in_msg.get("value") or 0)
        if val_nano <= 0:
            continue
        txs.append(
            {
                "hash": (tx.get("transaction_id") or {}).get("hash", ""),
                "amount": Decimal(val_nano) / Decimal(1_000_000_000),
                "memo": str(in_msg.get("message") or "").strip(),
            }
        )
    return txs


async def _fetch_trx_incoming(address: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            f"https://api.trongrid.io/v1/accounts/{address}/transactions",
            params={"only_to": "true", "limit": 25},
        )
        resp.raise_for_status()
        data = resp.json()
    txs = []
    for tx in data.get("data") or []:
        raw_contracts = ((tx.get("raw_data") or {}).get("contract")) or []
        if not raw_contracts:
            continue
        c = raw_contracts[0]
        if c.get("type") != "TransferContract":
            continue
        val_sun = int(((c.get("parameter") or {}).get("value") or {}).get("amount") or 0)
        if val_sun <= 0:
            continue
        txs.append(
            {
                "hash": str(tx.get("txID") or ""),
                "amount": Decimal(val_sun) / Decimal(1_000_000),
                "memo": "",
            }
        )
    return txs


async def poll_crypto_invoices_once(session: AsyncSession, bot: Bot | None = None) -> int:
    """Check pending TON/TRX invoices against blockchain APIs and credit matching wallets."""
    from bot.services.app_settings_service import get_store_settings

    settings = get_settings()
    store = await get_store_settings(session)
    now = utcnow()
    res = await session.execute(
        select(CryptoInvoice).where(CryptoInvoice.status == "pending")
    )
    pending = list(res.scalars().all())
    if not pending:
        return 0

    if not store.crypto_enabled:
        for inv in pending:
            exp_at = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=now.tzinfo)
            if exp_at <= now:
                inv.status = "expired"
        return 0

    ton_txs_by_addr: dict[str, list[dict]] = {}
    trx_txs_by_addr: dict[str, list[dict]] = {}
    paid_count = 0
    wallet_repo = WalletRepository(session)
    used_hashes: set[str] = {
        str(h)
        for h in (await session.execute(select(CryptoInvoice.tx_hash).where(CryptoInvoice.tx_hash.is_not(None)))).scalars().all()
        if h
    }

    for inv in pending:
        exp_at = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=now.tzinfo)
        if exp_at <= now:
            inv.status = "expired"
            continue

        matched_hash: str | None = None
        expected = Decimal(inv.expected_coin_amount)
        if inv.coin == "TON":
            if inv.wallet_address not in ton_txs_by_addr:
                try:
                    ton_txs_by_addr[inv.wallet_address] = await _fetch_ton_incoming(
                        inv.wallet_address, store.toncenter_api_key or settings.TONCENTER_API_KEY
                    )
                except Exception as exc:
                    logger.warning("TON watcher error: %s", exc)
                    ton_txs_by_addr[inv.wallet_address] = []
            for tx in ton_txs_by_addr[inv.wallet_address]:
                h = str(tx.get("hash") or "")
                if h and h not in used_hashes and tx["memo"] == inv.memo and tx["amount"] >= expected * Decimal("0.99"):
                    matched_hash = h
                    break
        elif inv.coin == "TRX":
            if inv.wallet_address not in trx_txs_by_addr:
                try:
                    trx_txs_by_addr[inv.wallet_address] = await _fetch_trx_incoming(inv.wallet_address)
                except Exception as exc:
                    logger.warning("TRX watcher error: %s", exc)
                    trx_txs_by_addr[inv.wallet_address] = []
            for tx in trx_txs_by_addr[inv.wallet_address]:
                h = str(tx.get("hash") or "")
                if h and h not in used_hashes and abs(tx["amount"] - expected) <= Decimal("0.000005"):
                    matched_hash = h
                    break

        if matched_hash:
            upd = await session.execute(
                update(CryptoInvoice)
                .where(CryptoInvoice.id == inv.id, CryptoInvoice.status == "pending")
                .values(status="paid", tx_hash=matched_hash, paid_at=now)
            )
            if upd.rowcount != 1:
                continue
            used_hashes.add(matched_hash)
            await session.refresh(inv)
            from bot.services.app_settings_service import apply_wallet_topup_bonus

            wallet = await wallet_repo.adjust_balance(
                inv.user_telegram_id,
                inv.amount_toman,
                kind="crypto",
                reference=f"{inv.coin}:{matched_hash[:24]}",
                note=f"واریز {inv.expected_coin_amount} {inv.coin}",
            )
            await apply_wallet_topup_bonus(
                session,
                inv.user_telegram_id,
                inv.amount_toman,
                f"{inv.coin}:{matched_hash[:24]}",
            )
            paid_count += 1
            if bot is not None:
                try:
                    from bot.db.models import User
                    from bot.locales.texts import t

                    ul = (
                        await session.execute(select(User.language).where(User.telegram_id == inv.user_telegram_id))
                    ).scalar_one_or_none()
                    lang = "en" if ul == "en" else "fa"
                    await bot.send_message(
                        inv.user_telegram_id,
                        t(
                            lang,
                            "crypto_paid",
                            coin=inv.coin,
                            toman=f"{inv.amount_toman:,}",
                            balance=f"{wallet.balance:,}",
                        ),
                        parse_mode="HTML",
                    )
                except Exception:
                    pass
                await notify_admin_topic(
                    bot,
                    "ADMIN_TOPIC_CRYPTO",
                    f"💎 <b>واریز کریپتو تایید شد ({inv.coin})</b>\n"
                    f"👤 کاربر: <code>{inv.user_telegram_id}</code>\n"
                    f"🪙 مقدار: <code>{inv.expected_coin_amount} {inv.coin}</code> ({inv.amount_toman:,} ت)",
                )
    await session.flush()
    return paid_count

"""Encrypted full-database Backup, Dry-Run Preview, Off-site Mirror & Atomic Restore."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import zipfile
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy import DateTime, delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

from bot.common.security import decrypt_secret, encrypt_secret
from bot.config import get_settings
from bot.db.models import (
    AccessInviteCode,
    AddonPack,
    AdminLog,
    AppSetting,
    ChannelBridgeRule,
    Coupon,
    CryptoInvoice,
    GiftCode,
    GiftDropLink,
    GiftRedemption,
    GroupConfig,
    IGSession,
    LibraryCollection,
    LuckyWheelSpin,
    Order,
    PendingModerationItem,
    ProviderConfig,
    ResellerApiKey,
    ScheduledPost,
    SharedPaymentLink,
    SubscriptionPlan,
    SupportTicket,
    TeamMember,
    TGUserbotSession,
    TopupRequest,
    User,
    UserGift,
    UserIGSession,
    UserSubscription,
    WaitlistRequest,
    Wallet,
    WalletLedger,
    WatchSubscription,
)

# Ordered parent-first so full Replace restore respects foreign-key relationships
_BACKUP_TABLES: tuple[tuple[str, type[Any], tuple[str, ...]], ...] = (
    ("plans", SubscriptionPlan, ("slug",)),
    ("addon_packs", AddonPack, ("slug",)),
    ("users", User, ("telegram_id",)),
    ("wallets", Wallet, ("user_telegram_id",)),
    ("wallet_ledger", WalletLedger, ("id",)),
    ("subscriptions", UserSubscription, ("id",)),
    ("orders", Order, ("id",)),
    ("coupons", Coupon, ("code",)),
    ("topup_requests", TopupRequest, ("id",)),
    ("crypto_invoices", CryptoInvoice, ("code",)),
    ("providers", ProviderConfig, ("platform_id",)),
    ("ig_sessions", IGSession, ("label",)),
    ("user_ig_sessions", UserIGSession, ("user_telegram_id",)),
    ("tg_userbot_sessions", TGUserbotSession, ("label",)),
    ("app_settings", AppSetting, ("key",)),
    ("support_tickets", SupportTicket, ("id",)),
    ("lucky_wheel_spins", LuckyWheelSpin, ("id",)),
    ("shared_payment_links", SharedPaymentLink, ("code",)),
    ("reseller_api_keys", ResellerApiKey, ("key_hash",)),
    ("watch_subscriptions", WatchSubscription, ("id",)),
    ("access_invite_codes", AccessInviteCode, ("code",)),
    ("waitlist_requests", WaitlistRequest, ("user_telegram_id",)),
    ("pending_moderation_items", PendingModerationItem, ("id",)),
    ("gift_codes", GiftCode, ("code",)),
    ("gift_redemptions", GiftRedemption, ("gift_code_id", "user_telegram_id")),
    ("team_members", TeamMember, ("member_telegram_id",)),
    ("scheduled_posts", ScheduledPost, ("id",)),
    ("library_collections", LibraryCollection, ("id",)),
    ("channel_bridges", ChannelBridgeRule, ("id",)),
    ("group_configs", GroupConfig, ("chat_id",)),
    ("gift_drop_links", GiftDropLink, ("code",)),
    ("user_gifts", UserGift, ("code",)),
    ("admin_logs", AdminLog, ("id",)),
)

_TABLE_MAP = {name: (model, uq_cols) for name, model, uq_cols in _BACKUP_TABLES}


def _resolve_backup_secret(password: str | None = None) -> str:
    settings = get_settings()
    return (password or "").strip() or settings.BACKUP_PASSWORD or settings.SESSION_ENCRYPTION_KEY


def _serialize_row(row: Any, model: type[Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in model.__table__.columns:
        val = getattr(row, col.name)
        if isinstance(val, datetime):
            val = val.isoformat()
        out[col.name] = val
    return out


def _coerce_row_dict(raw: dict[str, Any], model: type[Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    for col in model.__table__.columns:
        if col.name not in raw:
            continue
        val = raw[col.name]
        if isinstance(col.type, DateTime) and isinstance(val, str) and val.strip():
            dt = datetime.fromisoformat(val)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            val = dt
        cleaned[col.name] = val
    return cleaned


async def build_encrypted_backup_bytes(
    session: AsyncSession,
    *,
    password: str | None = None,
) -> tuple[str, bytes]:
    """Create a compressed, SHA-256 verified encrypted zip snapshot of all core tables."""
    from bot.services.app_settings_service import get_store_settings

    secret = _resolve_backup_secret(password)
    app_name = (await get_store_settings(session)).app_name or get_settings().APP_NAME

    snapshot: dict[str, Any] = {
        "schema_version": 2,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "app": app_name,
    }
    counts: dict[str, int] = {}
    for key, model, _ in _BACKUP_TABLES:
        rows = (await session.execute(select(model))).scalars().all()
        serialized = [_serialize_row(r, model) for r in rows]
        snapshot[key] = serialized
        counts[key] = len(serialized)

    raw_json = json.dumps(snapshot, ensure_ascii=False, indent=2)
    checksum = hashlib.sha256(raw_json.encode("utf-8")).hexdigest()
    encrypted_payload = encrypt_secret(raw_json, secret)
    manifest = {
        "schema_version": 2,
        "app": app_name,
        "exported_at": snapshot["exported_at"],
        "sha256": checksum,
        "counts": counts,
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("backup_encrypted.fernet", encrypted_payload)
        zf.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return f"mediapulse_backup_{ts}.zip", buf.getvalue()


def decrypt_and_parse_backup(
    zip_bytes: bytes,
    *,
    password: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Decrypt and validate SHA-256 checksum of an encrypted backup archive."""
    secret = _resolve_backup_secret(password)
    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise ValueError("فایل بکاپ نامعتبر یا خراب است (ZIP نامعتبر).") from exc

    with zf:
        if "backup_encrypted.fernet" not in zf.namelist():
            raise ValueError("فایل رمزنگاری‌شده backup_encrypted.fernet درون آرشیو یافت نشد.")
        encrypted_text = zf.read("backup_encrypted.fernet").decode("utf-8")
        manifest: dict[str, Any] = {}
        if "manifest.json" in zf.namelist():
            try:
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
            except Exception:
                manifest = {}

    raw_json = decrypt_secret(encrypted_text, secret)
    actual_sha = hashlib.sha256(raw_json.encode("utf-8")).hexdigest()
    expected_sha = str(manifest.get("sha256") or "")
    if expected_sha and actual_sha != expected_sha:
        raise ValueError("چک‌سام SHA-256 بکاپ مطابقت ندارد (احتمال دستکاری یا خرابی فایل).")

    snapshot = json.loads(raw_json)
    if not isinstance(snapshot, dict):
        raise ValueError("ساختار JSON بکاپ نامعتبر است.")
    return snapshot, manifest


def preview_encrypted_backup(zip_bytes: bytes, *, password: str | None = None) -> dict[str, Any]:
    """Dry-run decrypt and inspect backup metadata & row counts without modifying the database."""
    snapshot, manifest = decrypt_and_parse_backup(zip_bytes, password=password)
    counts = {
        key: len(snapshot.get(key) or [])
        for key, _, _ in _BACKUP_TABLES
        if key in snapshot
    }
    return {
        "schema_version": snapshot.get("schema_version") or manifest.get("schema_version") or 1,
        "app": snapshot.get("app") or manifest.get("app") or "MediaPulse",
        "exported_at": snapshot.get("exported_at") or manifest.get("exported_at"),
        "checksum_verified": bool(manifest.get("sha256")),
        "total_records": sum(counts.values()),
        "counts": counts,
    }


async def _find_existing_by_keys(
    session: AsyncSession,
    model: type[Any],
    uq_cols: tuple[str, ...],
    row_dict: dict[str, Any],
) -> Any | None:
    if all(col in row_dict and row_dict[col] is not None for col in uq_cols):
        stmt = select(model)
        for col in uq_cols:
            stmt = stmt.where(getattr(model, col) == row_dict[col])
        found = (await session.execute(stmt)).scalar_one_or_none()
        if found is not None:
            return found

    pk_col = list(model.__table__.primary_key.columns)[0].name
    if pk_col in row_dict and row_dict[pk_col] is not None and (pk_col,) != uq_cols:
        return (
            await session.execute(select(model).where(getattr(model, pk_col) == row_dict[pk_col]))
        ).scalar_one_or_none()
    return None


async def restore_encrypted_backup(
    session: AsyncSession,
    zip_bytes: bytes,
    *,
    mode: str = "merge",
    password: str | None = None,
    admin_id: int | None = None,
) -> dict[str, Any]:
    """Restore database state cleanly in 'merge' (upsert) or 'replace' (full atomic wipe & insert) mode."""
    norm_mode = (mode or "merge").strip().lower()
    if norm_mode not in ("merge", "replace"):
        raise ValueError("حالت ریستور باید merge یا replace باشد.")

    snapshot, _ = decrypt_and_parse_backup(zip_bytes, password=password)
    # Create & persist pre-restore safety snapshot before touching current rows
    safety_name, safety_bytes = await build_encrypted_backup_bytes(session, password=password)
    try:
        from pathlib import Path

        safety_dir = Path("data") / "backups"
        safety_dir.mkdir(parents=True, exist_ok=True)
        (safety_dir / f"pre_restore_{safety_name}").write_bytes(safety_bytes)
        from bot.services.app_settings_service import get_cached_store_settings

        keep_n = max(1, int(get_cached_store_settings().backup_keep_count or 10))
        existing_snaps = sorted(safety_dir.glob("pre_restore_*"), key=lambda p: p.stat().st_mtime, reverse=True)
        for old_snap in existing_snaps[keep_n:]:
            old_snap.unlink(missing_ok=True)
    except Exception as exc:
        logger.warning("Could not persist pre-restore safety backup: %s", exc)

    restored_counts: dict[str, int] = {}

    if norm_mode == "replace":
        for _, model, _ in reversed(_BACKUP_TABLES):
            await session.execute(delete(model))
        await session.flush()

        for key, model, _ in _BACKUP_TABLES:
            rows = snapshot.get(key) or []
            count = 0
            for raw in rows:
                data = _coerce_row_dict(raw, model)
                if data:
                    session.add(model(**data))
                    count += 1
            if count:
                await session.flush()
            restored_counts[key] = count

        # Reset PostgreSQL serial sequences (handles Integer & BigInteger PKs + empty tables)
        bind = session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            for _, model, _ in _BACKUP_TABLES:
                pks = list(model.__table__.primary_key.columns)
                if len(pks) == 1 and any(k in str(pks[0].type).upper() for k in ("INT", "SERIAL")):
                    max_val = (await session.execute(select(func.max(pks[0])))).scalar_one_or_none()
                    await session.execute(
                        text(
                            "SELECT setval(pg_get_serial_sequence(:tbl, :col), :val, :called)"
                        ),
                        {
                            "tbl": model.__tablename__,
                            "col": pks[0].name,
                            "val": int(max_val) if max_val is not None and int(max_val) > 0 else 1,
                            "called": max_val is not None and int(max_val) > 0,
                        },
                    )
    else:
        for key, model, uq_cols in _BACKUP_TABLES:
            rows = snapshot.get(key) or []
            count = 0
            for raw in rows:
                data = _coerce_row_dict(raw, model)
                if not data:
                    continue
                existing = await _find_existing_by_keys(session, model, uq_cols, data)
                pk_col = list(model.__table__.primary_key.columns)[0].name
                if existing is not None:
                    for field, val in data.items():
                        if field != pk_col:
                            setattr(existing, field, val)
                else:
                    session.add(model(**data))
                count += 1
            if count:
                await session.flush()
            restored_counts[key] = count

    if admin_id is not None:
        session.add(
            AdminLog(
                admin_telegram_id=admin_id,
                action="backup_restore",
                target=norm_mode,
                details={"restored_counts": restored_counts},
            )
        )
        await session.flush()

    return {
        "mode": norm_mode,
        "restored_counts": restored_counts,
        "total_restored": sum(restored_counts.values()),
        "safety_backup_name": safety_name,
        "safety_backup_size": len(safety_bytes),
    }


async def push_offsite_backup_mirror(filename: str, payload: bytes) -> bool:
    """Optionally forward encrypted backup to configured BACKUP_WEBHOOK_URL."""
    url = (get_settings().BACKUP_WEBHOOK_URL or "").strip()
    if not url:
        return False
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                files={"backup": (filename, payload, "application/zip")},
            )
            return resp.status_code < 400
    except Exception as exc:
        logger.warning("Offsite backup mirror push failed for %s: %s", filename, exc)
        return False

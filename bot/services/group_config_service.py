"""Per-Group managed bot policy configuration (platform allowlist, max MB, VIP-only, admin tag)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import GroupConfig
from bot.services.quota_service import EffectiveEntitlements


async def get_group_config(session: AsyncSession, chat_id: int) -> GroupConfig | None:
    return (await session.execute(select(GroupConfig).where(GroupConfig.chat_id == chat_id))).scalar_one_or_none()


async def list_owner_groups(session: AsyncSession, owner_telegram_id: int) -> list[GroupConfig]:
    res = await session.execute(
        select(GroupConfig)
        .where(GroupConfig.owner_telegram_id == owner_telegram_id)
        .order_by(GroupConfig.updated_at.desc())
    )
    return list(res.scalars().all())


async def upsert_group_config(
    session: AsyncSession,
    *,
    chat_id: int,
    owner_telegram_id: int,
    allowed_platforms: list[str] | None = None,
    max_file_mb: int = 100,
    vip_only: bool = False,
    admin_tag: str = "",
    is_enabled: bool = True,
) -> GroupConfig:
    cleaned_plats = [p.strip().lower() for p in (allowed_platforms or []) if p and p.strip()]
    cfg = await get_group_config(session, chat_id)
    if cfg is None:
        cfg = GroupConfig(
            chat_id=chat_id,
            owner_telegram_id=owner_telegram_id,
            allowed_platforms_json=cleaned_plats,
            max_file_mb=max(10, min(2000, int(max_file_mb or 100))),
            vip_only=bool(vip_only),
            admin_tag=(admin_tag or "").strip()[:64],
            is_enabled=bool(is_enabled),
        )
        session.add(cfg)
    else:
        if cfg.owner_telegram_id != owner_telegram_id:
            raise ValueError("شما مالک تنظیمات این گروه نیستید.")
        cfg.allowed_platforms_json = cleaned_plats
        cfg.max_file_mb = max(10, min(2000, int(max_file_mb or 100)))
        cfg.vip_only = bool(vip_only)
        cfg.admin_tag = (admin_tag or "").strip()[:64]
        cfg.is_enabled = bool(is_enabled)
    await session.flush()
    return cfg


async def evaluate_group_policy(
    session: AsyncSession,
    chat_id: int,
    platform_id: str,
    ent: EffectiveEntitlements,
) -> tuple[bool, str | None, dict]:
    """Check whether a group allows downloading from `platform_id` for `ent`."""
    cfg = await get_group_config(session, chat_id)
    if cfg is None:
        return True, None, {}
    if not cfg.is_enabled:
        return False, "⛔ دانلود در این گروه توسط مدیر گروه غیرفعال شده است.", {}
    if cfg.vip_only and not ent.is_paid:
        return False, "💎 دانلود در این گروه فقط برای کاربران دارای اشتراک VIP مجاز است.", {}
    allowed = [p.lower() for p in (cfg.allowed_platforms_json or [])]
    if allowed and platform_id.lower() not in allowed:
        return False, f"⚠️ مدیر گروه فقط پلتفرم‌های {', '.join(allowed)} را در این گروه مجاز کرده است.", {}
    return True, None, {"max_file_mb": cfg.max_file_mb, "admin_tag": cfg.admin_tag}

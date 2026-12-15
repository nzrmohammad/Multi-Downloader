"""Shared Team / Family subscription workspace management."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import TeamMember
from bot.db.repositories.subscription_repo import SubscriptionRepository
from bot.db.repositories.user_repo import UserRepository

MAX_TEAM_MEMBERS = 3


async def list_team_members(session: AsyncSession, owner_telegram_id: int) -> list[dict]:
    rows = (
        await session.execute(
            select(TeamMember)
            .where(TeamMember.owner_telegram_id == owner_telegram_id)
            .order_by(TeamMember.created_at.asc())
        )
    ).scalars().all()
    repo = UserRepository(session)
    out: list[dict] = []
    for row in rows:
        u = await repo.get_by_telegram_id(row.member_telegram_id)
        out.append(
            {
                "id": row.id,
                "telegram_id": row.member_telegram_id,
                "name": (u.full_name or u.username or f"ID {row.member_telegram_id}") if u else f"ID {row.member_telegram_id}",
            }
        )
    return out


async def add_team_member(session: AsyncSession, owner_telegram_id: int, member_telegram_id: int) -> dict:
    if owner_telegram_id == member_telegram_id:
        return {"ok": False, "error": "امکان افزودن خودتان به لیست هم‌تیمی نیست."}

    active = await SubscriptionRepository(session).get_active_subscription(owner_telegram_id)
    if active is None:
        return {"ok": False, "error": "اشتراک فعال برای به اشتراک‌گذاری تیمی لازم است."}

    existing = await list_team_members(session, owner_telegram_id)
    if len(existing) >= MAX_TEAM_MEMBERS:
        return {"ok": False, "error": f"سقف اعضای تیم {MAX_TEAM_MEMBERS} نفر است."}

    already = (
        await session.execute(select(TeamMember).where(TeamMember.member_telegram_id == member_telegram_id))
    ).scalar_one_or_none()
    if already is not None:
        return {"ok": False, "error": "این کاربر در حال حاضر عضو یک تیم است."}

    await UserRepository(session).get_or_create(member_telegram_id)
    row = TeamMember(owner_telegram_id=owner_telegram_id, member_telegram_id=member_telegram_id)
    session.add(row)
    await session.flush()
    return {"ok": True, "id": row.id}


async def remove_team_member(session: AsyncSession, owner_telegram_id: int, member_telegram_id: int) -> bool:
    row = (
        await session.execute(
            select(TeamMember).where(
                TeamMember.owner_telegram_id == owner_telegram_id,
                TeamMember.member_telegram_id == member_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return False
    await session.delete(row)
    await session.flush()
    return True


async def get_team_owner_id(session: AsyncSession, member_telegram_id: int) -> int | None:
    row = (
        await session.execute(select(TeamMember.owner_telegram_id).where(TeamMember.member_telegram_id == member_telegram_id))
    ).scalar_one_or_none()
    return int(row) if row is not None else None

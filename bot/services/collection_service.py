"""Personal & Community library collections / playlists for sequential Mini App playback."""

from __future__ import annotations

import secrets

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import DownloadJob, LibraryCollection


async def list_collections(session: AsyncSession, user_telegram_id: int) -> list[LibraryCollection]:
    res = await session.execute(
        select(LibraryCollection)
        .where(LibraryCollection.user_telegram_id == user_telegram_id)
        .order_by(LibraryCollection.created_at.asc(), LibraryCollection.id.asc())
    )
    return list(res.scalars().all())


async def create_collection(session: AsyncSession, user_telegram_id: int, name: str) -> LibraryCollection:
    clean_name = (name or "").strip()[:64]
    if not clean_name:
        raise ValueError("نام پلی‌لیست نمی‌تواند خالی باشد.")
    existing = await list_collections(session, user_telegram_id)
    if len(existing) >= 20:
        raise ValueError("حداکثر 20 پلی‌لیست شخصی مجاز است.")
    col = LibraryCollection(user_telegram_id=user_telegram_id, name=clean_name, job_uids_json=[])
    session.add(col)
    await session.flush()
    return col


async def toggle_collection_item(
    session: AsyncSession,
    user_telegram_id: int,
    collection_id: int,
    job_uid: str,
) -> dict:
    col = (
        await session.execute(
            select(LibraryCollection).where(
                LibraryCollection.id == collection_id,
                LibraryCollection.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if col is None:
        raise ValueError("پلی‌لیست یافت نشد.")

    job = (
        await session.execute(
            select(DownloadJob).where(
                DownloadJob.job_uid == job_uid,
                DownloadJob.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if job is None:
        raise ValueError("آیتم دانلود یافت نشد.")

    uids = list(col.job_uids_json or [])
    if job_uid in uids:
        uids.remove(job_uid)
        added = False
    else:
        uids.append(job_uid)
        added = True
    col.job_uids_json = uids
    await session.flush()
    return {"collection_id": col.id, "job_uids": uids, "added": added}


async def publish_collection(
    session: AsyncSession,
    user_telegram_id: int,
    collection_id: int,
    is_public: bool,
) -> LibraryCollection | None:
    col = (
        await session.execute(
            select(LibraryCollection).where(
                LibraryCollection.id == collection_id,
                LibraryCollection.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if col is None:
        return None
    col.is_public = bool(is_public)
    if col.is_public and not col.share_slug:
        col.share_slug = secrets.token_hex(4)
    await session.flush()
    return col


async def list_community_collections(session: AsyncSession, limit: int = 12) -> list[LibraryCollection]:
    res = await session.execute(
        select(LibraryCollection)
        .where(LibraryCollection.is_public.is_(True))
        .order_by(LibraryCollection.upvotes.desc(), LibraryCollection.created_at.desc())
        .limit(limit)
    )
    return list(res.scalars().all())


async def upvote_collection(session: AsyncSession, user_telegram_id: int, collection_id: int) -> dict | None:
    col = (
        await session.execute(
            select(LibraryCollection).where(
                LibraryCollection.id == collection_id,
                LibraryCollection.is_public.is_(True),
            )
        )
    ).scalar_one_or_none()
    if col is None:
        return None
    voters = [int(x) for x in (col.voters_json or [])]
    if user_telegram_id in voters:
        voters.remove(user_telegram_id)
        voted = False
    else:
        voters.append(user_telegram_id)
        voted = True
    col.voters_json = voters
    col.upvotes = len(voters)
    await session.flush()
    return {"collection_id": col.id, "upvotes": col.upvotes, "voted": voted}


async def get_collection_by_slug(session: AsyncSession, slug: str) -> LibraryCollection | None:
    return (
        await session.execute(
            select(LibraryCollection).where(
                LibraryCollection.share_slug == slug.strip(),
                LibraryCollection.is_public.is_(True),
            )
        )
    ).scalar_one_or_none()


async def delete_collection(session: AsyncSession, user_telegram_id: int, collection_id: int) -> bool:
    col = (
        await session.execute(
            select(LibraryCollection).where(
                LibraryCollection.id == collection_id,
                LibraryCollection.user_telegram_id == user_telegram_id,
            )
        )
    ).scalar_one_or_none()
    if col is None:
        return False
    await session.delete(col)
    await session.flush()
    return True

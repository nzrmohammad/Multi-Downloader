"""Dynamic runtime settings stored in DB."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import AppSetting


class AppSettingRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get(self, key: str, default: dict | None = None) -> dict:
        res = await self.session.execute(select(AppSetting).where(AppSetting.key == key))
        row = res.scalar_one_or_none()
        return dict(row.value_json) if row else dict(default or {})

    async def set(self, key: str, value: dict) -> AppSetting:
        res = await self.session.execute(select(AppSetting).where(AppSetting.key == key))
        row = res.scalar_one_or_none()
        if row is None:
            row = AppSetting(key=key, value_json=value)
            self.session.add(row)
        else:
            row.value_json = value
        await self.session.flush()
        return row

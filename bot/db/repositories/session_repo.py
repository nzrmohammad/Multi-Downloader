"""Repository for IG session pool, user IG sessions, TG userbots, and provider configs."""
from __future__ import annotations

from datetime import timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import IGSession, ProviderConfig, TGUserbotSession, UserIGSession, utcnow


class SessionPoolRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    # --- Provider Configs ---
    async def list_providers(self) -> list[ProviderConfig]:
        res = await self.session.execute(select(ProviderConfig).order_by(ProviderConfig.id.asc()))
        return list(res.scalars().all())

    async def get_provider(self, platform_id: str) -> ProviderConfig | None:
        res = await self.session.execute(select(ProviderConfig).where(ProviderConfig.platform_id == platform_id))
        return res.scalar_one_or_none()

    async def ensure_provider(
        self,
        platform_id: str,
        display_name: str,
        strategy_order: list[str] | None = None,
    ) -> ProviderConfig:
        existing = await self.get_provider(platform_id)
        if existing is not None:
            if existing.display_name != display_name:
                existing.display_name = display_name
                await self.session.flush()
            return existing
        cfg = ProviderConfig(
            platform_id=platform_id,
            display_name=display_name,
            is_enabled=True,
            strategy_order_json=strategy_order or ["default"],
            settings_json={},
        )
        self.session.add(cfg)
        await self.session.flush()
        return cfg

    # --- Admin IG Sessions ---
    async def list_ig_sessions(self) -> list[IGSession]:
        res = await self.session.execute(select(IGSession).order_by(IGSession.id.asc()))
        return list(res.scalars().all())

    async def add_ig_session(
        self,
        label: str,
        username: str,
        encrypted_cookies: str,
        proxy_url: str | None = None,
        *,
        platform: str = "instagram",
        max_daily_requests: int = 25,
        min_interval_seconds: int = 45,
    ) -> IGSession:
        row = IGSession(
            label=label,
            platform=(platform or "instagram").strip().lower()[:32],
            username=username,
            encrypted_cookies=encrypted_cookies,
            proxy_url=proxy_url or None,
            status="healthy",
            max_daily_requests=max(0, int(max_daily_requests)),
            min_interval_seconds=max(0, int(min_interval_seconds)),
        )
        self.session.add(row)
        await self.session.flush()
        return row

    async def pick_available_ig_session(
        self,
        *,
        platform: str = "instagram",
        exclude_ids: set[int] | None = None,
    ) -> IGSession | None:
        from datetime import datetime
        from zoneinfo import ZoneInfo

        from bot.config import get_settings

        now = utcnow()
        tz = ZoneInfo(get_settings().TIMEZONE or "Asia/Tehran")
        today_str = datetime.now(tz).date().isoformat()
        target_platform = (platform or "instagram").strip().lower()
        stmt = select(IGSession).where(
            IGSession.platform == target_platform,
            or_(
                IGSession.status == "healthy",
                (IGSession.status == "cooldown") & (IGSession.cooldown_until <= now),
            ),
        )
        if exclude_ids:
            stmt = stmt.where(IGSession.id.not_in(exclude_ids))
        bind = self.session.get_bind()
        ordered_stmt = stmt.order_by(
            IGSession.last_used_at.asc().nullsfirst(),
            IGSession.failure_count.asc(),
            IGSession.request_count.asc(),
        )
        if bind is not None and bind.dialect.name == "postgresql":
            ordered_stmt = ordered_stmt.with_for_update(skip_locked=True)
        res = await self.session.execute(ordered_stmt)
        candidates = list(res.scalars().all())
        chosen: IGSession | None = None
        for row in candidates:
            if row.last_reset_date != today_str:
                row.used_today = 0
                row.last_reset_date = today_str
            if row.max_daily_requests > 0 and row.used_today >= row.max_daily_requests:
                continue
            if row.min_interval_seconds > 0 and row.last_used_at is not None:
                last_ts = row.last_used_at
                elapsed = (now - last_ts).total_seconds() if last_ts.tzinfo else (now.replace(tzinfo=None) - last_ts).total_seconds()
                if elapsed < row.min_interval_seconds:
                    continue
            chosen = row
            break
        if chosen is not None:
            if chosen.status == "cooldown":
                chosen.status = "healthy"
                chosen.cooldown_until = None
            chosen.last_used_at = now
            chosen.request_count += 1
            chosen.used_today += 1
            await self.session.flush()
        return chosen

    async def mark_ig_session_error(
        self,
        session_id: int,
        error_msg: str,
        checkpoint: bool = False,
        cooldown_minutes: int = 30,
    ) -> IGSession | None:
        res = await self.session.execute(select(IGSession).where(IGSession.id == session_id))
        row = res.scalar_one_or_none()
        if row is None:
            return None
        row.failure_count += 1
        row.last_error = error_msg[:250]
        if checkpoint:
            row.status = "checkpoint"
        else:
            row.status = "cooldown"
            row.cooldown_until = utcnow() + timedelta(minutes=cooldown_minutes)
        await self.session.flush()
        return row

    # --- User Personal IG Sessions ---
    async def get_user_ig_session(self, telegram_id: int) -> UserIGSession | None:
        res = await self.session.execute(
            select(UserIGSession).where(
                UserIGSession.user_telegram_id == telegram_id,
                UserIGSession.is_active.is_(True),
            )
        )
        return res.scalar_one_or_none()

    async def upsert_user_ig_session(
        self,
        telegram_id: int,
        encrypted_cookies: str,
        ig_username: str | None = None,
    ) -> UserIGSession:
        res = await self.session.execute(
            select(UserIGSession).where(UserIGSession.user_telegram_id == telegram_id)
        )
        row = res.scalar_one_or_none()
        if row is None:
            row = UserIGSession(
                user_telegram_id=telegram_id,
                encrypted_cookies=encrypted_cookies,
                ig_username=ig_username,
                is_active=True,
            )
            self.session.add(row)
        else:
            row.encrypted_cookies = encrypted_cookies
            row.ig_username = ig_username
            row.is_active = True
        await self.session.flush()
        return row

    # --- MTProto Userbots ---
    async def list_tg_userbots(self) -> list[TGUserbotSession]:
        res = await self.session.execute(select(TGUserbotSession).order_by(TGUserbotSession.id.asc()))
        return list(res.scalars().all())

    async def pick_tg_userbot(self, *, exclude_ids: set[int] | None = None) -> TGUserbotSession | None:
        stmt = select(TGUserbotSession).where(TGUserbotSession.status == "healthy")
        if exclude_ids:
            stmt = stmt.where(TGUserbotSession.id.not_in(exclude_ids))
        ordered_stmt = stmt.order_by(TGUserbotSession.last_used_at.asc().nullsfirst()).limit(1)
        bind = self.session.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            ordered_stmt = ordered_stmt.with_for_update(skip_locked=True)
        res = await self.session.execute(ordered_stmt)
        row = res.scalar_one_or_none()
        if row is not None:
            row.last_used_at = utcnow()
            await self.session.flush()
        return row

    async def mark_tg_userbot_status(self, session_id: int, status: str = "error") -> None:
        res = await self.session.execute(select(TGUserbotSession).where(TGUserbotSession.id == session_id))
        row = res.scalar_one_or_none()
        if row is not None:
            row.status = status[:24]
            await self.session.flush()

    async def add_tg_userbot(self, label: str, encrypted_session: str, phone_hint: str | None = None) -> TGUserbotSession:
        row = TGUserbotSession(
            label=label,
            encrypted_session_string=encrypted_session,
            phone_hint=phone_hint,
            status="healthy",
        )
        self.session.add(row)
        await self.session.flush()
        return row

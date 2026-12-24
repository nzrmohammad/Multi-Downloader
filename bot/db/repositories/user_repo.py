"""User repository."""
from __future__ import annotations

from sqlalchemy import String, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.models import User, Wallet


class UserRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_telegram_id(self, telegram_id: int) -> User | None:
        res = await self.session.execute(select(User).where(User.telegram_id == telegram_id))
        return res.scalar_one_or_none()

    async def get_or_create(
        self,
        telegram_id: int,
        username: str | None = None,
        full_name: str | None = None,
        default_lang: str = "fa",
    ) -> User:
        user = await self.get_by_telegram_id(telegram_id)
        if user is not None:
            changed = False
            if username is not None and user.username != username:
                user.username = username
                changed = True
            if full_name is not None and user.full_name != full_name:
                user.full_name = full_name
                changed = True
            if changed:
                await self.session.flush()
            return user

        user = User(
            telegram_id=telegram_id,
            username=username,
            full_name=full_name,
            language=default_lang,
        )
        self.session.add(user)
        await self.session.flush()
        wallet = Wallet(user_telegram_id=telegram_id, balance=0)
        self.session.add(wallet)
        await self.session.flush()
        return user

    async def set_language(self, user: User, lang: str) -> None:
        user.language = lang
        await self.session.flush()

    async def get_by_email(self, email: str) -> User | None:
        stmt = select(User).where(func.lower(User.email) == email.strip().lower())
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def set_email(self, user: User, email: str | None) -> None:
        user.email = email.strip().lower() if email and email.strip() else None
        await self.session.flush()

    async def set_menu_message_id(self, user: User, msg_id: int | None) -> None:
        user.menu_message_id = msg_id
        await self.session.flush()

    async def set_referrer(self, user: User, referrer_id: int) -> None:
        if user.referred_by_id is None and referrer_id != user.telegram_id:
            user.referred_by_id = referrer_id
            await self.session.flush()

    async def update_presets(self, user: User, presets: dict) -> None:
        merged = dict(user.presets_json or {})
        merged.update(presets)
        user.presets_json = merged
        await self.session.flush()

    async def update_ui_preferences(self, user: User, prefs: dict) -> None:
        merged = dict(user.ui_preferences_json or {})
        merged.update(prefs)
        user.ui_preferences_json = merged
        await self.session.flush()

    async def list_users(self, limit: int = 50, offset: int = 0, search: str = "") -> list[User]:
        stmt = select(User).order_by(User.created_at.desc()).limit(limit).offset(offset)
        if search.strip():
            q = f"%{search.strip()}%"
            stmt = stmt.where(
                (User.username.ilike(q))
                | (User.full_name.ilike(q))
                | (User.email.ilike(q))
                | (User.phone_number.ilike(q))
                | (cast(User.telegram_id, String).ilike(q))
            )
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def count_users(self) -> int:
        res = await self.session.execute(select(func.count(User.id)))
        return int(res.scalar_one() or 0)

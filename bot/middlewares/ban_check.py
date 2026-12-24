"""Ban check middleware."""
from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject

from bot.config import get_settings
from bot.db.repositories.user_repo import UserRepository
from bot.middlewares.common import unwrap_update_target


class BanCheckMiddleware(BaseMiddleware):
    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        target, is_cb = unwrap_update_target(event)
        from_user = getattr(target, "from_user", None)
        if from_user is None:
            return await handler(event, data)
        if from_user.id in get_settings().ADMIN_IDS:
            return await handler(event, data)

        session = data.get("session")
        if session is None:
            return await handler(event, data)
        user = await UserRepository(session).get_by_telegram_id(from_user.id)
        if user is not None and user.is_banned:
            msg = "⛔ حساب شما مسدود شده است." if (user.language or "fa") == "fa" else "⛔ Your account is suspended."
            from aiogram.types import InlineQuery, PreCheckoutQuery

            if is_cb:
                await target.answer(msg, show_alert=True)
            elif hasattr(target, "answer") and not isinstance(target, (InlineQuery, PreCheckoutQuery)):
                await target.answer(msg)
            return None
        return await handler(event, data)

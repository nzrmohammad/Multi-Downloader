"""Simple in-memory rate limit middleware against spam."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject

from bot.config import get_settings
from bot.middlewares.common import unwrap_update_target


class RateLimitMiddleware(BaseMiddleware):
    def __init__(self, max_events: int = 25, window_seconds: float = 10.0):
        self.max_events = max_events
        self.window = window_seconds
        self._buckets: dict[int, deque[float]] = defaultdict(deque)

    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        target, is_cb = unwrap_update_target(event)
        from_user = getattr(target, "from_user", None)
        if from_user is None or from_user.id in get_settings().ADMIN_IDS:
            return await handler(event, data)

        now = time.monotonic()
        if len(self._buckets) > 2000:
            stale = [
                uid for uid, dq in self._buckets.items() if not dq or now - dq[-1] > self.window
            ]
            for uid in stale:
                self._buckets.pop(uid, None)
        bucket = self._buckets[from_user.id]
        while bucket and now - bucket[0] > self.window:
            bucket.popleft()
        if len(bucket) >= self.max_events:
            from aiogram.types import InlineQuery, PreCheckoutQuery

            if is_cb:
                await target.answer("⏳ کمی صبر کنید...", show_alert=False)
            elif hasattr(target, "answer") and not isinstance(target, (InlineQuery, PreCheckoutQuery)):
                await target.answer("⏳ لطفاً کمی آهسته‌تر ارسال کنید.")
            return None
        bucket.append(now)
        return await handler(event, data)

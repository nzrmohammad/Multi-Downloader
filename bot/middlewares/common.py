"""Shared aiogram Update unwrapping helpers for update-level middlewares."""

from __future__ import annotations

from typing import Any

from aiogram.types import CallbackQuery, TelegramObject, Update


def unwrap_update_target(event: TelegramObject) -> tuple[Any, bool]:
    """Return `(inner_event, is_callback)` for an Update or direct Message/CallbackQuery."""
    target: Any = event
    if isinstance(event, Update):
        target = event.message or event.callback_query or event.inline_query or event.pre_checkout_query or event
    is_cb = isinstance(target, CallbackQuery) or (hasattr(target, "data") and hasattr(target, "message"))
    return target, is_cb

"""Maintenance mode & Invite-Only access gate middleware."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import TelegramObject
from aiogram.utils.keyboard import InlineKeyboardBuilder

from bot.config import get_settings
from bot.middlewares.common import unwrap_update_target
from bot.services.access_policy_service import get_access_policy, is_user_invite_authorized


class AccessGateMiddleware(BaseMiddleware):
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

        session = data.get("session")
        if session is None:
            return await handler(event, data)

        policy = await get_access_policy(session)

        # 1) Global Maintenance Mode gate
        if policy.get("maintenance_mode"):
            from html import escape

            if is_cb and str(getattr(target, "data", "") or "").startswith("maint:"):
                return await handler(event, data)
            eta = escape(str(policy.get("maintenance_eta") or "").strip())
            msg = escape(str(policy.get("maintenance_message") or "🛠 ربات در حال تعمیرات است."))
            text = f"🛠 <b>حالت تعمیرات فعال است</b>\n\n{msg}"
            if eta:
                text += f"\n⏳ زمان تقریبی بازگشت: <b>{eta}</b>"

            kb = InlineKeyboardBuilder()
            kb.button(text="🔔 وقتی وصل شد خبرم کن", callback_data="maint:notify")
            from aiogram.types import InlineQuery, PreCheckoutQuery

            if is_cb:
                await target.answer("🛠 ربات در حال تعمیرات است.", show_alert=True)
            elif hasattr(target, "answer") and not isinstance(target, (InlineQuery, PreCheckoutQuery)):
                await target.answer(text, reply_markup=kb.as_markup(), parse_mode="HTML")
            return None

        # 2) Invite-Only gate
        if policy.get("invite_only"):
            if not is_cb:
                txt = str(getattr(target, "text", "") or "").strip()
                if txt.startswith("/start") or txt.upper().startswith("INV-"):
                    return await handler(event, data)
            elif str(getattr(target, "data", "") or "").startswith("waitlist:"):
                return await handler(event, data)

            if not await is_user_invite_authorized(session, from_user.id):
                kb = InlineKeyboardBuilder()
                kb.button(text="📋 ثبت درخواست در لیست انتظار", callback_data="waitlist:join")
                invite_msg = (
                    "🔐 <b>دسترسی به ربات فعلاً فقط با دعوت‌نامه است</b>\n\n"
                    "• اگر کد دعوت دارید (مانند <code>INV-XXXXXX</code>) همینجا ارسال کنید.\n"
                    "• یا روی دکمه زیر بزنید تا در صف انتظار تایید ادمین قرار بگیرید."
                )
                from aiogram.types import InlineQuery, PreCheckoutQuery

                if is_cb:
                    await target.answer("🔐 ربات فعلاً فقط با دعوت‌نامه فعال است.", show_alert=True)
                elif hasattr(target, "answer") and not isinstance(target, (InlineQuery, PreCheckoutQuery)):
                    await target.answer(invite_msg, reply_markup=kb.as_markup(), parse_mode="HTML")
                return None

        return await handler(event, data)

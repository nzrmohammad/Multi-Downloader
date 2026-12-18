"""Handler router registration."""
from aiogram import Dispatcher

from bot.handlers import (
    admin,
    ai_tools,
    channel_bridge,
    downloader,
    inline,
    payment_stars,
    plans,
    referral,
    start,
    wallet,
)


def register_routers(dp: Dispatcher) -> None:
    dp.include_router(start.router)
    dp.include_router(wallet.router)
    dp.include_router(payment_stars.router)
    dp.include_router(plans.router)
    dp.include_router(referral.router)
    dp.include_router(ai_tools.router)
    dp.include_router(channel_bridge.router)
    dp.include_router(admin.router)
    dp.include_router(inline.router)
    # Keep URL regex catch-all router last
    dp.include_router(downloader.router)

"""FSM States for wallet top-up and user settings."""
from aiogram.fsm.state import State, StatesGroup


class TopupStates(StatesGroup):
    waiting_amount = State()
    waiting_receipt = State()


class CouponStates(StatesGroup):
    waiting_coupon = State()


class UserIGCookieStates(StatesGroup):
    waiting_cookie = State()

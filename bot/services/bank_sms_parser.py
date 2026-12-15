"""Parser for incoming Iranian bank deposit SMS messages (card-to-card auto-approval)."""
from __future__ import annotations

import re
from dataclasses import dataclass

_PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")

_DEPOSIT_KEYWORDS = ("واریز", "انتقال به", "بستانکار", "مبلغ+", "+", "افزایش موجودی")
_WITHDRAW_KEYWORDS = ("برداشت", "کسر", "خرید", "انتقال از")

_AMOUNT_RE = re.compile(r"([0-9][0-9,]{3,})\s*(?:ریال|تومان|rial|toman)?", re.IGNORECASE)
_RIAL_RE = re.compile(r"ریال|rial", re.IGNORECASE)
_TOMAN_RE = re.compile(r"تومان|toman", re.IGNORECASE)


@dataclass(slots=True)
class ParsedBankSMS:
    amount_toman: int
    is_rial_converted: bool
    raw_text: str


def normalize_digits(text: str) -> str:
    return text.translate(_PERSIAN_DIGITS)


def parse_deposit_sms(text: str) -> ParsedBankSMS | None:
    """Extract deposit amount in Toman from an Iranian bank SMS, or None if not a deposit."""
    if not text or not text.strip():
        return None
    norm = normalize_digits(text.strip())

    # Reject obvious withdrawals unless deposit keyword is explicitly stronger
    has_deposit = any(kw in norm for kw in _DEPOSIT_KEYWORDS)
    has_withdraw = any(kw in norm for kw in _WITHDRAW_KEYWORDS)
    if has_withdraw and not has_deposit:
        return None
    if not has_deposit:
        return None

    matches = _AMOUNT_RE.findall(norm)
    if not matches:
        return None

    # Largest numeric token is typically balance or amount; pick the first sensible transaction amount
    candidates = []
    for raw_num in matches:
        val = int(raw_num.replace(",", ""))
        if 1_000 <= val <= 5_000_000_000:
            candidates.append(val)
    if not candidates:
        return None

    amount = candidates[0]
    is_rial = bool(_RIAL_RE.search(norm)) and not bool(_TOMAN_RE.search(norm))
    amount_toman = amount // 10 if is_rial else amount
    if amount_toman <= 0:
        return None
    return ParsedBankSMS(amount_toman=amount_toman, is_rial_converted=is_rial, raw_text=norm)

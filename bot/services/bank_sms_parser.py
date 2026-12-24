"""Parser for incoming Iranian bank deposit SMS messages (card-to-card auto-approval)."""
from __future__ import annotations

import re
from dataclasses import dataclass

_PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")

_DEPOSIT_KEYWORDS = ("واریز", "انتقال به", "بستانکار", "مبلغ+", "افزایش موجودی")
_WITHDRAW_KEYWORDS = ("برداشت", "کسر", "خرید", "انتقال از", "بدهکار")

_PLUS_AMOUNT_RE = re.compile(
    r"(?:^|[\s:])\+\s*(?!98\d{8,11}\b)([0-9][0-9,]{3,})(?:\s*(ریال|تومان|rial|toman))?(?=\s|$)",
    re.IGNORECASE,
)
_LABELED_AMOUNT_RE = re.compile(
    r"(?:مبلغ|واریز|بستانکار)\s*[:+\-]?\s*([0-9][0-9,]{3,})(?:\s*(ریال|تومان|rial|toman))?",
    re.IGNORECASE,
)
_UNIT_AMOUNT_RE = re.compile(r"([0-9][0-9,]{3,})\s*(ریال|تومان|rial|toman)", re.IGNORECASE)
_AMOUNT_RE = re.compile(r"([0-9][0-9,]{3,})(?:\s*(ریال|تومان|rial|toman))?", re.IGNORECASE)
_RIAL_RE = re.compile(r"ریال|rial", re.IGNORECASE)
_TOMAN_RE = re.compile(r"تومان|toman", re.IGNORECASE)


@dataclass(slots=True)
class ParsedBankSMS:
    amount_toman: int
    is_rial_converted: bool
    raw_text: str


def normalize_digits(text: str) -> str:
    return text.translate(_PERSIAN_DIGITS)


def _pick_amount_and_unit(norm: str) -> tuple[int, str] | None:
    for pattern in (_PLUS_AMOUNT_RE, _LABELED_AMOUNT_RE, _UNIT_AMOUNT_RE, _AMOUNT_RE):
        for raw_num, unit in pattern.findall(norm):
            val = int(raw_num.replace(",", ""))
            if 1_000 <= val <= 5_000_000_000:
                return val, (unit or "").strip()
    return None


def parse_deposit_sms(text: str) -> ParsedBankSMS | None:
    """Extract deposit amount in Toman from an Iranian bank SMS, or None if not a deposit."""
    if not text or not text.strip():
        return None
    norm = normalize_digits(text.strip())

    # Require explicit deposit signal (never treat bare '+' in phone numbers like +98 as deposit)
    has_deposit = any(kw in norm for kw in _DEPOSIT_KEYWORDS) or bool(_PLUS_AMOUNT_RE.search(norm))
    has_withdraw = any(kw in norm for kw in _WITHDRAW_KEYWORDS)
    if has_withdraw and not has_deposit:
        return None
    if not has_deposit:
        return None

    picked = _pick_amount_and_unit(norm)
    if picked is None:
        return None

    amount, matched_unit = picked
    if matched_unit:
        is_rial = bool(_RIAL_RE.search(matched_unit))
    else:
        is_rial = bool(_RIAL_RE.search(norm)) and not bool(_TOMAN_RE.search(norm))
    amount_toman = amount // 10 if is_rial else amount
    if amount_toman <= 0:
        return None
    return ParsedBankSMS(amount_toman=amount_toman, is_rial_converted=is_rial, raw_text=norm)

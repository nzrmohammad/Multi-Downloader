"""Iranian Shetab Bank BIN lookup for Card-to-Card UI."""
from __future__ import annotations

SHETAB_BINS: dict[str, tuple[str, str]] = {
    "603799": ("بانک ملی ایران", "Melli"),
    "589210": ("بانک سپه", "Sepah"),
    "627648": ("بانک توسعه صادرات", "Tosee Saderat"),
    "627961": ("بانک صنعت و معدن", "Sanat o Madan"),
    "603770": ("بانک کشاورزی", "Keshavarzi"),
    "628023": ("بانک مسکن", "Maskan"),
    "627760": ("پست بانک ایران", "Post Bank"),
    "502908": ("بانک توسعه تعاون", "Tosee Taavon"),
    "627412": ("بانک اقتصاد نوین", "Eghtesad Novin"),
    "622106": ("بانک پارسیان", "Parsian"),
    "502229": ("بانک پاسارگاد", "Pasargad"),
    "627488": ("بانک کارآفرین", "Karafarin"),
    "621986": ("بانک سامان", "Saman"),
    "639346": ("بانک سینا", "Sina"),
    "639607": ("بانک سرمایه", "Sarmayeh"),
    "636214": ("بانک آینده", "Ayandeh"),
    "502806": ("بانک شهر", "Shahr"),
    "502938": ("بانک دی", "Day"),
    "603769": ("بانک صادرات ایران", "Saderat"),
    "610433": ("بانک ملت", "Mellat"),
    "627353": ("بانک تجارت", "Tejarat"),
    "589463": ("بانک رفاه کارگران", "Refah"),
    "627381": ("بانک انصار", "Ansar"),
    "639599": ("بانک قوامین", "Ghavamin"),
    "504172": ("بانک رسالت", "Resalat"),
    "606373": ("بانک مهر ایران", "Mehr Iran"),
    "505785": ("بانک ایران زمین", "Iran Zamin"),
    "507677": ("موسسه اعتباری نور", "Noor"),
    "585983": ("بانک تجارت", "Tejarat"),
    "636949": ("بانک حکمت ایرانیان", "Hekmat"),
    "628157": ("موسسه اعتباری توسعه", "Tosee"),
    "505416": ("بانک گردشگری", "Gardeshgari"),
    "636795": ("بانک مرکزی", "Markazi"),
    "504706": ("بانک شهر", "Shahr"),
    "639347": ("بانک پاسارگاد", "Pasargad"),
    "585947": ("بانک خاورمیانه", "Middle East"),
    "6219861": ("بلوبانک (سامان)", "BluBank"),
}


def lookup_bank_name(card_number: str | None, lang: str = "fa") -> str | None:
    """Return bank name for a given Iranian card number (6/7-digit BIN)."""
    if not card_number:
        return None
    digits = "".join(ch for ch in card_number if ch.isdigit())
    if len(digits) < 6:
        return None
    if digits[:7] in SHETAB_BINS:
        fa_name, en_name = SHETAB_BINS[digits[:7]]
        return fa_name if lang == "fa" else en_name
    if digits[:6] in SHETAB_BINS:
        fa_name, en_name = SHETAB_BINS[digits[:6]]
        return fa_name if lang == "fa" else en_name
    return None

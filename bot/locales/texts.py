"""Localization helper."""
from __future__ import annotations

from bot.locales.en import EN
from bot.locales.fa import FA

_BUNDLES = {"fa": FA, "en": EN}


def t(lang: str | None, key: str, **kwargs) -> str:
    bundle = _BUNDLES.get((lang or "fa").lower(), FA)
    text = bundle.get(key) or FA.get(key) or key
    return text.format(**kwargs) if kwargs else text

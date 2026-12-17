"""Common helper utilities."""
from __future__ import annotations

import re
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
SEPARATOR = "━━━━━━━━━━━━━━━━━━"

_TRACKING_PARAMS = frozenset({
    "igsh",
    "igshid",
    "ig_rid",
    "si",
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
    "feature",
    "pp",
    "ref",
    "ref_src",
    "ref_url",
})


def sanitize_url_tracking(url: str) -> str:
    """Strip social/analytics tracking query parameters while keeping essential media IDs."""
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return url
    if not parsed.query:
        return url
    kept = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_PARAMS
    ]
    clean_query = urlencode(kept, doseq=True)
    return urlunparse(parsed._replace(query=clean_query))


def extract_first_url(text: str | None) -> str | None:
    if not text:
        return None
    m = URL_RE.search(text.strip())
    if not m:
        return None
    return sanitize_url_tracking(m.group(0).rstrip(".,);!؟"))


def extract_all_urls(text: str | None, limit: int = 10) -> list[str]:
    """Extract up to `limit` unique tracking-cleaned HTTP(S) URLs from text."""
    if not text:
        return []
    seen: set[str] = set()
    urls: list[str] = []
    for match in URL_RE.finditer(text.strip()):
        cleaned = sanitize_url_tracking(match.group(0).rstrip(".,);!؟"))
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            urls.append(cleaned)
            if len(urls) >= limit:
                break
    return urls


def format_channel_link(channel: str | None) -> str | None:
    if not channel:
        return None
    raw = channel.strip()
    if raw.startswith("https://") or raw.startswith("http://"):
        return raw
    if raw.startswith("@"):
        return f"https://t.me/{raw[1:]}"
    if raw.lstrip("-").isdigit():
        return None
    return f"https://t.me/{raw}"


_SHORTLINK_HOSTS = frozenset({"t.co", "vt.tiktok.com", "vm.tiktok.com", "instagr.am", "fb.watch"})


async def expand_short_url(url: str, proxy_url: str | None = None) -> str:
    """Resolve known shortlinks (t.co, vt.tiktok.com, instagr.am) with SSRF guard for dedup/cache accuracy."""
    try:
        host = (urlparse(url).hostname or "").lower().removeprefix("www.")
    except Exception:
        return url
    if host not in _SHORTLINK_HOSTS:
        return url

    import httpx

    from bot.downloaders.providers.direct_file import (
        build_safe_http_client,
        is_safe_public_url,
    )

    if not is_safe_public_url(url):
        return url

    try:
        async with build_safe_http_client(
            timeout=httpx.Timeout(5.0, connect=3.0),
            proxy_url=proxy_url,
        ) as client:
            resp = await client.head(url)
            if resp.status_code >= 400:
                resp = await client.get(url)
            resolved = sanitize_url_tracking(str(resp.url))
            return resolved or url
    except Exception:
        return url

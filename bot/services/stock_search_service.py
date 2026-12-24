"""Official API search service for free legal stock media (Pexels, Unsplash, Pixabay, Freesound)."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import httpx

from bot.downloaders.providers.direct_file import build_safe_http_client
from bot.services.app_settings_service import get_store_settings


@dataclass(slots=True)
class StockSearchResult:
    source: str
    kind: str  # photo | video | audio
    title: str
    page_url: str
    preview_url: str
    author: str = ""
    duration_sec: int | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


async def _search_pexels(client: httpx.AsyncClient, api_key: str, query: str, kind: str, limit: int) -> list[StockSearchResult]:
    out: list[StockSearchResult] = []
    if kind in ("all", "photo"):
        r = await client.get(
            "https://api.pexels.com/v1/search",
            params={"query": query, "per_page": limit},
            headers={"Authorization": api_key},
        )
        if r.status_code == 200:
            for p in (r.json().get("photos") or [])[:limit]:
                out.append(
                    StockSearchResult(
                        source="pexels",
                        kind="photo",
                        title=str(p.get("alt") or f"Pexels #{p.get('id')}")[:96],
                        page_url=str(p.get("url") or ""),
                        preview_url=str((p.get("src") or {}).get("medium") or ""),
                        author=str(p.get("photographer") or "Pexels"),
                    )
                )
    if kind in ("all", "video"):
        r = await client.get(
            "https://api.pexels.com/videos/search",
            params={"query": query, "per_page": limit},
            headers={"Authorization": api_key},
        )
        if r.status_code == 200:
            for v in (r.json().get("videos") or [])[:limit]:
                out.append(
                    StockSearchResult(
                        source="pexels",
                        kind="video",
                        title=f"Pexels Video #{v.get('id')}",
                        page_url=str(v.get("url") or ""),
                        preview_url=str(v.get("image") or ""),
                        author=str((v.get("user") or {}).get("name") or "Pexels"),
                        duration_sec=int(v.get("duration") or 0) or None,
                    )
                )
    return out


async def _search_unsplash(client: httpx.AsyncClient, api_key: str, query: str, limit: int) -> list[StockSearchResult]:
    r = await client.get(
        "https://api.unsplash.com/search/photos",
        params={"query": query, "per_page": limit},
        headers={"Authorization": f"Client-ID {api_key}"},
    )
    if r.status_code != 200:
        return []
    out: list[StockSearchResult] = []
    for p in (r.json().get("results") or [])[:limit]:
        out.append(
            StockSearchResult(
                source="unsplash",
                kind="photo",
                title=str(p.get("alt_description") or p.get("description") or f"Unsplash #{p.get('id')}")[:96],
                page_url=str((p.get("links") or {}).get("html") or ""),
                preview_url=str((p.get("urls") or {}).get("small") or ""),
                author=str((p.get("user") or {}).get("name") or "Unsplash"),
            )
        )
    return out


async def _search_pixabay(client: httpx.AsyncClient, api_key: str, query: str, kind: str, limit: int) -> list[StockSearchResult]:
    out: list[StockSearchResult] = []
    if kind in ("all", "photo"):
        r = await client.get("https://pixabay.com/api/", params={"key": api_key, "q": query, "per_page": limit})
        if r.status_code == 200:
            for h in (r.json().get("hits") or [])[:limit]:
                out.append(
                    StockSearchResult(
                        source="pixabay",
                        kind="photo",
                        title=str(h.get("tags") or f"Pixabay #{h.get('id')}")[:96],
                        page_url=str(h.get("pageURL") or ""),
                        preview_url=str(h.get("webformatURL") or ""),
                        author=str(h.get("user") or "Pixabay"),
                    )
                )
    if kind in ("all", "video"):
        r = await client.get("https://pixabay.com/api/videos/", params={"key": api_key, "q": query, "per_page": limit})
        if r.status_code == 200:
            for h in (r.json().get("hits") or [])[:limit]:
                vid_thumbs = h.get("videos") or {}
                thumb_url = (
                    (vid_thumbs.get("small") or {}).get("thumbnail")
                    or (vid_thumbs.get("tiny") or {}).get("thumbnail")
                    or ""
                )
                out.append(
                    StockSearchResult(
                        source="pixabay",
                        kind="video",
                        title=str(h.get("tags") or f"Pixabay Video #{h.get('id')}")[:96],
                        page_url=str(h.get("pageURL") or ""),
                        preview_url=str(thumb_url),
                        author=str(h.get("user") or "Pixabay"),
                        duration_sec=int(h.get("duration") or 0) or None,
                    )
                )
    return out


async def _search_freesound(client: httpx.AsyncClient, api_key: str, query: str, limit: int) -> list[StockSearchResult]:
    r = await client.get(
        "https://freesound.org/apiv2/search/text/",
        params={"query": query, "page_size": limit, "fields": "id,name,url,username,duration", "token": api_key},
    )
    if r.status_code != 200:
        return []
    out: list[StockSearchResult] = []
    for s in (r.json().get("results") or [])[:limit]:
        out.append(
            StockSearchResult(
                source="freesound",
                kind="audio",
                title=str(s.get("name") or f"SFX #{s.get('id')}")[:96],
                page_url=str(s.get("url") or ""),
                preview_url="",
                author=str(s.get("username") or "Freesound"),
                duration_sec=int(float(s.get("duration") or 0)) or None,
            )
        )
    return out


async def search_free_stock(
    session,
    query: str,
    *,
    source: str = "all",
    kind: str = "all",
    limit: int = 8,
) -> dict[str, Any]:
    """Search configured official free-stock APIs and return normalized results."""
    clean_q = (query or "").strip()
    if not clean_q:
        return {"ok": False, "error": "عبارت جستجو الزامی است.", "results": []}

    store = await get_store_settings(session)
    src = (source or "all").strip().lower()
    knd = (kind or "all").strip().lower()
    lim = max(1, min(20, int(limit or 8)))

    configured = {
        "pexels": bool(store.pexels_api_key.strip()),
        "unsplash": bool(store.unsplash_api_key.strip()),
        "pixabay": bool(store.pixabay_api_key.strip()),
        "freesound": bool(store.freesound_api_key.strip()),
    }
    if not any(configured.values()):
        return {
            "ok": False,
            "error": "هیچ کلید API استوک رایگانی (Pexels / Unsplash / Pixabay / Freesound) در تنظیمات ادمین ثبت نشده است.",
            "configured": configured,
            "results": [],
        }

    import asyncio
    import logging

    log = logging.getLogger(__name__)
    results: list[StockSearchResult] = []
    async with build_safe_http_client(timeout=httpx.Timeout(12.0, connect=6.0)) as client:
        tasks = []
        if src in ("all", "pexels") and configured["pexels"]:
            tasks.append(_search_pexels(client, store.pexels_api_key.strip(), clean_q, knd, lim))
        if src in ("all", "unsplash") and configured["unsplash"] and knd in ("all", "photo"):
            tasks.append(_search_unsplash(client, store.unsplash_api_key.strip(), clean_q, lim))
        if src in ("all", "pixabay") and configured["pixabay"]:
            tasks.append(_search_pixabay(client, store.pixabay_api_key.strip(), clean_q, knd, lim))
        if src in ("all", "freesound") and configured["freesound"] and knd in ("all", "audio"):
            tasks.append(_search_freesound(client, store.freesound_api_key.strip(), clean_q, lim))
        batches = await asyncio.gather(*tasks, return_exceptions=True)
        for batch in batches:
            if isinstance(batch, Exception):
                log.warning("Stock search provider failed: %s", batch)
                continue
            results.extend(batch)

    valid = [r.to_dict() for r in results if r.page_url][: lim * 2]
    return {
        "ok": True,
        "query": clean_q,
        "configured": configured,
        "results": valid,
    }

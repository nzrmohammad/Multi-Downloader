"""Unified discovery search service (Music, YouTube Videos & Podcasts)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass

import httpx
import yt_dlp


@dataclass(slots=True)
class MusicSearchHit:
    id: str
    title: str
    artist: str
    duration_sec: int | None
    thumbnail_url: str | None
    url: str
    kind: str = "music"


async def search_music(query: str, limit: int = 5, kind: str = "music") -> list[MusicSearchHit]:
    """Search YouTube (music or video), Apple Podcasts, or academic papers matching the query."""
    clean = query.strip()
    if not clean:
        return []
    if kind == "podcast":
        return await search_podcasts(clean, limit=limit)
    if kind == "docs":
        return await search_edu_docs(clean, limit=limit)

    opts = {
        "quiet": True,
        "no_warnings": True,
        "extract_flat": True,
        "skip_download": True,
    }
    search_q = f"{clean} official audio" if kind == "music" else clean

    def _run() -> list[dict]:
        with yt_dlp.YoutubeDL(opts) as ydl:
            res = ydl.extract_info(f"ytsearch{limit}:{search_q}", download=False) or {}
            return list(res.get("entries") or [])

    entries = await asyncio.to_thread(_run)
    hits: list[MusicSearchHit] = []
    for e in entries:
        vid = e.get("id")
        if not vid:
            continue
        thumbs = e.get("thumbnails") or []
        thumb = thumbs[-1].get("url") if thumbs else e.get("thumbnail")
        raw_url = str(e.get("url") or f"https://www.youtube.com/watch?v={vid}")
        if kind == "music" and "youtube.com/watch" in raw_url:
            raw_url = raw_url.replace("www.youtube.com", "music.youtube.com")
        hits.append(
            MusicSearchHit(
                id=str(vid),
                title=str(e.get("title") or "Unknown")[:120],
                artist=str(e.get("uploader") or e.get("channel") or ""),
                duration_sec=int(e.get("duration") or 0) or None,
                thumbnail_url=thumb,
                url=raw_url,
                kind=kind,
            )
        )
    return hits


async def search_podcasts(query: str, limit: int = 6) -> list[MusicSearchHit]:
    """Search podcasts via iTunes Search API returning playable Apple Podcasts / RSS links."""
    clean = query.strip()
    if not clean:
        return []
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(
                "https://itunes.apple.com/search",
                params={"term": clean, "media": "podcast", "limit": limit},
            )
            resp.raise_for_status()
            rows = resp.json().get("results") or []
    except Exception:
        return []

    hits: list[MusicSearchHit] = []
    for r in rows:
        pod_url = str(r.get("collectionViewUrl") or r.get("feedUrl") or "").strip()
        if not pod_url:
            continue
        hits.append(
            MusicSearchHit(
                id=str(r.get("collectionId") or r.get("trackId") or pod_url[-12:]),
                title=str(r.get("collectionName") or r.get("trackName") or "Podcast")[:120],
                artist=str(r.get("artistName") or ""),
                duration_sec=None,
                thumbnail_url=r.get("artworkUrl600") or r.get("artworkUrl100"),
                url=pod_url,
                kind="podcast",
            )
        )
    return hits


async def search_edu_docs(query: str, limit: int = 6) -> list[MusicSearchHit]:
    """Search open academic papers & downloadable PDFs via arXiv public Atom API."""
    import html
    import re

    clean = query.strip()
    if not clean:
        return []
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(
                "https://export.arxiv.org/api/query",
                params={"search_query": f"all:{clean}", "start": 0, "max_results": limit},
            )
            resp.raise_for_status()
            xml_text = resp.text
    except Exception:
        return []

    hits: list[MusicSearchHit] = []
    for entry_xml in re.findall(r"<entry>([\s\S]*?)</entry>", xml_text):
        id_m = re.search(r"<id>(.*?)</id>", entry_xml)
        title_m = re.search(r"<title>([\s\S]*?)</title>", entry_xml)
        authors = [html.unescape(a.strip()) for a in re.findall(r"<author>\s*<name>(.*?)</name>", entry_xml)]
        raw_id = html.unescape(id_m.group(1).strip()) if id_m else ""
        title = re.sub(r"\s+", " ", html.unescape(title_m.group(1)).strip()) if title_m else "Paper"
        pdf_url = raw_id.replace("/abs/", "/pdf/")
        if pdf_url and not pdf_url.endswith(".pdf"):
            pdf_url = f"{pdf_url}.pdf"
        if pdf_url:
            hits.append(
                MusicSearchHit(
                    id=raw_id.rsplit("/", 1)[-1] or title[:24],
                    title=title[:120],
                    artist=", ".join(a for a in authors if a)[:80] or "arXiv",
                    duration_sec=None,
                    thumbnail_url=None,
                    url=pdf_url,
                    kind="docs",
                )
            )
    return hits

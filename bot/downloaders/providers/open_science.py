"""Open Science & Open Books downloader plugin (DOI, Semantic Scholar, PubMed/PMC, OpenLibrary, Zenodo).

Strictly fetches legally available Open Access PDFs, EPUBs, and datasets via official public APIs.
Never bypasses publisher paywalls.
"""
from __future__ import annotations

import asyncio
import hashlib
import re
from urllib.parse import quote, urlparse

import httpx

from bot.downloaders.base import (
    BaseDownloader,
    DownloadContext,
    DownloadRequest,
    DownloadResult,
    MediaMetadata,
    ProgressCallback,
    ProviderCapabilities,
    QualityOption,
)
from bot.downloaders.providers.direct_file import (
    build_safe_http_client,
    is_safe_public_url,
    sanitize_filename,
    stream_url_to_file,
)
from bot.services.app_settings_service import get_cached_store_settings

_DOI_RE = re.compile(
    r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)(10\.\d{4,9}/[^\s?#]+)",
    re.IGNORECASE,
)
_S2_RE = re.compile(
    r"^https?://(?:www\.)?semanticscholar\.org/paper/(?:[^/]+/)?([a-f0-9]{40})",
    re.IGNORECASE,
)
_PUBMED_RE = re.compile(
    r"^https?://(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov/(\d+)",
    re.IGNORECASE,
)
_PMC_RE = re.compile(
    r"^https?://(?:www\.)?pmc\.ncbi\.nlm\.nih\.gov/articles/(PMC\d+)",
    re.IGNORECASE,
)
_OPENLIB_RE = re.compile(
    r"^https?://(?:www\.)?openlibrary\.org/(works|books)/(OL\d+[WM])",
    re.IGNORECASE,
)
_ZENODO_RE = re.compile(
    r"^https?://(?:www\.)?zenodo\.org/records?/(\d+)",
    re.IGNORECASE,
)
_UA = {"User-Agent": "MediaPulseBot/1.0 (Open-Access research helper)"}


def _detect_source_label(url: str) -> str:
    clean = url.strip()
    if _DOI_RE.match(clean):
        return "DOI"
    host = (urlparse(clean).hostname or "").lower()
    if "semanticscholar.org" in host:
        return "Semantic Scholar"
    if "pubmed.ncbi.nlm.nih.gov" in host or "pmc.ncbi.nlm.nih.gov" in host:
        return "PubMed / PMC"
    if "openlibrary.org" in host:
        return "OpenLibrary"
    if "zenodo.org" in host:
        return "Zenodo"
    return "Open Science"


def _make_client(proxy_url: str | None) -> httpx.AsyncClient:
    return build_safe_http_client(
        timeout=httpx.Timeout(18.0, connect=8.0),
        proxy_url=proxy_url,
        headers=_UA,
    )


async def _resolve_doi(doi: str, proxy_url: str | None) -> tuple[str, str, list[tuple[str, str]]]:
    """Return (title, author_line, [(label, direct_url)])."""
    title = f"DOI {doi}"
    authors = ""
    files: list[tuple[str, str]] = []
    async with _make_client(proxy_url) as client:
        # 1. Crossref metadata
        try:
            cr = await client.get(f"https://api.crossref.org/works/{quote(doi, safe='')}")
            if cr.status_code == 200:
                msg = (cr.json().get("message") or {})
                titles = msg.get("title") or []
                if titles:
                    title = str(titles[0])[:220]
                auth_list = msg.get("author") or []
                if auth_list:
                    authors = ", ".join(
                        f"{a.get('given', '')} {a.get('family', '')}".strip()
                        for a in auth_list[:3]
                        if a.get("family") or a.get("given")
                    )
                for link in msg.get("link") or []:
                    if str(link.get("content-type") or "").lower() == "application/pdf":
                        lurl = str(link.get("URL") or "").strip()
                        if lurl.startswith("http"):
                            files.append(("PDF (Crossref)", lurl))
                            break
        except Exception:
            pass

        # 2. Semantic Scholar Open Access PDF lookup
        try:
            s2 = await client.get(
                f"https://api.semanticscholar.org/graph/v1/paper/DOI:{quote(doi, safe='')}",
                params={"fields": "title,year,authors,openAccessPdf,externalIds"},
            )
            if s2.status_code == 200:
                data = s2.json()
                if data.get("title"):
                    title = str(data["title"])[:220]
                if not authors and data.get("authors"):
                    authors = ", ".join(str(a.get("name") or "") for a in data["authors"][:3] if a.get("name"))
                oa_url = str(((data.get("openAccessPdf") or {}).get("url")) or "").strip()
                if oa_url.startswith("http"):
                    files.append(("PDF (Open Access)", oa_url))
                ext = data.get("externalIds") or {}
                arxiv_id = str(ext.get("ArXiv") or "").strip()
                if arxiv_id:
                    files.append(("PDF (arXiv)", f"https://arxiv.org/pdf/{arxiv_id}.pdf"))
        except Exception:
            pass
    return title, authors, _dedupe_files(files)


async def _resolve_s2(paper_id: str, proxy_url: str | None) -> tuple[str, str, list[tuple[str, str]]]:
    async with _make_client(proxy_url) as client:
        resp = await client.get(
            f"https://api.semanticscholar.org/graph/v1/paper/{paper_id}",
            params={"fields": "title,year,authors,openAccessPdf,externalIds"},
        )
        if resp.status_code == 404:
            raise ValueError("مقاله در Semantic Scholar یافت نشد.")
        resp.raise_for_status()
        data = resp.json()
    title = str(data.get("title") or f"Paper {paper_id[:8]}")[:220]
    authors = ", ".join(str(a.get("name") or "") for a in (data.get("authors") or [])[:3] if a.get("name"))
    files: list[tuple[str, str]] = []
    oa_url = str(((data.get("openAccessPdf") or {}).get("url")) or "").strip()
    if oa_url.startswith("http"):
        files.append(("PDF (Open Access)", oa_url))
    ext = data.get("externalIds") or {}
    arxiv_id = str(ext.get("ArXiv") or "").strip()
    if arxiv_id:
        files.append(("PDF (arXiv)", f"https://arxiv.org/pdf/{arxiv_id}.pdf"))
    return title, authors, _dedupe_files(files)


async def _resolve_pubmed(pmid: str, proxy_url: str | None) -> tuple[str, str, list[tuple[str, str]]]:
    async with _make_client(proxy_url) as client:
        resp = await client.get(
            "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi",
            params={"db": "pubmed", "id": pmid, "retmode": "json"},
        )
        resp.raise_for_status()
        rec = ((resp.json().get("result") or {}).get(pmid)) or {}
    if not rec:
        raise ValueError(f"مقاله PubMed ({pmid}) یافت نشد.")
    title = str(rec.get("title") or f"PubMed {pmid}").rstrip(".")[:220]
    authors = ", ".join(str(a.get("name") or "") for a in (rec.get("authors") or [])[:3] if a.get("name"))
    files: list[tuple[str, str]] = []
    doi = ""
    pmcid = ""
    for aid in rec.get("articleids") or []:
        idtype = str(aid.get("idtype") or "").lower()
        val = str(aid.get("value") or "").strip()
        if idtype == "pmc" and val.startswith("PMC"):
            pmcid = val
        elif idtype == "doi" and val:
            doi = val
    if pmcid:
        files.append(("PDF (PMC Open Access)", f"https://pmc.ncbi.nlm.nih.gov/articles/{pmcid}/pdf/"))
    if doi and not files:
        _, _, doi_files = await _resolve_doi(doi, proxy_url)
        files.extend(doi_files)
    return title, authors, _dedupe_files(files)


async def _resolve_openlibrary(kind: str, ol_id: str, proxy_url: str | None) -> tuple[str, str, list[tuple[str, str]]]:
    async with _make_client(proxy_url) as client:
        resp = await client.get(f"https://openlibrary.org/{kind}/{ol_id}.json")
        if resp.status_code == 404:
            raise ValueError("کتاب در OpenLibrary یافت نشد.")
        resp.raise_for_status()
        data = resp.json()
        title = str(data.get("title") or ol_id)[:220]
        ia_id = str(data.get("ocaid") or "").strip()
        if not ia_id and isinstance(data.get("ia"), list) and data["ia"]:
            ia_id = str(data["ia"][0]).strip()
        if not ia_id and kind == "works":
            ed_resp = await client.get(f"https://openlibrary.org/works/{ol_id}/editions.json", params={"limit": 10})
            if ed_resp.status_code == 200:
                for entry in (ed_resp.json().get("entries") or []):
                    cand = str(entry.get("ocaid") or "").strip()
                    if cand:
                        ia_id = cand
                        break
    files: list[tuple[str, str]] = []
    if ia_id:
        safe_ia = quote(ia_id, safe="")
        files.append(("PDF (Internet Archive)", f"https://archive.org/download/{safe_ia}/{safe_ia}.pdf"))
        files.append(("EPUB (Internet Archive)", f"https://archive.org/download/{safe_ia}/{safe_ia}.epub"))
    return title, "OpenLibrary", _dedupe_files(files)


async def _resolve_zenodo(record_id: str, proxy_url: str | None) -> tuple[str, str, list[tuple[str, str]]]:
    async with _make_client(proxy_url) as client:
        resp = await client.get(f"https://zenodo.org/api/records/{record_id}")
        if resp.status_code == 404:
            raise ValueError("رکورد Zenodo یافت نشد.")
        resp.raise_for_status()
        data = resp.json()
    meta = data.get("metadata") or {}
    title = str(meta.get("title") or f"Zenodo {record_id}")[:220]
    creators = meta.get("creators") or []
    authors = ", ".join(str(c.get("name") or "") for c in creators[:3] if c.get("name"))
    files: list[tuple[str, str]] = []
    for f in (data.get("files") or [])[:5]:
        key = str(f.get("key") or "file").strip()
        links = f.get("links") or {}
        dl_url = str(links.get("self") or "").strip()
        if dl_url.startswith("http"):
            files.append((key[:120], dl_url))
    return title, authors, _dedupe_files(files)


def _dedupe_files(files: list[tuple[str, str]]) -> list[tuple[str, str]]:
    seen: set[str] = set()
    out: list[tuple[str, str]] = []
    for label, url in files:
        if url not in seen:
            seen.add(url)
            out.append((label, url))
    return out


async def _resolve_open_science(url: str, proxy_url: str | None) -> tuple[str, str, str, list[tuple[str, str]]]:
    clean = url.strip()
    if m := _DOI_RE.match(clean):
        doi = m.group(1).rstrip(".,;)")
        title, authors, files = await _resolve_doi(doi, proxy_url)
        return f"doi:{doi}", title, authors, files
    if m := _S2_RE.match(clean):
        pid = m.group(1)
        title, authors, files = await _resolve_s2(pid, proxy_url)
        return f"s2:{pid[:16]}", title, authors, files
    if m := _PMC_RE.match(clean):
        pmcid = m.group(1).upper()
        return f"pmc:{pmcid}", f"PMC Open Access {pmcid}", "PubMed Central", [
            ("PDF (PMC Open Access)", f"https://pmc.ncbi.nlm.nih.gov/articles/{pmcid}/pdf/"),
        ]
    if m := _PUBMED_RE.match(clean):
        pmid = m.group(1)
        title, authors, files = await _resolve_pubmed(pmid, proxy_url)
        return f"pmid:{pmid}", title, authors, files
    if m := _OPENLIB_RE.match(clean):
        kind, ol_id = m.group(1).lower(), m.group(2).upper()
        title, authors, files = await _resolve_openlibrary(kind, ol_id, proxy_url)
        return f"ol:{ol_id}", title, authors, files
    if m := _ZENODO_RE.match(clean):
        rid = m.group(1)
        title, authors, files = await _resolve_zenodo(rid, proxy_url)
        return f"zenodo:{rid}", title, authors, files
    raise ValueError("لینک علمی/کتاب باز پشتیبانی نمی‌شود.")


class OpenScienceDownloader(BaseDownloader):
    platform_id = "open_science"
    display_name = "Open Science & Books"
    accent_color = "#0EA5E9"
    supported_patterns = (
        re.compile(r"^https?://(?:dx\.)?doi\.org/10\.\d{4,9}/[^\s]+", re.IGNORECASE),
        re.compile(r"^doi:\s*10\.\d{4,9}/[^\s]+", re.IGNORECASE),
        re.compile(r"^https?://(?:www\.)?semanticscholar\.org/paper/", re.IGNORECASE),
        re.compile(r"^https?://(?:www\.)?pubmed\.ncbi\.nlm\.nih\.gov/\d+", re.IGNORECASE),
        re.compile(r"^https?://(?:www\.)?pmc\.ncbi\.nlm\.nih\.gov/articles/PMC\d+", re.IGNORECASE),
        re.compile(r"^https?://(?:www\.)?openlibrary\.org/(?:works|books)/OL\d+[WM]", re.IGNORECASE),
        re.compile(r"^https?://(?:www\.)?zenodo\.org/records?/\d+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=False,
        supports_playlist=False,
        supported_formats=("original", "pdf"),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        media_id, title, authors, files = await _resolve_open_science(url, ctx.proxy_url)
        source_lbl = _detect_source_label(url)
        if not files:
            raise ValueError(
                f"برای این مورد در {source_lbl} نسخه Open Access یا PDF آزاد یافت نشد (محتوای دارای paywall دریافت نمی‌شود)."
            )
        qualities = [
            QualityOption(
                id=f"file_{idx}",
                label=lbl[:48],
                ext="epub" if "epub" in lbl.lower() else ("pdf" if "pdf" in lbl.lower() else "bin"),
            )
            for idx, (lbl, _) in enumerate(files)
        ]
        return MediaMetadata(
            platform=self.platform_id,
            source_url=url.strip(),
            media_id=media_id or hashlib.sha1(url.encode("utf-8"), usedforsecurity=False).hexdigest()[:12],
            title=title,
            author=authors or source_lbl,
            qualities=qualities,
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        await progress(15, "extracting")
        _, title, authors, files = await _resolve_open_science(req.url, ctx.proxy_url)
        if not files:
            raise ValueError("نسخه Open Access یا فایل آزاد برای دانلود یافت نشد.")

        idx = 0
        if req.quality.startswith("file_"):
            try:
                idx = min(max(int(req.quality.split("_", 1)[1]), 0), len(files) - 1)
            except ValueError:
                idx = 0
        label, direct_url = files[idx]
        if not await asyncio.to_thread(is_safe_public_url, direct_url):
            raise ValueError("آدرس دانلود خروجی امن نیست یا مسدود شد.")

        ext = ".epub" if "epub" in label.lower() or direct_url.lower().endswith(".epub") else ".pdf"
        if ext == ".pdf" and "." in label and not label.lower().startswith(("pdf", "epub")):
            cand_ext = "." + label.rsplit(".", 1)[-1].lower()
            if re.fullmatch(r"\.[a-z0-9]{1,6}", cand_ext):
                ext = cand_ext
        out_path = ctx.work_dir / sanitize_filename(f"{title[:80]}{ext}")
        max_bytes = max(1, req.max_file_mb) * 1024 * 1024
        await progress(35, "downloading")
        sleep_req = get_cached_store_settings().ytdlp_sleep_requests
        if sleep_req > 0:
            await asyncio.sleep(min(sleep_req, 2.0))
        async with _make_client(ctx.proxy_url) as client:
            await stream_url_to_file(
                client,
                direct_url,
                out_path,
                max_bytes=max_bytes,
                reject_html=True,
            )
        await progress(95, "uploading")
        return DownloadResult(
            file_path=out_path,
            media_type="document",
            title=title,
            performer=authors or _detect_source_label(req.url),
        )

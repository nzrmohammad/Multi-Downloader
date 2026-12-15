"""Academic Papers & Document downloader plugin (arXiv PDFs, EPUB, DOCX, PPTX, Textbooks)."""

from __future__ import annotations

import asyncio
import hashlib
import re
from pathlib import Path
from urllib.parse import urlparse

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
from bot.downloaders.providers.direct_file import is_safe_public_url

_ARXIV_RE = re.compile(r"arxiv\.org/(?:abs|pdf)/([0-9]+\.[0-9]+(?:v\d+)?)", re.IGNORECASE)
_DOC_EXT_RE = re.compile(r"\.(pdf|epub|docx|pptx|doc|xlsx|txt)(\?.*)?$", re.IGNORECASE)


class DocumentsDownloader(BaseDownloader):
    platform_id = "documents"
    display_name = "Docs & Papers"
    accent_color = "#10b981"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?arxiv\.org/(?:abs|pdf)/[0-9]+\.[0-9]+", re.IGNORECASE),
        re.compile(r"^https?://[^\s]+\.(?:pdf|epub|docx|pptx|doc|xlsx)(\?.*)?$", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=False,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original",),
    )

    @staticmethod
    def _resolve_doc_url(url: str) -> tuple[str, str]:
        m = _ARXIV_RE.search(url)
        if m:
            paper_id = m.group(1)
            return f"https://arxiv.org/pdf/{paper_id}.pdf", f"arxiv_{paper_id}.pdf"
        path_name = Path(urlparse(url).path).name or "document.pdf"
        return url, path_name[:80]

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        target_url, filename = self._resolve_doc_url(url)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(target_url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=filename,
            source_url=target_url,
            author="Academic / Document",
            qualities=[QualityOption(id="best", label="فایل اصلی سند", ext=Path(filename).suffix.lstrip(".") or "pdf")],
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        target_url, filename = self._resolve_doc_url(req.url)
        if not await asyncio.to_thread(is_safe_public_url, target_url):
            raise ValueError("آدرس سند ناامن یا مسدود است.")

        await progress(20, "downloading")
        dest = ctx.work_dir / filename
        client_kwargs = {"timeout": httpx.Timeout(45.0, connect=10.0), "follow_redirects": True}
        if ctx.proxy_url:
            client_kwargs["proxy"] = ctx.proxy_url
        async with httpx.AsyncClient(**client_kwargs) as client:
            async with client.stream("GET", target_url, headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"}) as resp:
                resp.raise_for_status()
                with dest.open("wb") as fh:
                    async for chunk in resp.aiter_bytes(128 * 1024):
                        if chunk:
                            fh.write(chunk)
        await progress(95, "uploading")
        return DownloadResult(file_path=dest, media_type="document", title=filename)

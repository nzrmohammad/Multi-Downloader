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
from bot.downloaders.providers.direct_file import (
    build_safe_http_client,
    is_safe_public_url,
    sanitize_filename,
    stream_url_to_file,
)
from bot.services.app_settings_service import get_cached_store_settings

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
        path_name = sanitize_filename(Path(urlparse(url).path).name, fallback="document.pdf", max_len=80)
        return url, path_name

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        from bot.downloaders.ytdlp_helper import probe_url_size_mb

        target_url, filename = self._resolve_doc_url(url)
        size_mb: float | None = None
        if await asyncio.to_thread(is_safe_public_url, target_url):
            size_mb = await probe_url_size_mb(target_url, proxy_url=ctx.proxy_url, timeout=8.0)
        return MediaMetadata(
            platform=self.platform_id,
            media_id=hashlib.sha1(target_url.encode(), usedforsecurity=False).hexdigest()[:14],
            title=filename,
            source_url=target_url,
            author="Academic / Document",
            qualities=[
                QualityOption(
                    id="best",
                    label="فایل اصلی سند",
                    ext=Path(filename).suffix.lstrip(".") or "pdf",
                    filesize_mb=size_mb,
                    is_exact_size=size_mb is not None,
                )
            ],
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
        cap_mb = req.max_file_mb if (req.max_file_mb and req.max_file_mb > 0 and not req.auto_split) else max(50, get_cached_store_settings().free_max_file_mb) * 10
        max_bytes = cap_mb * 1024 * 1024
        async with build_safe_http_client(
            timeout=httpx.Timeout(45.0, connect=10.0),
            proxy_url=ctx.proxy_url,
            headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"},
        ) as client:
            await stream_url_to_file(
                client,
                target_url,
                dest,
                max_bytes=max_bytes,
                reject_html=True,
            )
        await progress(95, "uploading")
        return DownloadResult(file_path=dest, media_type="document", title=filename)

"""Official F-Droid open-source Android APK downloader plugin (public v1 API)."""
from __future__ import annotations

import asyncio
import re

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

_STRICT_PKG_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$")
_FDROID_PKG_RE = re.compile(
    r"(?:https?://)?(?:www\.)?f-droid\.org/(?:[a-z]{2}(?:_[A-Z]{2})?/)?packages/([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)",
    re.IGNORECASE,
)


async def _fetch_fdroid_package(pkg: str, proxy_url: str | None) -> tuple[str, int, list[dict]]:
    if not _STRICT_PKG_RE.fullmatch(pkg):
        raise ValueError("شناسه بسته F-Droid نامعتبر است.")
    async with build_safe_http_client(
        timeout=httpx.Timeout(15.0, connect=8.0),
        proxy_url=proxy_url,
        headers={"User-Agent": "MediaPulseBot"},
    ) as client:
        resp = await client.get(f"https://f-droid.org/api/v1/packages/{pkg}")
        if resp.status_code == 404:
            raise ValueError(f"بسته {pkg} در F-Droid یافت نشد.")
        resp.raise_for_status()
        data = resp.json()
    resolved_pkg = str(data.get("packageName") or pkg)
    if not _STRICT_PKG_RE.fullmatch(resolved_pkg):
        raise ValueError("نام بسته برگشتی از F-Droid نامعتبر است.")
    suggested = int(data.get("suggestedVersionCode") or 0)
    packages = [p for p in (data.get("packages") or []) if isinstance(p, dict) and p.get("versionCode")]
    if not packages:
        raise ValueError(f"نسخه قابل دانلودی برای {resolved_pkg} در F-Droid موجود نیست.")
    return resolved_pkg, suggested, packages


class FDroidDownloader(BaseDownloader):
    platform_id = "fdroid"
    display_name = "F-Droid"
    accent_color = "#1976D2"
    supported_patterns = (
        re.compile(r"(?:https?://)?(?:www\.)?f-droid\.org/(?:[a-z]{2}(?:_[A-Z]{2})?/)?packages/[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+", re.IGNORECASE),
    )
    capabilities = ProviderCapabilities(
        supports_video=False,
        supports_audio=False,
        supports_playlist=False,
        supports_auth_options=False,
        supported_formats=("original",),
    )

    async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
        m = _FDROID_PKG_RE.match(url.strip())
        if not m:
            raise ValueError("آدرس بسته F-Droid نامعتبر است.")
        pkg_name, suggested, packages = await _fetch_fdroid_package(m.group(1), ctx.proxy_url)
        qualities: list[QualityOption] = []
        for p in packages[:5]:
            vc = int(p["versionCode"])
            vname = str(p.get("versionName") or vc)
            tag = " (پیشنهادی)" if vc == suggested else ""
            qualities.append(QualityOption(id=str(vc), label=f"v{vname}{tag}", ext="apk"))
        return MediaMetadata(
            platform=self.platform_id,
            media_id=pkg_name,
            title=f"{pkg_name} (F-Droid)",
            source_url=url,
            author="F-Droid Official Repo",
            qualities=qualities,
        )

    async def download(
        self,
        req: DownloadRequest,
        ctx: DownloadContext,
        progress: ProgressCallback,
    ) -> DownloadResult:
        m = _FDROID_PKG_RE.match(req.url.strip())
        if not m:
            raise ValueError("آدرس بسته F-Droid نامعتبر است.")
        pkg_name, suggested, packages = await _fetch_fdroid_package(m.group(1), ctx.proxy_url)
        chosen_vc = int(req.quality) if req.quality.isdigit() else (suggested or int(packages[0]["versionCode"]))
        apk_url = f"https://f-droid.org/repo/{pkg_name}_{chosen_vc}.apk"
        if not await asyncio.to_thread(is_safe_public_url, apk_url):
            raise ValueError("آدرس دانلود F-Droid نامعتبر است.")

        cap_mb = req.max_file_mb or get_cached_store_settings().free_max_file_mb
        max_bytes = max(1, cap_mb) * 1024 * 1024
        fname = sanitize_filename(f"{pkg_name}_{chosen_vc}.apk", fallback="app.apk")
        dest = ctx.work_dir / fname
        await progress(25, "downloading")
        async with build_safe_http_client(
            timeout=httpx.Timeout(60.0, connect=10.0),
            proxy_url=ctx.proxy_url,
            headers={"User-Agent": "MediaPulseBot"},
        ) as client:
            await stream_url_to_file(client, apk_url, dest, max_bytes=max_bytes, reject_html=True)
        await progress(95, "uploading")
        return DownloadResult(file_path=dest, media_type="document", title=fname)

"""Auto-discovery registry for downloader plugins."""
from __future__ import annotations

import importlib
import inspect
import pkgutil
from collections.abc import Iterable

from sqlalchemy.ext.asyncio import AsyncSession

from bot.db.repositories.session_repo import SessionPoolRepository
from bot.downloaders.base import BaseDownloader


class DownloaderRegistry:
    """Discovers BaseDownloader plugins and routes URLs to the matching provider."""

    def __init__(self) -> None:
        self._providers: dict[str, BaseDownloader] = {}

    def register(self, provider: BaseDownloader) -> None:
        if not provider.platform_id:
            raise ValueError(f"Provider {type(provider).__name__} must define platform_id")
        self._providers[provider.platform_id] = provider

    def discover_builtin(self, package_name: str = "bot.downloaders.providers") -> None:
        pkg = importlib.import_module(package_name)
        for mod_info in pkgutil.iter_modules(pkg.__path__, prefix=f"{package_name}."):
            mod = importlib.import_module(mod_info.name)
            for _, obj in inspect.getmembers(mod, inspect.isclass):
                if (
                    issubclass(obj, BaseDownloader)
                    and obj is not BaseDownloader
                    and obj.__module__ == mod.__name__
                ):
                    self.register(obj())

    def get(self, platform_id: str) -> BaseDownloader | None:
        return self._providers.get(platform_id)

    def all(self) -> list[BaseDownloader]:
        return list(self._providers.values())

    def match_url(self, url: str) -> BaseDownloader | None:
        specific = [p for p in self._providers.values() if not p.is_fallback and p.platform_id != "documents"]
        generic_docs = [p for p in self._providers.values() if p.platform_id == "documents"]
        fallbacks = [p for p in self._providers.values() if p.is_fallback]
        for provider in (*specific, *generic_docs, *fallbacks):
            if provider.matches(url):
                return provider
        return None

    async def sync_db_configs(self, session: AsyncSession) -> None:
        repo = SessionPoolRepository(session)
        for p in self.all():
            await repo.ensure_provider(p.platform_id, p.display_name)

    def describe_all(
        self,
        enabled_map: dict[str, bool] | None = None,
        health_map: dict[str, str] | None = None,
        include_adult: bool = False,
    ) -> list[dict]:
        enabled_map = enabled_map or {}
        health_map = health_map or {}
        out: list[dict] = []
        for p in self.all():
            if p.requires_age_verification and not include_adult:
                continue
            out.append(
                {
                    "platform_id": p.platform_id,
                    "display_name": p.display_name,
                    "accent_color": p.accent_color,
                    "is_enabled": enabled_map.get(p.platform_id, True),
                    "health_status": health_map.get(p.platform_id, "healthy"),
                    "requires_age_verification": p.requires_age_verification,
                    "capabilities": {
                        "supports_video": p.capabilities.supports_video,
                        "supports_audio": p.capabilities.supports_audio,
                        "supports_playlist": p.capabilities.supports_playlist,
                        "supports_auth_options": p.capabilities.supports_auth_options,
                        "supported_formats": list(p.capabilities.supported_formats),
                    },
                }
            )
        return out


_default_registry: DownloaderRegistry | None = None


def get_registry() -> DownloaderRegistry:
    global _default_registry
    if _default_registry is None:
        reg = DownloaderRegistry()
        reg.discover_builtin()
        _default_registry = reg
    return _default_registry


def register_custom_providers(providers: Iterable[BaseDownloader]) -> None:
    reg = get_registry()
    for p in providers:
        reg.register(p)

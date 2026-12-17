"""Tests for modular downloader registry and URL matching."""
from __future__ import annotations

import re

import pytest

from bot.downloaders.base import (
    BaseDownloader,
    DownloadContext,
    DownloadRequest,
    DownloadResult,
    MediaMetadata,
    ProgressCallback,
)
from bot.downloaders.providers.telegram import TelegramDownloader
from bot.downloaders.registry import DownloaderRegistry


def test_builtin_registry_discovers_all_fifteen_providers():
    reg = DownloaderRegistry()
    reg.discover_builtin()
    ids = {p.platform_id for p in reg.all()}
    expected = {
        "instagram",
        "telegram",
        "twitter",
        "spotify",
        "apple_music",
        "youtube",
        "tiktok",
        "soundcloud",
        "pinterest",
        "aparat",
        "radiojavan",
        "threads",
        "reddit",
        "facebook",
        "twitch",
        "clubhouse",
        "ytmusic",
        "podcasts",
        "adult_18",
    }
    assert expected.issubset(ids)


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://www.instagram.com/reel/C9abc123/", "instagram"),
        ("https://instagram.com/stories/someuser/123456789/", "instagram"),
        ("https://t.me/mychannel/42", "telegram"),
        ("https://t.me/c/1987654321/99", "telegram"),
        ("https://x.com/elonmusk/status/1800000000000", "twitter"),
        ("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", "spotify"),
        ("https://music.apple.com/us/album/example/123456?i=78910", "apple_music"),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube"),
        ("https://youtu.be/dQw4w9WgXcQ", "youtube"),
        ("https://music.youtube.com/watch?v=dQw4w9WgXcQ", "ytmusic"),
        ("https://castbox.fm/episode/Sample-id12345", "podcasts"),
        ("https://podcasts.apple.com/us/podcast/sample/id123456", "podcasts"),
        ("https://www.tiktok.com/@user/video/7300000000000000000", "tiktok"),
        ("https://soundcloud.com/artist/track-name", "soundcloud"),
        ("https://www.pinterest.com/pin/1234567890123/", "pinterest"),
        ("https://www.aparat.com/v/abc123xyz", "aparat"),
        ("https://www.radiojavan.com/mp3s/mp3/Shadmehr-Taghdir", "radiojavan"),
        ("https://www.threads.net/@zuck/post/C123456", "threads"),
        ("https://www.reddit.com/r/python/comments/abc123/cool_video/", "reddit"),
        ("https://www.facebook.com/reel/1234567890/", "facebook"),
        ("https://clips.twitch.tv/FunnyClipName", "twitch"),
        ("https://www.clubhouse.com/room/abc123XYZ", "clubhouse"),
        ("https://www.joinclubhouse.com/event/my-event-123", "clubhouse"),
    ],
)
def test_registry_matches_urls(url: str, expected: str):
    reg = DownloaderRegistry()
    reg.discover_builtin()
    provider = reg.match_url(url)
    assert provider is not None
    assert provider.platform_id == expected


def test_telegram_link_parser():
    chat, msg_id, is_priv = TelegramDownloader.parse_link("https://t.me/durov/123")
    assert chat == "durov"
    assert msg_id == 123
    assert is_priv is False

    chat_p, msg_p, is_priv_p = TelegramDownloader.parse_link("https://t.me/c/1234567890/55")
    assert chat_p == -1001234567890
    assert msg_p == 55
    assert is_priv_p is True


def test_custom_plugin_extensibility(tmp_path):
    class MockYouTubeDownloader(BaseDownloader):
        platform_id = "youtube"
        display_name = "YouTube"
        supported_patterns = (re.compile(r"youtube\.com/watch\?v=", re.I),)

        async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
            return MediaMetadata(platform="youtube", media_id="abc", title="Test", source_url=url)

        async def download(self, req: DownloadRequest, ctx: DownloadContext, progress: ProgressCallback) -> DownloadResult:
            return DownloadResult(file_path=tmp_path / "a.mp4", media_type="video", title="Test")

    reg = DownloaderRegistry()
    reg.register(MockYouTubeDownloader())
    matched = reg.match_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    assert matched is not None
    assert matched.platform_id == "youtube"

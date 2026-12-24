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
        "free_stock",
        "creative_assets",
        "social_video_extra",
        "open_archives",
        "design_cloud",
        "fonts_books",
        "fdroid",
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
        # Category 1: Free Stock
        ("https://www.pexels.com/photo/sunset-12345/", "free_stock"),
        ("https://unsplash.com/photos/mountain-abc123", "free_stock"),
        ("https://pixabay.com/videos/ocean-waves-9876/", "free_stock"),
        ("https://coverr.co/videos/city-lights", "free_stock"),
        ("https://mixkit.co/free-stock-video/rain-123/", "free_stock"),
        ("https://commons.wikimedia.org/wiki/File:Example.jpg", "free_stock"),
        ("https://images.nasa.gov/details/PIA12345", "free_stock"),
        # Category 2: Creative Assets
        ("https://freesound.org/people/user/sounds/123456/", "creative_assets"),
        ("https://www.jamendo.com/track/123456/song", "creative_assets"),
        ("https://icon-sets.iconify.design/lucide/home/", "creative_assets"),
        ("https://www.svgrepo.com/svg/500/star", "creative_assets"),
        ("https://lottiefiles.com/free-animation/loading-123", "creative_assets"),
        # Category 3: Extra Video & Social
        ("https://kick.com/streamer/clip/abc", "social_video_extra"),
        ("https://rumble.com/v12345-test.html", "social_video_extra"),
        ("https://odysee.com/@chan/vid", "social_video_extra"),
        ("https://www.bitchute.com/video/abc123/", "social_video_extra"),
        ("https://artist.bandcamp.com/track/sample", "social_video_extra"),
        ("https://www.mixcloud.com/dj/show/", "social_video_extra"),
        ("https://audiomack.com/artist/song/track", "social_video_extra"),
        ("https://vk.com/video-123_456", "social_video_extra"),
        ("https://rutube.ru/video/abc123/", "social_video_extra"),
        ("https://ok.ru/video/123456", "social_video_extra"),
        ("https://imgur.com/gallery/abc123", "social_video_extra"),
        ("https://giphy.com/gifs/funny-abc123", "social_video_extra"),
        ("https://tenor.com/view/hello-gif-123", "social_video_extra"),
        ("https://streamable.com/abc123", "social_video_extra"),
        ("https://bsky.app/profile/alice.bsky.social/post/3abc", "social_video_extra"),
        ("https://user.tumblr.com/post/123456/hi", "social_video_extra"),
        ("https://www.linkedin.com/posts/user_topic-123", "social_video_extra"),
        ("https://www.namasha.com/v/abc123", "social_video_extra"),
        ("https://www.tamasha.com/v/abc123", "social_video_extra"),
        # Category 4: Open Archives, Slides & RSS
        ("https://github.com/yt-dlp/yt-dlp/releases/tag/2025.01.15", "open_archives"),
        ("https://archive.org/details/sample_movie", "open_archives"),
        ("https://www.slideshare.net/user/deck", "open_archives"),
        ("https://speakerdeck.com/user/talk", "open_archives"),
        ("https://example.com/podcast/feed.rss", "open_archives"),
        # Category 5: Design, Cloud, Fonts, Books & Open Edu
        ("https://dribbble.com/shots/123456-dashboard", "design_cloud"),
        ("https://www.behance.net/gallery/123456/Brand-UI", "design_cloud"),
        ("https://www.artstation.com/artwork/abcXYZ", "design_cloud"),
        ("https://www.deviantart.com/artist/art/Cool-12345", "design_cloud"),
        ("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view", "design_cloud"),
        ("https://www.dropbox.com/s/abcdef123/file.zip?dl=0", "design_cloud"),
        ("https://gist.github.com/octocat/0123456789abcdef", "design_cloud"),
        ("https://pastebin.com/AbCd1234", "design_cloud"),
        ("https://fonts.google.com/specimen/Vazirmatn", "fonts_books"),
        ("https://www.gutenberg.org/ebooks/1342", "fonts_books"),
        ("https://ocw.mit.edu/courses/6-006/", "fonts_books"),
        ("https://framatube.org/w/abcdef123", "fonts_books"),
        ("https://f-droid.org/en/packages/org.videolan.vlc/", "fdroid"),
        ("https://github.com/org/repo/releases/download/v1.0/guide.pdf", "open_archives"),
        ("https://pastebin.com/raw/AbCd1234", "design_cloud"),
        ("https://app.lottiefiles.com/animation/12345", "creative_assets"),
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
        supported_patterns = (re.compile(r"(?:https?://)?(?:www\.)?youtube\.com/watch\?v=", re.I),)

        async def extract(self, url: str, ctx: DownloadContext) -> MediaMetadata:
            return MediaMetadata(platform="youtube", media_id="abc", title="Test", source_url=url)

        async def download(self, req: DownloadRequest, ctx: DownloadContext, progress: ProgressCallback) -> DownloadResult:
            return DownloadResult(file_path=tmp_path / "a.mp4", media_type="video", title="Test")

    reg = DownloaderRegistry()
    reg.register(MockYouTubeDownloader())
    matched = reg.match_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
    assert matched is not None
    assert matched.platform_id == "youtube"

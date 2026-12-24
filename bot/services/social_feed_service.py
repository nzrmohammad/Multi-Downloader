"""Social Profile (X/Twitter) & RSS/Atom Feed scraper + Ready-made Channel Bundles."""

from __future__ import annotations

import asyncio
import hashlib
import html
import http.cookiejar
import json
import re
from pathlib import Path
from typing import Any

import httpx

from bot.downloaders.providers.direct_file import _assert_safe_redirect_target, is_safe_public_url

_X_PROFILE_RE = re.compile(
    r"^(?:https?://)?(?:www\.|mobile\.)?(?:twitter\.com|x\.com)/([A-Za-z0-9_]{1,20})/?(?:\?.*)?$",
    re.IGNORECASE,
)
_IG_PROFILE_RE = re.compile(
    r"^(?:ig:@?([A-Za-z0-9._]{1,30})|(?:https?://)?(?:www\.)?instagram\.com/(?!p/|reel/|reels/|tv/|stories/|s/|explore/|accounts/|direct/|live/)([A-Za-z0-9._]{1,30})/?(?:\?.*)?)$",
    re.IGNORECASE,
)
_RSS_HINT_RE = re.compile(r"(?:hnrss\.org|\.(?:rss|xml|atom)|/(?:rss|feed|feeds|atom)(?:/|\?|$))", re.IGNORECASE)
_ARXIV_TOPIC_RE = re.compile(r"^arxiv:(?:topic:)?\s*(.+)$", re.IGNORECASE)

CHANNEL_BUNDLES: tuple[dict[str, Any], ...] = (
    {
        "id": "ai_news",
        "title_fa": "🤖 پکیج اخبار هوش مصنوعی (X + arXiv)",
        "title_en": "🤖 AI News Bundle (X + arXiv)",
        "desc_fa": "رصد خودکار OpenAI، Anthropic و مقالات تازه arXiv cs.AI",
        "feeds": [
            {"label": "OpenAI (X)", "url": "https://x.com/OpenAI", "interval_hours": 3},
            {"label": "Anthropic (X)", "url": "https://x.com/AnthropicAI", "interval_hours": 3},
            {"label": "arXiv AI RSS", "url": "https://export.arxiv.org/rss/cs.AI", "interval_hours": 6},
        ],
    },
    {
        "id": "tech_crypto",
        "title_fa": "⚡ پکیج فناوری و کریپتو",
        "title_en": "⚡ Tech & Crypto Pulse",
        "desc_fa": "رصد تازه‌ترین اخبار فناوری و وب3 در X و RSS",
        "feeds": [
            {"label": "VitalikButerin (X)", "url": "https://x.com/VitalikButerin", "interval_hours": 4},
            {"label": "HackerNews RSS", "url": "https://hnrss.org/frontpage", "interval_hours": 6},
        ],
    },
    {
        "id": "dev_sec",
        "title_fa": "🛡 پکیج برنامه‌نویسی و امنیت",
        "title_en": "🛡 Dev & Security Pack",
        "desc_fa": "رصد وبلاگ پایتون و خبرنامه امنیت سایبری",
        "feeds": [
            {"label": "Python Insider RSS", "url": "https://blog.python.org/feeds/posts/default?alt=rss", "interval_hours": 12},
            {"label": "GitHub Blog RSS", "url": "https://github.blog/feed/", "interval_hours": 12},
        ],
    },
)


def extract_ig_profile_username(url: str) -> str | None:
    m = _IG_PROFILE_RE.match((url or "").strip())
    if not m:
        return None
    return (m.group(1) or m.group(2) or "").strip().lstrip("@") or None


def is_social_feed_url(url: str) -> str | None:
    """Return 'twitter_profile', 'instagram_profile', 'arxiv_topic', or 'rss_feed' when URL matches."""
    clean = (url or "").strip()
    if _ARXIV_TOPIC_RE.match(clean):
        return "arxiv_topic"
    if _X_PROFILE_RE.match(clean):
        return "twitter_profile"
    if _IG_PROFILE_RE.match(clean):
        return "instagram_profile"
    if clean.startswith(("http://", "https://")) and _RSS_HINT_RE.search(clean):
        return "rss_feed"
    return None


def _parse_x_syndication_html(raw_html: str, handle: str, *, exclude_retweets: bool = True) -> list[dict[str, Any]]:
    """Parse Next.js __NEXT_DATA__ timeline JSON returned by syndication.twitter.com."""
    m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', raw_html, re.DOTALL)
    if not m:
        return []
    try:
        payload = json.loads(m.group(1))
    except Exception:
        return []

    entries = (((payload.get("props") or {}).get("pageProps") or {}).get("timeline") or {}).get("entries") or []
    items: list[dict[str, Any]] = []
    for entry in entries:
        tweet = ((entry.get("content") or {}).get("tweet")) or {}
        if not tweet:
            continue
        is_rt = bool(tweet.get("retweeted_status"))
        if exclude_retweets and is_rt:
            continue
        tid = str(tweet.get("id_str") or entry.get("entry_id") or "")
        text = html.unescape(str(tweet.get("full_text") or tweet.get("text") or "").strip())
        if not tid or not text:
            continue
        media_list = (tweet.get("extended_entities") or {}).get("media") or (tweet.get("entities") or {}).get("media") or []
        media_url = ""
        if media_list:
            first_m = media_list[0]
            variants = ((first_m.get("video_info") or {}).get("variants")) or []
            mp4s = [v for v in variants if v.get("content_type") == "video/mp4" and v.get("url")]
            if mp4s:
                mp4s.sort(key=lambda x: int(x.get("bitrate") or 0), reverse=True)
                media_url = str(mp4s[0]["url"])
            else:
                media_url = str(first_m.get("media_url_https") or "")
        items.append(
            {
                "id": tid,
                "title": text[:280],
                "text": text,
                "url": f"https://x.com/{handle}/status/{tid}",
                "media_url": media_url,
                "has_media": bool(media_url),
                "is_retweet": is_rt,
            }
        )
    return items


async def fetch_twitter_profile_posts(
    handle: str,
    *,
    exclude_retweets: bool = True,
    proxy_url: str | None = None,
) -> list[dict[str, Any]]:
    clean_handle = handle.strip().lstrip("@")
    if not clean_handle:
        return []
    url = f"https://syndication.twitter.com/srv/timeline-profile/screen-name/{clean_handle}"
    client_kwargs: dict[str, Any] = {"timeout": 20.0, "follow_redirects": True}
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    try:
        async with httpx.AsyncClient(**client_kwargs) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"})
            if resp.status_code >= 400:
                return []
            return _parse_x_syndication_html(resp.text, clean_handle, exclude_retweets=exclude_retweets)
    except Exception:
        return []


def _parse_rss_or_atom(xml_text: str) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    blocks = re.findall(r"<(?:item|entry)\b[^>]*>([\s\S]*?)</(?:item|entry)>", xml_text, re.IGNORECASE)
    for blk in blocks[:15]:
        t_m = re.search(r"<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?</title>", blk, re.IGNORECASE)
        l_m = re.search(r"<link[^>]*>(.*?)</link>", blk, re.IGNORECASE)
        if not l_m:
            l_m = re.search(r'<link[^>]+href=["\']([^"\']+)["\']', blk, re.IGNORECASE)
        g_m = re.search(r"<(?:guid|id)[^>]*>(.*?)</(?:guid|id)>", blk, re.IGNORECASE)
        title = re.sub(r"\s+", " ", html.unescape(t_m.group(1)).strip()) if t_m else "Feed Update"
        link = html.unescape(l_m.group(1).strip()) if l_m else ""
        gid = html.unescape(g_m.group(1).strip()) if g_m else (link or title[:64])
        items.append(
            {
                "id": gid[:120],
                "title": title[:280],
                "text": title,
                "url": link,
                "media_url": "",
                "has_media": False,
                "is_retweet": False,
            }
        )
    return items


async def fetch_rss_feed_items(feed_url: str, *, proxy_url: str | None = None) -> list[dict[str, Any]]:
    clean = feed_url.strip()
    if not clean or not await asyncio.to_thread(is_safe_public_url, clean):
        return []
    client_kwargs: dict[str, Any] = {
        "timeout": 20.0,
        "follow_redirects": True,
        "event_hooks": {"request": [_assert_safe_redirect_target]},
    }
    if proxy_url:
        client_kwargs["proxy"] = proxy_url
    try:
        async with httpx.AsyncClient(**client_kwargs) as client:
            resp = await client.get(clean, headers={"User-Agent": "Mozilla/5.0 MediaPulseBot"})
            if resp.status_code >= 400:
                return []
            return _parse_rss_or_atom(resp.text)
    except Exception:
        return []


async def fetch_social_feed_items(
    source_url: str,
    *,
    exclude_retweets: bool = True,
    proxy_url: str | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    clean = (source_url or "").strip()
    tm = _ARXIV_TOPIC_RE.match(clean)
    if tm:
        from urllib.parse import quote

        topic = tm.group(1).strip()[:120]
        api_url = (
            "https://export.arxiv.org/api/query"
            f"?search_query=all:{quote(topic)}&sortBy=submittedDate&sortOrder=descending&max_results=10"
        )
        return "arxiv_topic", await fetch_rss_feed_items(api_url, proxy_url=proxy_url)
    m = _X_PROFILE_RE.match(clean)
    if m:
        handle = m.group(1)
        return "twitter_profile", await fetch_twitter_profile_posts(
            handle,
            exclude_retweets=exclude_retweets,
            proxy_url=proxy_url,
        )
    return "rss_feed", await fetch_rss_feed_items(clean, proxy_url=proxy_url)


def _load_httpx_cookies(cookies_file: Path | None) -> httpx.Cookies | None:
    if cookies_file is None or not cookies_file.exists():
        return None
    jar = http.cookiejar.MozillaCookieJar()
    try:
        jar.load(str(cookies_file), ignore_discard=True, ignore_expires=True)
        out = httpx.Cookies()
        for c in jar:
            out.set(c.name, c.value, domain=c.domain, path=c.path)
        return out
    except Exception:
        return None


def parse_instagram_profile_payload(username: str, user_obj: dict[str, Any], reel_data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Normalize Instagram web_profile_info (+ optional reels_media story/live payload) into monitor snapshot."""
    if not user_obj:
        return {}
    bio = str(user_obj.get("biography") or "")
    full_name = str(user_obj.get("full_name") or username)
    user_id = str(user_obj.get("id") or "")
    bio_hash = hashlib.sha1(f"{full_name}|{bio}".encode(), usedforsecurity=False).hexdigest()[:12]

    # Live broadcast detection (available from profile or reels_media broadcast field)
    broadcast = user_obj.get("live_broadcast") or (reel_data or {}).get("broadcast") or {}
    live_id = str(
        user_obj.get("live_broadcast_id")
        or broadcast.get("id")
        or ""
    ).strip()
    is_live = bool(live_id or user_obj.get("is_live"))

    # Latest timeline post / reel
    edges = ((user_obj.get("edge_owner_to_timeline_media") or {}).get("edges")) or []
    latest_post: dict[str, Any] | None = None
    if edges:
        node = (edges[0] or {}).get("node") or {}
        shortcode = str(node.get("shortcode") or "")
        post_id = str(node.get("id") or shortcode)
        cap_edges = ((node.get("edge_media_to_caption") or {}).get("edges")) or []
        caption_txt = str(((cap_edges[0] or {}).get("node") or {}).get("text") or "") if cap_edges else ""
        if post_id and shortcode:
            latest_post = {
                "id": post_id,
                "url": f"https://www.instagram.com/p/{shortcode}/",
                "title": caption_txt[:220] or f"New Instagram post by @{username}",
                "media_url": str(node.get("video_url") or node.get("display_url") or ""),
                "is_video": bool(node.get("is_video")),
            }

    # Latest story item (requires authenticated IG session cookies)
    latest_story: dict[str, Any] | None = None
    story_items = (reel_data or {}).get("items") or []
    if story_items:
        st = story_items[-1] or {}
        st_id = str(st.get("pk") or st.get("id") or "")
        v_list = st.get("video_versions") or []
        i_list = ((st.get("image_versions2") or {}).get("candidates")) or []
        st_media = str((v_list[0].get("url") if v_list else (i_list[0].get("url") if i_list else "")) or "")
        if st_id:
            latest_story = {
                "id": st_id,
                "url": f"https://www.instagram.com/stories/{username}/{st_id.split('_')[0]}/",
                "title": f"استوری جدید @{username}",
                "media_url": st_media,
                "is_video": bool(v_list),
            }

    return {
        "username": username,
        "user_id": user_id,
        "full_name": full_name,
        "biography": bio,
        "bio_hash": bio_hash,
        "is_live": is_live,
        "live_id": live_id or (f"live_{username}" if is_live else ""),
        "live_url": f"https://www.instagram.com/{username}/live/",
        "latest_post": latest_post,
        "latest_story": latest_story,
    }


async def fetch_instagram_profile_snapshot(
    username: str,
    *,
    cookies_file: Path | None = None,
    proxy_url: str | None = None,
) -> dict[str, Any]:
    """Fetch Instagram profile, latest post, stories, and live stream status using IG Session/Proxy pool."""
    clean = username.strip().lstrip("@")
    if not clean:
        return {}
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "x-ig-app-id": "936619743392459",
        "Referer": f"https://www.instagram.com/{clean}/",
    }
    client_kwargs: dict[str, Any] = {"timeout": 20.0, "follow_redirects": True}
    cookies = _load_httpx_cookies(cookies_file)
    if cookies is not None:
        client_kwargs["cookies"] = cookies
    if proxy_url:
        client_kwargs["proxy"] = proxy_url

    try:
        async with httpx.AsyncClient(**client_kwargs) as client:
            resp = await client.get(
                f"https://www.instagram.com/api/v1/users/web_profile_info/?username={clean}",
                headers=headers,
            )
            if resp.status_code >= 400:
                return {}
            user_obj = ((resp.json().get("data") or {}).get("user")) or {}
            if not user_obj:
                return {}
            reel_data: dict[str, Any] | None = None
            uid = str(user_obj.get("id") or "")
            if cookies is not None and uid:
                try:
                    st_resp = await client.get(
                        f"https://www.instagram.com/api/v1/feed/reels_media/?reel_ids={uid}",
                        headers=headers,
                    )
                    if st_resp.status_code < 400:
                        reels_map = st_resp.json().get("reels") or {}
                        reel_data = reels_map.get(uid) or {}
                except Exception:
                    pass
            return parse_instagram_profile_payload(clean, user_obj, reel_data)
    except Exception:
        return {}

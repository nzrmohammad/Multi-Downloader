"""Gamified achievement badges and shareable Wrapped-style PNG profile card generator."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from bot.common.formatting import fmt_bytes
from bot.services.creative_studio import _resolve_font


def compute_user_badges(stats: dict[str, Any]) -> list[dict[str, Any]]:
    """Evaluate user progress across gamified achievement milestones."""
    audio_cnt = int(stats.get("audio_downloads") or 0)
    video_cnt = int(stats.get("video_downloads") or 0)
    podcast_cnt = int(stats.get("podcast_downloads") or 0)
    best_streak = int(stats.get("streak_best") or 0)
    invites = int(stats.get("invited_count") or 0)
    total_done = int(stats.get("completed_downloads") or 0)

    specs = [
        ("music_hunter", "شکارچی موزیک", "Music Hunter", "🎧", audio_cnt, 10),
        ("video_master", "استاد ویدیو", "Video Master", "🎬", video_cnt, 20),
        ("podcast_lover", "همراه پادکست", "Podcast Lover", "🎙", podcast_cnt, 5),
        ("streak_keeper", "وفادار 7 روزه", "7-Day Streaker", "🔥", best_streak, 7),
        ("ambassador", "سفیر دعوت", "Top Ambassador", "🤝", invites, 3),
        ("power_downloader", "غول دانلود (50+)", "Power Downloader", "⚡", total_done, 50),
    ]
    return [
        {
            "id": bid,
            "title_fa": t_fa,
            "title_en": t_en,
            "icon": icon,
            "progress": min(val, target),
            "target": target,
            "earned": val >= target,
        }
        for bid, t_fa, t_en, icon, val, target in specs
    ]


def render_wrapped_stats_card(
    user_name: str,
    app_name: str,
    stats: dict[str, Any],
    out_path: Path,
) -> Path:
    """Render a 1080x1080 dark gradient Wrapped-style summary PNG card."""
    w, h = 1080, 1080
    img = Image.new("RGB", (w, h), (11, 14, 24))
    draw = ImageDraw.Draw(img)

    # Diagonal indigo-cyan ambient gradient
    for y in range(h):
        r = int(11 + (y / h) * 26)
        g = int(14 + (y / h) * 18)
        b = int(28 + (y / h) * 44)
        draw.line([(0, y), (w, y)], fill=(r, g, b))

    # Card frame
    draw.rounded_rectangle([(60, 60), (1020, 1020)], radius=48, outline=(99, 102, 241), width=4)

    f_title = _resolve_font(56)
    f_sub = _resolve_font(30)
    f_stat = _resolve_font(64)
    f_label = _resolve_font(26)

    draw.text((110, 115), f"{app_name} Wrapped", font=f_title, fill=(248, 250, 252))
    draw.text((110, 190), f"@{user_name[:32]}", font=f_sub, fill=(129, 140, 248))

    total_dl = int(stats.get("completed_downloads") or 0)
    total_bytes = int(stats.get("total_bytes") or 0)
    best_streak = int(stats.get("streak_best") or 0)
    top_plat = (stats.get("top_platforms") or [{}])[0].get("platform", "—")

    tiles = [
        (110, 290, str(total_dl), "Completed Downloads"),
        (560, 290, fmt_bytes(total_bytes), "Total Traffic"),
        (110, 540, f"{best_streak} Days", "Best Daily Streak"),
        (560, 540, str(top_plat).upper(), "Top Platform"),
    ]
    for x, y, val, lbl in tiles:
        draw.rounded_rectangle([(x, y), (x + 410, y + 200)], radius=28, fill=(24, 30, 48), outline=(55, 65, 95), width=2)
        draw.text((x + 32, y + 36), val[:16], font=f_stat, fill=(52, 211, 153))
        draw.text((x + 32, y + 130), lbl, font=f_label, fill=(148, 163, 184))

    earned_count = sum(1 for b in (stats.get("badges") or []) if b.get("earned"))
    draw.text((110, 820), f"Unlocked Badges: {earned_count} / {len(stats.get('badges') or [])}", font=f_sub, fill=(251, 191, 36))
    draw.text((110, 910), f"Generated automatically by {app_name or 'MediaPulse'}", font=f_label, fill=(100, 116, 139))

    img.save(str(out_path), format="PNG")
    return out_path

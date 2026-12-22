"""Automated architecture guards for Design Tokens SSOT, DRY, and workspace rules."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FRONTEND_SRC = ROOT / "frontend" / "src"
TOKENS_CSS = FRONTEND_SRC / "styles" / "tokens.css"
PROVIDERS_DIR = ROOT / "bot" / "downloaders" / "providers"

_BANNED_PALETTE_RE = re.compile(
    r"\b(?:bg|text|border)-(?:emerald|rose|amber|pink|sky|cyan|indigo|violet|purple|slate|gray|zinc|red|green|blue)-\d{2,3}\b"
)
_DYNAMIC_TW_RE = re.compile(r"\b(?:bg|text|border)-\$\{")


def test_tokens_css_defines_all_semantic_variables_without_important():
    css = TOKENS_CSS.read_text(encoding="utf-8")
    required_vars = (
        "--bg-surface",
        "--bg-card",
        "--bg-elevated",
        "--bg-inset",
        "--border-subtle",
        "--text-primary",
        "--text-secondary",
        "--accent",
        "--accent-soft",
        "--status-success",
        "--status-warning",
        "--status-danger",
        "--status-info",
        "--brand-ig",
        "--brand-tg",
        "--brand-music",
    )
    for var in required_vars:
        assert var in css, f"Missing CSS variable {var} in tokens.css"
    assert "!important" not in css, "Do not use !important in tokens.css"


def test_tsx_files_forbid_hardcoded_palette_classes_and_raw_fetch():
    tsx_files = list(FRONTEND_SRC.rglob("*.tsx"))
    assert tsx_files, "Expected .tsx files in frontend/src"
    for path in tsx_files:
        text = path.read_text(encoding="utf-8")
        palette_hits = _BANNED_PALETTE_RE.findall(text)
        assert not palette_hits, f"Hardcoded Tailwind colors in {path.name}: {palette_hits}"
        dyn_hits = _DYNAMIC_TW_RE.findall(text)
        assert not dyn_hits, f"Dynamic Tailwind interpolation in {path.name}: {dyn_hits}"
        assert "fetch(" not in text, f"Use centralized api client instead of raw fetch() in {path.name}"


def test_ytdlp_providers_use_shared_dry_pipeline():
    for name in (
        "youtube.py",
        "tiktok.py",
        "twitter.py",
        "soundcloud.py",
        "instagram.py",
        "spotify.py",
        "apple_music.py",
        "aparat.py",
        "radiojavan.py",
        "threads.py",
        "reddit.py",
        "facebook.py",
        "twitch.py",
        "ytmusic.py",
        "podcasts.py",
        "adult.py",
    ):
        src = (PROVIDERS_DIR / name).read_text(encoding="utf-8")
        assert "run_ytdlp_pipeline(" in src, f"{name} must delegate to run_ytdlp_pipeline for DRY"


def test_workspace_rules_gitignore_and_skills_present():
    assert (ROOT / ".gitignore").is_file()
    # AGENTS.md and .agents/ are intentionally untracked via .gitignore; verify them when present locally.
    if not ((ROOT / "AGENTS.md").is_file() or (ROOT / ".agents").is_dir()):
        return
    assert (ROOT / "AGENTS.md").is_file()
    skills_dir = ROOT / ".agents" / "skills"
    expected_skills = {
        "aiogram-framework",
        "telegram-mini-app",
        "ui-taste",
        "frontend-design",
        "gemini-frontend-design",
        "icon-system",
        "better-icons",
        "add-downloader-plugin",
        "python-clean-code-dry",
        "arq-ffmpeg-pipeline",
    }
    present = {d.name for d in skills_dir.iterdir() if d.is_dir()}
    assert expected_skills.issubset(present)
    for s in expected_skills:
        assert (skills_dir / s / "SKILL.md").is_file(), f"Missing SKILL.md for {s}"


def test_frontend_bank_bins_match_backend_ssot():
    from bot.services.bank_bins import SHETAB_BINS

    ts_src = (FRONTEND_SRC / "lib" / "bankBins.ts").read_text(encoding="utf-8")
    ts_bins = dict(re.findall(r'"(\d{6,7})":\s*"([^"]+)"', ts_src))
    backend_fa = {k: fa for k, (fa, _en) in SHETAB_BINS.items()}
    assert ts_bins == backend_fa, "frontend/src/lib/bankBins.ts must mirror bot/services/bank_bins.py"

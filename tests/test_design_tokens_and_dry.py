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
        "--brand-music",
        "--overlay-scrim",
        "--overlay-scrim-strong",
        "--overlay-chip",
        "--accent-scrim",
        "--text-hero",
        "--text-kpi",
    )
    for var in required_vars:
        assert var in css, f"Missing CSS variable {var} in tokens.css"
    for selector in (
        ".btn-accent",
        ".btn-danger",
        ".bidi-plain",
        ".input-shell-field",
        ".pill-meta",
        ".btn-icon",
        ".btn-icon-xs",
        ".nav-grid-3",
        ".nav-grid-4",
        ".chart-tooltip",
        ".text-hero",
        ".text-kpi",
        ".text-display",
        ".text-title",
        ".text-body",
        ".text-meta",
        ".text-badge",
        ".btn-sm",
        ".btn-md",
        ".btn-lg",
        ".badge-pill",
        ".badge-pill-md",
        ".badge-tag",
    ):
        assert selector in css, f"Missing CSS utility {selector} in tokens.css"
    assert "html.reduce-motion .eq-bar" in css, "html.reduce-motion must disable .eq-bar animation"
    assert not (ROOT / "frontend" / "public" / "fonts" / "Dastkhat-Variable.woff2").exists(), (
        "Remove duplicate font frontend/public/fonts/Dastkhat-Variable.woff2"
    )
    tw_cfg = (ROOT / "frontend" / "tailwind.config.ts").read_text(encoding="utf-8")
    assert "--brand-tg" not in tw_cfg, "Remove dead --brand-tg reference from tailwind.config.ts"
    assert "!important" not in css, "Do not use !important in tokens.css"
    assert ".btn-primary" not in css, "Remove dead .btn-primary selector from tokens.css"
    assert ".ios-segment-grid-2" not in css, "Use .ios-segment-track via <SegmentedBar /> instead of .ios-segment-grid-2"
    assert css.index(".btn-pill {") > css.index(".btn-emerald-instant {"), (
        ".btn-pill must follow .btn-* variants in tokens.css so cascade override works"
    )
    for var in ("--brand-tg", "--brand-tg-soft"):
        assert var not in css, f"Remove dead CSS variable {var} from tokens.css"
    features_css = (FRONTEND_SRC / "styles" / "features.css").read_text(encoding="utf-8")
    assert ".skin-swatch-" not in features_css, "Remove unused .skin-swatch-* classes from features.css"
    keyframes = re.findall(r"@keyframes\s+([\w-]+)", css)
    duplicates = {k for k in keyframes if keyframes.count(k) > 1}
    assert not duplicates, f"Duplicate @keyframes in tokens.css: {sorted(duplicates)}"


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
        assert "navigator.clipboard.writeText(" not in text, (
            f"Use copyToClipboard() helper instead of raw clipboard API in {path.name}"
        )
        assert "localStorage." not in text, (
            f"Use lib/storage helpers instead of raw localStorage in {path.name}"
        )
        assert "function buildSmoothPath(" not in text, (
            f"Use buildSmoothPath() from lib/charts.ts in {path.name}"
        )
        style_rgba = re.findall(r"style=\{\{[^}]*rgba\(", text)
        assert not style_rgba, f"Use CSS scrim/status tokens instead of raw rgba() in style prop in {path.name}"
        raw_px_text = re.findall(r"text-\[\d+(?:\.\d+)?px\]", text)
        assert not raw_px_text, f"Use semantic text-badge/text-meta/text-xs/text-title tokens instead of {raw_px_text} in {path.name}"
        assert not re.search(r"\btext-(?:2xl|3xl)\b", text), (
            f"Use semantic text-kpi/text-hero tokens instead of text-2xl/text-3xl in {path.name}"
        )
        assert 'unicodeBidi: "plaintext"' not in text, (
            f"Use .bidi-plain utility instead of inline unicodeBidi in {path.name}"
        )
        assert "active:scale-[0.95]" not in text, (
            f"Use active:scale-95 instead of active:scale-[0.95] in {path.name}"
        )
        assert not re.search(r'rounded-\[(?:\d+px|2rem)\]', text), (
            f"Use standard Tailwind/token radius instead of arbitrary rounded-[...] in {path.name}"
        )
        assert not re.search(r'class="[^"]*\s-1\s[^"]*"', text), (
            f"Possible flex-1 typo ('-1') in class attribute in {path.name}"
        )
        if path.name != "FieldLabel.tsx":
            assert "form-label" not in text, f"Use <FieldLabel /> instead of raw form-label in {path.name}"
        if path.name != "SettingControls.tsx":
            assert "ios-segment-track" not in text, (
                f"Use <SegmentedBar /> instead of raw ios-segment-track in {path.name}"
            )
        if path.name != "ModalPortal.tsx":
            assert "createPortal(" not in text, (
                f"Use <ModalPortal /> instead of raw createPortal() in {path.name}"
            )
        if path.name != "EmptyState.tsx":
            assert "empty-state-dashed" not in text, (
                f"Use <EmptyState /> instead of raw empty-state-dashed in {path.name}"
            )
        if path.name != "ErrorDetailBox.tsx":
            assert "<details class=\"inset-box p-2 text-meta\">" not in text, (
                f"Use <ErrorDetailBox /> instead of duplicated admin error details markup in {path.name}"
            )
        assert "btn-accent w-auto" not in text, (
            f"Do not override btn-accent with w-auto in {path.name}"
        )
        assert "btn-accent w-full" not in text, (
            f"Remove redundant w-full from btn-accent in {path.name}"
        )
        assert not re.search(r'\bglass-card[^"]*\brounded-(?:xl|2xl|3xl)\b', text), (
            f"Use rounded-card/rounded-control instead of rounded-xl/2xl/3xl on glass-card in {path.name}"
        )
        assert not re.search(r'\bnotice-(?:success|warning|danger)-box[^"]*\brounded-2xl\b', text), (
            f"Do not override notice-*-box radius with rounded-2xl in {path.name}"
        )
        assert "active:scale-[0.98]" not in text, (
            f"Use active:scale-95 instead of active:scale-[0.98] in {path.name}"
        )
        assert "scale-[1.03]" not in text, (
            f"Use scale-105 instead of scale-[1.03] in {path.name}"
        )
        assert not re.search(r"\bfont-medium\b", text), (
            f"Use font-semibold/font-bold instead of font-medium in {path.name}"
        )
        assert not re.search(r"\bbtn-icon(?:-\w+)?\s+inset-box\b", text), (
            f"Use badge-muted surface for btn-icon* buttons in {path.name}"
        )
        assert not re.search(
            r'\binset-box[^"]*\brounded-(?:xl|2xl|3xl|lg|md)\b|\brounded-(?:xl|2xl|3xl|lg|md)\b[^"]*\binset-box\b',
            text,
        ), f"Do not override inset-box radius with raw rounded-* in {path.name}"
        assert not re.search(r"\btext-white\b", text), (
            f"Use text-on-accent instead of hardcoded text-white in {path.name}"
        )
        assert 'background: "var(--bg-modal)"' not in text, (
            f"Use .chart-tooltip class instead of inline --bg-modal background in {path.name}"
        )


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

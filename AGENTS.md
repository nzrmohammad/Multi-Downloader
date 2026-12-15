# MediaPulse (Multi_Downloader) — Agent Operating System

## 1. Supreme Directive: Clean Code, DRY & Design Tokens SSOT

> **SUPREME LAW: CLEAN CODE, DRY & TOKENIZED DESIGN SYSTEM**
> Every line of code written or modified across the Telegram Bot, ARQ Workers, and Preact Mini App MUST strictly adhere to Clean Code (small, single-purpose functions, zero dead code), absolute DRY (Single Source of Truth, zero duplicated logic or markup), and strict Design Token usage (`tokens.css` as the single source of truth for all colors, surfaces, status palettes, and reusable UI primitives).

Priority: `Clean Code & DRY -> Correctness & Security -> Design Token SSOT -> Performance -> UX`

---

## 2. Backend Engineering Rules (Python 3.12+ / aiogram 3 / SQLAlchemy / ARQ)

* **Plugin-First Downloader Extensibility**:
  * All platforms inherit from `BaseDownloader` inside `bot/downloaders/providers/` and auto-register via `DownloaderRegistry`.
  * `yt-dlp` providers MUST use `run_ytdlp_pipeline(...)` in `bot/downloaders/ytdlp_helper.py` instead of duplicating download/thumbnail/FFmpeg/result boilerplate.
* **Layer Separation**:
  * `bot/db/repositories/` owns all database queries.
  * `bot/services/` owns business logic (quotas, billing, crypto watcher, AI tools, backup, orchestrator).
  * `bot/handlers/` and `bot/web/` only parse requests, invoke services, and render responses.
* **Async & Worker Safety**:
  * Never block the asyncio event loop (`time.sleep`, blocking `yt_dlp` or `alembic` calls must use `asyncio.to_thread`).
  * Isolate temp files and decrypted cookies in per-job `work_dir` and always clean up in `finally:`.
* **Security & Financial Integrity**:
  * Validate Telegram Mini App `initData` via HMAC-SHA256 (`bot/web/auth.py`). Never trust client-supplied user IDs.
  * Encrypt IG cookies & MTProto userbot sessions at rest via `encrypt_secret` / `decrypt_secret`.
  * Enforce phone contact ownership (`contact.user_id == from_user.id`) and unique DB constraints for Card-to-Card verification.
  * All wallet mutations must go through `WalletRepository.adjust_balance` with `WalletLedger` audit rows.

---

## 3. Frontend & Design System Rules (Preact + TypeScript + Vite + Tailwind)

* **Single Source of Truth (`frontend/src/styles/tokens.css`)**:
  * ALL theme surfaces (`--bg-surface`, `--bg-card`, `--bg-elevated`), text colors (`--text-primary`, `--text-secondary`), brand accents (`--accent`, `--accent-soft`), and semantic status colors (`--status-success`, `--status-warning`, `--status-danger`, `--status-info` + `*-soft` variants) MUST be defined in `tokens.css` for both `:root` (dark) and `html.light`.
  * **ZERO Hardcoded Tailwind Palette Colors in Components**: Never write raw color utilities like `bg-emerald-500/20`, `text-rose-400`, `bg-amber-500`, `bg-pink-600`, `text-cyan-400`, or `slate-950` inside `.tsx` files. Always use semantic classes/tokens (`badge-success`, `badge-danger`, `badge-warning`, `badge-info`, `text-status-danger`, `btn-accent`, `input-base`, `glass-card`, `inset-box`).
  * **ZERO Dynamic Tailwind Class Interpolation**: Never write `text-${color}-400` or `bg-${name}-500`. Use CSS variables (`style={{ backgroundColor: ... }}`) or static lookup maps.
  * **ZERO `!important` Abuse**: Keep `!important` count at `0` in `tokens.css`.
* **Centralized API Client**:
  * All HTTP requests must go through `api.get` / `api.post` / `api.del` in `frontend/src/lib/api.ts` (never raw `fetch` inside pages).
* **Automated Guard Enforcement**:
  * `tests/test_design_tokens_and_dry.py` verifies `tokens.css` completeness and fails CI if any `.tsx`/`.ts` file introduces hardcoded palette colors or dynamic Tailwind interpolations.

---

## 4. Verification Workflow

Before completing any change, run and verify:
1. `cd frontend && npm run build` (`tsc --noEmit && vite build`)
2. `ruff check bot/ alembic/ tests/ scripts/`
3. `bandit -r bot/ scripts/ -ll -q -x bot/web/dist`
4. `pytest -v`

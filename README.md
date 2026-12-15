<p align="center">
  <img src="docs/assets/banner.png" alt="MediaPulse — Modular Subscription Multi-Downloader Bot & Mini App" width="100%">
</p>

# 🚀 MediaPulse — Modular Subscription Multi-Downloader Bot & Mini App

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12%2B-blue.svg?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/Framework-aiogram%203.34%2B-2C8EBB.svg?style=for-the-badge&logo=telegram" alt="aiogram 3.34+" />
  <img src="https://img.shields.io/badge/Frontend-Preact%20%2B%20Vite%20%2B%20Tailwind-6366F1.svg?style=for-the-badge&logo=preact&logoColor=white" alt="Preact + Vite" />
  <img src="https://img.shields.io/badge/Database-PostgreSQL%2016%20%7C%20Redis%207-blueviolet.svg?style=for-the-badge&logo=postgresql" alt="PostgreSQL & Redis" />
  <img src="https://img.shields.io/badge/Queue-ARQ%20%2B%20FFmpeg%20Async-success.svg?style=for-the-badge" alt="ARQ & FFmpeg" />
  <img src="https://img.shields.io/badge/Plugins-22%20Built--In%20Providers-E1306C.svg?style=for-the-badge" alt="22 Built-In Providers" />
</p>

<p align="center">
  <b>Production-Grade, Plugin-First Subscription Multi-Downloader Telegram Bot, Distributed ARQ Media Worker Pool, Social-to-Channel Auto-Publisher, Access Governance, and iOS Liquid Glass Telegram Mini App.</b>
</p>

---

## 📖 Table of Contents
- [⚡ Key Highlights](#-key-highlights)
- [🌐 Supported Platforms (22 Built-In Plugins)](#-supported-platforms-22-built-in-plugins)
- [✨ Core Capabilities](#-core-capabilities)
- [🏛 System Architecture](#-system-architecture)
- [🔌 Adding a New Downloader Plugin (DRY)](#-adding-a-new-downloader-plugin-dry)
- [🚀 Production Deployment & Multi-Docker Guide](#-production-deployment--multi-docker-guide)
- [🛡 Anti-Ban, WARP & Server IP Protection Guide](#-anti-ban-warp--server-ip-protection-guide)
- [⏰ Background Schedulers](#-background-schedulers)
- [🧪 Testing, Design Token Guards & Quality Assurance](#-testing-design-token-guards--quality-assurance)

---

## ⚡ Key Highlights

- **🔌 Plugin-First Auto-Discovery Registry**: Every downloader inherits from `BaseDownloader` inside `bot/downloaders/providers/` and shares unified pipelines (`run_ytdlp_pipeline` & SSRF-safe HTTP validation). Dropping in a new provider automatically exposes it in Telegram routing, the Mini App, and Admin plugin controls.
- **📱 iOS Liquid Glass Mini App (`Preact + TypeScript + Vite + Tailwind`)**:
  - Strict `tokens.css` Single Source of Truth (Dark/Light themes, 5 accent color swatches, bilingual FA/EN UI with Vazirmatn typography, Jalali/Gregorian dates, and route-level lazy loading).
  - Real-time Server-Sent Events (`SSE`) progress streaming, **Creative Studio**, **Music / Podcast / Academic Paper Search**, **Library & Community Mixes**, and an **Admin Command Center**.
- **📡 Social-to-Channel Auto-Publisher & Monitoring**:
  - Monitor **Instagram Profiles** (`instagram.com/username/` or `ig:@username`), **X/Twitter Profiles**, **RSS/Atom Feeds**, and video channels with **per-username customization** (Posts/Reels, Stories, Live broadcast alerts, Bio changes, Notify-Only vs Auto-Download, and custom alert headers).
  - Built-in **Admin Moderation Queue** (`✅ Approve` / `❌ Reject`), **AI Auto-Translation**, **Scheduled Daily Digests**, **1-Click Channel Bundles**, and **n8n/Zapier Webhooks**.
- **🔐 Access Governance & Crisis Controls**:
  - **Maintenance Mode + Notify-Me** (custom message, ETA, and automatic resume notifications when lifted), **Graceful Drain Mode**, **Invite-Only + Waitlist** (`INV-XXXXXX` codes & user invite quotas), **Emergency VIP-Only Gate**, and **Per-User Anti-Spam Cooldown**.
- **🛡 Anti-Ban, Deduplication & Operational Resilience**:
  - **Multi-Engine Fallback + Weighted Proxy Pool** with live speedtests, latency timeline charts, Canary health checks, **2-Level Cache & SHA-256 Deduplication**, and encrypted full-DB JSON/ZIP backups.

---

## 🌐 Supported Platforms (22 Built-In Plugins)

| Category | Platforms | Capabilities |
| :--- | :--- | :--- |
| **Social & Short Video** | **Instagram** (Posts, Reels, Stories, Profiles & Live), **TikTok**, **Threads**, **Twitter / X**, **Facebook**, **Pinterest**, **Reddit** | Multi-slide Carousels, GIFs, PDF export, Encrypted IG Session Pool, Profile/Live Watcher |
| **Video Streaming** | **YouTube**, **Aparat**, **Twitch** | Up to 4K, Shorts, Live VODs, Audio extract, Trimming, Smart Compression |
| **Music & Podcasts** | **Spotify**, **Apple Music**, **SoundCloud**, **YouTube Music**, **RadioJavan**, **Podcasts (RSS / Apple)** | Tracklist selection, Cover & ID3 tags, FLAC/MP3 320k/M4A, Global Search |
| **Academy & Documents** | **Academy/Edu** (`Vimeo`, `TED`, `Coursera`, `Udemy`, `KhanAcademy`, `Dailymotion`, `Bilibili`), **Documents** (`arXiv`, `PDF`, `EPUB`, `DOCX`, `PPTX`, `XLSX`) | Educational video streams, direct arXiv PDFs, SSRF-safe document fetching, arXiv paper search |
| **Telegram & Direct / P2P** | **Telegram** (Public & Restricted), **Direct File** (HTTP/HTTPS), **Torrent / Magnet**, **18+ Gate (`adult_18`)** | MTProto Userbot Pool, Local Bot API up to 2 GB, scheduled auto-delete privacy timer (`adult_18`) |

---

## ✨ Core Capabilities

- **🎬 Async FFmpeg Media Toolbox & Creative Studio**:
  - Quality selection (`360p`–`4K`, `Best Audio`, `FLAC`) and bidirectional conversion (`MP4`, `MP3 320k`, `M4A`, `FLAC`, Telegram `.ogg` Voice Note, `1:1` Video Note, VP9 `.webm` Video Sticker, animated GIF, Thumbnail, Carousel-to-PDF).
  - Time-range **Trimming**, target-MB **Smart Compression**, Creator Watermarking (`/watermark`), **Voice/Audio FX**, **Karaoke Vocal Removal**, **Video-to-GIF**, **Auto Telegram Sticker Pack Creator**, and **Image Tools**.
- **🧠 Pro AI Suite**:
  - **`/shazam`**: Recognize tracks from voice notes, audio, or clips with 1-tap search/download.
  - **`/transcript` & `/summary`**: Speech-to-text, `.srt` subtitle export, and AI summaries + post translation via Whisper/LLM-compatible APIs.
- **🤖 Channel Bridge & Managed Group Rules**:
  - **Channel Auto-Forward & Re-Brand Bridge**: Mirror posts between channels with optional delay, link stripping, and custom captions.
  - **Per-Group Policies (`/group_config`)**: Enforce allowed platforms, max file MB, VIP-only gate, and admin tags per group.
- **💳 Monetization, Verification & Growth**:
  - **Phone Verification Gate**, **Card-to-Card + Bank SMS Auto-Approval**, **Telegram Stars (`XTR`)**, and **On-Chain Crypto (`TON` / `TRX`)**.
  - **Add-on Packs**, **Team/Family Seats**, **Lucky Wheel**, **Daily Streaks**, **Loyalty XP & Achievements**, **Gift Drops**, **Pay-for-Me Links**, **Sponsor Channels**, **Community Mixes**, and **Reseller API** (`/api/v1/reseller/*`).
- **📊 Dual-Sided Analytics & Queue Operations**:
  - **User Reports**: Personal 30-day sparkline, Wrapped card PNG, CSV history export, and Watchers.
  - **Admin Ops**: **ARQ Queue Inspector** (live active/failed jobs with Retry/Cancel), **Proxy & Server Speedtest Chart**, **Canary Health**, Detailed CSV/Nightly Telemetry Reports, and Audit Logs.

---

## 🏛 System Architecture

```text
Multi_Downloader/
├── alembic/                      # Async PostgreSQL/SQLite migrations (0001..0012)
├── bot/
│   ├── main.py                   # aiogram Bot + aiohttp Mini App + Background Schedulers
│   ├── worker.py                 # ARQ Media Worker Pool + Stale temp cleanup cron
│   ├── config.py                 # Pydantic v2 settings (.env)
│   ├── db/
│   │   ├── models.py             # SQLAlchemy 2.x ORM models
│   │   └── repositories/         # Isolated DB access layer
│   ├── middlewares/              # Update-unwrapping RateLimit, BanCheck & AccessGate (Maintenance/Invite-Only)
│   ├── downloaders/
│   │   ├── base.py               # BaseDownloader ABC + ProviderCapabilities
│   │   ├── registry.py           # Auto-discovery plugin registry
│   │   ├── ytdlp_helper.py       # Unified DRY run_ytdlp_pipeline()
│   │   ├── media_pipeline.py     # Async FFmpeg media & PDF pipeline
│   │   ├── session_pool.py       # Encrypted IG Session & Proxy Pool
│   │   ├── userbot_pool.py       # Encrypted MTProto Userbot Pool
│   │   └── providers/            # 22 modular platform plugins
│   ├── handlers/                 # Bot routers (start, downloader, wallet, plans, ai_tools, payment_stars, referral, channel_bridge, admin)
│   ├── services/                 # Quotas, billing, crypto, Shazam, Whisper, Creative Studio, Social/IG Monitor, Access Policy, Bridge, Groups, Backups, Reports
│   └── web/                      # aiohttp API (User, Admin, Public Mix, Reseller X-API-Key, SSE, Bank SMS, JSON error middleware)
├── deploy/nginx.conf             # Production Nginx SSL + Webhook + SSE config
├── docs/assets/banner.png        # Project hero banner
├── frontend/                     # Preact + TypeScript + Vite + Tailwind Mini App
│   └── src/styles/tokens.css     # Single Source of Truth for Dark/Light iOS Liquid Glass tokens
├── scripts/                      # Interactive Userbot session generator & CLI helpers
└── tests/                        # Automated pytest suite + Design Token, DRY & Alembic guards
```

---

## 🔌 Adding a New Downloader Plugin (DRY)

1. Create `bot/downloaders/providers/myservice.py` subclassing `BaseDownloader`.
2. Define `platform_id`, `display_name`, `accent_color`, `supported_patterns`, and `capabilities`.
3. Implement `extract(...)` and delegate `download(...)` to `run_ytdlp_pipeline(...)` in `bot/downloaders/ytdlp_helper.py` (or SSRF-checked streaming for direct documents).
4. Add URL matching & behavior tests in `tests/`.

---

## 🚀 Production Deployment & Multi-Docker Guide

### Hardware Requirements
| Tier | CPU | RAM | Disk | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Minimum / Staging** | 2 vCPU | 2–4 GB | 25–30 GB SSD | Light traffic, without heavy concurrent 2 GB Local Bot API transcodes |
| **Recommended Production** | 4 vCPU | 4–8 GB | 50–80 GB NVMe | Full Docker stack (`postgres`, `redis`, `bot`, `worker`, `telegram-bot-api` up to 2 GB) |

### Step 1: Telegram BotFather & Supergroup Forum Topics
1. Create a bot via `@BotFather` (`BOT_TOKEN`) and enable Inline Mode (`/setinline`).
2. Obtain `TG_API_ID` and `TG_API_HASH` from [my.telegram.org](https://my.telegram.org) for **Local Bot API** and **MTProto Userbots**.
3. Create an Admin Supergroup with **Topics** enabled, promote the bot to admin, and record topic IDs (`ADMIN_TOPIC_TOPUPS`, `ADMIN_TOPIC_ORDERS`, `ADMIN_TOPIC_SUPPORT`, `ADMIN_TOPIC_ALERTS`, `ADMIN_TOPIC_REPORTS`, `ADMIN_TOPIC_CRYPTO`, `ADMIN_TOPIC_BACKUPS`, `ADMIN_TOPIC_SMS_LOGS`).

### Step 2: Environment Configuration (`.env`)
```bash
cp .env.example .env
```
Configure `BOT_TOKEN`, `ADMIN_IDS`, `ADMIN_CHAT_ID`, `POSTGRES_PASSWORD` (strong DB secret used by [`docker-compose.yml`](docker-compose.yml)), `WEB_APP_URL`, `SESSION_ENCRYPTION_KEY`, `TG_API_ID`, `TG_API_HASH`, `CARD_NUMBER`, `STARS_ENABLED`, `CRYPTO_ENABLED`, and optional AI keys (`AUDD_API_TOKEN`, `WHISPER_API_KEY`, `LLM_API_KEY`).

> **Multi-Docker Co-Tenancy:** [`docker-compose.yml`](docker-compose.yml) sets `name: mediapulse` for isolated networks/volumes and keeps `telegram-bot-api` internal (`http://telegram-bot-api:8081`) with zero host port conflict on `8081`. If another stack already uses port `8080`, set `WEB_PORT=8095` (or any free port) in `.env` and match `proxy_pass` inside [`deploy/nginx.conf`](deploy/nginx.conf).

### Step 3: Nginx Reverse Proxy & SSL (SSE-Ready)
```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/mediapulse.conf
# Replace tma.yourdomain.com (and port if WEB_PORT != 8080)
sudo ln -s /etc/nginx/sites-available/mediapulse.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d tma.yourdomain.com
sudo nginx -t && sudo systemctl reload nginx
```
> [`deploy/nginx.conf`](deploy/nginx.conf) disables proxy buffering on `/api/user/progress` so real-time SSE download progress streams cleanly.

### Step 4: Launch with Docker Compose (Local Bot API + ARQ Workers + Optional WARP)
```bash
# Standard stack:
docker compose up -d --build

# Recommended anti-ban stack (includes Cloudflare WARP SOCKS5 sidecar at socks5://warp:1080):
docker compose --profile warp up -d --build
```
If using the WARP profile, set `WARP_PROXY_URL=socks5://warp:1080` inside `.env`. On startup, Alembic migrations (`0001..0012`) run automatically on PostgreSQL, bot slash commands & the `MenuButtonWebApp` button are registered in Telegram, and ARQ worker pools start consuming media jobs.

### Step 5: Generate MTProto Userbot Session
```bash
python scripts/gen_userbot_session.py
```
Paste the generated `session_string` into **Mini App -> Admin -> IG & Userbot**.

---

## 🛡 Anti-Ban, WARP & Server IP Protection Guide

Datacenter VPS IPs are frequently rate-limited or flagged by **YouTube**, **Instagram**, and **X/Twitter** (`429 Too Many Requests`, `"Sign in to confirm you're not a bot"`, or IG checkpoints). MediaPulse combines automated in-app defenses with clean infrastructure routing so your server IP stays clean:

### Built-In Automated Protections
- **Hybrid Outbound Proxy Failover Chain**:
  1. **Healthy Rotating Proxy Pool** (`AppSetting` DB pool — supports manual Residential SOCKS5/HTTP proxies + auto-harvested proxies).
  2. **Cloudflare WARP Sidecar** (`WARP_PROXY_URL=socks5://warp:1080` via `--profile warp`).
  3. **Custom Outbound Tunnel** (`OUTBOUND_PROXY_URL`, e.g., Gluetun / external SOCKS5).
  4. **Cobalt / Piped API Failover** (`COBALT_API_URL`, `PIPED_API_URL`) when `yt-dlp` hits upstream blocks.
- **Automatic Proxy Harvester & Speed Verification**:
  - Enable `AUTO_PROXY_FETCH_ENABLED=true` (or toggle **به‌روزرسانی خودکار پروکسی** inside **Admin -> Proxies** or click **دریافت خودکار پروکسی**) to periodically fetch candidate proxies from `PROXY_FEED_URLS`, test them concurrently against TLS latency, prune dead nodes, and preserve manual proxies.
- **Circuit Breaker & Multi-Proxy Retry**:
  - On `429`, `403`, or bot-check errors, `download_orchestrator` automatically quarantines the offending proxy for `PROXY_COOLDOWN_SECONDS` (default `300s`, scaling on repeated failures) and retries on the next healthy proxy before failing the job.
- **Humanized Request Throttling & Caching**:
  - Shared `yt-dlp` pipeline sets `sleep_interval_requests` (`YTDLP_SLEEP_REQUESTS=0.75`), desktop Chrome User-Agent rotation, `retries=3`, and `socket_timeout=30`. Repeated user requests are served instantaneously from **Telegram `file_id` MediaCache** and **In-Flight Deduplication** with zero external hits.

### Production Server Best Practices
1. **Split-Tunnel via Cloudflare WARP (`--profile warp`)**: Run Telegram Bot API directly from your VPS IP for full native upload speed while routing `yt-dlp`, Cobalt/Piped, and watcher polling exclusively through `WARP_PROXY_URL=socks5://warp:1080`.
2. **Residential SOCKS5 for Instagram & High-Volume YouTube**: Add 2–3 static Residential/ISP SOCKS5 proxies in **Admin -> Proxies** (and pair dedicated proxies with each IG session) so datacenter IP ranges are never exposed to Instagram auth endpoints.
3. **Supply YouTube Cookies (`YOUTUBE_COOKIES_FILE`)**: Mount a fresh browser-exported `youtube_cookies.txt` file in `.env` (rotate periodically from a throwaway account) to prevent YouTube bot challenges on 1080p/4K streams.
4. **Rotate `/64 IPv6` Pools (Optional on EU VPS)**: If your host allocates a `/64` IPv6 subnet, bind local outbound IPv6 ports via `3proxy` and add them to the Proxy Pool so each request exits on a fresh IPv6 address.
5. **Conservative Watcher Intervals**: Keep high-frequency Social/IG watchers at `1–6` hours (`media_watcher_loop` polls due subscriptions every 15 min through the proxy pool).

---

## ⏰ Background Schedulers

| Task | Schedule | Purpose |
| :--- | :--- | :--- |
| `expiry_loop` | Every 30 min | Sends 24h pre-expiry reminders, runs wallet auto-renewals, and expires lapsed plans |
| `crypto_watcher_loop` | Every 45 sec | Polls Toncenter (`TON`) and TronGrid (`TRX`) to auto-credit pending crypto invoices |
| `media_watcher_loop` | Every 15 min | Polls X/Instagram/RSS/video watchers, emits moderation/live/bio alerts & flushes Daily Digests |
| `scheduled_publisher_loop` | Every 60 sec | Executes scheduled channel & bot publishing jobs at the configured time |
| `retention_loop` | Every 12 hours | Dispatches smart re-engagement and renewal offers for inactive/expiring users |
| `canary_health_loop` | Every 1 hour | Runs canary availability checks across built-in downloaders & disk guard |
| `auto_proxy_sync_loop` | Every 6 hours | Harvests, latency-tests, and refreshes rotating public/custom proxies when enabled |
| `auto_backup_loop` | Every 24 hours | Exports Fernet-encrypted JSON database archives to `ADMIN_TOPIC_BACKUPS` |
| `nightly_report_loop` | Every 24 hours | Sends executive download, revenue, and disk telemetry reports to `ADMIN_TOPIC_REPORTS` |
| `cleanup_stale_temp_dirs` | Every 30 min | Purges orphaned temporary job directories inside `DOWNLOAD_TEMP_DIR` |

---

## 🧪 Testing, Design Token Guards & Quality Assurance

```bash
# 1. Build & type-check Preact Mini App
cd frontend && npm ci && npm run build && cd ..

# 2. Python linting & static security scan
ruff check bot/ alembic/ tests/ scripts/
bandit -r bot/ scripts/ -ll -q -x bot/web/dist

# 3. Full pytest suite (including Design Token SSOT, DRY & Alembic guards)
pytest -v
```

---

## 📄 License

Distributed under the MIT License. See repository configuration and [`AGENTS.md`](AGENTS.md) for engineering standards.

"""Application configuration loaded from .env via pydantic-settings."""
import hashlib
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Branding ---
    APP_NAME: str = "MediaPulse"
    TIMEZONE: str = "Asia/Tehran"
    DEFAULT_LANGUAGE: Literal["fa", "en"] = "fa"

    # --- Telegram ---
    BOT_TOKEN: str = "123456:TEST_TOKEN"
    BOT_UPDATE_MODE: Literal["polling", "webhook"] = "polling"
    TELEGRAM_WEBHOOK_PATH: str = "/webhook/telegram"
    TELEGRAM_WEBHOOK_URL: str = ""
    TELEGRAM_WEBHOOK_SECRET: str = ""
    TELEGRAM_API_URL: str = "http://127.0.0.1:8081"
    TELEGRAM_LOCAL_API_ENABLED: bool = False
    TELEGRAM_PROXY_URL: str = ""
    ADMIN_IDS: list[int] = []
    ADMIN_CHAT_ID: int = 0

    # --- Admin Forum Topics ---
    ADMIN_TOPIC_TOPUPS: int | None = None
    ADMIN_TOPIC_ORDERS: int | None = None
    ADMIN_TOPIC_SUPPORT: int | None = None
    ADMIN_TOPIC_ALERTS: int | None = None
    ADMIN_TOPIC_ERRORS: int | None = None
    ADMIN_TOPIC_BACKUPS: int | None = None
    ADMIN_TOPIC_SMS_LOGS: int | None = None
    ADMIN_TOPIC_CRYPTO: int | None = None
    ADMIN_TOPIC_REPORTS: int | None = None

    # --- MTProto Userbot ---
    TG_API_ID: int | None = None
    TG_API_HASH: str = ""

    # --- Pro AI Tools (Shazam Recognition, Whisper Transcripts & LLM Summary) ---
    AUDD_API_TOKEN: str = ""
    WHISPER_API_URL: str = "https://api.openai.com/v1/audio/transcriptions"
    WHISPER_API_KEY: str = ""
    WHISPER_MODEL: str = "whisper-1"
    LLM_API_URL: str = "https://api.openai.com/v1/chat/completions"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "gpt-4o-mini"

    # --- Group, Archive Channel & Content Gates ---
    GROUP_MODE_ENABLED: bool = True
    RESELLER_FEE_TOMAN: int = 500
    GIFT_DROP_PRICE_PER_DOWNLOAD_TOMAN: int = 500
    REFERRAL_SIGNUP_BONUS_DOWNLOADS: int = 3
    REFERRAL_COMMISSION_PERCENT: int = 10
    ARCHIVE_CHANNEL_ID: int = 0
    ARCHIVE_TOPIC_ID: int | None = None
    ADULT_ENABLED: bool = False
    ADULT_AUTO_DELETE_SECONDS: int = 30

    # --- Telegram Stars & Crypto Gateways ---
    STARS_ENABLED: bool = True
    STARS_RATE_TOMAN: int = 1_500
    CRYPTO_ENABLED: bool = False
    TON_WALLET_ADDRESS: str = ""
    TON_RATE_TOMAN: int = 0
    TRX_WALLET_ADDRESS: str = ""
    TRX_RATE_TOMAN: int = 0
    TONCENTER_API_KEY: str = ""

    # --- Database & Redis ---
    DATABASE_URL: str = "sqlite+aiosqlite:///./data/multidownloader.db"
    REDIS_URL: str = ""

    # --- Security & Encryption ---
    SESSION_ENCRYPTION_KEY: str = "dev-insecure-key-change-in-production"
    BACKUP_PASSWORD: str = ""
    BACKUP_CHANNEL_ID: int = 0
    BACKUP_WEBHOOK_URL: str = ""

    # --- Web & Telegram Mini App (TMA) ---
    WEB_ENABLED: bool = True
    WEB_HOST: str = "127.0.0.1"
    WEB_PORT: int = 8080
    WEB_APP_URL: str = ""
    TRUSTED_ORIGINS: str = "https://web.telegram.org,https://telegram.org"

    # --- Card-to-Card & Phone Verification ---
    CARD_NUMBER: str = ""
    CARD_HOLDER: str = ""
    CARD_AUTO_ENABLED: bool = False
    SMS_WEBHOOK_SECRET: str = ""
    CARD_PHONE_IRAN_ONLY: bool = True
    TOPUP_MIN_AMOUNT: int = 20_000
    TOPUP_MAX_AMOUNT: int = 50_000_000

    # --- Join Gate & Free Quotas ---
    REQUIRED_CHANNEL: str = ""
    FREE_DAILY_QUOTA: int = 3
    FREE_MAX_QUALITY: str = "720p"
    FREE_MAX_FILE_MB: int = 50

    # --- Worker & Storage ---
    DOWNLOAD_TEMP_DIR: str = "./data/downloads"
    MAX_CONCURRENT_JOBS: int = 8
    QUEUE_CAP_FREE: int = 2
    QUEUE_CAP_VIP: int = 5
    CACHE_FILE_ID_TTL_SECONDS: int = 2_592_000  # 30 days
    LOG_LEVEL: str = "INFO"

    # --- Anti-Ban Fallback & Cookie Pool ---
    COBALT_API_URL: str = ""
    PIPED_API_URL: str = "https://pipedapi.kavin.rocks"
    YOUTUBE_COOKIES_FILE: str = ""
    OUTBOUND_PROXY_URL: str = ""
    WARP_PROXY_URL: str = ""
    OPERA_PROXY_URL: str = ""
    PSIPHON_PROXY_URL: str = ""
    WINDSCRIBE_PROXY_URL: str = ""
    NORDVPN_PROXY_URL: str = ""
    HIDEME_PROXY_URL: str = ""
    HIDEME2_PROXY_URL: str = ""
    LANTERN_PROXY_URL: str = ""
    GEPH_PROXY_URL: str = ""
    AUTO_PROXY_FETCH_ENABLED: bool = False
    AUTO_PROXY_MAX_POOL: int = 12
    PROXY_FEED_URLS: str = (
        "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=socks5&timeout=5000&country=all,"
        "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=5000&country=all,"
        "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt"
    )
    YTDLP_SLEEP_REQUESTS: float = 0.75
    PROXY_COOLDOWN_SECONDS: int = 300
    CANARY_ALERTS_ENABLED: bool = False

    @field_validator("ADMIN_IDS", mode="before")
    @classmethod
    def parse_admin_ids(cls, v: Any) -> list[int]:
        if isinstance(v, list):
            return [int(x) for x in v]
        if isinstance(v, int):
            return [v]
        if isinstance(v, str):
            raw = v.strip()
            if not raw:
                return []
            if raw.startswith("[") and raw.endswith("]"):
                import json

                try:
                    return [int(x) for x in json.loads(raw)]
                except Exception:
                    raw = raw[1:-1]
            parts = [p.strip() for p in raw.replace(" ", ",").split(",") if p.strip()]
            return [int(p) for p in parts]
        return []

    @field_validator(
        "ADMIN_TOPIC_TOPUPS",
        "ADMIN_TOPIC_ORDERS",
        "ADMIN_TOPIC_SUPPORT",
        "ADMIN_TOPIC_ALERTS",
        "ADMIN_TOPIC_ERRORS",
        "ADMIN_TOPIC_BACKUPS",
        "ADMIN_TOPIC_SMS_LOGS",
        "ADMIN_TOPIC_CRYPTO",
        "ADMIN_TOPIC_REPORTS",
        "ARCHIVE_TOPIC_ID",
        "TG_API_ID",
        mode="before",
    )
    @classmethod
    def empty_str_to_none(cls, v: Any) -> int | None:
        if v is None or v == "":
            return None
        return int(v)

    @field_validator("TIMEZONE")
    @classmethod
    def validate_timezone(cls, v: str) -> str:
        from zoneinfo import ZoneInfo

        ZoneInfo(v)
        return v

    @property
    def temp_dir_path(self) -> Path:
        p = Path(self.DOWNLOAD_TEMP_DIR)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_telegram_webhook_url(self) -> str:
        if self.TELEGRAM_WEBHOOK_URL.strip():
            return self.TELEGRAM_WEBHOOK_URL.strip()
        if not self.WEB_APP_URL.strip():
            return ""
        return f"{self.WEB_APP_URL.strip().rstrip('/')}{self.TELEGRAM_WEBHOOK_PATH}"

    @property
    def resolved_telegram_webhook_secret(self) -> str:
        if self.TELEGRAM_WEBHOOK_SECRET.strip():
            return self.TELEGRAM_WEBHOOK_SECRET.strip()
        return hashlib.sha256(f"multidl:wh:{self.BOT_TOKEN}".encode()).hexdigest()[:48]

    @property
    def trusted_origins_set(self) -> frozenset[str]:
        origins = {o.strip().rstrip("/") for o in self.TRUSTED_ORIGINS.split(",") if o.strip()}
        if self.WEB_APP_URL.strip():
            origins.add(self.WEB_APP_URL.strip().rstrip("/"))
        return frozenset(origins)

    @model_validator(mode="after")
    def validate_cross_fields(self) -> "Settings":
        if self.BOT_UPDATE_MODE == "webhook" and not self.resolved_telegram_webhook_url.lower().startswith("https://"):
            raise ValueError("BOT_UPDATE_MODE='webhook' requires HTTPS WEB_APP_URL or TELEGRAM_WEBHOOK_URL")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()

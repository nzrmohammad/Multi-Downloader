"""Runtime-editable store settings (DB AppSetting overrides with .env fallback) & Admin RBAC."""
from __future__ import annotations

import json
import re
from collections.abc import Collection
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from bot.config import get_settings
from bot.db.repositories.app_setting_repo import AppSettingRepository

STORE_SETTINGS_KEY = "store_settings"
LAST_REPORT_MSG_KEY = "last_report_topic_msg"

VALID_ADMIN_ROLES: tuple[str, ...] = ("superadmin", "finance", "support")
ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "superadmin": frozenset({"*"}),
    "finance": frozenset({"overview", "users_read", "wallet", "topups", "plans", "coupons"}),
    "support": frozenset({"overview", "users_read", "users", "tickets"}),
}

VALID_CARD_TEMPLATES: tuple[str, ...] = ("blubank", "classic", "minimal")
VALID_CARD_COLORS: tuple[str, ...] = (
    "indigo",
    "blue",
    "green",
    "red",
    "yellow",
    "purple",
    "rose",
    "magenta",
    "black",
    "obsidian",
    "emerald",
    "ocean",
    "amber",
    "crimson",
)
VALID_SMS_APPS: tuple[str, ...] = ("forapp", "sms_forwarder", "auto")
VALID_QUALITIES: tuple[str, ...] = ("480p", "720p", "1080p", "4k")

TOPIC_ATTR_MAP: dict[str, str] = {
    "topups": "ADMIN_TOPIC_TOPUPS",
    "orders": "ADMIN_TOPIC_ORDERS",
    "support": "ADMIN_TOPIC_SUPPORT",
    "alerts": "ADMIN_TOPIC_ALERTS",
    "backups": "ADMIN_TOPIC_BACKUPS",
    "reports": "ADMIN_TOPIC_REPORTS",
    "crypto": "ADMIN_TOPIC_CRYPTO",
    "errors": "ADMIN_TOPIC_ERRORS",
    "sms_logs": "ADMIN_TOPIC_SMS_LOGS",
}

TOPIC_FIELD_MAP: dict[str, str] = {
    "ADMIN_TOPIC_TOPUPS": "topic_topups",
    "ADMIN_TOPIC_ORDERS": "topic_orders",
    "ADMIN_TOPIC_SUPPORT": "topic_support",
    "ADMIN_TOPIC_ALERTS": "topic_alerts",
    "ADMIN_TOPIC_BACKUPS": "topic_backups",
    "ADMIN_TOPIC_REPORTS": "topic_reports",
    "ADMIN_TOPIC_CRYPTO": "topic_crypto",
    "ADMIN_TOPIC_ERRORS": "topic_errors",
    "ADMIN_TOPIC_SMS_LOGS": "topic_sms_logs",
}

TOPIC_TEST_LABELS: dict[str, str] = {
    "topups": "فیش‌های واریزی",
    "orders": "سفارشات و خرید",
    "support": "پشتیبانی و تیکت",
    "alerts": "هشدارهای سیستم",
    "backups": "بکاپ دیتابیس",
    "reports": "گزارش‌های مدیریتی",
    "crypto": "پرداخت کریپتو",
    "errors": "لاگ و خطای سیستم",
    "sms_logs": "لاگ وب‌هوک پیامک",
}

_RATE_MAX_TOMAN = 10_000_000_000
_TON_ADDR_RE = re.compile(r"^[EUk0]Q[A-Za-z0-9_-]{46}$")
_TRX_ADDR_RE = re.compile(r"^T[1-9A-HJ-NP-Za-km-z]{33}$")

DEFAULT_PARTNER_TIERS: tuple[dict[str, int], ...] = (
    {"min_invites": 10, "percent": 10},
    {"min_invites": 25, "percent": 20},
    {"min_invites": 50, "percent": 35},
    {"min_invites": 100, "percent": 50},
)

DEFAULT_LOYALTY_TIERS: tuple[dict[str, Any], ...] = (
    {"id": "bronze", "label_fa": "برنزی", "label_en": "Bronze", "min_points": 0, "discount_percent": 0},
    {"id": "silver", "label_fa": "نقره‌ای", "label_en": "Silver", "min_points": 25, "discount_percent": 5},
    {"id": "gold", "label_fa": "طلایی", "label_en": "Gold", "min_points": 100, "discount_percent": 10},
    {"id": "diamond", "label_fa": "الماسی", "label_en": "Diamond", "min_points": 300, "discount_percent": 15},
)

_NUMERIC_BOUNDS: dict[str, tuple[int, int, str]] = {
    "history_page_size": (5, 100, "تعداد آیتم در هر صفحه"),
    "free_daily_quota": (0, 1000, "سهمیه دانلود روزانه رایگان"),
    "free_max_file_mb": (10, 4000, "سقف حجم فایل رایگان"),
    "backup_keep_count": (1, 20, "تعداد نگهداری بکاپ"),
    "topup_min_amount": (0, 500_000_000, "حداقل مبلغ شارژ"),
    "topup_max_amount": (0, 1_000_000_000, "حداکثر مبلغ شارژ"),
    "stars_rate_toman": (0, _RATE_MAX_TOMAN, "نرخ استارز"),
    "ton_rate_toman": (0, _RATE_MAX_TOMAN, "نرخ TON"),
    "trx_rate_toman": (0, _RATE_MAX_TOMAN, "نرخ TRX"),
    "usdt_rate_toman": (0, _RATE_MAX_TOMAN, "نرخ تتر"),
    "crypto_auto_rate_max_delta_pct": (3, 50, "سقف تغییر نرخ کریپتو"),
    "referral_bonus_downloads": (0, 100, "پاداش دانلود دعوت"),
    "referral_commission_percent": (0, 50, "پورسانت نقدی دعوت"),
    "flash_sale_discount_pct": (0, 80, "درصد تخفیف فروش ویژه"),
    "flash_sale_min_price_toman": (0, 100_000_000, "حداقل قیمت پلن فروش ویژه"),
    "wallet_bonus_percent": (0, 100, "درصد بونوس شارژ کیف پول"),
    "wallet_bonus_min_amount": (0, 1_000_000_000, "حداقل شارژ مشمول بونوس"),
    "proxy_cooldown_seconds": (30, 7200, "مدت قرنطینه پروکسی"),
    "reseller_fee_toman": (0, 10_000_000, "تعرفه هر درخواست ریسلر"),
    "gift_drop_price_per_download_toman": (0, 10_000_000, "قیمت هر دانلود گیفت‌دراپ"),
    "winback_discount_percent": (1, 90, "درصد تخفیف بازگشت کاربر"),
    "winback_churn_days": (1, 365, "روزهای غیرفعال بازگشت کاربر"),
    "winback_cooldown_days": (1, 365, "فاصله ارسال مجدد بازگشت کاربر"),
    "winback_coupon_hours": (1, 720, "اعتبار کوپن بازگشت کاربر"),
    "min_transfer_toman": (0, 100_000_000, "حداقل مبلغ انتقال"),
    "min_packet_per_person_toman": (0, 100_000_000, "حداقل سهم پاکت هدیه"),
    "adult_auto_delete_seconds": (5, 3600, "زمان حذف خودکار +18"),
    "custom_plan_base_toman": (0, 100_000_000, "هزینه پایه پلن دلخواه"),
    "custom_plan_per_daily_dl_toman": (0, 10_000_000, "تعرفه هر دانلود روزانه پلن دلخواه"),
    "custom_plan_per_100mb_toman": (0, 10_000_000, "تعرفه هر 100MB پلن دلخواه"),
    "custom_plan_4k_toman": (0, 50_000_000, "تعرفه افزونه 4K پلن دلخواه"),
    "custom_plan_ai_toman": (0, 50_000_000, "تعرفه افزونه AI پلن دلخواه"),
    "ai_whisper_cost_per_min_toman": (0, 10_000_000, "هزینه هر دقیقه Whisper"),
    "ai_llm_cost_per_1k_tok_toman": (0, 10_000_000, "هزینه هر 1000 توکن LLM"),
    "ai_free_monthly_budget_toman": (0, 100_000_000, "بودجه ماهانه AI رایگان"),
    "off_peak_start_hour": (0, 23, "ساعت شروع صف شبانه"),
    "off_peak_end_hour": (0, 23, "ساعت پایان صف شبانه"),
}


@dataclass
class StoreSettings:
    # General & Brand
    app_name: str = "MediaPulse"
    invoice_company_name: str = ""
    store_logo_url: str = ""
    timezone: str = "Asia/Tehran"
    history_page_size: int = 15
    support_direct_enabled: bool = True
    support_contact: str = ""
    join_gate_enabled: bool = False
    join_gate_channel: str = ""
    free_daily_quota: int = 3
    free_max_quality: str = "720p"
    free_max_file_mb: int = 50
    free_allowed_platforms: list[str] = field(default_factory=list)
    free_allow_pooled_cookies: bool = False
    free_allow_restricted_tg: bool = False
    free_allow_adult: bool = False
    group_mode_enabled: bool = True
    adult_enabled: bool = False

    # Telegram Forum Topics & Backup
    topic_topups: int | None = None
    topic_orders: int | None = None
    topic_support: int | None = None
    topic_alerts: int | None = None
    topic_backups: int | None = None
    topic_reports: int | None = None
    topic_crypto: int | None = None
    topic_errors: int | None = None
    topic_sms_logs: int | None = None
    archive_channel_id: int = 0
    archive_topic_id: int | None = None
    auto_clean_reports: bool = True
    secondary_backup_channel: str = ""
    backup_keep_count: int = 5

    # Smart Service Maintenance Banner
    platform_maintenance_enabled: bool = False
    platform_maintenance_targets: list[str] = field(default_factory=list)
    platform_maintenance_message: str = ""

    # Admin Team RBAC & Metrics
    admin_roles: dict[str, str] = field(default_factory=dict)
    metrics_token: str = ""

    # Bank Card & Topup Rules
    card_enabled: bool = True
    card_holder: str = ""
    card_number: str = ""
    card_graphical_view_enabled: bool = True
    card_template: str = "blubank"
    card_blubank_color: str = "indigo"
    topup_min_amount: int = 20_000
    topup_max_amount: int = 50_000_000
    card_require_phone_verification: bool = True
    card_phone_iran_only: bool = True
    card_auto_enabled: bool = False
    card_manual_receipt_enabled: bool = True
    sms_forwarder_app: str = "forapp"
    sms_webhook_secret: str = ""

    # Crypto, Stars & Nobitex Sync
    stars_enabled: bool = True
    stars_rate_toman: int = 1_500
    crypto_enabled: bool = False
    ton_enabled: bool = False
    ton_wallet_address: str = ""
    ton_rate_toman: int = 0
    trx_enabled: bool = False
    trx_wallet_address: str = ""
    trx_rate_toman: int = 0
    usdt_rate_toman: int = 0
    crypto_auto_rate_sync_enabled: bool = False
    crypto_auto_rate_max_delta_pct: int = 15

    # Sales, Referral, Loyalty & Promotions
    referral_enabled: bool = True
    referral_bonus_downloads: int = 3
    referral_commission_percent: int = 10
    referral_renew_commission_enabled: bool = False
    referral_partner_tiers_enabled: bool = False
    referral_partner_only_paying: bool = True
    referral_partner_tiers: list[dict[str, int]] = field(
        default_factory=lambda: [dict(t) for t in DEFAULT_PARTNER_TIERS]
    )
    loyalty_enabled: bool = True
    loyalty_tiers: list[dict[str, Any]] = field(
        default_factory=lambda: [dict(t) for t in DEFAULT_LOYALTY_TIERS]
    )
    flash_sale_enabled: bool = False
    flash_sale_discount_pct: int = 0
    flash_sale_title: str = ""
    flash_sale_ends_at: str = ""
    flash_sale_min_price_toman: int = 0
    wallet_bonus_enabled: bool = False
    wallet_bonus_percent: int = 0
    wallet_bonus_min_amount: int = 0
    wallet_bonus_ends_at: str = ""

    # Apps, Visual Tutorials & Telegram Proxies
    tutorial_channel_url: str = ""
    visual_tutorials: list[dict[str, Any]] = field(default_factory=list)
    telegram_proxies: list[dict[str, str]] = field(default_factory=list)

    # Anti-Ban Tunnels, Fallback Engines & Canary
    warp_proxy_url: str = ""
    outbound_proxy_url: str = ""
    opera_proxy_url: str = ""
    psiphon_proxy_url: str = ""
    windscribe_proxy_url: str = ""
    nordvpn_proxy_url: str = ""
    hideme_proxy_url: str = ""
    hideme2_proxy_url: str = ""
    lantern_proxy_url: str = ""
    geph_proxy_url: str = ""
    cobalt_api_url: str = ""
    piped_api_url: str = "https://pipedapi.kavin.rocks"
    ytdlp_sleep_requests: float = 0.75
    proxy_cooldown_seconds: int = 300
    canary_alerts_enabled: bool = False

    # Pro AI, Crypto Watcher Key & Reseller/Gift Pricing
    toncenter_api_key: str = ""
    reseller_fee_toman: int = 500
    gift_drop_price_per_download_toman: int = 500
    audd_api_token: str = ""
    whisper_api_url: str = "https://api.openai.com/v1/audio/transcriptions"
    whisper_api_key: str = ""
    whisper_model: str = "whisper-1"
    llm_api_url: str = "https://api.openai.com/v1/chat/completions"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    pexels_api_key: str = ""
    unsplash_api_key: str = ""
    pixabay_api_key: str = ""
    freesound_api_key: str = ""

    # Retention, Peer Gifts & Privacy Defaults
    winback_discount_percent: int = 25
    winback_churn_days: int = 7
    winback_cooldown_days: int = 30
    winback_coupon_hours: int = 24
    min_transfer_toman: int = 5_000
    min_packet_per_person_toman: int = 5_000
    adult_auto_delete_seconds: int = 30

    # Dynamic Plan Builder, AI Cost Control & Off-Peak Queue
    custom_plan_base_toman: int = 15_000
    custom_plan_per_daily_dl_toman: int = 1_000
    custom_plan_per_100mb_toman: int = 2_000
    custom_plan_4k_toman: int = 25_000
    custom_plan_ai_toman: int = 30_000
    ai_whisper_cost_per_min_toman: int = 400
    ai_llm_cost_per_1k_tok_toman: int = 50
    ai_free_monthly_budget_toman: int = 10_000
    off_peak_enabled: bool = True
    off_peak_start_hour: int = 2
    off_peak_end_hour: int = 7

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _as_float(val: Any, default: float) -> float:
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _as_bool(val: Any, default: bool) -> bool:
    if val is None or val == "":
        return default
    if isinstance(val, bool):
        return val
    return str(val).strip().lower() in ("1", "true", "yes", "on")


def _as_int(val: Any, default: int) -> int:
    try:
        return int(val)
    except (TypeError, ValueError):
        return default


def _as_opt_int(val: Any, default: int | None) -> int | None:
    if val is None or str(val).strip() == "":
        return default
    try:
        parsed = int(str(val).strip())
        return parsed if parsed != 0 else None
    except (TypeError, ValueError):
        return default


def parse_admin_roles(raw: Any) -> dict[str, str]:
    """Normalize delegated sub-admin map into {str(telegram_id): role}."""
    if not raw:
        return {}
    parsed: Any = raw
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return {}
        try:
            parsed = json.loads(text)
        except Exception:
            return {}
    out: dict[str, str] = {}
    if isinstance(parsed, dict):
        for tid_raw, role_raw in parsed.items():
            tid_s = str(tid_raw or "").strip()
            role = str(role_raw or "").strip().lower()
            if tid_s.lstrip("-").isdigit() and int(tid_s) > 0 and role in VALID_ADMIN_ROLES:
                out[str(int(tid_s))] = role
    return out


def resolve_admin_role(
    telegram_id: int | str | None,
    *,
    env_admin_ids: Collection[int] | None = None,
    delegated_roles: dict[str, str] | None = None,
) -> str | None:
    """Resolve effective RBAC role; .env ADMIN_IDS remain immutable superadmins."""
    if telegram_id is None:
        return None
    try:
        tid = int(telegram_id)
    except (TypeError, ValueError):
        return None
    if env_admin_ids and tid in env_admin_ids:
        return "superadmin"
    if delegated_roles:
        role = delegated_roles.get(str(tid))
        if role in VALID_ADMIN_ROLES:
            return role
    return None


def has_admin_permission(role: str | None, scope: str | None = None) -> bool:
    r = str(role or "").strip().lower()
    if not r or r not in VALID_ADMIN_ROLES:
        return False
    if not scope:
        return True
    perms = ROLE_PERMISSIONS.get(r, frozenset())
    return "*" in perms or scope in perms


def validate_wallet_address(coin: str, address: str) -> bool:
    addr = address.strip()
    if not addr:
        return True
    c = coin.upper()
    if c == "TON":
        return bool(_TON_ADDR_RE.match(addr))
    if c == "TRX":
        return bool(_TRX_ADDR_RE.match(addr))
    return len(addr) >= 16


def _defaults_from_env() -> dict[str, Any]:
    env = get_settings()
    req_ch = env.REQUIRED_CHANNEL.strip()
    return {
        "app_name": env.APP_NAME,
        "invoice_company_name": "",
        "store_logo_url": "",
        "timezone": env.TIMEZONE,
        "history_page_size": 15,
        "support_direct_enabled": True,
        "support_contact": "",
        "join_gate_enabled": bool(req_ch),
        "join_gate_channel": req_ch,
        "free_daily_quota": env.FREE_DAILY_QUOTA,
        "free_max_quality": env.FREE_MAX_QUALITY,
        "free_max_file_mb": env.FREE_MAX_FILE_MB,
        "free_allowed_platforms": [],
        "free_allow_pooled_cookies": False,
        "free_allow_restricted_tg": False,
        "free_allow_adult": False,
        "group_mode_enabled": env.GROUP_MODE_ENABLED,
        "adult_enabled": env.ADULT_ENABLED,
        "topic_topups": env.ADMIN_TOPIC_TOPUPS,
        "topic_orders": env.ADMIN_TOPIC_ORDERS,
        "topic_support": env.ADMIN_TOPIC_SUPPORT,
        "topic_alerts": env.ADMIN_TOPIC_ALERTS,
        "topic_backups": env.ADMIN_TOPIC_BACKUPS,
        "topic_reports": env.ADMIN_TOPIC_REPORTS,
        "topic_crypto": env.ADMIN_TOPIC_CRYPTO,
        "topic_errors": env.ADMIN_TOPIC_ERRORS,
        "topic_sms_logs": env.ADMIN_TOPIC_SMS_LOGS,
        "archive_channel_id": env.ARCHIVE_CHANNEL_ID,
        "archive_topic_id": env.ARCHIVE_TOPIC_ID,
        "auto_clean_reports": True,
        "secondary_backup_channel": str(env.BACKUP_CHANNEL_ID) if env.BACKUP_CHANNEL_ID else "",
        "backup_keep_count": 5,
        "platform_maintenance_enabled": False,
        "platform_maintenance_targets": [],
        "platform_maintenance_message": "",
        "admin_roles": {},
        "metrics_token": "",
        "card_enabled": True,
        "card_holder": env.CARD_HOLDER,
        "card_number": env.CARD_NUMBER,
        "card_graphical_view_enabled": True,
        "card_template": "blubank",
        "card_blubank_color": "indigo",
        "topup_min_amount": env.TOPUP_MIN_AMOUNT,
        "topup_max_amount": env.TOPUP_MAX_AMOUNT,
        "card_require_phone_verification": True,
        "card_phone_iran_only": env.CARD_PHONE_IRAN_ONLY,
        "card_auto_enabled": env.CARD_AUTO_ENABLED,
        "card_manual_receipt_enabled": True,
        "sms_forwarder_app": "forapp",
        "sms_webhook_secret": env.SMS_WEBHOOK_SECRET,
        "stars_enabled": env.STARS_ENABLED,
        "stars_rate_toman": env.STARS_RATE_TOMAN,
        "crypto_enabled": env.CRYPTO_ENABLED,
        "ton_enabled": bool(env.CRYPTO_ENABLED and env.TON_WALLET_ADDRESS.strip()),
        "ton_wallet_address": env.TON_WALLET_ADDRESS,
        "ton_rate_toman": env.TON_RATE_TOMAN,
        "trx_enabled": bool(env.CRYPTO_ENABLED and env.TRX_WALLET_ADDRESS.strip()),
        "trx_wallet_address": env.TRX_WALLET_ADDRESS,
        "trx_rate_toman": env.TRX_RATE_TOMAN,
        "usdt_rate_toman": 0,
        "crypto_auto_rate_sync_enabled": False,
        "crypto_auto_rate_max_delta_pct": 15,
        "referral_enabled": True,
        "referral_bonus_downloads": env.REFERRAL_SIGNUP_BONUS_DOWNLOADS,
        "referral_commission_percent": env.REFERRAL_COMMISSION_PERCENT,
        "referral_renew_commission_enabled": False,
        "referral_partner_tiers_enabled": False,
        "referral_partner_only_paying": True,
        "referral_partner_tiers": [dict(t) for t in DEFAULT_PARTNER_TIERS],
        "loyalty_enabled": True,
        "loyalty_tiers": [dict(t) for t in DEFAULT_LOYALTY_TIERS],
        "flash_sale_enabled": False,
        "flash_sale_discount_pct": 0,
        "flash_sale_title": "",
        "flash_sale_ends_at": "",
        "flash_sale_min_price_toman": 0,
        "wallet_bonus_enabled": False,
        "wallet_bonus_percent": 0,
        "wallet_bonus_min_amount": 0,
        "wallet_bonus_ends_at": "",
        "tutorial_channel_url": "",
        "visual_tutorials": [],
        "telegram_proxies": [],
        "warp_proxy_url": env.WARP_PROXY_URL,
        "outbound_proxy_url": env.OUTBOUND_PROXY_URL,
        "opera_proxy_url": env.OPERA_PROXY_URL,
        "psiphon_proxy_url": env.PSIPHON_PROXY_URL,
        "windscribe_proxy_url": env.WINDSCRIBE_PROXY_URL,
        "nordvpn_proxy_url": env.NORDVPN_PROXY_URL,
        "hideme_proxy_url": env.HIDEME_PROXY_URL,
        "hideme2_proxy_url": env.HIDEME2_PROXY_URL,
        "lantern_proxy_url": env.LANTERN_PROXY_URL,
        "geph_proxy_url": env.GEPH_PROXY_URL,
        "cobalt_api_url": env.COBALT_API_URL,
        "piped_api_url": env.PIPED_API_URL,
        "ytdlp_sleep_requests": env.YTDLP_SLEEP_REQUESTS,
        "proxy_cooldown_seconds": env.PROXY_COOLDOWN_SECONDS,
        "canary_alerts_enabled": env.CANARY_ALERTS_ENABLED,
        "toncenter_api_key": env.TONCENTER_API_KEY,
        "reseller_fee_toman": env.RESELLER_FEE_TOMAN,
        "gift_drop_price_per_download_toman": env.GIFT_DROP_PRICE_PER_DOWNLOAD_TOMAN,
        "audd_api_token": env.AUDD_API_TOKEN,
        "whisper_api_url": env.WHISPER_API_URL,
        "whisper_api_key": env.WHISPER_API_KEY,
        "whisper_model": env.WHISPER_MODEL,
        "llm_api_url": env.LLM_API_URL,
        "llm_api_key": env.LLM_API_KEY,
        "llm_model": env.LLM_MODEL,
        "pexels_api_key": "",
        "unsplash_api_key": "",
        "pixabay_api_key": "",
        "freesound_api_key": "",
        "winback_discount_percent": 25,
        "winback_churn_days": 7,
        "winback_cooldown_days": 30,
        "winback_coupon_hours": 24,
        "min_transfer_toman": 5_000,
        "min_packet_per_person_toman": 5_000,
        "adult_auto_delete_seconds": env.ADULT_AUTO_DELETE_SECONDS,
        "custom_plan_base_toman": 15_000,
        "custom_plan_per_daily_dl_toman": 1_000,
        "custom_plan_per_100mb_toman": 2_000,
        "custom_plan_4k_toman": 25_000,
        "custom_plan_ai_toman": 30_000,
        "ai_whisper_cost_per_min_toman": 400,
        "ai_llm_cost_per_1k_tok_toman": 50,
        "ai_free_monthly_budget_toman": 10_000,
        "off_peak_enabled": True,
        "off_peak_start_hour": 2,
        "off_peak_end_hour": 7,
    }


def sanitize_partner_tiers(raw: Any) -> list[dict[str, int]]:
    out: list[dict[str, int]] = []
    if isinstance(raw, list):
        for idx, item in enumerate(raw[:4]):
            if not isinstance(item, dict):
                continue
            dflt = DEFAULT_PARTNER_TIERS[idx] if idx < len(DEFAULT_PARTNER_TIERS) else {"min_invites": 10, "percent": 10}
            out.append(
                {
                    "min_invites": min(max(_as_int(item.get("min_invites"), dflt["min_invites"]), 1), 100_000),
                    "percent": min(max(_as_int(item.get("percent"), dflt["percent"]), 0), 50),
                }
            )
    while len(out) < 4:
        out.append(dict(DEFAULT_PARTNER_TIERS[len(out)]))
    return out


def sanitize_loyalty_tiers(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list) or not raw:
        return [dict(t) for t in DEFAULT_LOYALTY_TIERS]
    by_id: dict[str, dict[str, Any]] = {
        str(item.get("id") or ""): item for item in raw if isinstance(item, dict) and item.get("id")
    }
    out: list[dict[str, Any]] = []
    for base in DEFAULT_LOYALTY_TIERS:
        cand = by_id.get(base["id"], {})
        out.append(
            {
                "id": base["id"],
                "label_fa": base["label_fa"],
                "label_en": base["label_en"],
                "min_points": min(max(_as_int(cand.get("min_points"), base["min_points"]), 0), 1_000_000),
                "discount_percent": min(max(_as_int(cand.get("discount_percent"), base["discount_percent"]), 0), 50),
            }
        )
    return out


def sanitize_visual_tutorials(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(raw[:30]):
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()[:120]
        if not title:
            continue
        out.append(
            {
                "id": str(item.get("id") or f"tut_{idx + 1}")[:32],
                "title": title,
                "tag": str(item.get("tag") or "").strip()[:32],
                "description": str(item.get("description") or "").strip()[:1200],
                "image_url": str(item.get("image_url") or "").strip()[:500],
                "active": bool(item.get("active", True)),
            }
        )
    return out


def sanitize_telegram_proxies(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(raw[:30]):
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "").strip()[:500]
        if not url.lower().startswith(("https://t.me/proxy?", "http://t.me/proxy?", "tg://proxy?")):
            continue
        title = str(item.get("title") or f"پروکسی {idx + 1}").strip()[:64]
        out.append(
            {
                "id": str(item.get("id") or f"px_{idx + 1}")[:32],
                "title": title,
                "url": url,
                "active": bool(item.get("active", True)),
            }
        )
    return out


def is_iso_future(ends_at: str) -> bool:
    raw = (ends_at or "").strip()
    if not raw:
        return True
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt > datetime.now(timezone.utc)
    except ValueError:
        return False


def _coerce_store_settings(merged: dict[str, Any]) -> StoreSettings:
    tz = str(merged.get("timezone") or "Asia/Tehran").strip()
    try:
        ZoneInfo(tz)
    except Exception:
        tz = "Asia/Tehran"

    tpl = str(merged.get("card_template") or "blubank").strip().lower()
    if tpl not in VALID_CARD_TEMPLATES:
        tpl = "blubank"

    clr = str(merged.get("card_blubank_color") or "indigo").strip().lower()
    if clr not in VALID_CARD_COLORS:
        clr = "indigo"

    sms_app = str(merged.get("sms_forwarder_app") or "forapp").strip().lower()
    if sms_app not in VALID_SMS_APPS:
        sms_app = "forapp"

    qual = str(merged.get("free_max_quality") or "720p").strip().lower()
    if qual not in VALID_QUALITIES:
        qual = "720p"

    raw_targets = merged.get("platform_maintenance_targets") or []
    targets = [str(x).strip().lower() for x in raw_targets if str(x).strip()] if isinstance(raw_targets, list) else []

    raw_free_plats = merged.get("free_allowed_platforms")
    if isinstance(raw_free_plats, list):
        free_allowed_platforms = [str(x).strip().lower() for x in raw_free_plats if str(x).strip()]
    elif isinstance(raw_free_plats, str) and raw_free_plats.strip():
        free_allowed_platforms = [x.strip().lower() for x in raw_free_plats.split(",") if x.strip()]
    else:
        free_allowed_platforms = []

    return StoreSettings(
        app_name=str(merged.get("app_name") or "MediaPulse").strip()[:64] or "MediaPulse",
        invoice_company_name=str(merged.get("invoice_company_name") or "").strip()[:96],
        store_logo_url=str(merged.get("store_logo_url") or "").strip()[:500],
        timezone=tz,
        history_page_size=min(max(_as_int(merged.get("history_page_size"), 15), 5), 100),
        support_direct_enabled=_as_bool(merged.get("support_direct_enabled"), True),
        support_contact=str(merged.get("support_contact") or "").strip()[:64],
        join_gate_enabled=_as_bool(merged.get("join_gate_enabled"), False),
        join_gate_channel=str(merged.get("join_gate_channel") or "").strip()[:128],
        free_daily_quota=min(max(_as_int(merged.get("free_daily_quota"), 3), 0), 1000),
        free_max_quality=qual,
        free_max_file_mb=min(max(_as_int(merged.get("free_max_file_mb"), 50), 10), 4000),
        free_allowed_platforms=free_allowed_platforms,
        free_allow_pooled_cookies=_as_bool(merged.get("free_allow_pooled_cookies"), False),
        free_allow_restricted_tg=_as_bool(merged.get("free_allow_restricted_tg"), False),
        free_allow_adult=_as_bool(merged.get("free_allow_adult"), False),
        group_mode_enabled=_as_bool(merged.get("group_mode_enabled"), True),
        adult_enabled=_as_bool(merged.get("adult_enabled"), False),
        topic_topups=_as_opt_int(merged.get("topic_topups"), None),
        topic_orders=_as_opt_int(merged.get("topic_orders"), None),
        topic_support=_as_opt_int(merged.get("topic_support"), None),
        topic_alerts=_as_opt_int(merged.get("topic_alerts"), None),
        topic_backups=_as_opt_int(merged.get("topic_backups"), None),
        topic_reports=_as_opt_int(merged.get("topic_reports"), None),
        topic_crypto=_as_opt_int(merged.get("topic_crypto"), None),
        topic_errors=_as_opt_int(merged.get("topic_errors"), None),
        topic_sms_logs=_as_opt_int(merged.get("topic_sms_logs"), None),
        archive_channel_id=_as_int(merged.get("archive_channel_id"), 0),
        archive_topic_id=_as_opt_int(merged.get("archive_topic_id"), None),
        auto_clean_reports=_as_bool(merged.get("auto_clean_reports"), True),
        secondary_backup_channel=str(merged.get("secondary_backup_channel") or "").strip()[:128],
        backup_keep_count=min(max(_as_int(merged.get("backup_keep_count"), 5), 1), 20),
        platform_maintenance_enabled=_as_bool(merged.get("platform_maintenance_enabled"), False),
        platform_maintenance_targets=targets[:30],
        platform_maintenance_message=str(merged.get("platform_maintenance_message") or "").strip()[:400],
        admin_roles=parse_admin_roles(merged.get("admin_roles")),
        metrics_token=str(merged.get("metrics_token") or "").strip()[:128],
        card_enabled=_as_bool(merged.get("card_enabled"), True),
        card_holder=str(merged.get("card_holder") or "").strip()[:96],
        card_number="".join(ch for ch in str(merged.get("card_number") or "") if ch.isdigit())[:24],
        card_graphical_view_enabled=_as_bool(merged.get("card_graphical_view_enabled"), True),
        card_template=tpl,
        card_blubank_color=clr,
        topup_min_amount=max(0, _as_int(merged.get("topup_min_amount"), 20_000)),
        topup_max_amount=max(0, _as_int(merged.get("topup_max_amount"), 50_000_000)),
        card_require_phone_verification=_as_bool(merged.get("card_require_phone_verification"), True),
        card_phone_iran_only=_as_bool(merged.get("card_phone_iran_only"), True),
        card_auto_enabled=_as_bool(merged.get("card_auto_enabled"), False),
        card_manual_receipt_enabled=_as_bool(merged.get("card_manual_receipt_enabled"), True),
        sms_forwarder_app=sms_app,
        sms_webhook_secret=str(merged.get("sms_webhook_secret") or "").strip()[:128],
        stars_enabled=_as_bool(merged.get("stars_enabled"), True),
        stars_rate_toman=max(0, _as_int(merged.get("stars_rate_toman"), 1_500)),
        crypto_enabled=_as_bool(merged.get("crypto_enabled"), False),
        ton_enabled=_as_bool(merged.get("ton_enabled"), False),
        ton_wallet_address=str(merged.get("ton_wallet_address") or "").strip()[:128],
        ton_rate_toman=max(0, _as_int(merged.get("ton_rate_toman"), 0)),
        trx_enabled=_as_bool(merged.get("trx_enabled"), False),
        trx_wallet_address=str(merged.get("trx_wallet_address") or "").strip()[:128],
        trx_rate_toman=max(0, _as_int(merged.get("trx_rate_toman"), 0)),
        usdt_rate_toman=max(0, _as_int(merged.get("usdt_rate_toman"), 0)),
        crypto_auto_rate_sync_enabled=_as_bool(merged.get("crypto_auto_rate_sync_enabled"), False),
        crypto_auto_rate_max_delta_pct=min(max(_as_int(merged.get("crypto_auto_rate_max_delta_pct"), 15), 3), 50),
        referral_enabled=_as_bool(merged.get("referral_enabled"), True),
        referral_bonus_downloads=min(max(_as_int(merged.get("referral_bonus_downloads"), 3), 0), 100),
        referral_commission_percent=min(max(_as_int(merged.get("referral_commission_percent"), 10), 0), 50),
        referral_renew_commission_enabled=_as_bool(merged.get("referral_renew_commission_enabled"), False),
        referral_partner_tiers_enabled=_as_bool(merged.get("referral_partner_tiers_enabled"), False),
        referral_partner_only_paying=_as_bool(merged.get("referral_partner_only_paying"), True),
        referral_partner_tiers=sanitize_partner_tiers(merged.get("referral_partner_tiers")),
        loyalty_enabled=_as_bool(merged.get("loyalty_enabled"), True),
        loyalty_tiers=sanitize_loyalty_tiers(merged.get("loyalty_tiers")),
        flash_sale_enabled=_as_bool(merged.get("flash_sale_enabled"), False),
        flash_sale_discount_pct=min(max(_as_int(merged.get("flash_sale_discount_pct"), 0), 0), 80),
        flash_sale_title=str(merged.get("flash_sale_title") or "").strip()[:64],
        flash_sale_ends_at=str(merged.get("flash_sale_ends_at") or "").strip()[:48],
        flash_sale_min_price_toman=max(0, _as_int(merged.get("flash_sale_min_price_toman"), 0)),
        wallet_bonus_enabled=_as_bool(merged.get("wallet_bonus_enabled"), False),
        wallet_bonus_percent=min(max(_as_int(merged.get("wallet_bonus_percent"), 0), 0), 100),
        wallet_bonus_min_amount=max(0, _as_int(merged.get("wallet_bonus_min_amount"), 0)),
        wallet_bonus_ends_at=str(merged.get("wallet_bonus_ends_at") or "").strip()[:48],
        tutorial_channel_url=str(merged.get("tutorial_channel_url") or "").strip()[:255],
        visual_tutorials=sanitize_visual_tutorials(merged.get("visual_tutorials")),
        telegram_proxies=sanitize_telegram_proxies(merged.get("telegram_proxies")),
        warp_proxy_url=str(merged.get("warp_proxy_url") or "").strip()[:255],
        outbound_proxy_url=str(merged.get("outbound_proxy_url") or "").strip()[:255],
        opera_proxy_url=str(merged.get("opera_proxy_url") or "").strip()[:255],
        psiphon_proxy_url=str(merged.get("psiphon_proxy_url") or "").strip()[:255],
        windscribe_proxy_url=str(merged.get("windscribe_proxy_url") or "").strip()[:255],
        nordvpn_proxy_url=str(merged.get("nordvpn_proxy_url") or "").strip()[:255],
        hideme_proxy_url=str(merged.get("hideme_proxy_url") or "").strip()[:255],
        hideme2_proxy_url=str(merged.get("hideme2_proxy_url") or "").strip()[:255],
        lantern_proxy_url=str(merged.get("lantern_proxy_url") or "").strip()[:255],
        geph_proxy_url=str(merged.get("geph_proxy_url") or "").strip()[:255],
        cobalt_api_url=str(merged.get("cobalt_api_url") or "").strip()[:500],
        piped_api_url=str(merged.get("piped_api_url") or "https://pipedapi.kavin.rocks").strip()[:500],
        ytdlp_sleep_requests=min(max(_as_float(merged.get("ytdlp_sleep_requests"), 0.75), 0.0), 5.0),
        proxy_cooldown_seconds=min(max(_as_int(merged.get("proxy_cooldown_seconds"), 300), 30), 7200),
        canary_alerts_enabled=_as_bool(merged.get("canary_alerts_enabled"), False),
        toncenter_api_key=str(merged.get("toncenter_api_key") or "").strip()[:255],
        reseller_fee_toman=max(0, _as_int(merged.get("reseller_fee_toman"), 500)),
        gift_drop_price_per_download_toman=max(0, _as_int(merged.get("gift_drop_price_per_download_toman"), 500)),
        audd_api_token=str(merged.get("audd_api_token") or "").strip()[:255],
        whisper_api_url=str(merged.get("whisper_api_url") or "https://api.openai.com/v1/audio/transcriptions").strip()[:500],
        whisper_api_key=str(merged.get("whisper_api_key") or "").strip()[:255],
        whisper_model=str(merged.get("whisper_model") or "whisper-1").strip()[:64] or "whisper-1",
        llm_api_url=str(merged.get("llm_api_url") or "https://api.openai.com/v1/chat/completions").strip()[:500],
        llm_api_key=str(merged.get("llm_api_key") or "").strip()[:255],
        llm_model=str(merged.get("llm_model") or "gpt-4o-mini").strip()[:64] or "gpt-4o-mini",
        pexels_api_key=str(merged.get("pexels_api_key") or "").strip()[:255],
        unsplash_api_key=str(merged.get("unsplash_api_key") or "").strip()[:255],
        pixabay_api_key=str(merged.get("pixabay_api_key") or "").strip()[:255],
        freesound_api_key=str(merged.get("freesound_api_key") or "").strip()[:255],
        winback_discount_percent=min(max(_as_int(merged.get("winback_discount_percent"), 25), 1), 90),
        winback_churn_days=min(max(_as_int(merged.get("winback_churn_days"), 7), 1), 365),
        winback_cooldown_days=min(max(_as_int(merged.get("winback_cooldown_days"), 30), 1), 365),
        winback_coupon_hours=min(max(_as_int(merged.get("winback_coupon_hours"), 24), 1), 720),
        min_transfer_toman=max(0, _as_int(merged.get("min_transfer_toman"), 5_000)),
        min_packet_per_person_toman=max(0, _as_int(merged.get("min_packet_per_person_toman"), 5_000)),
        adult_auto_delete_seconds=min(max(_as_int(merged.get("adult_auto_delete_seconds"), 30), 5), 3600),
        custom_plan_base_toman=max(0, _as_int(merged.get("custom_plan_base_toman"), 15_000)),
        custom_plan_per_daily_dl_toman=max(0, _as_int(merged.get("custom_plan_per_daily_dl_toman"), 1_000)),
        custom_plan_per_100mb_toman=max(0, _as_int(merged.get("custom_plan_per_100mb_toman"), 2_000)),
        custom_plan_4k_toman=max(0, _as_int(merged.get("custom_plan_4k_toman"), 25_000)),
        custom_plan_ai_toman=max(0, _as_int(merged.get("custom_plan_ai_toman"), 30_000)),
        ai_whisper_cost_per_min_toman=max(0, _as_int(merged.get("ai_whisper_cost_per_min_toman"), 400)),
        ai_llm_cost_per_1k_tok_toman=max(0, _as_int(merged.get("ai_llm_cost_per_1k_tok_toman"), 50)),
        ai_free_monthly_budget_toman=max(0, _as_int(merged.get("ai_free_monthly_budget_toman"), 10_000)),
        off_peak_enabled=_as_bool(merged.get("off_peak_enabled"), True),
        off_peak_start_hour=min(max(_as_int(merged.get("off_peak_start_hour"), 2), 0), 23),
        off_peak_end_hour=min(max(_as_int(merged.get("off_peak_end_hour"), 7), 0), 23),
    )


_RUNTIME_STORE_CACHE: tuple[Any, StoreSettings] | None = None


_SETTINGS_REDIS_KEY = "mediapulse:store_settings_snapshot"


async def _publish_settings_snapshot_redis(settings_obj: StoreSettings) -> None:
    """Mirror updated StoreSettings snapshot into Redis so bot and ARQ workers stay synchronized."""
    import json

    redis_url = get_settings().REDIS_URL
    if not redis_url:
        return
    try:
        from redis.asyncio import from_url as redis_from_url

        client = redis_from_url(redis_url, decode_responses=True)
        try:
            await client.set(_SETTINGS_REDIS_KEY, json.dumps(settings_obj.to_dict()), ex=3600)
        finally:
            await client.aclose()
    except Exception:
        pass


async def refresh_cached_store_settings_from_redis(redis_client=None) -> StoreSettings | None:
    """Pull latest StoreSettings snapshot from Redis into this process's runtime cache."""
    import json

    global _RUNTIME_STORE_CACHE
    raw: str | None = None
    try:
        if redis_client is not None:
            raw = await redis_client.get(_SETTINGS_REDIS_KEY)
        else:
            redis_url = get_settings().REDIS_URL
            if not redis_url:
                return None
            from redis.asyncio import from_url as redis_from_url

            tmp = redis_from_url(redis_url, decode_responses=True)
            try:
                raw = await tmp.get(_SETTINGS_REDIS_KEY)
            finally:
                await tmp.aclose()
        if not raw:
            return None
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            return None
        coerced = _coerce_store_settings(parsed)
        _RUNTIME_STORE_CACHE = (get_settings(), coerced)
        return coerced
    except Exception:
        return None


def get_cached_store_settings() -> StoreSettings:
    """Return latest DB-backed StoreSettings snapshot for sync/no-session callers, or .env defaults."""
    env = get_settings()
    if _RUNTIME_STORE_CACHE is not None and _RUNTIME_STORE_CACHE[0] is env:
        return _RUNTIME_STORE_CACHE[1]
    return _coerce_store_settings(_defaults_from_env())


async def get_store_settings(session: AsyncSession) -> StoreSettings:
    """Load runtime store settings merged over .env defaults."""
    global _RUNTIME_STORE_CACHE
    env = get_settings()
    base = _defaults_from_env()
    stored = await AppSettingRepository(session).get(STORE_SETTINGS_KEY, default={})
    if isinstance(stored, dict):
        base.update({k: v for k, v in stored.items() if v is not None or k.startswith("topic_") or k == "archive_topic_id"})
    coerced = _coerce_store_settings(base)
    _RUNTIME_STORE_CACHE = (env, coerced)
    return coerced


def validate_store_settings_payload(body: dict[str, Any], prev: StoreSettings) -> str | None:
    """Validate numeric bounds, timezone, min<=max constraints, and wallet formats."""
    parsed_nums: dict[str, int] = {}
    for key, (lo, hi, label) in _NUMERIC_BOUNDS.items():
        if key not in body or body[key] is None or str(body[key]).strip() == "":
            continue
        raw = body[key]
        if isinstance(raw, bool):
            return f"مقدار «{label}» نامعتبر است."
        try:
            val = int(str(raw).strip()) if not isinstance(raw, int) else raw
        except (TypeError, ValueError):
            return f"مقدار «{label}» باید عدد صحیح باشد."
        if val < lo or val > hi:
            return f"مقدار «{label}» باید بین {lo:,} تا {hi:,} باشد."
        parsed_nums[key] = val

    eff_min = parsed_nums.get("topup_min_amount", prev.topup_min_amount)
    eff_max = parsed_nums.get("topup_max_amount", prev.topup_max_amount)
    if eff_max > 0 and eff_min > eff_max:
        return "حداقل مبلغ شارژ نمی‌تواند از حداکثر مبلغ شارژ بیشتر باشد."

    if "timezone" in body and body["timezone"]:
        try:
            ZoneInfo(str(body["timezone"]).strip())
        except Exception:
            return "منطقه زمانی انتخاب‌شده معتبر نیست."

    for coin, field_name in (("TON", "ton_wallet_address"), ("TRX", "trx_wallet_address")):
        if field_name in body and str(body[field_name] or "").strip():
            if not validate_wallet_address(coin, str(body[field_name])):
                return f"فرمت آدرس کیف پول {coin} معتبر نیست."

    for iso_field, label in (
        ("flash_sale_ends_at", "پایان تخفیف ویژه"),
        ("wallet_bonus_ends_at", "پایان بونوس کیف پول"),
    ):
        if iso_field in body and str(body[iso_field] or "").strip():
            raw_iso = str(body[iso_field]).strip().replace("Z", "+00:00")
            try:
                datetime.fromisoformat(raw_iso)
            except ValueError:
                return f"فرمت تاریخ/ساعت «{label}» باید ISO معتبر باشد."

    return None


async def update_store_settings(session: AsyncSession, body: dict[str, Any]) -> tuple[StoreSettings, list[str]]:
    """Validate, merge, and persist store settings in AppSetting."""
    prev = await get_store_settings(session)
    err = validate_store_settings_payload(body, prev)
    if err:
        raise ValueError(err)

    repo = AppSettingRepository(session)
    stored = await repo.get(STORE_SETTINGS_KEY, default={})
    merged = _defaults_from_env()
    if isinstance(stored, dict):
        merged.update(stored)

    allowed_keys = set(StoreSettings.__dataclass_fields__.keys())
    for k, v in body.items():
        if k not in allowed_keys:
            continue
        if k in TOPIC_FIELD_MAP.values() or k == "archive_topic_id":
            merged[k] = _as_opt_int(v, None)
        elif k == "admin_roles":
            merged[k] = parse_admin_roles(v)
        elif k == "platform_maintenance_targets":
            merged[k] = [str(x).strip().lower() for x in (v or []) if str(x).strip()] if isinstance(v, list) else []
        else:
            merged[k] = v

    # Keep master crypto_enabled synchronized when admin enables TON/TRX, unless explicitly turned off
    coerced = _coerce_store_settings(merged)
    explicit_crypto_off = "crypto_enabled" in body and not coerced.crypto_enabled
    if not explicit_crypto_off and (coerced.ton_enabled or coerced.trx_enabled):
        coerced.crypto_enabled = True

    await repo.set(STORE_SETTINGS_KEY, coerced.to_dict())
    global _RUNTIME_STORE_CACHE
    _RUNTIME_STORE_CACHE = (get_settings(), coerced)
    await _publish_settings_snapshot_redis(coerced)

    warnings: list[str] = []
    if coerced.card_auto_enabled and not coerced.sms_webhook_secret:
        warnings.append("کارت‌به‌کارت پیامکی فعال است اما کلید امنیتی وب‌هوک تنظیم نشده است.")
    if coerced.join_gate_enabled and not coerced.join_gate_channel:
        warnings.append("عضویت اجباری فعال است اما آیدی کانال وارد نشده است.")

    return coerced, warnings


async def resolve_topic_id(session: AsyncSession | None, topic_attr: str) -> int | None:
    """Resolve an admin forum topic ID from DB StoreSettings with .env fallback."""
    env_val = getattr(get_settings(), topic_attr, None)
    if session is None:
        return env_val
    field_name = TOPIC_FIELD_MAP.get(topic_attr)
    if not field_name:
        return env_val
    store = await get_store_settings(session)
    val = getattr(store, field_name, None)
    return val if val is not None else env_val


def get_active_flash_sale(store: StoreSettings) -> dict[str, Any]:
    """Return active global Flash Sale details if enabled and not expired."""
    active = bool(
        store.flash_sale_enabled
        and store.flash_sale_discount_pct > 0
        and is_iso_future(store.flash_sale_ends_at)
    )
    return {
        "active": active,
        "discount_pct": store.flash_sale_discount_pct if active else 0,
        "title": store.flash_sale_title or "فروش ویژه",
        "ends_at": store.flash_sale_ends_at or None,
        "min_price_toman": store.flash_sale_min_price_toman,
    }


def get_active_wallet_bonus(store: StoreSettings) -> dict[str, Any]:
    """Return active Wallet Happy Hour deposit bonus details if enabled and not expired."""
    active = bool(
        store.wallet_bonus_enabled
        and store.wallet_bonus_percent > 0
        and is_iso_future(store.wallet_bonus_ends_at)
    )
    return {
        "active": active,
        "percent": store.wallet_bonus_percent if active else 0,
        "min_amount": store.wallet_bonus_min_amount,
        "ends_at": store.wallet_bonus_ends_at or None,
    }


async def apply_wallet_topup_bonus(
    session: AsyncSession,
    telegram_id: int,
    deposit_amount: int,
    reference: str,
) -> int:
    """Credit Wallet Happy Hour bonus if active and deposit meets minimum threshold."""
    from bot.db.repositories.wallet_repo import WalletRepository

    if deposit_amount <= 0:
        return 0
    store = await get_store_settings(session)
    bonus_info = get_active_wallet_bonus(store)
    if not bonus_info["active"] or deposit_amount < int(bonus_info["min_amount"]):
        return 0
    pct = int(bonus_info["percent"])
    bonus_toman = (deposit_amount * pct) // 100
    if bonus_toman <= 0:
        return 0
    await WalletRepository(session).adjust_balance(
        telegram_id,
        bonus_toman,
        kind="wallet_bonus",
        reference=f"bonus:{reference}",
        note=f"🎁 هدیه {pct}% ساعت طلایی شارژ",
    )
    return bonus_toman


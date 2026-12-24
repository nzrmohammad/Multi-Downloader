export interface UserInfo {
  telegram_id: number;
  username: string | null;
  full_name: string | null;
  phone_number: string | null;
  phone_verified: boolean;
  email?: string | null;
  is_age_verified?: boolean;
  created_at?: string | null;
  language: "fa" | "en";
  presets: {
    auto_best?: boolean;
    strip_caption?: boolean;
    privacy_clean?: boolean;
    auto_split?: boolean;
    watermark_text?: string;
    caption_template?: string;
    recovery_alerts?: string[];
    strip_source_links?: boolean;
    data_saver?: boolean;
    platform_defaults?: Record<string, string>;
    overlay_logo_path?: string;
    intro_clip_path?: string;
    outro_clip_path?: string;
    export_webhook_url?: string;
    cloud_sync_url?: string;
    auto_renew_wallet?: boolean;
    quiet_hours?: { enabled: boolean; start_hour: number; end_hour: number };
  };
  ui_preferences: {
    theme?: "dark" | "light";
    accent?: string;
    font?: "vazirmatn" | "handwriting";
    density?: "normal" | "compact";
    skin?: "default" | "aurora" | "amoled" | "sunset" | "paper" | "midnight";
    card_style?: "glass" | "solid";
    glass_level?: "clear" | "balanced" | "frosted";
    text_scale?: "sm" | "md" | "lg";
    reduce_motion?: boolean;
    wallet_card_3d?: boolean;
    wallet_card_color?: string;
    quota_style?: "ring" | "compact";
    quota_mode?: "remaining" | "used";
    badge_side?: "auto" | "left" | "right";
  };
}

export interface Entitlements {
  plan_name: string;
  is_paid: boolean;
  daily_quota: number;
  used_today: number;
  remaining_today: number | null;
  extra_quota_balance?: number;
  max_file_mb: number;
  max_quality: string;
  allow_playlist: boolean;
  allow_format_convert: boolean;
  allow_private_ig: boolean;
  allow_ai_tools?: boolean;
  priority_queue: boolean;
  is_team_member?: boolean;
  happy_hour_active?: boolean;
  happy_hour_mode?: string;
  expires_at: string | null;
}

export interface LedgerItem {
  id: number;
  delta: number;
  balance_after: number;
  kind: string;
  note: string | null;
  created_at: string;
}

export interface WalletInfo {
  balance: number;
  card_enabled?: boolean;
  card_number: string;
  card_holder: string;
  bank_name: string | null;
  card_graphical_view_enabled?: boolean;
  card_template?: string;
  card_blubank_color?: string;
  card_require_phone_verification?: boolean;
  card_manual_receipt_enabled?: boolean;
  min_topup: number;
  max_topup: number;
  stars_enabled?: boolean;
  stars_rate_toman?: number;
  crypto_coins?: { coin: string; rate_toman: number; address: string }[];
  ledger: LedgerItem[];
}

export interface PlanItem {
  id: number;
  slug: string;
  name_fa: string;
  name_en: string;
  description_fa: string;
  description_en?: string;
  price_toman: number;
  duration_days: number;
  daily_quota: number;
  max_file_mb: number;
  max_quality: string;
  allow_playlist?: boolean;
  allow_format_convert?: boolean;
  allow_private_ig: boolean;
  allow_ai_tools?: boolean;
  priority_queue: boolean;
  max_purchases?: number | null;
  purchases_count?: number;
  remaining_stock?: number | null;
  badge_text?: string | null;
  original_price_toman?: number | null;
  sale_ends_at?: string | null;
}

export interface BirthdayInfo {
  birth_date: string | null;
  days_until: number | null;
  is_today: boolean;
  reward_enabled: boolean;
  gift_claimed: boolean;
  bonus_downloads: number;
  discount_percent: number;
  wallet_bonus_toman: number;
  today_coupon: string | null;
}

export interface ProviderItem {
  platform_id: string;
  display_name: string;
  accent_color: string;
  is_enabled: boolean;
  health_status?: "healthy" | "degraded" | "down";
  requires_age_verification?: boolean;
  capabilities?: {
    supports_video?: boolean;
    supports_audio?: boolean;
    supports_playlist?: boolean;
    supports_auth_options?: boolean;
    supported_formats?: string[];
  };
}

export interface AddonPackItem {
  id: number;
  slug: string;
  name_fa: string;
  name_en?: string;
  downloads_count: number;
  price_toman: number;
}

export interface ResellerKeyItem {
  id: number;
  name: string;
  key_prefix: string;
  requests_count: number;
  is_active: boolean;
  brand_name?: string;
  brand_logo_url?: string;
  brand_accent?: string;
  custom_domain?: string;
}

export interface AdminAnalytics {
  total_users: number;
  active_subscriptions: number;
  total_order_revenue_toman: number;
  approved_topups_toman: number;
  period_downloads: number;
  period_traffic_bytes: number;
  daily_series: { date: string; count: number }[];
  top_platforms: { platform: string; count: number }[];
  disk_free_gb: number;
  disk_used_pct: number;
}

export interface DashboardShareItem {
  id?: string;
  label: string;
  count: number;
  amount?: number;
  bytes?: number;
}

export interface DashboardConsumerItem {
  telegram_id: number;
  label: string;
  downloads: number;
  bytes: number;
}

export interface AdminDashboardAnalytics {
  kpis: {
    total_users: number;
    active_subscriptions: number;
    total_downloads: number;
    total_traffic_bytes: number;
    sales_today_toman: number;
    sales_30d_toman: number;
    topups_30d_toman: number;
    pending_topups_count: number;
    cache_hits: number;
    cache_saved_bytes: number;
  };
  sales_7d: { date: string; amount: number; count: number }[];
  sales_30d: { date: string; amount: number; count: number }[];
  plan_share: DashboardShareItem[];
  payment_methods: DashboardShareItem[];
  peak_hours: {
    today: { hour: string; count: number; bytes: number }[];
    yesterday: { hour: string; count: number; bytes: number }[];
    peak_today: string;
    peak_yesterday: string;
  };
  users_vs_renewals_7d: { date: string; new_users: number; renewals: number }[];
  platform_share: DashboardShareItem[];
  renewal_stats: {
    rate_pct: number;
    renewed_users: number;
    paying_users: number;
    expired_count: number;
  };
  risk_stats: {
    risk_users_count: number;
    banned_count: number;
    failed_24h_users: { telegram_id: number; label: string; failed: number; total: number }[];
  };
  traffic_7d: { date: string; bytes: number; downloads: number }[];
  media_share: DashboardShareItem[];
  top_consumers: {
    daily: DashboardConsumerItem[];
    night: DashboardConsumerItem[];
    days_7: DashboardConsumerItem[];
    days_30: DashboardConsumerItem[];
  };
}

export interface ReferralSummary {
  telegram_id: number;
  invite_link: string;
  invited_count: number;
  paying_invited_count?: number;
  commission_earned_toman: number;
  bonus_downloads_per_invite: number;
  commission_percent: number;
  partner_tiers_enabled?: boolean;
  partner_tiers?: { min_invites: number; percent: number; active?: boolean }[];
  partner_tier_label?: string | null;
  referral_enabled?: boolean;
  milestones?: { target: number; bonus_downloads: number; reached: boolean; claimed: boolean }[];
}

export interface SponsorItem {
  id: string;
  title: string;
  chat_id: string;
  invite_link: string;
}

export interface GiftCodeItem {
  id: number;
  code: string;
  bonus_downloads: number;
  bonus_days: number;
  max_uses: number;
  used_count: number;
  is_active: boolean;
  expires_at?: string | null;
  created_at?: string | null;
}

export interface ReferralLeaderboardItem {
  telegram_id: number;
  name: string;
  invited_count: number;
}

export interface LoyaltyInfo {
  enabled?: boolean;
  tier: string;
  label_fa: string;
  label_en: string;
  discount_percent: number;
  points: number;
  downloads_count: number;
  next_target_points: number | null;
}

export interface FlashSaleBanner {
  active: boolean;
  discount_pct: number;
  min_price_toman: number;
  title: string;
  ends_at: string;
}

export interface WalletBonusBanner {
  active: boolean;
  percent: number;
  min_amount: number;
  ends_at: string;
}

export interface VisualTutorialItem {
  id: string;
  title: string;
  tag: string;
  description: string;
  image_url: string;
  active: boolean;
}

export interface TelegramProxyItem {
  id: string;
  title: string;
  url: string;
  active: boolean;
}

export interface TeamMemberItem {
  id: number;
  telegram_id: number;
  name: string;
}

export interface StreakMilestone {
  days: number;
  downloads: number;
  coupon_percent: number;
  reached: boolean;
}

export interface StreakInfo {
  days: number;
  best: number;
  last_date: string | null;
  next_milestone: number;
  next_reward_downloads: number;
  claimed_milestones: number[];
  latest_coupon?: string | null;
  milestones: StreakMilestone[];
}

export interface WheelPrizeItem {
  index: number;
  id: string;
  icon: string;
  reward_type: "bonus_downloads" | "wallet_toman";
  reward_value: number;
  short_fa: string;
  short_en: string;
  label_fa: string;
  label_en: string;
}

export interface WheelWinInfo {
  prize_index: number;
  reward_type: string;
  reward_value: number;
  label: string;
}

export interface WheelQuestItem {
  id: string;
  title_fa: string;
  title_en: string;
  progress: number;
  target: number;
  done: boolean;
}

export interface WheelStatusPayload {
  can_spin: boolean;
  next_spin_seconds: number;
  prizes: WheelPrizeItem[];
  today_win: WheelWinInfo | null;
  weekly_quests?: WheelQuestItem[];
}

export interface MePayload {
  ok: boolean;
  app_name: string;
  store_logo_url?: string;
  invoice_company_name?: string;
  support_contact?: string;
  support_direct_enabled?: boolean;
  history_page_size?: number;
  bot_username?: string;
  is_admin: boolean;
  admin_role?: "superadmin" | "finance" | "support" | null;
  adult_enabled?: boolean;
  user: UserInfo;
  entitlements: Entitlements;
  wallet: WalletInfo;
  plans: PlanItem[];
  providers: ProviderItem[];
  addon_packs?: AddonPackItem[];
  reseller_keys?: ResellerKeyItem[];
  referral?: ReferralSummary;
  loyalty?: LoyaltyInfo;
  streak?: StreakInfo;
  birthday?: BirthdayInfo;
  flash_sale?: FlashSaleBanner;
  wallet_bonus?: WalletBonusBanner;
  ai_summarize_enabled?: boolean;
  tutorial_channel_url?: string;
  visual_tutorials?: VisualTutorialItem[];
  telegram_proxies?: TelegramProxyItem[];
  team_members?: TeamMemberItem[];
  system_status?: {
    maintenance_mode: boolean;
    maintenance_message: string;
    maintenance_eta: string;
    drain_mode: boolean;
    invite_only: boolean;
    invite_authorized: boolean;
    vip_only_mode: boolean;
    platform_maintenance_enabled?: boolean;
    platform_maintenance_targets?: string[];
    platform_maintenance_message?: string;
  };
}

export interface PlaylistEntry {
  id: string;
  title: string;
  url: string;
  duration_sec: number | null;
  thumbnail_url: string | null;
}

export interface AnalyzedMedia {
  ok: boolean;
  platform: string;
  display_name: string;
  accent_color: string;
  media_id: string;
  title: string;
  author: string;
  thumbnail_url: string | null;
  duration_sec: number | null;
  is_playlist?: boolean;
  requires_auth: boolean;
  entries?: PlaylistEntry[];
  qualities: { id: string; label: string; ext: string; filesize_mb?: number | null; is_exact_size?: boolean; allowed: boolean }[];
  formats: string[];
}

export interface MusicSearchHit {
  id: string;
  title: string;
  artist: string;
  duration_sec: number | null;
  thumbnail_url: string | null;
  url: string;
  kind?: string;
}

export interface TrendingItem {
  platform: string;
  source_url: string;
  title: string;
  thumbnail_url: string | null;
  count: number;
}

export interface ScheduledPostItem {
  id: number;
  target_chat_id: string;
  job_uid: string;
  caption: string;
  publish_at: string;
  status: string;
}

export interface ProxyItem {
  id: string;
  url: string;
  label: string;
  source?: string;
  is_active: boolean;
  healthy: boolean;
  latency_ms: number | null;
  failures: number;
  last_error?: string;
}

export interface ServerTelemetry {
  cpu_cores: number;
  load_1m: number | null;
  ram_used_mb: number;
  ram_total_mb: number;
  disk_free_gb: number;
  disk_used_pct: number;
  temp_dir_mb: number;
  redis_connected: boolean;
}

export interface SupportTicketItem {
  id: number;
  user_telegram_id?: number;
  subject: string;
  message: string;
  admin_reply: string | null;
  status: string;
  created_at: string;
}

export interface WatchSubscriptionItem {
  id: number;
  platform: string;
  source_url: string;
  label: string;
  target_format: string;
  target_chat_id?: string;
  require_moderation?: boolean;
  auto_translate?: boolean;
  digest_mode?: boolean;
  interval_hours: number;
  filters?: {
    min_duration_sec?: number;
    max_duration_sec?: number;
    keyword_filter?: string;
    ig_watch_posts?: boolean;
    ig_watch_stories?: boolean;
    ig_notify_live?: boolean;
    ig_notify_bio?: boolean;
    ig_notify_only?: boolean;
    ig_custom_alert?: string;
  };
  last_run_at: string | null;
  next_run_at: string;
}

export interface HappyHourConfig {
  enabled: boolean;
  start_hour: number;
  end_hour: number;
  mode: "free" | "half";
}

export interface BackupPreviewInfo {
  schema_version: number;
  app: string;
  exported_at: string | null;
  checksum_verified: boolean;
  total_records: number;
  counts: Record<string, number>;
}

export interface AdminAuditLogItem {
  id: number;
  admin_telegram_id: number;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DownloadJobItem {
  job_uid: string;
  platform: string;
  title: string;
  source_url: string;
  thumbnail_url: string | null;
  quality: string;
  target_format: string;
  media_type?: string | null;
  status: string;
  progress: number;
  file_size_bytes: number;
  has_file_id: boolean;
  error_message: string | null;
  admin_error?: string | null;
  queue_position?: number | null;
  is_priority?: boolean;
  from_cache?: boolean;
  defer_until?: string | null;
  duration_sec?: number | null;
  original_size_bytes?: number | null;
  tags?: string[];
  created_at: string;
}

export interface LibraryCollectionItem {
  id: number;
  name: string;
  job_uids: string[];
  is_public?: boolean;
  share_slug?: string | null;
  upvotes?: number;
}

export interface CommunityMixItem {
  id: number;
  name: string;
  items_count: number;
  share_slug: string | null;
  upvotes: number;
  voted: boolean;
}

export interface ChannelBridgeItem {
  id: number;
  source_chat_id: string;
  target_chat_id: string;
  caption_template: string;
  strip_links: boolean;
  delay_minutes: number;
  forwarded_count: number;
  is_active: boolean;
}

export interface GroupConfigItem {
  chat_id: number;
  allowed_platforms: string[];
  max_file_mb: number;
  vip_only: boolean;
  admin_tag: string;
  is_enabled: boolean;
}

export interface AdminQueueJobItem {
  job_uid: string;
  user_telegram_id: number;
  platform: string;
  title: string;
  status: string;
  progress: number;
  error_message: string | null;
  created_at: string;
}

export interface ProxyLatencySample {
  ts: string;
  proxy_id: string;
  label: string;
  healthy: boolean;
  latency_ms: number;
}

export interface GiftDropItem {
  id: number;
  code: string;
  downloads_per_claim: number;
  max_claims: number;
  claimed_count: number;
  is_active: boolean;
  share_url: string;
}

export interface UserBadgeItem {
  id: string;
  title_fa: string;
  title_en: string;
  icon: string;
  progress: number;
  target: number;
  earned: boolean;
}

export interface UserReportDailyPoint {
  date: string;
  iso_date?: string;
  count: number;
  completed?: number;
  failed?: number;
  bytes?: number;
  top_platform?: string | null;
}

export interface UserReportHourlyPoint {
  hour: number;
  label: string;
  count: number;
  completed: number;
  failed: number;
  bytes: number;
}

export interface UserReportPayload {
  days?: number;
  total_downloads: number;
  completed_downloads: number;
  failed_downloads: number;
  period_downloads?: number;
  period_completed?: number;
  period_failed?: number;
  period_bytes?: number;
  period_success_rate_pct?: number;
  period_avg_bytes?: number;
  period_largest_bytes?: number;
  period_top_platforms?: { platform: string; count: number; completed?: number; bytes: number }[];
  period_formats?: { format: string; count: number }[];
  period_media_ratio?: { video: number; audio: number; image: number };
  period_peak_hour?: string | null;
  prev_period_downloads?: number;
  prev_period_completed?: number;
  prev_period_bytes?: number;
  success_rate_pct: number;
  total_bytes: number;
  streak_days: number;
  streak_best: number;
  invited_count: number;
  daily_series: UserReportDailyPoint[];
  hourly_series?: UserReportHourlyPoint[];
  top_platforms: { platform: string; count: number; bytes: number }[];
  badges: UserBadgeItem[];
}

export interface ReportsHubSlot {
  label: string;
  count: number;
  completed: number;
  failed: number;
  bytes: number;
  top_platform: string | null;
}

export interface ReportsHubPlatformRow {
  platform: string;
  count: number;
  completed: number;
  bytes: number;
}

export interface ReportsHubDaySummary {
  date_label: string;
  iso_date: string;
  count: number;
  completed: number;
  failed: number;
  bytes: number;
  slots_2h: ReportsHubSlot[];
  platforms: ReportsHubPlatformRow[];
}

export interface ReportsHubWeekDay {
  iso_date: string;
  short_fa: string;
  short_en: string;
  full_fa: string;
  full_en: string;
  count: number;
  completed: number;
  failed: number;
  bytes: number;
  top_platform: string | null;
}

export interface ReportsHubPeakBucket {
  series: { hour: number; label: string; count: number; bytes: number }[];
  peak_label: string | null;
  peak_count: number;
  peak_bytes: number;
}

export interface ReportsHubTimeOfDayItem {
  id: "night" | "morning" | "afternoon" | "evening";
  count: number;
  bytes: number;
  pct: number;
}

export interface ReportsHubLeaderboardBucket {
  rank: number | null;
  total_participants: number;
  my_bytes: number;
  my_count: number;
  entries: { masked_name: string; bytes: number; count: number; is_me: boolean }[];
}

export interface UserReportsHubPayload {
  today: ReportsHubDaySummary;
  yesterday: ReportsHubDaySummary;
  weekly: {
    count: number;
    completed: number;
    failed: number;
    bytes: number;
    peak_day: ReportsHubWeekDay | null;
    days: ReportsHubWeekDay[];
    platforms: ReportsHubPlatformRow[];
  };
  monthly: {
    month_offset: number;
    month_label_fa: string;
    month_label_en: string;
    prev_label_fa: string;
    prev_label_en: string;
    next_label_fa: string;
    next_label_en: string;
    is_current: boolean;
    can_go_next: boolean;
    count: number;
    completed: number;
    failed: number;
    bytes: number;
    weeks: {
      index: number;
      iso_date: string;
      count: number;
      completed: number;
      failed: number;
      bytes: number;
      top_platform: string | null;
    }[];
    platforms: ReportsHubPlatformRow[];
  };
  analytics: {
    peak_hours: {
      today: ReportsHubPeakBucket;
      yesterday: ReportsHubPeakBucket;
      combined: ReportsHubPeakBucket;
    };
    time_of_day: {
      today: ReportsHubTimeOfDayItem[];
      yesterday: ReportsHubTimeOfDayItem[];
      combined: ReportsHubTimeOfDayItem[];
    };
    forecast: {
      avg_3d_count: number;
      avg_3d_bytes: number;
      all_time_count: number;
      all_time_bytes: number;
      success_rate_pct: number;
      streak_days: number;
      streak_best: number;
      daily_quota: number;
      used_today: number;
      remaining_today: number | null;
      extra_quota_balance: number;
      expires_at: string | null;
    };
    cache_savings?: {
      cached_count: number;
      saved_bytes: number;
      hit_rate_pct: number;
    };
    leaderboard: {
      daily: ReportsHubLeaderboardBucket;
      yesterday: ReportsHubLeaderboardBucket;
      "7d": ReportsHubLeaderboardBucket;
      "30d": ReportsHubLeaderboardBucket;
      monthly: ReportsHubLeaderboardBucket;
    };
  };
}

export interface AdminDetailedReport extends AdminAnalytics {
  platform_breakdown: {
    platform: string;
    total: number;
    done: number;
    failed: number;
    success_rate_pct: number;
    total_bytes: number;
  }[];
  cache_savings: {
    cached_entries: number;
    total_cache_hits: number;
    saved_bytes_estimate: number;
    top_cached: { platform: string; title: string; hits: number }[];
  };
  revenue_breakdown: {
    orders_toman: number;
    topups_toman: number;
    crypto_paid_count: number;
    crypto_toman: number;
  };
  top_users: { telegram_id: number; downloads: number; bytes: number }[];
  size_accuracy?: { platform: string; samples: number; avg_error_pct: number }[];
  provider_timeline_24h?: { platform: string; slots: ("ok" | "warn" | "down" | "idle")[] }[];
}

export interface AdminOverview {
  ok: boolean;
  total_users: number;
  platform_stats: { platform: string; total: number }[];
  providers: ProviderItem[];
  ig_sessions: {
    id: number;
    label: string;
    platform?: string;
    username: string;
    proxy_url: string | null;
    status: string;
    request_count: number;
    max_daily_requests?: number;
    used_today?: number;
    min_interval_seconds?: number;
    failure_count: number;
    last_error: string | null;
  }[];
  tg_userbots: {
    id: number;
    label: string;
    phone_hint: string | null;
    status: string;
  }[];
  pending_topups: {
    id: number;
    user_telegram_id: number;
    amount: number;
    method: string;
    tracking_code: string | null;
    created_at: string;
  }[];
}

export interface ChannelBundleItem {
  id: string;
  title_fa: string;
  title_en: string;
  desc_fa: string;
  feeds: { label: string; url: string; interval_hours: number }[];
}

export interface PendingModerationItem {
  id: number;
  target_chat_id: string;
  platform: string;
  title: string;
  source_url: string;
  created_at: string;
}

export interface AccessInviteItem {
  code: string;
  max_uses: number;
  used_count: number;
  is_active: boolean;
}

export interface WaitlistEntry {
  user_telegram_id: number;
  status: string;
  note: string;
  created_at: string;
}

export interface SystemAccessPolicy {
  maintenance_mode: boolean;
  maintenance_message: string;
  maintenance_eta: string;
  drain_mode: boolean;
  invite_only: boolean;
  vip_only_mode: boolean;
  antispam_cooldown_sec: number;
  global_webhook_url: string;
}

export interface UserGiftItem {
  id: number;
  code: string;
  gift_type: "wallet_credit" | "plan" | "group_packet";
  delivery_mode: "direct" | "link" | "packet";
  recipient_telegram_id: number | null;
  plan_id: number | null;
  amount_toman: number;
  max_claims: number;
  claimed_count: number;
  split_mode: "equal" | "random";
  status: string;
  note: string;
  share_url: string;
  created_at: string;
}

export type AdminRoleId = "superadmin" | "finance" | "support";

export interface PartnerTierConfig {
  min_invites: number;
  percent: number;
}

export interface LoyaltyTierConfig {
  id: string;
  label_fa: string;
  label_en: string;
  min_points: number;
  discount_percent: number;
}

export interface AdminBirthdayConfig {
  enabled: boolean;
  bonus_downloads: number;
  discount_percent: number;
  wallet_bonus_toman: number;
  require_paid_order: boolean;
  custom_message: string;
}

export interface AdminStoreSettings {
  app_name: string;
  invoice_company_name: string;
  store_logo_url: string;
  timezone: string;
  history_page_size: number;
  support_direct_enabled: boolean;
  support_contact: string;
  join_gate_enabled: boolean;
  join_gate_channel: string;
  free_daily_quota: number;
  free_max_quality: string;
  free_max_file_mb: number;
  free_allowed_platforms?: string[];
  free_allow_pooled_cookies?: boolean;
  free_allow_restricted_tg?: boolean;
  free_allow_adult?: boolean;
  group_mode_enabled: boolean;
  adult_enabled: boolean;
  topic_topups: number | null;
  topic_orders: number | null;
  topic_support: number | null;
  topic_alerts: number | null;
  topic_backups: number | null;
  topic_reports: number | null;
  topic_crypto: number | null;
  topic_errors: number | null;
  topic_sms_logs: number | null;
  archive_channel_id: number;
  archive_topic_id: number | null;
  auto_clean_reports: boolean;
  secondary_backup_channel: string;
  backup_keep_count: number;
  platform_maintenance_enabled: boolean;
  platform_maintenance_targets: string[];
  platform_maintenance_message: string;
  admin_roles: Record<string, AdminRoleId>;
  immutable_admin_ids?: number[];
  metrics_token: string;
  card_enabled: boolean;
  card_holder: string;
  card_number: string;
  card_bank_name?: string | null;
  card_graphical_view_enabled: boolean;
  card_template: "blubank" | "classic" | "minimal";
  card_blubank_color: string;
  topup_min_amount: number;
  topup_max_amount: number;
  card_require_phone_verification: boolean;
  card_phone_iran_only: boolean;
  card_auto_enabled: boolean;
  card_manual_receipt_enabled: boolean;
  sms_forwarder_app: "forapp" | "sms_forwarder" | "auto";
  sms_webhook_secret: string;
  stars_enabled: boolean;
  stars_rate_toman: number;
  crypto_enabled: boolean;
  ton_enabled: boolean;
  ton_wallet_address: string;
  ton_rate_toman: number;
  trx_enabled: boolean;
  trx_wallet_address: string;
  trx_rate_toman: number;
  usdt_rate_toman: number;
  crypto_auto_rate_sync_enabled: boolean;
  crypto_auto_rate_max_delta_pct: number;
  // Phase 2 — Sales & Growth
  referral_enabled: boolean;
  referral_bonus_downloads: number;
  referral_commission_percent: number;
  referral_renew_commission_enabled: boolean;
  referral_partner_tiers_enabled: boolean;
  referral_partner_only_paying: boolean;
  referral_partner_tiers: PartnerTierConfig[];
  loyalty_enabled: boolean;
  loyalty_tiers: LoyaltyTierConfig[];
  flash_sale_enabled: boolean;
  flash_sale_discount_pct: number;
  flash_sale_min_price_toman: number;
  flash_sale_title: string;
  flash_sale_ends_at: string;
  wallet_bonus_enabled: boolean;
  wallet_bonus_percent: number;
  wallet_bonus_min_amount: number;
  wallet_bonus_ends_at: string;
  birthday?: AdminBirthdayConfig;
  default_birthday_template?: string;
  // Phase 2 — App & Tutorials
  tutorial_channel_url: string;
  visual_tutorials: VisualTutorialItem[];
  telegram_proxies: TelegramProxyItem[];
  // Runtime Anti-Ban, AI & Pricing (Managed in Admin Panel)
  warp_proxy_url: string;
  outbound_proxy_url: string;
  opera_proxy_url: string;
  psiphon_proxy_url: string;
  windscribe_proxy_url: string;
  nordvpn_proxy_url: string;
  hideme_proxy_url: string;
  hideme2_proxy_url: string;
  lantern_proxy_url: string;
  geph_proxy_url: string;
  cobalt_api_url: string;
  piped_api_url: string;
  ytdlp_sleep_requests: number;
  proxy_cooldown_seconds: number;
  canary_alerts_enabled: boolean;
  toncenter_api_key: string;
  reseller_fee_toman: number;
  gift_drop_price_per_download_toman: number;
  audd_api_token: string;
  whisper_api_url: string;
  whisper_api_key: string;
  whisper_model: string;
  llm_api_url: string;
  llm_api_key: string;
  llm_model: string;
  pexels_api_key: string;
  unsplash_api_key: string;
  pixabay_api_key: string;
  freesound_api_key: string;
  winback_discount_percent?: number;
  winback_churn_days?: number;
  winback_cooldown_days?: number;
  winback_coupon_hours?: number;
  min_transfer_toman?: number;
  min_packet_per_person_toman?: number;
  adult_auto_delete_seconds?: number;
  custom_plan_base_toman?: number;
  custom_plan_per_daily_dl_toman?: number;
  custom_plan_per_100mb_toman?: number;
  custom_plan_4k_toman?: number;
  custom_plan_ai_toman?: number;
  ai_whisper_cost_per_min_toman?: number;
  ai_llm_cost_per_1k_tok_toman?: number;
  ai_free_monthly_budget_toman?: number;
  off_peak_enabled?: boolean;
  off_peak_start_hour?: number;
  off_peak_end_hour?: number;
}

export interface CryptoLiveRatesPayload {
  ok: boolean;
  usdt: { price: number | null; source: string };
  ton: { price: number | null; source: string };
  trx: { price: number | null; source: string };
  suggested_stars_toman: number | null;
  error?: string;
}

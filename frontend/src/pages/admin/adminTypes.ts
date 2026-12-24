export interface AdminPlan {
  id: number;
  slug: string;
  name_fa: string;
  name_en?: string;
  description_fa?: string;
  price_toman: number;
  duration_days: number;
  daily_quota: number;
  max_quality: string;
  max_file_mb?: number;
  allow_playlist?: boolean;
  allow_format_convert?: boolean;
  allow_private_ig?: boolean;
  allow_ai_tools?: boolean;
  priority_queue?: boolean;
  remove_watermark_footer?: boolean;
  allowed_platforms?: string[];
  allow_pooled_cookies?: boolean;
  allow_restricted_tg?: boolean;
  allow_adult?: boolean;
  ai_monthly_budget_toman?: number;
  is_active: boolean;
  sort_order?: number;
  max_purchases?: number | null;
  purchases_count?: number;
  badge_text?: string | null;
  original_price_toman?: number | null;
  sale_ends_at?: string | null;
}

export interface AdminAddonPack {
  id: number;
  slug: string;
  name_fa: string;
  name_en?: string;
  downloads_count: number;
  price_toman: number;
  is_active: boolean;
  sort_order?: number;
}

export interface AdminCoupon {
  id: number;
  code: string;
  discount_percent: number;
  discount_amount?: number;
  max_uses: number;
  used_count: number;
  is_active: boolean;
  expires_at?: string | null;
  created_at?: string | null;
}

export interface AdminUser {
  telegram_id: number;
  username: string | null;
  full_name: string | null;
  phone_number: string | null;
  email?: string | null;
  birth_date_jalali?: string | null;
  is_banned: boolean;
  balance: number;
  plan_id?: number | null;
  plan_slug?: string;
  plan_name: string;
  is_paid?: boolean;
  expires_at?: string | null;
  days_left?: number | null;
  daily_quota?: number;
  used_today?: number;
  extra_quota_balance?: number;
  total_downloads?: number;
  total_bytes?: number;
  invited_count?: number;
  commission_percent?: number;
  status_tag?: "active" | "expiring" | "free" | "banned";
  created_at?: string;
}

export interface AdminUserTransaction {
  id: string;
  title: string;
  amount: number;
  direction: "in" | "out";
  status: "success" | "pending" | "failed";
  status_label: string;
  ref: string;
  created_at: string;
}

export interface AdminUserDownloadItem {
  job_uid: string;
  platform: string;
  title: string;
  quality: string;
  media_type: string;
  status: string;
  file_size_bytes: number;
  created_at: string;
}

export const JOB_STATUS_LABELS: Record<string, string> = {
  pending: "در صف",
  running: "در حال اجرا",
  done: "انجام‌شده",
  failed: "ناموفق",
  cancelled: "لغو شده",
};

export interface AdminUserDetailPayload {
  user: AdminUser;
  recent_downloads: AdminUserDownloadItem[];
  transactions: AdminUserTransaction[];
  referral: {
    referrer_id: number | null;
    referrer_label: string | null;
    invited_count: number;
    referred_sales_toman: number;
    commission_earned_toman: number;
  };
}

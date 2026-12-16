export interface AdminPlan {
  id: number;
  slug: string;
  name_fa: string;
  price_toman: number;
  duration_days: number;
  daily_quota: number;
  max_quality: string;
  is_active: boolean;
}

export interface AdminCoupon {
  id: number;
  code: string;
  discount_percent: number;
  max_uses: number;
  used_count: number;
  is_active: boolean;
}

export interface AdminUser {
  telegram_id: number;
  username: string | null;
  full_name: string | null;
  phone_number: string | null;
  is_banned: boolean;
  balance: number;
  plan_name: string;
}

import { useEffect, useState } from "preact/hooks";
import { Cake, Gift } from "lucide-preact";
import { IosToggleRow } from "../../components/settings/SettingControls";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticNotify } from "../../lib/telegram";
import type {
  AccessInviteItem,
  GiftCodeItem,
  HappyHourConfig,
  SystemAccessPolicy,
  WaitlistEntry,
} from "../../types";
import type { AdminCoupon, AdminPlan } from "./adminTypes";

interface Props {
  lang: Lang;
  plans: AdminPlan[];
  coupons: AdminCoupon[];
  gifts: GiftCodeItem[];
  accessPolicy: SystemAccessPolicy;
  setAccessPolicy: (p: SystemAccessPolicy) => void;
  happyHour: HappyHourConfig;
  setHappyHour: (h: HappyHourConfig) => void;
  adminInvites: AccessInviteItem[];
  waitlist: WaitlistEntry[];
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminPlansTab({
  lang,
  plans,
  coupons,
  gifts,
  accessPolicy,
  setAccessPolicy,
  happyHour,
  setHappyHour,
  adminInvites,
  waitlist,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [planSlug, setPlanSlug] = useState("");
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("149000");
  const [planMaxPurchases, setPlanMaxPurchases] = useState("");
  const [planBadge, setPlanBadge] = useState("");
  const [planSaleHours, setPlanSaleHours] = useState("");
  const [bdayCfg, setBdayCfg] = useState({
    enabled: true,
    bonus_downloads: 10,
    discount_percent: 25,
    wallet_bonus_toman: 15000,
  });

  useEffect(() => {
    api
      .get<{ ok: boolean; config: typeof bdayCfg }>("/api/admin/birthday-config")
      .then((res) => {
        if (res.config) setBdayCfg(res.config);
      })
      .catch(() => {});
  }, []);

  const [couponCode, setCouponCode] = useState("");
  const [couponPct, setCouponPct] = useState("20");

  const [giftCode, setGiftCode] = useState("");
  const [giftDownloads, setGiftDownloads] = useState("10");
  const [giftDays, setGiftDays] = useState("0");

  async function createPlan() {
    if (!planSlug.trim() || !planName.trim()) return;
    try {
      await api.post("/api/admin/plans", {
        slug: planSlug.trim(),
        name_fa: planName.trim(),
        price_toman: Number(planPrice || 0),
        duration_days: 30,
        daily_quota: 0,
        max_quality: "4k",
        max_file_mb: 2000,
        max_purchases: planMaxPurchases.trim() ? Number(planMaxPurchases) : null,
        badge_text: planBadge.trim() || null,
        sale_hours: planSaleHours.trim() ? Number(planSaleHours) : null,
      });
      setPlanSlug("");
      setPlanName("");
      setPlanMaxPurchases("");
      setPlanBadge("");
      setPlanSaleHours("");
      hapticNotify("success");
      onNotify("✅ پلن جدید ساخته شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function createCoupon() {
    if (!couponCode.trim()) return;
    try {
      await api.post("/api/admin/coupons", {
        code: couponCode.trim(),
        discount_percent: Number(couponPct || 10),
        max_uses: 100,
      });
      setCouponCode("");
      hapticNotify("success");
      onNotify("🎟 کد تخفیف ساخته شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3">
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs">{t("admin_plans_title")}</div>
        {plans.map((p) => (
          <div key={p.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold truncate">
                {lang === "en" ? p.slug : p.name_fa} · {fmtToman(p.price_toman, lang)} {t("toman_short")}
              </div>
              {p.max_purchases != null && (
                <div class="text-[10.5px] text-[var(--accent)] tabular-nums">
                  {p.badge_text ? `${p.badge_text} · ` : ""}فروش: {p.purchases_count || 0}/{p.max_purchases}
                </div>
              )}
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              {p.max_purchases != null && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/admin/plans/${p.id}/update`, {
                      max_purchases: (p.max_purchases || 0) + 10,
                    });
                    onNotify("✅ ظرفیت +۱۰ افزایش یافت.");
                    onReload();
                  }}
                  class="px-2 py-1 rounded-full badge-accent font-bold text-[10.5px]"
                >
                  +۱۰ ظرفیت
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await api.post(`/api/admin/plans/${p.id}/toggle`);
                  onReload();
                }}
                class={`px-3 py-1 rounded-full font-bold ${p.is_active ? "badge-success" : "badge-danger"}`}
              >
                {p.is_active ? (lang === "en" ? "Active" : "فعال") : lang === "en" ? "Off" : "غیرفعال"}
              </button>
            </div>
          </div>
        ))}
        <div class="grid grid-cols-3 gap-2 pt-2">
          <input
            type="text"
            dir="ltr"
            value={planSlug}
            onInput={(e) => setPlanSlug((e.target as HTMLInputElement).value)}
            placeholder="slug"
            class="input-base py-2"
          />
          <input
            type="text"
            value={planName}
            onInput={(e) => setPlanName((e.target as HTMLInputElement).value)}
            placeholder="نام فارسی"
            class="input-base py-2"
          />
          <input
            type="number"
            value={planPrice}
            onInput={(e) => setPlanPrice((e.target as HTMLInputElement).value)}
            placeholder="قیمت ت"
            class="input-base py-2"
          />
          <input
            type="number"
            value={planMaxPurchases}
            onInput={(e) => setPlanMaxPurchases((e.target as HTMLInputElement).value)}
            placeholder="سقف تعداد (خالی=نامحدود)"
            class="input-base py-2 text-[11px]"
          />
          <input
            type="text"
            value={planBadge}
            onInput={(e) => setPlanBadge((e.target as HTMLInputElement).value)}
            placeholder="برچسب (فروش ویژه)"
            class="input-base py-2 text-[11px]"
          />
          <input
            type="number"
            value={planSaleHours}
            onInput={(e) => setPlanSaleHours((e.target as HTMLInputElement).value)}
            placeholder="مهلت (ساعت)"
            class="input-base py-2 text-[11px]"
          />
        </div>
        <button type="button" onClick={createPlan} class="btn-primary py-2">
          + افزودن پلن / بسته محدود
        </button>
      </div>

      {/* Birthday Reward Configuration */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-1.5">
          <Cake size={14} class="text-[var(--accent)]" />
          <span>تنظیمات خودکار هدیه تولد</span>
        </div>
        <IosToggleRow
          title="فعال‌سازی هدیه سالروز تولد"
          checked={bdayCfg.enabled}
          onToggle={() => setBdayCfg({ ...bdayCfg, enabled: !bdayCfg.enabled })}
        />
        <div class="grid grid-cols-3 gap-2">
          <input
            type="number"
            value={bdayCfg.bonus_downloads}
            onInput={(e) => setBdayCfg({ ...bdayCfg, bonus_downloads: Number((e.target as HTMLInputElement).value || 0) })}
            placeholder="دانلود هدیه"
            class="input-base py-1.5 text-xs"
          />
          <input
            type="number"
            value={bdayCfg.discount_percent}
            onInput={(e) => setBdayCfg({ ...bdayCfg, discount_percent: Number((e.target as HTMLInputElement).value || 0) })}
            placeholder="% تخفیف"
            class="input-base py-1.5 text-xs"
          />
          <input
            type="number"
            value={bdayCfg.wallet_bonus_toman}
            onInput={(e) => setBdayCfg({ ...bdayCfg, wallet_bonus_toman: Number((e.target as HTMLInputElement).value || 0) })}
            placeholder="شارژ هدیه ت"
            class="input-base py-1.5 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={async () => {
            await api.post("/api/admin/birthday-config", bdayCfg);
            hapticNotify("success");
            onNotify("🎂 تنظیمات هدیه تولد ذخیره شد.");
          }}
          class="btn-secondary w-full py-1.5 text-xs"
        >
          ذخیره تنظیمات هدیه تولد
        </button>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs">کدهای تخفیف</div>
        {coupons.map((c) => (
          <div key={c.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
            <div>
              <code class="font-bold">{c.code}</code> · {c.discount_percent}% ({c.used_count}/{c.max_uses})
            </div>
            <button
              type="button"
              onClick={async () => {
                await api.post(`/api/admin/coupons/${c.id}/toggle`);
                onReload();
              }}
              class={`px-2.5 py-1 rounded-xl font-bold ${c.is_active ? "badge-success" : "badge-danger"}`}
            >
              {c.is_active ? "فعال" : "غیرفعال"}
            </button>
          </div>
        ))}
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            dir="ltr"
            value={couponCode}
            onInput={(e) => setCouponCode((e.target as HTMLInputElement).value)}
            placeholder="OFF30"
            class="input-base py-2"
          />
          <input
            type="number"
            value={couponPct}
            onInput={(e) => setCouponPct((e.target as HTMLInputElement).value)}
            placeholder="درصد تخفیف"
            class="input-base py-2"
          />
        </div>
        <button type="button" onClick={createCoupon} class="w-full py-2 rounded-xl bg-brand-music text-[var(--text-on-accent)] font-bold text-xs">
          + ساخت کد تخفیف
        </button>
      </div>

      {/* System Access Policy with IosToggleRow */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs">🛡 کنترل دسترسی، تعمیرات، Invite-Only و وب‌هوک n8n</div>
        <div class="space-y-2">
          <IosToggleRow
            title="🛠 حالت تعمیرات"
            checked={accessPolicy.maintenance_mode}
            onToggle={() => setAccessPolicy({ ...accessPolicy, maintenance_mode: !accessPolicy.maintenance_mode })}
          />
          <IosToggleRow
            title="⏳ تخلیه صف (Drain)"
            checked={accessPolicy.drain_mode}
            onToggle={() => setAccessPolicy({ ...accessPolicy, drain_mode: !accessPolicy.drain_mode })}
          />
          <IosToggleRow
            title="🔐 فقط با دعوت‌نامه"
            checked={accessPolicy.invite_only}
            onToggle={() => setAccessPolicy({ ...accessPolicy, invite_only: !accessPolicy.invite_only })}
          />
          <IosToggleRow
            title="💎 فقط کاربران VIP"
            checked={accessPolicy.vip_only_mode}
            onToggle={() => setAccessPolicy({ ...accessPolicy, vip_only_mode: !accessPolicy.vip_only_mode })}
          />
        </div>
        <input
          type="text"
          value={accessPolicy.maintenance_message}
          onInput={(e) => setAccessPolicy({ ...accessPolicy, maintenance_message: (e.target as HTMLInputElement).value })}
          placeholder="پیام تعمیرات به کاربران..."
          class="input-base text-xs"
        />
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={accessPolicy.maintenance_eta}
            onInput={(e) => setAccessPolicy({ ...accessPolicy, maintenance_eta: (e.target as HTMLInputElement).value })}
            placeholder="زمان بازگشت (مثلاً 14:30)"
            class="input-base text-xs"
          />
          <input
            type="number"
            min={0}
            max={300}
            value={accessPolicy.antispam_cooldown_sec}
            onInput={(e) =>
              setAccessPolicy({ ...accessPolicy, antispam_cooldown_sec: Number((e.target as HTMLInputElement).value || 0) })
            }
            placeholder="تاخیر ضداسپم (ثانیه)"
            class="input-base text-xs"
          />
        </div>
        <input
          type="url"
          dir="ltr"
          value={accessPolicy.global_webhook_url}
          onInput={(e) => setAccessPolicy({ ...accessPolicy, global_webhook_url: (e.target as HTMLInputElement).value })}
          placeholder="Global n8n/Zapier Webhook URL (optional)"
          class="input-base text-xs"
        />
        <button
          type="button"
          onClick={async () => {
            await api.post("/api/admin/access-policy", accessPolicy);
            onNotify("🛡 سیاست دسترسی سیستم ذخیره شد.");
            onReload();
          }}
          class="btn-primary py-1.5 text-xs"
        >
          ذخیره سیاست دسترسی و تعمیرات
        </button>

        <div class="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs">
          <span class="font-bold">🎟 کدهای دعوت ({adminInvites.length})</span>
          <button
            type="button"
            onClick={async () => {
              const res = await api.post<{ code: string }>("/api/admin/access-policy/invites", { max_uses: 5 });
              onNotify(`🎟 کد ساخته شد: ${res.code}`);
              onReload();
            }}
            class="badge-info px-2.5 py-1 rounded-lg font-bold text-[10px]"
          >
            + ساخت کد ۵ بار مصرف
          </button>
        </div>
        {adminInvites.slice(0, 4).map((c) => (
          <div key={c.code} dir="ltr" class="inset-box px-2.5 py-1 flex justify-between text-[10px] font-mono">
            <span>{c.code}</span>
            <span class="text-[var(--text-secondary)]">
              {c.used_count}/{c.max_uses}
            </span>
          </div>
        ))}
        {waitlist.length > 0 && (
          <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <div class="font-bold text-[11px]">📋 صف انتظار تایید ({waitlist.length})</div>
            {waitlist.slice(0, 6).map((wl) => (
              <div key={wl.user_telegram_id} class="inset-box px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                <span>#{wl.user_telegram_id}</span>
                <div class="flex gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/admin/access-policy/waitlist/${wl.user_telegram_id}/decide`, { approved: true });
                      onNotify(`✅ کاربر #${wl.user_telegram_id} تایید شد.`);
                      onReload();
                    }}
                    class="badge-success px-2 py-0.5 rounded font-bold text-[10px]"
                  >
                    تایید
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/admin/access-policy/waitlist/${wl.user_telegram_id}/decide`, { approved: false });
                      onReload();
                    }}
                    class="badge-danger px-2 py-0.5 rounded font-bold text-[10px]"
                  >
                    رد
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Happy Hour */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <IosToggleRow
          title="🌙 ساعت آزاد / دانلود نیم‌بهای شبانه (Happy Hour)"
          subtitle={happyHour.enabled ? "فعال" : "خاموش"}
          checked={happyHour.enabled}
          onToggle={() => setHappyHour({ ...happyHour, enabled: !happyHour.enabled })}
        />
        <div class="grid grid-cols-3 gap-2">
          <input
            type="number"
            min={0}
            max={23}
            value={happyHour.start_hour}
            onInput={(e) => setHappyHour({ ...happyHour, start_hour: Number((e.target as HTMLInputElement).value || 0) })}
            placeholder="ساعت شروع"
            class="input-base py-1.5"
          />
          <input
            type="number"
            min={0}
            max={23}
            value={happyHour.end_hour}
            onInput={(e) => setHappyHour({ ...happyHour, end_hour: Number((e.target as HTMLInputElement).value || 0) })}
            placeholder="ساعت پایان"
            class="input-base py-1.5"
          />
          <select
            value={happyHour.mode}
            onChange={(e) => setHappyHour({ ...happyHour, mode: (e.target as HTMLSelectElement).value as "free" | "half" })}
            class="input-base py-1.5"
          >
            <option value="free">دانلود آزاد</option>
            <option value="half">سهمیه ۲ برابر</option>
          </select>
        </div>
        <button
          type="button"
          onClick={async () => {
            await api.post("/api/admin/happy-hour", happyHour);
            onNotify("🌙 تنظیمات ساعت آزاد ذخیره شد.");
            onReload();
          }}
          class="btn-secondary w-full py-1.5 text-xs"
        >
          ذخیره تنظیمات Happy Hour
        </button>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-1.5">
          <Gift size={14} class="text-[var(--accent)]" />
          <span>کدهای هدیه (Gift Codes)</span>
        </div>
        {gifts.map((g) => (
          <div key={g.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
            <div>
              <code class="font-bold">{g.code}</code> · +{g.bonus_downloads} DL / +{g.bonus_days}d ({g.used_count}/{g.max_uses})
            </div>
            <button
              type="button"
              onClick={async () => {
                await api.post(`/api/admin/gifts/${g.id}/toggle`);
                onReload();
              }}
              class={`px-2.5 py-1 rounded-xl font-bold ${g.is_active ? "badge-success" : "badge-danger"}`}
            >
              {g.is_active ? "فعال" : "غیرفعال"}
            </button>
          </div>
        ))}
        <div class="grid grid-cols-3 gap-2">
          <input
            type="text"
            dir="ltr"
            value={giftCode}
            onInput={(e) => setGiftCode((e.target as HTMLInputElement).value)}
            placeholder="GIFT50"
            class="input-base py-2"
          />
          <input
            type="number"
            value={giftDownloads}
            onInput={(e) => setGiftDownloads((e.target as HTMLInputElement).value)}
            placeholder="تعداد دانلود"
            class="input-base py-2"
          />
          <input
            type="number"
            value={giftDays}
            onInput={(e) => setGiftDays((e.target as HTMLInputElement).value)}
            placeholder="روز VIP"
            class="input-base py-2"
          />
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!giftCode.trim()) return;
            await api.post("/api/admin/gifts", {
              code: giftCode.trim(),
              bonus_downloads: Number(giftDownloads) || 0,
              bonus_days: Number(giftDays) || 0,
            });
            setGiftCode("");
            onReload();
          }}
          class="btn-primary py-2"
        >
          + ساخت کد هدیه
        </button>
      </div>
    </div>
  );
}

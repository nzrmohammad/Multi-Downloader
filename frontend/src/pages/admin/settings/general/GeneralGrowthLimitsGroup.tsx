import { Clock, Coins, Gift, ShieldAlert, Sparkles, SlidersHorizontal } from "lucide-preact";
import { AccordionGroup } from "../../../../components/AccordionGroup";
import { IosTile, type IosTileColor } from "../../../../components/IosTile";
import { IosToggleRow } from "../../../../components/settings/SettingControls";
import type { AdminStoreSettings } from "../../../../types";

type NumericSettingKey =
  | "winback_discount_percent"
  | "winback_churn_days"
  | "winback_cooldown_days"
  | "winback_coupon_hours"
  | "min_transfer_toman"
  | "min_packet_per_person_toman"
  | "adult_auto_delete_seconds"
  | "custom_plan_base_toman"
  | "custom_plan_per_daily_dl_toman"
  | "custom_plan_per_100mb_toman"
  | "custom_plan_4k_toman"
  | "custom_plan_ai_toman"
  | "ai_whisper_cost_per_min_toman"
  | "ai_llm_cost_per_1k_tok_toman"
  | "ai_free_monthly_budget_toman"
  | "off_peak_start_hour"
  | "off_peak_end_hour";

interface NumericFieldSpec {
  key: NumericSettingKey;
  label: string;
  min: number;
  max: number;
  step?: number;
  fallback: number;
}

interface SectionSpec {
  id: string;
  title: string;
  color: IosTileColor;
  icon: typeof Coins;
  fields: readonly NumericFieldSpec[];
}

const SECTIONS: readonly SectionSpec[] = [
  {
    id: "winback",
    title: "کمپین بازگشت کاربران (Winback)",
    color: "pink",
    icon: Gift,
    fields: [
      { key: "winback_discount_percent", label: "درصد تخفیف (٪)", min: 1, max: 90, fallback: 25 },
      { key: "winback_churn_days", label: "روزهای غیرفعال (Churn)", min: 1, max: 365, fallback: 7 },
      { key: "winback_cooldown_days", label: "فاصله ارسال مجدد (روز)", min: 1, max: 365, fallback: 30 },
      { key: "winback_coupon_hours", label: "اعتبار کوپن (ساعت)", min: 1, max: 720, fallback: 24 },
    ],
  },
  {
    id: "gifts_privacy",
    title: "انتقال وجه، پاکت هدیه و حریم خصوصی +18",
    color: "amber",
    icon: ShieldAlert,
    fields: [
      { key: "min_transfer_toman", label: "حداقل انتقال (تومان)", min: 0, max: 100_000_000, step: 1000, fallback: 5000 },
      { key: "min_packet_per_person_toman", label: "حداقل هر سهم پاکت (تومان)", min: 0, max: 100_000_000, step: 1000, fallback: 5000 },
      { key: "adult_auto_delete_seconds", label: "حذف خودکار +18 (ثانیه)", min: 5, max: 3600, fallback: 30 },
    ],
  },
  {
    id: "custom_plan",
    title: "قیمت‌گذاری سازنده پلن دلخواه (تومان)",
    color: "indigo",
    icon: SlidersHorizontal,
    fields: [
      { key: "custom_plan_base_toman", label: "هزینه پایه ماهانه", min: 0, max: 100_000_000, step: 1000, fallback: 15000 },
      { key: "custom_plan_per_daily_dl_toman", label: "به ازای هر دانلود روزانه", min: 0, max: 10_000_000, step: 500, fallback: 1000 },
      { key: "custom_plan_per_100mb_toman", label: "به ازای هر 100MB سقف حجم", min: 0, max: 10_000_000, step: 500, fallback: 2000 },
      { key: "custom_plan_4k_toman", label: "افزونه کیفیت 4K / FLAC", min: 0, max: 50_000_000, step: 1000, fallback: 25000 },
      { key: "custom_plan_ai_toman", label: "افزونه ابزارهای AI", min: 0, max: 50_000_000, step: 1000, fallback: 30000 },
    ],
  },
  {
    id: "ai_cost",
    title: "کنترل و تخمین هزینه هوش مصنوعی (تومان)",
    color: "violet",
    icon: Sparkles,
    fields: [
      { key: "ai_whisper_cost_per_min_toman", label: "هزینه هر دقیقه Whisper", min: 0, max: 10_000_000, step: 50, fallback: 400 },
      { key: "ai_llm_cost_per_1k_tok_toman", label: "هزینه هر 1000 توکن LLM", min: 0, max: 10_000_000, step: 10, fallback: 50 },
      { key: "ai_free_monthly_budget_toman", label: "بودجه ماهانه کاربر رایگان", min: 0, max: 100_000_000, step: 1000, fallback: 10000 },
    ],
  },
];

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  open: boolean;
  onToggle: () => void;
}

export function GeneralGrowthLimitsGroup({ settings, onPatch, open, onToggle }: Props) {
  function handleRawInput(spec: NumericFieldSpec, raw: string) {
    if (raw.trim() === "") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    onPatch({ [spec.key]: Math.round(parsed) } as Partial<AdminStoreSettings>);
  }

  function handleBlurClamp(spec: NumericFieldSpec, raw: string) {
    const parsed = Math.round(Number(raw));
    const safe =
      raw.trim() !== "" && Number.isFinite(parsed)
        ? Math.min(spec.max, Math.max(spec.min, parsed))
        : spec.fallback;
    onPatch({ [spec.key]: safe } as Partial<AdminStoreSettings>);
  }

  return (
    <AccordionGroup
      title="بازگشت کاربر، پلن دلخواه، هزینه AI و صف شبانه"
      subtitle="18 تنظیم نرخ، بودجه و زمان‌بندی"
      color="indigo"
      icon={Coins}
      open={open}
      onToggle={onToggle}
    >
      <div class="space-y-4 text-body">
        {SECTIONS.map((sec) => (
          <div key={sec.id} class="space-y-2">
            <div class="flex items-center gap-2 font-extrabold text-meta text-accent">
              <IosTile color={sec.color} icon={sec.icon} size={12} compact solid />
              <span>{sec.title}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              {sec.fields.map((spec) => (
                <div key={spec.key}>
                  <label class="field-hint block mb-0.5 truncate">{spec.label}</label>
                  <input
                    type="number"
                    dir="ltr"
                    min={spec.min}
                    max={spec.max}
                    step={spec.step ?? 1}
                    value={settings[spec.key] ?? spec.fallback}
                    onInput={(e) => handleRawInput(spec, (e.target as HTMLInputElement).value)}
                    onBlur={(e) => handleBlurClamp(spec, (e.target as HTMLInputElement).value)}
                    class="input-base py-1.5 text-meta font-mono text-start"
                  />
                </div>
              ))}
            </div>
          </div>
        ))}

        <div class="space-y-2 pt-1 border-t border-subtle">
          <div class="flex items-center gap-2 font-extrabold text-meta text-accent">
            <IosTile color="blue" icon={Clock} size={12} compact solid />
            <span>صف زمان‌بندی شبانه (Off-Peak Queue)</span>
          </div>
          <IosToggleRow
            title="فعال‌سازی صف شبانه"
            checked={settings.off_peak_enabled ?? true}
            onToggle={() => onPatch({ off_peak_enabled: !(settings.off_peak_enabled ?? true) })}
          />
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="field-hint block mb-0.5">ساعت شروع (0–23)</label>
              <input
                type="number"
                dir="ltr"
                min={0}
                max={23}
                value={settings.off_peak_start_hour ?? 2}
                onInput={(e) =>
                  handleRawInput(
                    { key: "off_peak_start_hour", label: "", min: 0, max: 23, fallback: 2 },
                    (e.target as HTMLInputElement).value,
                  )
                }
                onBlur={(e) =>
                  handleBlurClamp(
                    { key: "off_peak_start_hour", label: "", min: 0, max: 23, fallback: 2 },
                    (e.target as HTMLInputElement).value,
                  )
                }
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            <div>
              <label class="field-hint block mb-0.5">ساعت پایان (0–23)</label>
              <input
                type="number"
                dir="ltr"
                min={0}
                max={23}
                value={settings.off_peak_end_hour ?? 7}
                onInput={(e) =>
                  handleRawInput(
                    { key: "off_peak_end_hour", label: "", min: 0, max: 23, fallback: 7 },
                    (e.target as HTMLInputElement).value,
                  )
                }
                onBlur={(e) =>
                  handleBlurClamp(
                    { key: "off_peak_end_hour", label: "", min: 0, max: 23, fallback: 7 },
                    (e.target as HTMLInputElement).value,
                  )
                }
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
          </div>
        </div>

        <div class="space-y-2 pt-1 border-t border-subtle">
          <div class="flex items-center gap-2 font-extrabold text-meta text-accent">
            <IosTile color="green" icon={ShieldAlert} size={12} compact solid />
            <span>دسترسی‌های کاربر رایگان و تنظیمات تکمیلی</span>
          </div>
          <IosToggleRow
            title="استخر کوکی برای کاربر رایگان"
            checked={Boolean(settings.free_allow_pooled_cookies)}
            onToggle={() => onPatch({ free_allow_pooled_cookies: !settings.free_allow_pooled_cookies })}
          />
          <IosToggleRow
            title="تلگرام قفل‌شده برای کاربر رایگان"
            checked={Boolean(settings.free_allow_restricted_tg)}
            onToggle={() => onPatch({ free_allow_restricted_tg: !settings.free_allow_restricted_tg })}
          />
          <IosToggleRow
            title="محتوای +18 برای کاربر رایگان"
            checked={Boolean(settings.free_allow_adult)}
            onToggle={() => onPatch({ free_allow_adult: !settings.free_allow_adult })}
          />
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="field-hint block mb-0.5">شناسه تاپیک آرشیو</label>
              <input
                type="number"
                dir="ltr"
                value={settings.archive_topic_id ?? ""}
                onInput={(e) => {
                  const raw = (e.target as HTMLInputElement).value.trim();
                  onPatch({ archive_topic_id: raw === "" ? null : Number(raw) });
                }}
                placeholder="اختیاری"
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            <div>
              <label class="field-hint block mb-0.5">لینک کانال آموزش</label>
              <input
                type="text"
                dir="ltr"
                value={settings.tutorial_channel_url ?? ""}
                onInput={(e) => onPatch({ tutorial_channel_url: (e.target as HTMLInputElement).value })}
                placeholder="https://t.me/..."
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2 text-badge text-secondary">
            <div class="inset-box rounded-control p-2">
              آموزش‌های تصویری ثبت‌شده: <strong class="tabular-nums">{(settings.visual_tutorials || []).length}</strong>
            </div>
            <div class="inset-box rounded-control p-2">
              پراکسی‌های تلگرام ثبت‌شده: <strong class="tabular-nums">{(settings.telegram_proxies || []).length}</strong>
            </div>
          </div>
        </div>
      </div>
    </AccordionGroup>
  );
}

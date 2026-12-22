import { useState } from "preact/hooks";
import { Cake, Clock, Crown, Gift, Moon, RotateCcw, Users, Zap } from "lucide-preact";
import { AccordionGroup } from "../../../components/AccordionGroup";
import { PickerField } from "../../../components/PickerField";
import { IosToggleRow } from "../../../components/settings/SettingControls";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type {
  AdminBirthdayConfig,
  AdminStoreSettings,
  HappyHourConfig,
  LoyaltyTierConfig,
  PartnerTierConfig,
} from "../../../types";

export type SalesBoxId = "referral" | "birthday" | "loyalty" | "flash_sale" | "wallet_bonus" | "happy_hour" | "pricing";

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  happyHour: HappyHourConfig;
  setHappyHour: (h: HappyHourConfig) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
  openBox: SalesBoxId | null;
  onToggleBox: (id: SalesBoxId) => void;
  matchesSearch: (keywords: string) => boolean;
}

const BIRTHDAY_TAGS = [
  { tag: "{first_name}", label: "نام کاربر" },
  { tag: "{bonus_downloads}", label: "تعداد دانلود" },
  { tag: "{discount_pct}", label: "درصد تخفیف" },
  { tag: "{coupon_code}", label: "کد تخفیف" },
  { tag: "{wallet_bonus}", label: "هدیه کیف پول" },
] as const;

const DURATION_PRESETS = [
  { hours: 1, label: "1 ساعت" },
  { hours: 3, label: "3 ساعت" },
  { hours: 6, label: "6 ساعت" },
  { hours: 24, label: "24 ساعت" },
  { hours: 0, label: "همیشگی" },
] as const;

function futureIsoFromHours(hours: number): string {
  if (!hours) return "";
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

function toDatetimeLocalValue(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatExpiryLabel(iso: string): string {
  if (!iso) return "بدون محدودیت زمانی";
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return "منقضی شده";
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin < 60) return `${totalMin} دقیقه باقی‌مانده`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hrs} ساعت و ${mins} دقیقه باقی‌مانده` : `${hrs} ساعت باقی‌مانده`;
}

export function SettingsSalesSection({
  settings,
  onPatch,
  happyHour,
  setHappyHour,
  onReload,
  onNotify,
  openBox,
  onToggleBox,
  matchesSearch,
}: Props) {
  const [birthdayTagHint, setBirthdayTagHint] = useState("");
  const [hhBusy, setHhBusy] = useState(false);

  const bday: AdminBirthdayConfig = settings.birthday || {
    enabled: false,
    bonus_downloads: 5,
    discount_percent: 25,
    wallet_bonus_toman: 0,
    require_paid_order: true,
    custom_message: settings.default_birthday_template || "",
  };

  function patchBirthday(patch: Partial<AdminBirthdayConfig>) {
    onPatch({ birthday: { ...bday, ...patch } });
  }

  function updatePartnerTier(index: number, patch: Partial<PartnerTierConfig>) {
    const next = [...(settings.referral_partner_tiers || [])];
    next[index] = { ...next[index], ...patch };
    onPatch({ referral_partner_tiers: next });
  }

  function updateLoyaltyTier(index: number, patch: Partial<LoyaltyTierConfig>) {
    const next = [...(settings.loyalty_tiers || [])];
    next[index] = { ...next[index], ...patch };
    onPatch({ loyalty_tiers: next });
  }

  return (
    <div class="space-y-3">
      {/* 1. Referral & Partner Commission */}
      {matchesSearch("رفرال referral دعوت پورسانت همکار زیرمجموعه کمیسیون") && (
        <AccordionGroup
          title="سیستم دعوت از دوستان (رفرال)"
          subtitle="پورسانت نقدی کیف پول، پاداش دانلود و سطوح همکاران فروش"
          color="indigo"
          icon={Users}
          open={openBox === "referral"}
          onToggle={() => onToggleBox("referral")}
        >
          <div class="space-y-3 text-xs">
            <IosToggleRow
                flat
              title="فعالسازی سیستم رفرال"
              subtitle="نمایش لینک دعوت، اعطای پاداش ثبت‌نام و محاسبه پورسانت خرید"
              checked={settings.referral_enabled}
              onToggle={() => onPatch({ referral_enabled: !settings.referral_enabled })}
            />

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  درصد پورسانت معرف (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  dir="ltr"
                  value={settings.referral_commission_percent}
                  onInput={(e) =>
                    onPatch({
                      referral_commission_percent: Math.min(50, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)),
                    })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  پاداش دانلود هر دعوت
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  dir="ltr"
                  value={settings.referral_bonus_downloads}
                  onInput={(e) =>
                    onPatch({ referral_bonus_downloads: Number((e.target as HTMLInputElement).value) || 0 })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
            </div>

            <IosToggleRow
                flat
              title="پورسانت در تمدید و خریدهای بعدی"
              subtitle="اگر خاموش باشد فقط در اولین خرید زیرمجموعه پورسانت واریز می‌شود"
              checked={settings.referral_renew_commission_enabled}
              onToggle={() =>
                onPatch({ referral_renew_commission_enabled: !settings.referral_renew_commission_enabled })
              }
            />

            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
              <IosToggleRow
                flat
                title="سیستم پورسانت پلکانی همکاران"
                subtitle="افزایش خودکار درصد پورسانت با بیشتر شدن تعداد زیرمجموعه‌های فعال"
                checked={settings.referral_partner_tiers_enabled}
                onToggle={() =>
                  onPatch({ referral_partner_tiers_enabled: !settings.referral_partner_tiers_enabled })
                }
              />

              {settings.referral_partner_tiers_enabled && (
                <>
                  <IosToggleRow
                    flat
                    title="فقط شمارش زیرمجموعه‌های خریدار"
                    subtitle="تنها دعوت‌هایی که حداقل یک خرید موفق داشته‌اند در ارتقای سطح همکار حساب شوند"
                    checked={settings.referral_partner_only_paying}
                    onToggle={() =>
                      onPatch({ referral_partner_only_paying: !settings.referral_partner_only_paying })
                    }
                  />

                  <div class="divide-y divide-[var(--border-subtle)] pt-1 border-t border-[var(--border-subtle)]">
                    {(settings.referral_partner_tiers || []).map((tier, idx) => (
                      <div key={idx} class="py-2.5 last:pb-0 space-y-2">
                        <div class="flex items-center justify-between gap-2">
                          <span class="badge-accent px-2 py-0.5 rounded-lg text-[10px] font-bold">
                            سطح همکار {idx + 1}
                          </span>
                          <span class="text-[10.5px] text-[var(--text-secondary)]">
                            با {tier.min_invites}+ دعوت ← {tier.percent}%
                          </span>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                          <div>
                            <label class="text-[10px] text-[var(--text-secondary)] block mb-0.5">حداقل دعوت</label>
                            <input
                              type="number"
                              min={1}
                              max={100000}
                              dir="ltr"
                              value={tier.min_invites}
                              onInput={(e) =>
                                updatePartnerTier(idx, {
                                  min_invites: Math.max(1, Number((e.target as HTMLInputElement).value) || 1),
                                })
                              }
                              class="input-base py-1.5 text-[11px] font-mono"
                            />
                          </div>
                          <div>
                            <label class="text-[10px] text-[var(--text-secondary)] block mb-0.5">درصد پورسانت (%)</label>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              dir="ltr"
                              value={tier.percent}
                              onInput={(e) =>
                                updatePartnerTier(idx, {
                                  percent: Math.min(50, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)),
                                })
                              }
                              class="input-base py-1.5 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Birthday Gift & Template */}
      {matchesSearch("تولد birthday هدیه جشن پیام تبریک کوپن") && (
        <AccordionGroup
          title="جشن تولد و هدیه هوشمند"
          subtitle="دانلود رایگان، کد تخفیف و پیام شخصی‌سازی‌شده در روز تولد کاربر"
          color="pink"
          icon={Cake}
          open={openBox === "birthday"}
          onToggle={() => onToggleBox("birthday")}
        >
          <div class="space-y-3 text-xs">
            <IosToggleRow
                flat
              title="فعالسازی هدیه خودکار تولد"
              subtitle="ارسال پیام تبریک و هدایای تولد برای کاربرانی که تاریخ تولدشان را ثبت کرده‌اند"
              checked={bday.enabled}
              onToggle={() => patchBirthday({ enabled: !bday.enabled })}
            />

            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">دانلود هدیه</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  dir="ltr"
                  value={bday.bonus_downloads}
                  onInput={(e) => patchBirthday({ bonus_downloads: Number((e.target as HTMLInputElement).value) || 0 })}
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">تخفیف (%)</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  dir="ltr"
                  value={bday.discount_percent}
                  onInput={(e) => patchBirthday({ discount_percent: Number((e.target as HTMLInputElement).value) || 0 })}
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">کیف پول</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  dir="ltr"
                  value={bday.wallet_bonus_toman}
                  onInput={(e) => patchBirthday({ wallet_bonus_toman: Number((e.target as HTMLInputElement).value) || 0 })}
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
            </div>

            <IosToggleRow
                flat
              title="الزام داشتن حداقل یک خرید موفق"
              subtitle="هدیه تولد فقط به مشتریانی تعلق گیرد که قبلاً اشتراک خریده‌اند"
              checked={bday.require_paid_order}
              onToggle={() => patchBirthday({ require_paid_order: !bday.require_paid_order })}
            />

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-semibold text-[var(--text-secondary)]">متن پیام تبریک تولد</label>
                {settings.default_birthday_template && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      patchBirthday({ custom_message: settings.default_birthday_template || "" });
                    }}
                    class="badge-info px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1"
                  >
                    <RotateCcw size={11} />
                    <span>بازگردانی به پیش‌فرض</span>
                  </button>
                )}
              </div>
              <textarea
                rows={4}
                value={bday.custom_message}
                onInput={(e) => patchBirthday({ custom_message: (e.target as HTMLTextAreaElement).value })}
                placeholder="تولدت مبارک {first_name} عزیز! ..."
                class="input-base py-2 text-xs leading-relaxed resize-y"
              />
              <div class="flex flex-wrap items-center gap-1.5">
                {BIRTHDAY_TAGS.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    dir="ltr"
                    title={item.label}
                    onClick={() => {
                      hapticImpact("light");
                      const cur = bday.custom_message || "";
                      patchBirthday({ custom_message: `${cur}${cur && !cur.endsWith(" ") ? " " : ""}${item.tag}` });
                      setBirthdayTagHint(`${item.tag} (${item.label}) اضافه شد`);
                    }}
                    class="badge-muted px-2 py-0.5 rounded-lg text-[10px] font-mono"
                  >
                    {item.tag}
                  </button>
                ))}
              </div>
              {birthdayTagHint && <div class="text-[10px] text-status-info">{birthdayTagHint}</div>}
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 3. Loyalty Club Tiers */}
      {matchesSearch("باشگاه مشتریان loyalty وفاداری سطح برنزی نقره‌ای طلایی الماس تخفیف") && (
        <AccordionGroup
          title="باشگاه مشتریان و سطوح وفاداری"
          subtitle="تنظیم حد آستانه امتیاز و درصد تخفیف سطوح وفاداری کاربران"
          color="amber"
          icon={Crown}
          open={openBox === "loyalty"}
          onToggle={() => onToggleBox("loyalty")}
        >
          <div class="space-y-3 text-xs">
            <IosToggleRow
                flat
              title="فعالسازی باشگاه مشتریان"
              subtitle="محاسبه خودکار امتیاز فعالیت و اعمال تخفیف سطح وفاداری روی سفارش‌ها"
              checked={settings.loyalty_enabled}
              onToggle={() => onPatch({ loyalty_enabled: !settings.loyalty_enabled })}
            />

            <div class="pt-1 border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {(settings.loyalty_tiers || []).map((tier, idx) => (
                <div key={tier.id} class="py-2.5 last:pb-0 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold text-xs">{tier.label_fa}</span>
                    <span class="badge-warning px-2 py-0.5 rounded-lg text-[10px] font-bold" dir="ltr">
                      {tier.id}
                    </span>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label class="text-[10px] text-[var(--text-secondary)] block mb-0.5">حداقل امتیاز</label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        dir="ltr"
                        value={tier.min_points}
                        onInput={(e) =>
                          updateLoyaltyTier(idx, { min_points: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                        }
                        class="input-base py-1.5 text-[11px] font-mono"
                      />
                    </div>
                    <div>
                      <label class="text-[10px] text-[var(--text-secondary)] block mb-0.5">درصد تخفیف (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        dir="ltr"
                        value={tier.discount_percent}
                        onInput={(e) =>
                          updateLoyaltyTier(idx, {
                            discount_percent: Math.min(50, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)),
                          })
                        }
                        class="input-base py-1.5 text-[11px] font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 4. Flash Sale */}
      {matchesSearch("فروش ویژه flash sale شگفت انگیز تخفیف بنر زمان دار حراج") && (
        <AccordionGroup
          title="فروش ویژه"
          subtitle="پنجره تخفیف شگفت‌انگیز ساعتی روی بسته‌های فروشگاه"
          color="amber"
          icon={Zap}
          open={openBox === "flash_sale"}
          onToggle={() => onToggleBox("flash_sale")}
        >
          <div class="space-y-3 text-xs">
            <IosToggleRow
                flat
              title="فروش شگفت‌انگیز زمان‌دار"
              subtitle="اعمال تخفیف خودکار با شمارشگر معکوس روی پلن‌های فروشگاه"
              checked={settings.flash_sale_enabled}
              onToggle={() => onPatch({ flash_sale_enabled: !settings.flash_sale_enabled })}
            />

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">درصد تخفیف (%)</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  dir="ltr"
                  value={settings.flash_sale_discount_pct}
                  onInput={(e) =>
                    onPatch({
                      flash_sale_discount_pct: Math.min(80, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)),
                    })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  حداقل قیمت پلن (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  dir="ltr"
                  value={settings.flash_sale_min_price_toman}
                  onInput={(e) =>
                    onPatch({ flash_sale_min_price_toman: Number((e.target as HTMLInputElement).value) || 0 })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">عنوان بنر فروش ویژه</label>
              <input
                type="text"
                value={settings.flash_sale_title}
                onInput={(e) => onPatch({ flash_sale_title: (e.target as HTMLInputElement).value })}
                placeholder="مثال: حراج جمعه طلایی"
                class="input-base py-2 text-xs"
              />
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1">
                  <Clock size={12} />
                  <span>زمان پایان</span>
                </label>
                <span class="text-[10.5px] font-semibold text-status-warning">
                  {formatExpiryLabel(settings.flash_sale_ends_at)}
                </span>
              </div>
              <input
                type="datetime-local"
                dir="ltr"
                value={toDatetimeLocalValue(settings.flash_sale_ends_at)}
                onInput={(e) => {
                  const val = (e.target as HTMLInputElement).value;
                  if (!val) {
                    onPatch({ flash_sale_ends_at: "" });
                    return;
                  }
                  const d = new Date(val);
                  if (!Number.isNaN(d.getTime())) {
                    onPatch({ flash_sale_ends_at: d.toISOString() });
                  }
                }}
                class="input-base py-2 text-xs font-mono"
              />
              <div class="flex flex-wrap gap-1.5">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ flash_sale_ends_at: futureIsoFromHours(p.hours) });
                    }}
                    class="border border-[var(--border-subtle)] bg-transparent px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold transition active:scale-95"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 5. Wallet Happy Hour Bonus */}
      {matchesSearch("ساعت طلایی شارژ کیف پول هدیه شارژ wallet bonus بونوس") && (
        <AccordionGroup
          title="ساعت طلایی شارژ کیف پول"
          subtitle="هدیه درصدی خودکار روی همه درگاه‌های واریز کیف پول (کارت، استارز و کریپتو)"
          color="pink"
          icon={Gift}
          open={openBox === "wallet_bonus"}
          onToggle={() => onToggleBox("wallet_bonus")}
        >
          <div class="space-y-3 text-xs">
            <IosToggleRow
                flat
              title="فعالسازی هدیه شارژ"
              subtitle="واریز درصد هدیه اضافه بلافاصله پس از تایید شارژ کیف پول"
              checked={settings.wallet_bonus_enabled}
              onToggle={() => onPatch({ wallet_bonus_enabled: !settings.wallet_bonus_enabled })}
            />

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">درصد هدیه (0 تا 100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  dir="ltr"
                  value={settings.wallet_bonus_percent}
                  onInput={(e) =>
                    onPatch({ wallet_bonus_percent: Number((e.target as HTMLInputElement).value) || 0 })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                  حداقل شارژ مشمول (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  dir="ltr"
                  value={settings.wallet_bonus_min_amount}
                  onInput={(e) =>
                    onPatch({ wallet_bonus_min_amount: Number((e.target as HTMLInputElement).value) || 0 })
                  }
                  class="input-base py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-semibold text-[var(--text-secondary)]">مدت اعتبار از الان:</span>
                <span class="text-[10.5px] font-semibold text-status-warning">
                  {formatExpiryLabel(settings.wallet_bonus_ends_at)}
                </span>
              </div>
              <div class="grid grid-cols-5 gap-1.5">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ wallet_bonus_ends_at: futureIsoFromHours(p.hours) });
                    }}
                    class={`py-2 rounded-xl text-[10.5px] font-bold transition active:scale-95 ${
                      p.hours === 0 && !settings.wallet_bonus_ends_at
                        ? "badge-accent border border-[var(--accent-border)]"
                        : "border border-[var(--border-subtle)] bg-transparent"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 6. Nightly Free Download Happy Hour */}
      {matchesSearch("ساعت آزاد شبانه نیم بها happy hour دانلود رایگان") && (
        <AccordionGroup
          title="ساعت آزاد دانلود شبانه (Happy Hour)"
          subtitle="فعال‌سازی دانلود رایگان یا سهمیه دو برابر در ساعات کم‌ترافیک شبانه"
          color="indigo"
          icon={Moon}
          open={openBox === "happy_hour"}
          onToggle={() => onToggleBox("happy_hour")}
        >
          <div class="space-y-2.5 text-xs">
            <IosToggleRow
                flat
              title="فعال‌سازی ساعت آزاد شبانه"
              subtitle="کاربران در این بازه بدون کسر سهمیه دانلود می‌کنند"
              checked={happyHour.enabled}
              onToggle={() => setHappyHour({ ...happyHour, enabled: !happyHour.enabled })}
            />
            <div class="grid grid-cols-3 gap-2">
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">شروع (ساعت)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  dir="ltr"
                  value={happyHour.start_hour}
                  onInput={(e) => setHappyHour({ ...happyHour, start_hour: Number((e.target as HTMLInputElement).value) || 0 })}
                  class="input-base py-1.5 font-mono"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">پایان (ساعت)</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  dir="ltr"
                  value={happyHour.end_hour}
                  onInput={(e) => setHappyHour({ ...happyHour, end_hour: Number((e.target as HTMLInputElement).value) || 0 })}
                  class="input-base py-1.5 font-mono"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">حالت</label>
                <PickerField
                  compact
                  title="حالت ساعت آزاد شبانه"
                  icon={Moon}
                  iconColor="indigo"
                  value={happyHour.mode}
                  onChange={(next) => setHappyHour({ ...happyHour, mode: next })}
                  options={[
                    { value: "free", label: "دانلود آزاد", description: "دانلود رایگان بدون مصرف سهمیه", badge: "رایگان", badgeTone: "success" },
                    { value: "half", label: "سهمیه 2 برابر", description: "هر دانلود نصف سهمیه عادی کم می‌کند", badge: "2x", badgeTone: "accent" },
                  ]}
                  class="w-full"
                />
              </div>
            </div>
            {/* Live User-Facing Preview of Happy Hour Banner */}
            <div class="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px]">
              <div class="min-w-0">
                <div class="font-bold text-[var(--accent)] truncate">
                  {happyHour.enabled ? "پیش‌نمایش بنر فعال برای کاربران" : "پیش‌نمایش بنر (فعلاً غیرفعال)"}
                </div>
                <div class="text-[10.5px] text-[var(--text-secondary)] truncate tabular-nums">
                  {happyHour.mode === "free" ? "دانلود آزاد رایگان" : "سهمیه 2 برابر"} - {String(happyHour.start_hour).padStart(2, "0")}:00 تا {String(happyHour.end_hour).padStart(2, "0")}:00
                </div>
              </div>
              <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${happyHour.enabled ? "badge-success" : "badge-muted"}`}>
                {happyHour.enabled ? "فعال" : "خاموش"}
              </span>
            </div>
            <button
              type="button"
              disabled={hhBusy}
              onClick={async () => {
                setHhBusy(true);
                try {
                  await api.post("/api/admin/happy-hour", happyHour);
                  hapticNotify("success");
                  onNotify("🌙 تنظیمات ساعت آزاد ذخیره شد.");
                  await onReload();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  setHhBusy(false);
                }
              }}
              class="btn-secondary w-full py-2 rounded-xl text-xs"
            >
              {hhBusy ? "در حال ذخیره..." : "ذخیره تنظیمات Happy Hour"}
            </button>
          </div>
        </AccordionGroup>
      )}

      {/* 7. Reseller & Gift Drop Unit Pricing */}
      {matchesSearch("ریسلر reseller گیفت دراپ تعرفه قیمت api") && (
        <AccordionGroup
          title="تعرفه API همکاران و گیفت‌دراپ"
          subtitle="هزینه هر درخواست وب‌سرویس ریسلر و قیمت پایه هر دانلود هدیه"
          color="green"
          icon={Gift}
          open={openBox === "pricing"}
          onToggle={() => onToggleBox("pricing")}
        >
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">کارمزد هر درخواست ریسلر (تومان)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={settings.reseller_fee_toman}
                onInput={(e) =>
                  onPatch({ reseller_fee_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                }
                class="input-base py-1.5 font-mono text-start"
              />
            </div>
            <div>
              <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">قیمت هر دانلود گیفت‌دراپ (تومان)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={settings.gift_drop_price_per_download_toman}
                onInput={(e) =>
                  onPatch({
                    gift_drop_price_per_download_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0),
                  })
                }
                class="input-base py-1.5 font-mono text-start"
              />
            </div>
          </div>
        </AccordionGroup>
      )}
    </div>
  );
}

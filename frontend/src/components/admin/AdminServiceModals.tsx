import { useEffect, useState } from "preact/hooks";
import {
  Check,
  Coins,
  FileText,
  ListMusic,
  Lock,
  Package,
  Repeat,
  ShieldCheck,
  Sparkles,
  TicketPercent,
  Wand2,
  Zap,
  type LucideIcon,
} from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { CopyButton } from "../CopyButton";
import { IosTile, type IosTileColor } from "../IosTile";
import { PickerField } from "../PickerField";
import { IosToggleRow, SegmentedBar } from "../settings/SettingControls";
import { SheetModal } from "../SheetModal";
import { StatusDot } from "../StatusDot";
import { PlatformMultiPicker } from "./PlatformMultiPicker";
import { api } from "../../lib/api";
import { fmtMbLimit, fmtToman } from "../../lib/format";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminAddonPack, AdminPlan } from "../../pages/admin/adminTypes";
import { FieldLabel } from "../FieldLabel";

type ServiceEditorTab = "specs" | "pricing" | "features";

function FeatureToggleCard({
  icon,
  color,
  title,
  subtitle,
  checked,
  onToggle,
  spanFull = false,
}: {
  icon: LucideIcon;
  color: IosTileColor;
  title: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
  spanFull?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        hapticImpact("light");
        onToggle();
      }}
      class={`feature-toggle-card w-full ${checked ? "feature-toggle-card-active" : ""} ${
        spanFull ? "col-span-2" : ""
      }`}
    >
      <IosTile color={color} icon={icon} size={13} compact />
      <div class="min-w-0 flex-1">
        <div class="text-meta font-bold leading-snug truncate">{title}</div>
        {subtitle && (
          <div class="text-badge text-secondary leading-tight truncate mt-0.5">{subtitle}</div>
        )}
      </div>
      <span
        class={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition ${
          checked ? "bg-accent-solid border-accent-solid text-on-accent" : "border-subtle"
        }`}
      >
        {checked && <Check size={10} strokeWidth={3} />}
      </span>
    </button>
  );
}

const QUALITY_OPTIONS = [
  { value: "480p", label: "480p SD", badge: "SD", badgeTone: "muted", ltr: true },
  { value: "720p", label: "720p HD", badge: "HD", badgeTone: "accent", ltr: true },
  { value: "1080p", label: "1080p FHD", badge: "Full HD", badgeTone: "info", ltr: true },
  { value: "4k", label: "4K UHD", badge: "4K", badgeTone: "warning", ltr: true },
] as const;

const BADGE_OPTIONS = [
  { value: "", label: "بدون نشان", badgeTone: "muted" },
  { value: "اقتصادی", label: "اقتصادی", badge: "Value", badgeTone: "success" },
  { value: "پرطرفدار", label: "پرطرفدار", badge: "Popular", badgeTone: "accent" },
  { value: "پیشنهاد ویژه", label: "پیشنهاد ویژه", badge: "VIP", badgeTone: "warning" },
  { value: "حرفه‌ای", label: "حرفه‌ای", badge: "Pro", badgeTone: "info" },
] as const;

interface CommonProps {
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

/* ------------------------------------------------------------------ */
/* 1. Create / Edit Service (Plan or Addon) Modal (Screenshots #1/#2) */
/* ------------------------------------------------------------------ */
export function ServiceEditorModal({
  open,
  editPlan,
  editAddon,
  defaultKind = "plan",
  onClose,
  onReload,
  onNotify,
}: CommonProps & {
  open: boolean;
  editPlan: AdminPlan | null;
  editAddon: AdminAddonPack | null;
  defaultKind?: "plan" | "addon";
  onClose: () => void;
}) {
  const isEditing = Boolean(editPlan || editAddon);
  const [kind, setKind] = useState<"plan" | "addon">(defaultKind);
  const [nameFa, setNameFa] = useState("");
  const [slug, setSlug] = useState("");
  const [descFa, setDescFa] = useState("");
  const [price, setPrice] = useState("95000");
  const [originalPrice, setOriginalPrice] = useState("");
  const [dailyQuota, setDailyQuota] = useState("50");
  const [durationDays, setDurationDays] = useState("30");
  const [maxFileMb, setMaxFileMb] = useState("2000");
  const [maxQuality, setMaxQuality] = useState("4k");
  const [maxPurchases, setMaxPurchases] = useState("");
  const [badgeText, setBadgeText] = useState("");
  const [allowPlaylist, setAllowPlaylist] = useState(true);
  const [allowFormatConvert, setAllowFormatConvert] = useState(true);
  const [allowPrivateIg, setAllowPrivateIg] = useState(true);
  const [allowAiTools, setAllowAiTools] = useState(false);
  const [priorityQueue, setPriorityQueue] = useState(true);
  const [removeWatermark, setRemoveWatermark] = useState(true);
  const [allowedPlatforms, setAllowedPlatforms] = useState<string[]>([]);
  const [allowPooledCookies, setAllowPooledCookies] = useState(false);
  const [allowRestrictedTg, setAllowRestrictedTg] = useState(false);
  const [allowAdult, setAllowAdult] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [addonDownloads, setAddonDownloads] = useState("25");
  const [tab, setTab] = useState<ServiceEditorTab>("specs");
  const [showOptional, setShowOptional] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab("specs");
    setShowOptional(false);
    setNameError(false);
    if (editPlan) {
      setKind("plan");
      setNameFa(editPlan.name_fa);
      setSlug(editPlan.slug);
      setDescFa(editPlan.description_fa || "");
      setPrice(String(editPlan.price_toman));
      setOriginalPrice(editPlan.original_price_toman ? String(editPlan.original_price_toman) : "");
      setDailyQuota(String(editPlan.daily_quota));
      setDurationDays(String(editPlan.duration_days));
      setMaxFileMb(String(editPlan.max_file_mb || 500));
      setMaxQuality(editPlan.max_quality || "1080p");
      setMaxPurchases(editPlan.max_purchases ? String(editPlan.max_purchases) : "");
      setBadgeText(editPlan.badge_text || "");
      setAllowPlaylist(editPlan.allow_playlist ?? true);
      setAllowFormatConvert(editPlan.allow_format_convert ?? true);
      setAllowPrivateIg(Boolean(editPlan.allow_private_ig));
      setAllowAiTools(Boolean(editPlan.allow_ai_tools));
      setPriorityQueue(Boolean(editPlan.priority_queue));
      setRemoveWatermark(editPlan.remove_watermark_footer ?? true);
      setAllowedPlatforms(editPlan.allowed_platforms || []);
      setAllowPooledCookies(Boolean(editPlan.allow_pooled_cookies));
      setAllowRestrictedTg(Boolean(editPlan.allow_restricted_tg));
      setAllowAdult(Boolean(editPlan.allow_adult));
      setIsActive(editPlan.is_active);
    } else if (editAddon) {
      setKind("addon");
      setNameFa(editAddon.name_fa);
      setSlug(editAddon.slug);
      setPrice(String(editAddon.price_toman));
      setAddonDownloads(String(editAddon.downloads_count));
      setIsActive(editAddon.is_active);
    } else {
      setKind(defaultKind);
      setNameFa("");
      setSlug("");
      setDescFa("");
      setPrice("95000");
      setOriginalPrice("");
      setDailyQuota("50");
      setDurationDays("30");
      setMaxFileMb("2000");
      setMaxQuality("4k");
      setMaxPurchases("");
      setBadgeText("");
      setAllowPlaylist(true);
      setAllowFormatConvert(true);
      setAllowPrivateIg(true);
      setAllowAiTools(false);
      setPriorityQueue(true);
      setRemoveWatermark(true);
      setAllowedPlatforms([]);
      setAllowPooledCookies(false);
      setAllowRestrictedTg(false);
      setAllowAdult(false);
      setIsActive(true);
      setAddonDownloads("25");
    }
  }, [open, editPlan, editAddon, defaultKind]);

  async function save() {
    if (!nameFa.trim()) {
      setNameError(true);
      setTab("specs");
      hapticNotify("warning");
      onNotify("نام تعرفه را وارد کنید.", true);
      return;
    }
    const cleanSlug =
      slug.trim().toLowerCase().replace(/\s+/g, "_") ||
      `${kind}_${Date.now().toString(36)}`;
    setBusy(true);
    hapticImpact("medium");
    try {
      if (kind === "plan") {
        const payload = {
          slug: cleanSlug,
          name_fa: nameFa.trim(),
          description_fa: descFa.trim(),
          price_toman: Math.max(0, Number(price || 0)),
          original_price_toman: originalPrice.trim() ? Math.max(0, Number(originalPrice)) : null,
          daily_quota: Math.max(0, Number(dailyQuota || 0)),
          duration_days: Math.max(1, Number(durationDays || 30)),
          max_file_mb: Math.max(10, Number(maxFileMb || 500)),
          max_quality: maxQuality,
          max_purchases: maxPurchases.trim() ? Number(maxPurchases) : null,
          badge_text: badgeText.trim() || null,
          allow_playlist: allowPlaylist,
          allow_format_convert: allowFormatConvert,
          allow_private_ig: allowPrivateIg,
          allow_ai_tools: allowAiTools,
          priority_queue: priorityQueue,
          remove_watermark_footer: removeWatermark,
          allowed_platforms: allowedPlatforms,
          allow_pooled_cookies: allowPooledCookies,
          allow_restricted_tg: allowRestrictedTg,
          allow_adult: allowAdult,
          is_active: isActive,
        };
        if (editPlan) {
          await api.post(`/api/admin/plans/${editPlan.id}/update`, payload);
        } else {
          await api.post("/api/admin/plans", payload);
        }
      } else {
        const payload = {
          slug: cleanSlug,
          name_fa: nameFa.trim(),
          downloads_count: Math.max(1, Number(addonDownloads || 10)),
          price_toman: Math.max(0, Number(price || 0)),
          is_active: isActive,
        };
        if (editAddon) {
          await api.post(`/api/admin/addons/${editAddon.id}/update`, payload);
        } else {
          await api.post("/api/admin/addons", payload);
        }
      }
      hapticNotify("success");
      onNotify(isEditing ? "✅ تعرفه با موفقیت ویرایش شد." : "✅ تعرفه جدید ذخیره شد.");
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const priceNum = Math.max(0, Number(price || 0));
  const origNum = originalPrice.trim() ? Math.max(0, Number(originalPrice)) : 0;
  const discountPct = origNum > priceNum ? Math.round(((origNum - priceNum) / origNum) * 100) : 0;
  const qualityLabel = QUALITY_OPTIONS.find((q) => q.value === maxQuality)?.badge || maxQuality.toUpperCase();
  const enabledFeaturesCount = [
    allowPlaylist,
    allowFormatConvert,
    allowPrivateIg,
    allowAiTools,
    priorityQueue,
    removeWatermark,
    allowPooledCookies,
    allowRestrictedTg,
    allowAdult,
  ].filter(Boolean).length;
  const optionalCount = (slug.trim() ? 1 : 0) + (descFa.trim() ? 1 : 0);

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={isEditing ? "ویرایش تعرفه" : "ایجاد تعرفه جدید"}
      subtitle={
        kind === "plan"
          ? "تنظیمات در ۳ بخش کوتاه دسته‌بندی شده است"
          : "بسته دانلود دائمی اضافه برای افزایش سهمیه"
      }
      icon={Package}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={save}
            class="btn-teal-action btn-md flex-1"
          >
            <Check size={14} />
            <span>{busy ? "در حال ذخیره..." : "ذخیره تعرفه"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        {/* Compact live preview strip */}
        <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2.5">
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-1.5 min-w-0">
              <StatusDot color={isActive ? "var(--status-success)" : "var(--text-secondary)"} />
              <span class="font-bold text-title truncate">
                {nameFa.trim() || (kind === "plan" ? "نام تعرفه..." : "نام بسته اضافه...")}
              </span>
              {kind === "plan" && badgeText && (
                <span class="badge-accent badge-pill shrink-0">{badgeText}</span>
              )}
            </div>
            <div class="text-badge text-secondary truncate tabular-nums">
              {kind === "plan"
                ? `${qualityLabel} · ${durationDays || 0} روز · ${
                    Number(dailyQuota || 0) === 0 ? "نامحدود" : `${dailyQuota}/روز`
                  } · ${fmtMbLimit(Number(maxFileMb || 0))} · ${enabledFeaturesCount}/9 امکان`
                : `+${addonDownloads || 0} دانلود دائمی بدون تغییر پلن`}
            </div>
          </div>
          <div class="text-end shrink-0 tabular-nums">
            <div class="flex items-center justify-end gap-1">
              {kind === "plan" && discountPct > 0 && (
                <span class="badge-success badge-pill" dir="ltr">
                  -{discountPct}%
                </span>
              )}
              <span class="font-bold text-title">{fmtToman(priceNum)}</span>
            </div>
            <div class="text-badge text-secondary flex items-center justify-end gap-1">
              {kind === "plan" && origNum > priceNum && (
                <span class="line-through opacity-75">{fmtToman(origNum)}</span>
              )}
              <span>تومان</span>
            </div>
          </div>
        </div>

        {kind === "plan" ? (
          <>
            <SegmentedBar
              columns={3}
              value={tab}
              onChange={setTab}
              options={[
                { id: "specs", label: "مشخصات", icon: FileText },
                { id: "pricing", label: "قیمت و سهمیه", icon: Coins },
                { id: "features", label: `امکانات (${enabledFeaturesCount})`, icon: Sparkles },
              ]}
            />

            {tab === "specs" && (
              <div class="space-y-2.5 tab-panel-enter">
                {!isEditing && (
                  <SegmentedBar
                    options={[
                      { id: "plan" as const, label: "💎 اشتراک دوره‌ای" },
                      { id: "addon" as const, label: "⚡ بسته اضافه" },
                    ]}
                    value={kind}
                    onChange={setKind}
                  />
                )}

                <div class="inset-box p-3 space-y-2.5">
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel label="نام تعرفه در فروشگاه:" />
                      <input
                        type="text"
                        aria-invalid={nameError}
                        value={nameFa}
                        onInput={(e) => {
                          setNameFa((e.target as HTMLInputElement).value);
                          if (nameError) setNameError(false);
                        }}
                        placeholder="مثلاً: نقره‌ای / Silver"
                        class="input-base"
                      />
                      {nameError && (
                        <div class="text-badge text-status-danger mt-1">نام تعرفه الزامی است.</div>
                      )}
                    </div>
                    <div>
                      <FieldLabel label="نشان بازاریابی:" />
                      <PickerField
                        title="نشان بازاریابی پلن"
                        icon={TicketPercent}
                        iconColor="amber"
                        value={badgeText}
                        onChange={setBadgeText}
                        options={BADGE_OPTIONS}
                        class="w-full"
                      />
                    </div>
                  </div>
                </div>

                <AccordionGroup
                  title="شناسه و توضیحات تکمیلی"
                  subtitle="slug خودکار ساخته می‌شود و توضیحات اختیاری است"
                  badge={optionalCount > 0 ? `${optionalCount}/2` : "اختیاری"}
                  badgeTone={optionalCount > 0 ? "accent" : "muted"}
                  color="indigo"
                  icon={FileText}
                  open={showOptional}
                  onToggle={() => setShowOptional((v) => !v)}
                >
                  <div class="space-y-2.5">
                    <div>
                      <FieldLabel label="شناسه یکتا (slug):" optional />
                      <input
                        type="text"
                        dir="ltr"
                        value={slug}
                        onInput={(e) => setSlug((e.target as HTMLInputElement).value)}
                        placeholder="silver_30d"
                        class="input-base font-mono"
                      />
                    </div>
                    <div>
                      <FieldLabel label="توضیحات کوتاه فروشگاه:" optional />
                      <input
                        type="text"
                        value={descFa}
                        onInput={(e) => setDescFa((e.target as HTMLInputElement).value)}
                        placeholder="مناسب دانلود 4K، استوری خصوصی و صف اولویت"
                        class="input-base"
                      />
                    </div>
                  </div>
                </AccordionGroup>

                <IosToggleRow
                  icon={Package}
                  color="green"
                  title="وضعیت فعال برای خرید"
                  subtitle="نمایش و امکان خرید توسط کاربران در فروشگاه"
                  checked={isActive}
                  onToggle={() => setIsActive((v) => !v)}
                />
              </div>
            )}

            {tab === "pricing" && (
              <div class="space-y-2.5 tab-panel-enter">
                <div class="inset-box p-3 space-y-2.5">
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel label="قیمت فروش (تومان):" />
                      <input
                        type="number"
                        min={0}
                        dir="ltr"
                        value={price}
                        onInput={(e) => setPrice((e.target as HTMLInputElement).value)}
                        class="input-base font-mono"
                      />
                    </div>
                    <div>
                      <FieldLabel label="قیمت قبل تخفیف:" optional />
                      <input
                        type="number"
                        min={0}
                        dir="ltr"
                        value={originalPrice}
                        onInput={(e) => setOriginalPrice((e.target as HTMLInputElement).value)}
                        placeholder="149000"
                        class="input-base font-mono"
                      />
                    </div>
                  </div>

                  {discountPct > 0 && (
                    <div class="badge-success rounded-control px-2.5 py-1.5 text-meta flex items-center justify-between">
                      <span>تخفیف نمایشی در فروشگاه</span>
                      <span class="font-bold font-mono tabular-nums" dir="ltr">
                        {discountPct}%
                      </span>
                    </div>
                  )}
                </div>

                <div class="inset-box p-3 space-y-2.5">
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel label="سهمیه روزانه (0 = ∞):" />
                      <input
                        type="number"
                        min={0}
                        dir="ltr"
                        value={dailyQuota}
                        onInput={(e) => setDailyQuota((e.target as HTMLInputElement).value)}
                        class="input-base font-mono"
                      />
                    </div>
                    <div>
                      <FieldLabel label="مدت اعتبار (روز):" />
                      <input
                        type="number"
                        min={1}
                        dir="ltr"
                        value={durationDays}
                        onInput={(e) => setDurationDays((e.target as HTMLInputElement).value)}
                        class="input-base font-mono"
                      />
                    </div>
                    <div>
                      <FieldLabel label="سقف حجم فایل (MB):" />
                      <input
                        type="number"
                        min={10}
                        dir="ltr"
                        value={maxFileMb}
                        onInput={(e) => setMaxFileMb((e.target as HTMLInputElement).value)}
                        class="input-base font-mono"
                      />
                    </div>
                    <div>
                      <FieldLabel label="حداکثر کیفیت:" />
                      <PickerField
                        ltr
                        title="حداکثر کیفیت اشتراک"
                        icon={Sparkles}
                        iconColor="cyan"
                        value={maxQuality}
                        onChange={setMaxQuality}
                        options={QUALITY_OPTIONS}
                        class="w-full"
                      />
                    </div>
                  </div>

                  <div>
                    <FieldLabel label="سقف تعداد فروش (خالی = نامحدود):" optional />
                    <input
                      type="number"
                      min={1}
                      dir="ltr"
                      value={maxPurchases}
                      onInput={(e) => setMaxPurchases((e.target as HTMLInputElement).value)}
                      placeholder="مثلاً: 50"
                      class="input-base font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === "features" && (
              <div class="space-y-2.5 tab-panel-enter">
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between px-0.5 text-meta font-bold text-secondary">
                    <span class="inline-flex items-center gap-1.5">
                      <Sparkles size={12} class="text-accent" />
                      امکانات کاربر
                    </span>
                    <span class="tabular-nums text-badge">
                      {[
                        allowPlaylist,
                        allowFormatConvert,
                        allowPrivateIg,
                        allowAiTools,
                        priorityQueue,
                        removeWatermark,
                      ].filter(Boolean).length}
                      /6
                    </span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5">
                    <FeatureToggleCard
                      icon={ListMusic}
                      color="indigo"
                      title="پلی‌لیست و ZIP"
                      checked={allowPlaylist}
                      onToggle={() => setAllowPlaylist((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Repeat}
                      color="cyan"
                      title="تبدیل فرمت"
                      subtitle="MP3 / GIF / 9:16"
                      checked={allowFormatConvert}
                      onToggle={() => setAllowFormatConvert((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Lock}
                      color="pink"
                      title="پیج خصوصی IG"
                      checked={allowPrivateIg}
                      onToggle={() => setAllowPrivateIg((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Wand2}
                      color="violet"
                      title="ابزارهای AI"
                      checked={allowAiTools}
                      onToggle={() => setAllowAiTools((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Zap}
                      color="amber"
                      title="صف اولویت سریع"
                      checked={priorityQueue}
                      onToggle={() => setPriorityQueue((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Check}
                      color="green"
                      title="حذف واترمارک"
                      checked={removeWatermark}
                      onToggle={() => setRemoveWatermark((v) => !v)}
                    />
                  </div>
                </div>

                <div class="space-y-1.5">
                  <div class="flex items-center justify-between px-0.5 text-meta font-bold text-secondary">
                    <span class="inline-flex items-center gap-1.5">
                      <ShieldCheck size={12} class="text-status-warning" />
                      دسترسی‌های ویژه و سرور
                    </span>
                    <span class="tabular-nums text-badge">
                      {[allowPooledCookies, allowRestrictedTg, allowAdult].filter(Boolean).length}/3
                    </span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5">
                    <FeatureToggleCard
                      icon={Lock}
                      color="amber"
                      title="استخر کوکی سرور"
                      subtitle="سوپر VIP+"
                      checked={allowPooledCookies}
                      onToggle={() => setAllowPooledCookies((v) => !v)}
                    />
                    <FeatureToggleCard
                      icon={Zap}
                      color="blue"
                      title="تلگرام خصوصی"
                      subtitle="MTProto"
                      checked={allowRestrictedTg}
                      onToggle={() => setAllowRestrictedTg((v) => !v)}
                    />
                    <FeatureToggleCard
                      spanFull
                      icon={Sparkles}
                      color="pink"
                      title="بخش محتوای بزرگسالان (+18)"
                      subtitle="فعالسازی دسترسی به سرویس‌های محدودیت‌سنی"
                      checked={allowAdult}
                      onToggle={() => setAllowAdult((v) => !v)}
                    />
                  </div>
                </div>

                <div class="inset-box px-3 py-0.5">
                  <PlatformMultiPicker
                    title="سرویس‌های مجاز این سطح"
                    value={allowedPlatforms}
                    onChange={setAllowedPlatforms}
                    includeAdult={allowAdult}
                    iconColor="indigo"
                  />
                </div>
              </div>
            )}
          </>
        ) : (
          <div class="space-y-2.5 tab-panel-enter">
            {!isEditing && (
              <SegmentedBar
                options={[
                  { id: "plan" as const, label: "💎 اشتراک دوره‌ای" },
                  { id: "addon" as const, label: "⚡ بسته اضافه" },
                ]}
                value={kind}
                onChange={setKind}
              />
            )}

            <div class="inset-box p-3 space-y-2.5">
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel label="نام بسته در فروشگاه:" />
                  <input
                    type="text"
                    aria-invalid={nameError}
                    value={nameFa}
                    onInput={(e) => {
                      setNameFa((e.target as HTMLInputElement).value);
                      if (nameError) setNameError(false);
                    }}
                    placeholder="مثلاً: بسته 25 عددی"
                    class="input-base"
                  />
                  {nameError && (
                    <div class="text-badge text-status-danger mt-1">نام بسته الزامی است.</div>
                  )}
                </div>
                <div>
                  <FieldLabel label="شناسه یکتا (slug):" optional />
                  <input
                    type="text"
                    dir="ltr"
                    value={slug}
                    onInput={(e) => setSlug((e.target as HTMLInputElement).value)}
                    placeholder="addon_25"
                    class="input-base font-mono"
                  />
                </div>
                <div>
                  <FieldLabel label="قیمت فروش (تومان):" />
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={price}
                    onInput={(e) => setPrice((e.target as HTMLInputElement).value)}
                    class="input-base font-mono"
                  />
                </div>
                <div>
                  <FieldLabel label="تعداد دانلود اضافه:" />
                  <input
                    type="number"
                    min={1}
                    dir="ltr"
                    value={addonDownloads}
                    onInput={(e) => setAddonDownloads((e.target as HTMLInputElement).value)}
                    class="input-base font-mono"
                  />
                </div>
              </div>
            </div>

            <IosToggleRow
              icon={Package}
              color="green"
              title="وضعیت فعال برای خرید"
              subtitle="نمایش و امکان خرید توسط کاربران در فروشگاه"
              checked={isActive}
              onToggle={() => setIsActive((v) => !v)}
            />
          </div>
        )}
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Create Coupon Modal (Screenshot #5)                             */
/* ------------------------------------------------------------------ */
export function CreateCouponModal({
  open,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [pct, setPct] = useState("20");
  const [fixedAmt, setFixedAmt] = useState("0");
  const [maxUses, setMaxUses] = useState("50");
  const [expDays, setExpDays] = useState("30");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCode("");
      setPct("20");
      setFixedAmt("0");
      setMaxUses("50");
      setExpDays("30");
    }
  }, [open]);

  async function submit() {
    if (!code.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/admin/coupons", {
        code: code.trim().toUpperCase(),
        discount_percent: Number(pct || 0),
        discount_amount: Number(fixedAmt || 0),
        max_uses: Math.max(1, Number(maxUses || 1)),
        expires_days: Math.max(0, Number(expDays || 0)),
      });
      hapticNotify("success");
      onNotify("🎟 کد تخفیف ایجاد شد.");
      setCode("");
      onClose();
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="ساخت کد تخفیف جدید"
      icon={TicketPercent}
      iconColor="pink"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !code.trim()}
            onClick={submit}
            class="btn-accent flex-1"
          >
            ایجاد کد تخفیف
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        <div>
          <FieldLabel label="کد تخفیف:" />
          <input
            type="text"
            dir="ltr"
            value={code}
            onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())}
            placeholder="NOROOZ / OFF20"
            class="input-base font-mono text-subhead"
          />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel label="درصد تخفیف (%):" />
            <input
              type="number"
              min={0}
              max={100}
              dir="ltr"
              value={pct}
              onInput={(e) => setPct((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="یا مبلغ ثابت (تومان):" />
            <input
              type="number"
              min={0}
              dir="ltr"
              value={fixedAmt}
              onInput={(e) => setFixedAmt((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="سقف استفاده (تعداد):" />
            <input
              type="number"
              min={1}
              dir="ltr"
              value={maxUses}
              onInput={(e) => setMaxUses((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="اعتبار (تعداد روز):" />
            <input
              type="number"
              min={0}
              dir="ltr"
              value={expDays}
              onInput={(e) => setExpDays((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
        </div>
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Batch Gift Card Generator Modal (Screenshot #4)                 */
/* ------------------------------------------------------------------ */
export function BatchGiftModal({
  open,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { open: boolean; onClose: () => void }) {
  const [downloads, setDownloads] = useState("15");
  const [days, setDays] = useState("0");
  const [count, setCount] = useState("10");
  const [prefix, setPrefix] = useState("GIFT-");
  const [maxUses, setMaxUses] = useState("1");
  const [expDays, setExpDays] = useState("0");
  const [busy, setBusy] = useState(false);
  const [generated, setGenerated] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setDownloads("15");
      setDays("0");
      setCount("10");
      setPrefix("GIFT-");
      setMaxUses("1");
      setExpDays("0");
      setGenerated([]);
      // reset copy state implicitly on new open
    }
  }, [open]);

  async function submit() {
    setBusy(true);
    try {
      const res = await api.post<{ codes: string[] }>("/api/admin/gifts/batch", {
        bonus_downloads: Number(downloads || 0),
        bonus_days: Number(days || 0),
        count: Math.max(1, Number(count || 1)),
        prefix: prefix.trim() || "GIFT-",
        max_uses: Math.max(1, Number(maxUses || 1)),
        expires_days: Math.max(0, Number(expDays || 0)),
      });
      setGenerated(res.codes || []);
      hapticNotify("success");
      onNotify(`🎁 ${res.codes?.length || 0} کارت هدیه تولید شد.`);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="تولید کارت هدیه / گیفت‌کارت (گروهی)"
      icon={Zap}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            بستن
          </button>
          <button type="button" disabled={busy} onClick={submit} class="btn-accent flex-1">
            {busy ? "در حال تولید..." : "تولید و ثبت"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <FieldLabel label="دانلود هدیه هر کد:" />
            <input
              type="number"
              min={0}
              dir="ltr"
              value={downloads}
              onInput={(e) => setDownloads((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="روز اشتراک هدیه:" />
            <input
              type="number"
              min={0}
              dir="ltr"
              value={days}
              onInput={(e) => setDays((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="تعداد کدها:" />
            <input
              type="number"
              min={1}
              max={50}
              dir="ltr"
              value={count}
              onInput={(e) => setCount((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="پیشوند کد:" />
            <input
              type="text"
              dir="ltr"
              value={prefix}
              onInput={(e) => setPrefix((e.target as HTMLInputElement).value.toUpperCase())}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="حداکثر دفعات استفاده:" />
            <input
              type="number"
              min={1}
              dir="ltr"
              value={maxUses}
              onInput={(e) => setMaxUses((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="انقضا (روز · 0 = نامحدود):" />
            <input
              type="number"
              min={0}
              dir="ltr"
              value={expDays}
              onInput={(e) => setExpDays((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
        </div>

        {generated.length > 0 && (
          <div class="inset-box p-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-status-success">کدهای تولیدشده ({generated.length})</span>
              <CopyButton
                value={generated.join("\n")}
                label="کپی همه"
                copiedLabel="کپی شد"
                iconSize={11}
                ariaLabel="کپی همه"
                class="badge-accent px-2.5 py-1 rounded-control text-badge font-bold inline-flex items-center gap-1"
              />
            </div>
            <pre dir="ltr" class="text-meta font-mono max-h-36 overflow-y-auto no-scrollbar select-all">
              {generated.join("\n")}
            </pre>
          </div>
        )}
      </div>
    </SheetModal>
  );
}

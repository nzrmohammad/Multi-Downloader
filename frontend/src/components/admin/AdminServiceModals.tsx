import { useEffect, useState } from "preact/hooks";
import { Check, Copy, ListMusic, Lock, Package, Repeat, Sparkles, TicketPercent, Wand2, Zap } from "lucide-preact";
import { IosTile } from "../IosTile";
import { PickerField } from "../PickerField";
import { IosToggleRow } from "../settings/SettingControls";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminAddonPack, AdminPlan } from "../../pages/admin/adminTypes";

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
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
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
    if (!nameFa.trim()) return;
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

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={isEditing ? "ویرایش تعرفه" : "ایجاد تعرفه جدید"}
      subtitle="تعریف مشخصات، سهمیه منابع و محدودیت‌های خرید"
      icon={Package}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !nameFa.trim()}
            onClick={save}
            class="btn-teal-action flex-1 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Check size={14} />
            <span>{busy ? "در حال ذخیره..." : "ذخیره تعرفه"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        {!isEditing && (
          <div class="ios-segment-track">
            <button
              type="button"
              onClick={() => setKind("plan")}
              class={`ios-segment-btn ${kind === "plan" ? "ios-segment-active" : ""}`}
            >
              💎 دوره کامل (اشتراک)
            </button>
            <button
              type="button"
              onClick={() => setKind("addon")}
              class={`ios-segment-btn ${kind === "addon" ? "ios-segment-active" : ""}`}
            >
              ⚡ بسته دانلود اضافه
            </button>
          </div>
        )}

        <div class="badge-info rounded-2xl px-3 py-2 text-[11px] leading-relaxed">
          {kind === "plan"
            ? "💎 سرویس دوره کامل: اشتراک دارای سهمیه روزانه، کیفیت و مدت اعتبار مشخص است."
            : "⚡ بسته دانلود اضافه: دانلود دائمی اضافه برای افزایش سهمیه بدون تغییر پلن فعلی."}
        </div>

        <div class="inset-box p-3 space-y-2.5">
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                نام تعرفه در فروشگاه:
              </label>
              <input
                type="text"
                value={nameFa}
                onInput={(e) => setNameFa((e.target as HTMLInputElement).value)}
                placeholder="مثلاً: نقره‌ای / Silver"
                class="input-base"
              />
            </div>
            <div>
              <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                شناسه یکتا (slug):
              </label>
              <input
                type="text"
                dir="ltr"
                value={slug}
                onInput={(e) => setSlug((e.target as HTMLInputElement).value)}
                placeholder="silver_30d"
                class="input-base font-mono"
              />
            </div>
          </div>

          {kind === "plan" && (
            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)]">توضیحات کوتاه:</label>
                <span class="badge-muted px-1.5 py-0.5 rounded-md text-[9.5px]">اختیاری</span>
              </div>
              <input
                type="text"
                value={descFa}
                onInput={(e) => setDescFa((e.target as HTMLInputElement).value)}
                placeholder="مناسب دانلود 4K، استوری خصوصی و صف اولویت"
                class="input-base"
              />
            </div>
          )}
        </div>

        <div class="inset-box p-3 space-y-2.5">
          <div class="font-bold text-[11.5px]">قیمت و سهمیه منابع</div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">قیمت فروش (تومان):</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={price}
                onInput={(e) => setPrice((e.target as HTMLInputElement).value)}
                class="input-base font-mono"
              />
            </div>

            {kind === "plan" ? (
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">
                  سهمیه روزانه (0 = نامحدود):
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={dailyQuota}
                  onInput={(e) => setDailyQuota((e.target as HTMLInputElement).value)}
                  class="input-base font-mono"
                />
              </div>
            ) : (
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">تعداد دانلود اضافه:</label>
                <input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={addonDownloads}
                  onInput={(e) => setAddonDownloads((e.target as HTMLInputElement).value)}
                  class="input-base font-mono"
                />
              </div>
            )}
          </div>

          {kind === "plan" && (
            <>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">مدت اعتبار (روز):</label>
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
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">سقف حجم فایل (MB):</label>
                  <input
                    type="number"
                    min={10}
                    dir="ltr"
                    value={maxFileMb}
                    onInput={(e) => setMaxFileMb((e.target as HTMLInputElement).value)}
                    class="input-base font-mono"
                  />
                </div>
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[10.5px] text-[var(--text-secondary)]">
                    سقف تعداد فروش (خالی = نامحدود):
                  </label>
                  <span class="badge-muted px-1.5 py-0.5 rounded-md text-[9.5px]">اختیاری</span>
                </div>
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
            </>
          )}
        </div>

        <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
          {kind === "plan" && (
            <>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[10.5px] text-[var(--text-secondary)]">قیمت اصلی قبل از تخفیف (تومان):</label>
                  <span class="badge-muted px-1.5 py-0.5 rounded-full text-[9.5px] font-bold">اختیاری</span>
                </div>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={originalPrice}
                  onInput={(e) => setOriginalPrice((e.target as HTMLInputElement).value)}
                  placeholder="مثلاً: 149000"
                  class="input-base font-mono"
                />
              </div>

              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">حداکثر کیفیت:</label>
                  <PickerField
                    ltr
                    title="حداکثر کیفیت اشتراک"
                    icon={Sparkles}
                    iconColor="cyan"
                    value={maxQuality}
                    onChange={setMaxQuality}
                    options={[
                      { value: "480p", label: "480p SD", badge: "SD", badgeTone: "muted", ltr: true },
                      { value: "720p", label: "720p HD", badge: "HD", badgeTone: "accent", ltr: true },
                      { value: "1080p", label: "1080p FHD", badge: "Full HD", badgeTone: "info", ltr: true },
                      { value: "4k", label: "4K UHD", badge: "4K", badgeTone: "warning", ltr: true },
                    ]}
                    class="w-full"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">نشان بازاریابی:</label>
                  <PickerField
                    title="نشان بازاریابی پلن"
                    icon={TicketPercent}
                    iconColor="amber"
                    value={badgeText}
                    onChange={setBadgeText}
                    options={[
                      { value: "", label: "بدون نشان", badgeTone: "muted" },
                      { value: "اقتصادی", label: "اقتصادی", badge: "Value", badgeTone: "success" },
                      { value: "پرطرفدار", label: "پرطرفدار", badge: "Popular", badgeTone: "accent" },
                      { value: "پیشنهاد ویژه", label: "پیشنهاد ویژه", badge: "VIP", badgeTone: "warning" },
                      { value: "حرفه‌ای", label: "حرفه‌ای", badge: "Pro", badgeTone: "info" },
                    ]}
                    class="w-full"
                  />
                </div>
              </div>

              <div class="pt-2 border-t border-[var(--border-subtle)] space-y-0.5">
                <div class="flex items-center gap-2 pb-1 text-[11px] font-extrabold text-[var(--accent)]">
                  <IosTile color="violet" icon={Sparkles} size={11} compact solid />
                  <span>امکانات و دسترسی‌های بسته</span>
                </div>
                <div class="divide-y divide-[var(--border-subtle)]">
                  <IosToggleRow
                    flat
                    icon={ListMusic}
                    color="indigo"
                    title="دانلود پلی‌لیست و فایل ZIP"
                    checked={allowPlaylist}
                    onToggle={() => setAllowPlaylist((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Repeat}
                    color="cyan"
                    title="تبدیل فرمت (MP3 / GIF / 9:16)"
                    checked={allowFormatConvert}
                    onToggle={() => setAllowFormatConvert((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Lock}
                    color="pink"
                    title="دانلود پیج‌های خصوصی اینستاگرام"
                    checked={allowPrivateIg}
                    onToggle={() => setAllowPrivateIg((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Wand2}
                    color="violet"
                    title="ابزارهای هوشمند AI"
                    checked={allowAiTools}
                    onToggle={() => setAllowAiTools((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Zap}
                    color="amber"
                    title="صف اولویت پردازش سریع"
                    checked={priorityQueue}
                    onToggle={() => setPriorityQueue((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Check}
                    color="green"
                    title="حذف فوتر / واترمارک تبلیغاتی"
                    checked={removeWatermark}
                    onToggle={() => setRemoveWatermark((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Lock}
                    color="amber"
                    title="دسترسی به استخر کوکی سرور"
                    subtitle="مخصوص سوپر VIP+ (ضدبن چندپلتفرمه)"
                    checked={allowPooledCookies}
                    onToggle={() => setAllowPooledCookies((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Zap}
                    color="blue"
                    title="تلگرام خصوصی (MTProto)"
                    subtitle="دریافت از کانال/گروه محدود"
                    checked={allowRestrictedTg}
                    onToggle={() => setAllowRestrictedTg((v) => !v)}
                  />
                  <IosToggleRow
                    flat
                    icon={Sparkles}
                    color="pink"
                    title="بخش محتوای بزرگسالان (+18)"
                    checked={allowAdult}
                    onToggle={() => setAllowAdult((v) => !v)}
                  />
                </div>
                <div class="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10.5px] font-bold text-[var(--text-secondary)]">سرویس‌های مجاز این سطح</span>
                    <span class="badge-muted px-2 py-0.5 rounded-full text-[9.5px] font-bold">
                      {allowedPlatforms.length === 0 ? "همه سرویس‌ها" : `${allowedPlatforms.length} سرویس`}
                    </span>
                  </div>
                  <div dir="ltr" class="flex flex-wrap gap-1.5">
                    {[
                      "aparat", "instagram", "tiktok", "youtube", "ytmusic", "twitter",
                      "facebook", "threads", "pinterest", "reddit", "twitch", "spotify",
                      "apple_music", "soundcloud", "radiojavan", "podcasts", "clubhouse",
                      "academy_edu", "documents", "telegram", "direct_file", "torrent",
                    ].map((pid) => {
                      const active = allowedPlatforms.includes(pid);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() =>
                            setAllowedPlatforms((prev) =>
                              prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid],
                            )
                          }
                          class={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold transition ${
                            active ? "badge-accent border border-[var(--accent-border)]" : "badge-muted"
                          }`}
                        >
                          {pid}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}

          <div class="pt-1 border-t border-[var(--border-subtle)]">
            <IosToggleRow
              flat
              icon={Package}
              color="green"
              title="وضعیت فعال برای خرید"
              subtitle="نمایش و امکان خرید توسط کاربران در فروشگاه"
              checked={isActive}
              onToggle={() => setIsActive((v) => !v)}
            />
          </div>
        </div>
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
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !code.trim()}
            onClick={submit}
            class="btn-primary flex-1 rounded-2xl text-xs"
          >
            ایجاد کد تخفیف
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <div>
          <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">کد تخفیف:</label>
          <input
            type="text"
            dir="ltr"
            value={code}
            onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())}
            placeholder="NOROOZ / OFF20"
            class="input-base font-mono text-sm"
          />
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">درصد تخفیف (%):</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">یا مبلغ ثابت (تومان):</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">سقف استفاده (تعداد):</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">اعتبار (تعداد روز):</label>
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
  const [copiedAll, setCopiedAll] = useState(false);

  useEffect(() => {
    if (open) {
      setDownloads("15");
      setDays("0");
      setCount("10");
      setPrefix("GIFT-");
      setMaxUses("1");
      setExpDays("0");
      setGenerated([]);
      setCopiedAll(false);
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
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            بستن
          </button>
          <button type="button" disabled={busy} onClick={submit} class="btn-primary flex-1 rounded-2xl text-xs">
            {busy ? "در حال تولید..." : "تولید و ثبت"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">دانلود هدیه هر کد:</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">روز اشتراک هدیه:</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">تعداد کدها:</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">پیشوند کد:</label>
            <input
              type="text"
              dir="ltr"
              value={prefix}
              onInput={(e) => setPrefix((e.target as HTMLInputElement).value.toUpperCase())}
              class="input-base font-mono"
            />
          </div>
          <div>
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">حداکثر دفعات استفاده:</label>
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
            <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">انقضا (روز · 0 = نامحدود):</label>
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
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(generated.join("\n")).catch(() => {});
                  setCopiedAll(true);
                  setTimeout(() => setCopiedAll(false), 1500);
                }}
                class="badge-accent px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1"
              >
                {copiedAll ? <Check size={11} /> : <Copy size={11} />}
                <span>{copiedAll ? "کپی شد" : "کپی همه"}</span>
              </button>
            </div>
            <pre dir="ltr" class="text-[10.5px] font-mono max-h-36 overflow-y-auto no-scrollbar select-all">
              {generated.join("\n")}
            </pre>
          </div>
        )}
      </div>
    </SheetModal>
  );
}

import { useState } from "preact/hooks";
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Package,
  Pencil,
  Plus,
  Power,
  TicketPercent,
  Trash2,
  Zap,
} from "lucide-preact";
import {
  BatchGiftModal,
  CreateCouponModal,
  ServiceEditorModal,
} from "../../components/admin/AdminServiceModals";
import { ConfirmActionModal } from "../../components/ConfirmActionModal";
import { IosTile } from "../../components/IosTile";
import { api } from "../../lib/api";
import { fmtJalaliShortDate, fmtToman } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { GiftCodeItem } from "../../types";
import type { AdminAddonPack, AdminCoupon, AdminPlan } from "./adminTypes";

interface Props {
  lang: Lang;
  plans: AdminPlan[];
  addons: AdminAddonPack[];
  coupons: AdminCoupon[];
  gifts: GiftCodeItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ServicesSubtab = "plans" | "promos";
type CatalogFilter = "plans" | "addons";

function daysLeftFromIso(iso: string | null | undefined): string {
  if (!iso) return "نامحدود";
  const diff = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return "منقضی";
  return `${Math.ceil(diff / 86400000)} روز`;
}

export function AdminPlansTab({
  lang,
  plans,
  addons,
  coupons,
  gifts,
  onReload,
  onNotify,
}: Props) {
  const [subtab, setSubtab] = useState<ServicesSubtab>("plans");
  const [catalogKind, setCatalogKind] = useState<CatalogFilter>("plans");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<AdminPlan | null>(null);
  const [editAddon, setEditAddon] = useState<AdminAddonPack | null>(null);

  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "plan" | "addon" | "coupon" | "gift";
    id: number;
    label: string;
  } | null>(null);

  const activePlansCount = plans.filter((p) => p.is_active).length;
  const inactivePlansCount = plans.length - activePlansCount;

  async function runGuarded(key: string, fn: () => Promise<void>) {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusyKey(null);
    }
  }

  async function bulkTogglePlans(isActive: boolean) {
    hapticImpact("medium");
    await runGuarded("bulk", async () => {
      await api.post("/api/admin/plans/bulk-toggle", { is_active: isActive });
      hapticNotify("success");
      onNotify(isActive ? "✅ همه تعرفه‌ها فعال شدند." : "⏸ همه تعرفه‌ها غیرفعال شدند.");
      await onReload();
    });
  }

  async function movePlan(idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= plans.length) return;
    const ordered = [...plans];
    const [item] = ordered.splice(idx, 1);
    ordered.splice(target, 0, item);
    await runGuarded("reorder", async () => {
      await api.post("/api/admin/plans/reorder", { plan_ids: ordered.map((p) => p.id) });
      await onReload();
    });
  }

  async function clonePlan(p: AdminPlan) {
    hapticImpact("light");
    await runGuarded(`clone_${p.id}`, async () => {
      await api.post("/api/admin/plans", {
        slug: `${p.slug}_copy_${Date.now().toString(36).slice(-3)}`,
        name_fa: `${p.name_fa} (کپی)`,
        name_en: p.name_en ? `${p.name_en} (Copy)` : undefined,
        description_fa: p.description_fa || "",
        price_toman: p.price_toman,
        daily_quota: p.daily_quota,
        duration_days: p.duration_days,
        max_file_mb: p.max_file_mb || 500,
        max_quality: p.max_quality,
        badge_text: p.badge_text || null,
        max_purchases: p.max_purchases ?? null,
        original_price_toman: p.original_price_toman ?? null,
        allow_private_ig: p.allow_private_ig,
        priority_queue: p.priority_queue,
        is_active: p.is_active,
      });
      hapticNotify("success");
      onNotify("✅ تعرفه تکثیر شد.");
      await onReload();
    });
  }

  async function confirmDeleteItem() {
    if (!confirmDelete) return;
    const { kind, id } = confirmDelete;
    await runGuarded(`del_${kind}_${id}`, async () => {
      const pathMap = {
        plan: `/api/admin/plans/${id}`,
        addon: `/api/admin/addons/${id}`,
        coupon: `/api/admin/coupons/${id}`,
        gift: `/api/admin/gifts/${id}`,
      };
      const msgMap = {
        plan: "🗑 تعرفه حذف شد.",
        addon: "🗑 بسته اضافه حذف شد.",
        coupon: "🗑 کد تخفیف حذف شد.",
        gift: "🗑 کارت هدیه حذف شد.",
      };
      await api.del(pathMap[kind]);
      hapticNotify("success");
      onNotify(msgMap[kind]);
      setConfirmDelete(null);
      await onReload();
    });
  }

  async function copyCode(code: string) {
    await navigator.clipboard.writeText(code).catch(() => {});
    hapticImpact("light");
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1400);
  }

  return (
    <div class="space-y-3">
      {/* Top Modern 2-Tab Icon Switcher (Matches Admin Overview & Finance) */}
      <div class="glass-card rounded-3xl p-1.5 grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("plans");
          }}
          class={`rounded-2xl py-2 px-1.5 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
            subtab === "plans"
              ? "ios-segment-active text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
          }`}
        >
          <IosTile color="amber" icon={Package} size={13} compact solid />
          <span class="truncate max-w-full">بسته‌ها و تعرفه‌ها</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("promos");
          }}
          class={`rounded-2xl py-2 px-1.5 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
            subtab === "promos"
              ? "ios-segment-active text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
          }`}
        >
          <IosTile color="pink" icon={TicketPercent} size={13} compact solid />
          <span class="truncate max-w-full">تخفیف و هدیه</span>
        </button>
      </div>

      {/* ================================================================ */}
      {/* SUBTAB 1: Services & Tariffs                                     */}
      {/* ================================================================ */}
      {subtab === "plans" && (
        <div class="space-y-2.5">
          {/* Header Row */}
          <div class="flex items-center justify-between gap-2 px-0.5">
            <div class="flex items-center gap-2">
              <IosTile color="amber" icon={Package} size={13} compact solid />
              <span class="font-extrabold text-xs">تعرفه‌های فروش</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setEditPlan(null);
                setEditAddon(null);
                setEditorOpen(true);
              }}
              class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Plus size={13} />
              <span>بسته جدید</span>
            </button>
          </div>

          {/* Category Segmented Toggle */}
          <div class="ios-segment-track p-0.5 grid grid-cols-2 gap-0.5">
            <button
              type="button"
              onClick={() => setCatalogKind("plans")}
              class={`py-1.5 px-2 rounded-full text-[10.5px] font-bold truncate transition ${
                catalogKind === "plans"
                  ? "ios-segment-active text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              دوره کامل ({plans.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogKind("addons")}
              class={`py-1.5 px-2 rounded-full text-[10.5px] font-bold truncate transition ${
                catalogKind === "addons"
                  ? "ios-segment-active text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              بسته دانلود اضافه ({addons.length})
            </button>
          </div>

          {/* Bulk Bar */}
          {catalogKind === "plans" && (
            <div class="glass-card rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-[10.5px] flex-wrap">
              <span class="font-bold text-[var(--text-secondary)] tabular-nums">
                {plans.length > 0 ? `${activePlansCount} فعال · ${inactivePlansCount} غیرفعال` : "تعرفه‌ای ثبت نشده"}
              </span>
              <div class="flex items-center gap-1.5 flex-wrap">
                {plans.length < 7 && (
                  <button
                    type="button"
                    disabled={busyKey === "seed7"}
                    onClick={async () => {
                      setBusyKey("seed7");
                      hapticImpact("medium");
                      try {
                        const res = await api.post<{ ok: boolean; created: number }>("/api/admin/plans/seed-7-tiers");
                        hapticNotify("success");
                        onNotify(`✅ ${res.created} سطح اشتراک پیش‌فرض ساخته شد (قابل ویرایش کامل).`);
                        await onReload();
                      } catch (err) {
                        hapticNotify("error");
                        onNotify((err as Error).message, true);
                      } finally {
                        setBusyKey(null);
                      }
                    }}
                    class="px-2.5 py-1 rounded-xl badge-accent font-bold disabled:opacity-50"
                  >
                    {busyKey === "seed7" ? "در حال ساخت..." : "ساخت ۷ سطح پیش‌فرض"}
                  </button>
                )}
                {plans.length > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={busyKey === "bulk"}
                      onClick={() => bulkTogglePlans(true)}
                      class="px-2.5 py-1 rounded-xl badge-success font-bold"
                    >
                      فعال‌سازی همه
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === "bulk"}
                      onClick={() => bulkTogglePlans(false)}
                      class="px-2.5 py-1 rounded-xl badge-warning font-bold"
                    >
                      غیرفعال همه
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Plans List */}
          {catalogKind === "plans" && (
            <div class="space-y-2.5">
              {plans.map((p, idx) => (
                <div key={p.id} class="glass-card rounded-3xl p-3.5 space-y-2.5">
                  {/* Card Header: Icon + Name on RIGHT, Price Pill on LEFT */}
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0 flex-1">
                      <IosTile color={p.is_active ? "amber" : "indigo"} icon={Package} size={13} compact solid />
                      <span dir="auto" class="font-extrabold text-[12.5px] truncate">
                        {p.name_fa}
                      </span>
                      <div class="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePlan(idx, -1)}
                          class="badge-muted w-6 h-6 rounded-lg flex items-center justify-center disabled:opacity-30"
                          title="بالا"
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === plans.length - 1}
                          onClick={() => movePlan(idx, 1)}
                          class="badge-muted w-6 h-6 rounded-lg flex items-center justify-center disabled:opacity-30"
                          title="پایین"
                        >
                          <ChevronDown size={12} />
                        </button>
                      </div>
                    </div>

                    <span class="px-2.5 py-1 rounded-full badge-success font-extrabold text-[11px] tabular-nums shrink-0">
                      {fmtToman(p.price_toman, lang)} ت
                    </span>
                  </div>

                  {/* Badges Row */}
                  <div class="flex items-center gap-1.5 flex-wrap text-[10px]">
                    {p.badge_text && (
                      <span class="badge-warning px-2 py-0.5 rounded-full font-bold">{p.badge_text}</span>
                    )}
                    <span class="badge-accent px-2 py-0.5 rounded-full font-bold uppercase" dir="ltr">
                      {p.max_quality}
                    </span>
                    {p.max_purchases != null && (
                      <span class="badge-muted px-2 py-0.5 rounded-full font-bold tabular-nums">
                        فروش: {p.purchases_count || 0}/{p.max_purchases}
                      </span>
                    )}
                    {!p.is_active && (
                      <span class="badge-danger px-2 py-0.5 rounded-full font-bold">غیرفعال</span>
                    )}
                  </div>

                  {/* Flat 3-Column Metrics Strip */}
                  <div class="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">سهمیه روزانه</div>
                      <div class="font-extrabold text-[11px] mt-0.5 tabular-nums">
                        {p.daily_quota === 0 ? "نامحدود" : `${p.daily_quota} دانلود`}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">مدت زمان</div>
                      <div class="font-extrabold text-[11px] mt-0.5 tabular-nums">{p.duration_days} روز</div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">سقف فایل</div>
                      <div dir="ltr" class="font-extrabold text-[11px] mt-0.5 tabular-nums">
                        {p.max_file_mb || 500} MB
                      </div>
                    </div>
                  </div>

                  {/* Color-Coded 4-Button Action Row */}
                  <div class="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setEditAddon(null);
                        setEditPlan(p);
                        setEditorOpen(true);
                      }}
                      class="badge-info py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Pencil size={11} />
                      <span>ویرایش</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `clone_${p.id}`}
                      onClick={() => clonePlan(p)}
                      class="badge-muted py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Copy size={11} />
                      <span>تکثیر</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `toggle_plan_${p.id}`}
                      onClick={() =>
                        runGuarded(`toggle_plan_${p.id}`, async () => {
                          await api.post(`/api/admin/plans/${p.id}/toggle`);
                          await onReload();
                        })
                      }
                      class={`${
                        p.is_active ? "badge-warning" : "badge-success"
                      } py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95`}
                    >
                      <Power size={11} />
                      <span>{p.is_active ? "توقف" : "فعال"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "plan", id: p.id, label: p.name_fa })}
                      class="badge-danger py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Trash2 size={11} />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Addon Packs List */}
          {catalogKind === "addons" && (
            <div class="space-y-2.5">
              {addons.length === 0 ? (
                <div class="glass-card rounded-3xl p-6 text-center text-xs text-[var(--text-secondary)]">
                  هنوز بسته دانلود اضافه تعریف نشده است.
                </div>
              ) : (
                addons.map((a) => (
                  <div key={a.id} class="glass-card rounded-3xl p-3.5 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0 flex-1">
                        <IosTile color="amber" icon={Zap} size={13} compact solid />
                        <span dir="auto" class="font-extrabold text-[12.5px] truncate">
                          {a.name_fa}
                        </span>
                        {!a.is_active && (
                          <span class="badge-danger px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0">
                            غیرفعال
                          </span>
                        )}
                      </div>
                      <span class="px-2.5 py-1 rounded-full badge-success font-extrabold text-[11px] tabular-nums shrink-0">
                        {fmtToman(a.price_toman, lang)} ت
                      </span>
                    </div>

                    <div class="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-2 text-center">
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">سهمیه اضافه</div>
                        <div class="font-extrabold text-[11px] mt-0.5 tabular-nums">{a.downloads_count} دانلود</div>
                      </div>
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">اعتبار</div>
                        <div class="font-extrabold text-[11px] mt-0.5">بدون انقضا</div>
                      </div>
                    </div>

                    <div class="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPlan(null);
                          setEditAddon(a);
                          setEditorOpen(true);
                        }}
                        class="badge-info py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                      >
                        <Pencil size={11} />
                        <span>ویرایش</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle_addon_${a.id}`}
                        onClick={() =>
                          runGuarded(`toggle_addon_${a.id}`, async () => {
                            await api.post(`/api/admin/addons/${a.id}/toggle`);
                            await onReload();
                          })
                        }
                        class={`${
                          a.is_active ? "badge-warning" : "badge-success"
                        } py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95`}
                      >
                        <Power size={11} />
                        <span>{a.is_active ? "توقف" : "فعال"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfirmDelete({ kind: "addon", id: a.id, label: a.name_fa })}
                        class="badge-danger py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                      >
                        <Trash2 size={11} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 2: Coupons & Gift Cards                                   */}
      {/* ================================================================ */}
      {subtab === "promos" && (
        <div class="space-y-2.5">
          {/* Header Row */}
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2">
              <IosTile color="pink" icon={TicketPercent} size={13} compact solid />
              <span class="font-extrabold text-xs">کدهای تخفیف و هدیه</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGiftModalOpen(true)}
                class="px-3 py-1.5 rounded-full badge-info text-[10.5px] font-bold inline-flex items-center gap-1"
              >
                <Plus size={12} />
                <span>کارت هدیه</span>
              </button>
              <button
                type="button"
                onClick={() => setCouponModalOpen(true)}
                class="px-3 py-1.5 rounded-full badge-accent text-[10.5px] font-bold inline-flex items-center gap-1"
              >
                <Plus size={12} />
                <span>کد تخفیف</span>
              </button>
            </div>
          </div>

          {coupons.length === 0 && gifts.length === 0 ? (
            <div class="glass-card rounded-3xl p-6 text-center text-xs text-[var(--text-secondary)]">
              هنوز کد تخفیف یا کارت هدیه‌ای ساخته نشده است.
            </div>
          ) : (
            <div class="space-y-2.5">
              {/* Coupons */}
              {coupons.map((c) => (
                <div key={`cp_${c.id}`} class="glass-card rounded-3xl p-3 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      dir="ltr"
                      onClick={() => copyCode(c.code)}
                      class="font-mono font-extrabold text-xs tracking-wide truncate"
                    >
                      {c.code}
                    </button>
                    <div class="text-end shrink-0">
                      <div class="font-extrabold text-xs text-[var(--accent)] tabular-nums">
                        {c.discount_percent > 0 ? `${c.discount_percent}%` : `${fmtToman(c.discount_amount || 0)} ت`}
                      </div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">تخفیف</div>
                    </div>
                  </div>

                  <div class="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">دفعات استفاده</div>
                      <div dir="ltr" class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {c.used_count} / {c.max_uses}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">تاریخ انقضا</div>
                      <div dir="ltr" class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {c.expires_at ? fmtJalaliShortDate(c.expires_at) : "نامحدود"}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">مهلت باقی‌مانده</div>
                      <div class="font-bold text-[11px] mt-0.5 tabular-nums">{daysLeftFromIso(c.expires_at)}</div>
                    </div>
                  </div>

                  <div class="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => copyCode(c.code)}
                      class="badge-muted py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Copy size={11} />
                      <span>{copiedCode === c.code ? "کپی شد" : "کپی کد"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `toggle_coupon_${c.id}`}
                      onClick={() =>
                        runGuarded(`toggle_coupon_${c.id}`, async () => {
                          await api.post(`/api/admin/coupons/${c.id}/toggle`);
                          await onReload();
                        })
                      }
                      class={`${
                        c.is_active ? "badge-warning" : "badge-success"
                      } py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95`}
                    >
                      <Power size={11} />
                      <span>{c.is_active ? "توقف" : "فعال"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "coupon", id: c.id, label: c.code })}
                      class="badge-danger py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Trash2 size={11} />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}

              {/* Gift Cards */}
              {gifts.map((g) => (
                <div key={`gf_${g.id}`} class="glass-card rounded-3xl p-3 space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      dir="ltr"
                      onClick={() => copyCode(g.code)}
                      class="font-mono font-extrabold text-xs tracking-wide truncate"
                    >
                      {g.code}
                    </button>
                    <div class="text-end shrink-0">
                      <div class="font-extrabold text-xs text-status-success tabular-nums">
                        +{g.bonus_downloads} دانلود / {g.bonus_days} روز
                      </div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">کارت هدیه</div>
                    </div>
                  </div>

                  <div class="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">دفعات استفاده</div>
                      <div dir="ltr" class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {g.used_count} / {g.max_uses}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">تاریخ انقضا</div>
                      <div dir="ltr" class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {g.expires_at ? fmtJalaliShortDate(g.expires_at, lang) : "نامحدود"}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">مهلت باقی‌مانده</div>
                      <div class="font-bold text-[11px] mt-0.5 tabular-nums">{daysLeftFromIso(g.expires_at)}</div>
                    </div>
                  </div>

                  <div class="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => copyCode(g.code)}
                      class="badge-muted py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Copy size={11} />
                      <span>{copiedCode === g.code ? "کپی شد" : "کپی کد"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `toggle_gift_${g.id}`}
                      onClick={() =>
                        runGuarded(`toggle_gift_${g.id}`, async () => {
                          await api.post(`/api/admin/gifts/${g.id}/toggle`);
                          await onReload();
                        })
                      }
                      class={`${
                        g.is_active ? "badge-warning" : "badge-success"
                      } py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95`}
                    >
                      <Power size={11} />
                      <span>{g.is_active ? "توقف" : "فعال"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "gift", id: g.id, label: g.code })}
                      class="badge-danger py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                    >
                      <Trash2 size={11} />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Service, Coupon & Batch Gift Modals */}
      <ServiceEditorModal
        open={editorOpen}
        editPlan={editPlan}
        editAddon={editAddon}
        defaultKind={catalogKind === "addons" ? "addon" : "plan"}
        onClose={() => setEditorOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <CreateCouponModal
        open={couponModalOpen}
        onClose={() => setCouponModalOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <BatchGiftModal
        open={giftModalOpen}
        onClose={() => setGiftModalOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <ConfirmActionModal
        open={Boolean(confirmDelete)}
        title="تایید حذف"
        message={`آیا از حذف «${confirmDelete?.label || ""}» اطمینان دارید؟`}
        confirmLabel="حذف"
        busy={busyKey !== null}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={confirmDeleteItem}
      />
    </div>
  );
}

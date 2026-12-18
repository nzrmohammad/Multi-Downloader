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
      {/* Top 2-Tab Subswitcher */}
      <div class="ios-segment-track">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("plans");
          }}
          class={`ios-segment-btn flex items-center justify-center gap-1.5 ${
            subtab === "plans" ? "ios-segment-active" : ""
          }`}
        >
          <Package size={13} class="text-status-warning" />
          <span>سرویس‌ها و تعرفه‌ها</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("promos");
          }}
          class={`ios-segment-btn flex items-center justify-center gap-1.5 ${
            subtab === "promos" ? "ios-segment-active" : ""
          }`}
        >
          <TicketPercent size={13} class="text-brand-ig" />
          <span>کدهای تخفیف و هدیه</span>
        </button>
      </div>

      {/* ================================================================ */}
      {/* SUBTAB 1: Services & Tariffs                                     */}
      {/* ================================================================ */}
      {subtab === "plans" && (
        <div class="space-y-2.5">
          {/* Header Row */}
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <IosTile color="amber" icon={Package} size={14} compact />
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
              class="btn-primary w-auto px-3.5 py-1.5 rounded-full text-[11px] flex items-center gap-1"
            >
              <Plus size={13} />
              <span>سرویس جدید</span>
            </button>
          </div>

          {/* Category Filter Pills */}
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCatalogKind("plans")}
              class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap inline-flex items-center gap-1 ${
                catalogKind === "plans" ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
              }`}
            >
              <span>💎 دوره کامل ({plans.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setCatalogKind("addons")}
              class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap inline-flex items-center gap-1 ${
                catalogKind === "addons" ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
              }`}
            >
              <Zap size={11} class="text-status-warning" />
              <span>بسته دانلود اضافه ({addons.length})</span>
            </button>
          </div>

          {/* Bulk Bar */}
          {catalogKind === "plans" && plans.length > 0 && (
            <div class="glass-card rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-[10.5px]">
              <span class="font-bold text-[var(--text-secondary)] tabular-nums">
                {activePlansCount} فعال · {inactivePlansCount} غیرفعال
              </span>
              <div class="flex items-center gap-1.5">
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
              </div>
            </div>
          )}

          {/* Plans List */}
          {catalogKind === "plans" && (
            <div class="space-y-2.5">
              {plans.map((p, idx) => (
                <div key={p.id} class="glass-card rounded-3xl p-3 space-y-2.5">
                  {/* Card Header: Price on RIGHT, Plan Name + Icon on LEFT */}
                  <div class="flex items-center justify-between gap-2">
                    <div class="font-extrabold text-xs text-status-success tabular-nums shrink-0">
                      {fmtToman(p.price_toman, lang)} تومان
                    </div>

                    <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePlan(idx, -1)}
                          class="inset-box w-6 h-6 rounded-lg flex items-center justify-center disabled:opacity-35"
                          title="بالا"
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === plans.length - 1}
                          onClick={() => movePlan(idx, 1)}
                          class="inset-box w-6 h-6 rounded-lg flex items-center justify-center disabled:opacity-35"
                          title="پایین"
                        >
                          <ChevronDown size={12} />
                        </button>
                      </div>
                      <span dir="auto" class="font-extrabold text-xs truncate text-start">
                        {p.name_fa}
                      </span>
                      <IosTile color={p.is_active ? "amber" : "indigo"} icon={Package} size={13} compact />
                    </div>
                  </div>

                  {/* Badges Row */}
                  <div class="flex items-center gap-1.5 flex-wrap text-[10px]">
                    <span class="badge-info px-2 py-0.5 rounded-lg font-bold">💎 دوره کامل</span>
                    {p.badge_text && (
                      <span class="badge-warning px-2 py-0.5 rounded-lg font-bold">⭐ {p.badge_text}</span>
                    )}
                    <span class="badge-accent px-2 py-0.5 rounded-lg font-bold uppercase" dir="ltr">
                      {p.max_quality}
                    </span>
                    {p.max_purchases != null && (
                      <span class="badge-muted px-2 py-0.5 rounded-lg font-bold tabular-nums">
                        فروش: {p.purchases_count || 0}/{p.max_purchases}
                      </span>
                    )}
                    {!p.is_active && (
                      <span class="badge-danger px-2 py-0.5 rounded-lg font-bold">غیرفعال</span>
                    )}
                  </div>

                  {/* 3-Column Metrics Box */}
                  <div class="inset-box p-2.5 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">سهمیه روزانه</div>
                      <div class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {p.daily_quota === 0 ? "نامحدود" : `${p.daily_quota} دانلود`}
                      </div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">مدت زمان</div>
                      <div class="font-bold text-[11px] mt-0.5 tabular-nums">{p.duration_days} روز</div>
                    </div>
                    <div>
                      <div class="text-[9.5px] text-[var(--text-secondary)]">سقف فایل</div>
                      <div dir="ltr" class="font-bold text-[11px] mt-0.5 tabular-nums">
                        {p.max_file_mb || 500} MB
                      </div>
                    </div>
                  </div>

                  {/* 4-Button Action Row */}
                  <div class="grid grid-cols-4 gap-1.5 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setEditAddon(null);
                        setEditPlan(p);
                        setEditorOpen(true);
                      }}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-info"
                    >
                      <Pencil size={11} />
                      <span>ویرایش</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey === `clone_${p.id}`}
                      onClick={() => clonePlan(p)}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1"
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
                      class={`inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 ${
                        p.is_active ? "text-status-warning" : "text-status-success"
                      }`}
                    >
                      <Power size={11} />
                      <span>{p.is_active ? "غیرفعال" : "فعال"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "plan", id: p.id, label: p.name_fa })}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-danger"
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
                  <div key={a.id} class="glass-card rounded-3xl p-3 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <div class="font-extrabold text-xs text-status-success tabular-nums shrink-0">
                        {fmtToman(a.price_toman, lang)} تومان
                      </div>
                      <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                        {!a.is_active && (
                          <span class="badge-danger px-2 py-0.5 rounded-lg text-[9.5px] font-bold shrink-0">
                            غیرفعال
                          </span>
                        )}
                        <span dir="auto" class="font-extrabold text-xs truncate text-start">
                          {a.name_fa}
                        </span>
                        <IosTile color="amber" icon={Zap} size={13} compact />
                      </div>
                    </div>

                    <div class="inset-box p-2.5 grid grid-cols-2 gap-2 text-center">
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">سهمیه اضافه</div>
                        <div class="font-bold text-[11px] mt-0.5 tabular-nums">{a.downloads_count} دانلود</div>
                      </div>
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">اعتبار</div>
                        <div class="font-bold text-[11px] mt-0.5">بدون محدودیت</div>
                      </div>
                    </div>

                    <div class="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPlan(null);
                          setEditAddon(a);
                          setEditorOpen(true);
                        }}
                        class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-info"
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
                        class={`inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 ${
                          a.is_active ? "text-status-warning" : "text-status-success"
                        }`}
                      >
                        <Power size={11} />
                        <span>{a.is_active ? "غیرفعال" : "فعال"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => setConfirmDelete({ kind: "addon", id: a.id, label: a.name_fa })}
                        class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-danger"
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
              <IosTile color="pink" icon={TicketPercent} size={14} compact />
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

                  <div class="inset-box p-2.5 grid grid-cols-3 gap-2 text-center">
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

                  <div class="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => copyCode(c.code)}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1"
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
                      class={`inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 ${
                        c.is_active ? "text-status-warning" : "text-status-success"
                      }`}
                    >
                      <Power size={11} />
                      <span>{c.is_active ? "غیرفعال" : "فعال"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "coupon", id: c.id, label: c.code })}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-danger"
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

                  <div class="inset-box p-2.5 grid grid-cols-3 gap-2 text-center">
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

                  <div class="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={() => copyCode(g.code)}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1"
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
                      class={`inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 ${
                        g.is_active ? "text-status-warning" : "text-status-success"
                      }`}
                    >
                      <Power size={11} />
                      <span>{g.is_active ? "غیرفعال" : "فعال"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => setConfirmDelete({ kind: "gift", id: g.id, label: g.code })}
                      class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-danger"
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

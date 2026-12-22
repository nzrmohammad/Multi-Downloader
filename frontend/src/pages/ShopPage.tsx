import { useEffect, useState } from "preact/hooks";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  Flame,
  Gem,
  HardDrive,
  Lightbulb,
  ListChecks,
  Lock,
  Send,
  Shield,
  Sparkles,
  Store,
  Ticket,
  Trash2,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { SheetModal } from "../components/SheetModal";
import { TopupModal } from "../components/wallet/TopupModal";
import { api } from "../lib/api";
import { fmtMbLimit, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { BadgeSideId } from "../lib/themePresets";
import type { AddonPackItem, MePayload, PlanItem } from "../types";

type ShopTab = "plans" | "addons" | "team";

interface Props {
  me: MePayload;
  lang: Lang;
  badgeSide?: BadgeSideId;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ShopPage({ me, lang, badgeSide = "auto", onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [tab, setTab] = useState<ShopTab>("plans");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [couponPreview, setCouponPreview] = useState<{ discount_percent: number; discount_amount: number } | null>(null);
  const [teamMemberId, setTeamMemberId] = useState("");
  const [suggestPlan, setSuggestPlan] = useState<PlanItem | null>(null);
  const [detailPlan, setDetailPlan] = useState<PlanItem | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<PlanItem | null>(null);
  const [confirmAddon, setConfirmAddon] = useState<AddonPackItem | null>(null);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupPrefill, setTopupPrefill] = useState<number | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [createdPaylink, setCreatedPaylink] = useState<{ code: string; url: string } | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const flash = me.flash_sale;
  const flashEndMs = flash?.ends_at ? new Date(flash.ends_at).getTime() : null;
  const flashActive = Boolean(
    flash?.active && (flash.discount_pct || 0) > 0 && (flashEndMs === null || flashEndMs > nowMs),
  );
  const flashHoursLeft = flashActive && flashEndMs ? Math.max(1, Math.ceil((flashEndMs - nowMs) / 3_600_000)) : null;

  function calcFinalPrice(plan: PlanItem): number {
    let disc = 0;
    let effectiveBase = plan.price_toman;
    if (flashActive && flash && plan.price_toman > 0 && plan.price_toman >= (flash.min_price_toman || 0)) {
      const flashDisc = Math.floor((plan.price_toman * flash.discount_pct) / 100);
      disc = Math.min(plan.price_toman, Math.max(0, flashDisc));
      effectiveBase = Math.max(0, plan.price_toman - disc);
    }
    if (couponPreview) {
      let cpDisc = couponPreview.discount_amount || 0;
      if (couponPreview.discount_percent > 0) {
        cpDisc = Math.max(cpDisc, Math.floor((effectiveBase * couponPreview.discount_percent) / 100));
      }
      disc = Math.min(plan.price_toman, disc + Math.max(0, cpDisc));
    }
    const loyaltyPct = me.loyalty?.discount_percent || 0;
    if (loyaltyPct > 0 && plan.price_toman > disc) {
      const loyDisc = Math.floor(((plan.price_toman - disc) * loyaltyPct) / 100);
      disc = Math.min(plan.price_toman, disc + loyDisc);
    }
    return Math.max(0, plan.price_toman - disc);
  }

  function handleSelectPlan(plan: PlanItem) {
    hapticImpact("light");
    if (me.entitlements.is_paid && (me.addon_packs?.length || 0) > 0) {
      setSuggestPlan(plan);
    } else {
      setCheckoutPlan(plan);
    }
  }

  async function applyCouponCode(codeRaw: string) {
    const clean = codeRaw.trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    try {
      const res = await api.post<{
        code: string;
        discount_percent: number;
        discount_amount: number;
      }>("/api/user/coupons/preview", {
        coupon_code: clean,
        plan_id: checkoutPlan?.id || detailPlan?.id || undefined,
      });
      setCouponInput(res.code);
      setAppliedCoupon(res.code);
      setCouponPreview({
        discount_percent: res.discount_percent,
        discount_amount: res.discount_amount,
      });
      hapticNotify("success");
      onNotify(
        res.discount_percent > 0
          ? t("shop_coupon_verified", { pct: res.discount_percent })
          : t("shop_coupon_applied_toast", { code: res.code }),
      );
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function buyPlan(planId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/plans/buy", {
        plan_id: planId,
        coupon_code: appliedCoupon || null,
      });
      hapticNotify("success");
      onNotify(`🎉 ${res.message}`);
      setAppliedCoupon("");
      setCouponInput("");
      setCouponPreview(null);
      setCheckoutPlan(null);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function sharePaylink(planId: number) {
    hapticImpact("light");
    setBusy(true);
    try {
      const res = await api.post<{ code: string; share_url: string }>("/api/user/paylinks", {
        plan_id: planId,
        coupon_code: appliedCoupon || null,
      });
      const fallbackUrl =
        res.share_url ||
        (me.bot_username ? `https://t.me/${me.bot_username.replace(/^@/, "")}?start=pay_${res.code}` : "");
      let copiedOk = false;
      if (fallbackUrl) {
        copiedOk = await navigator.clipboard.writeText(fallbackUrl).then(
          () => true,
          () => false,
        );
      }
      if (copiedOk) {
        hapticNotify("success");
        onNotify(t("paylink_copied"));
        setCreatedPaylink(null);
        setCheckoutPlan(null);
      } else {
        setCreatedPaylink({ code: res.code, url: fallbackUrl || `/start pay_${res.code}` });
      }
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function buyAddon(packId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/addons/buy", { pack_id: packId });
      hapticNotify("success");
      onNotify(`⚡ ${res.message}`);
      setConfirmAddon(null);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function addTeamMember() {
    const cleanId = teamMemberId.trim();
    if (!/^\d{5,15}$/.test(cleanId)) {
      onNotify(lang === "en" ? "Enter a valid numeric Telegram user ID." : "شناسه عددی تلگرام معتبر وارد کنید.", true);
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/user/team", { member_telegram_id: cleanId });
      setTeamMemberId("");
      hapticNotify("success");
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function removeTeamMember(memberId: number) {
    if (busy) return;
    setBusy(true);
    try {
      await api.del(`/api/user/team/${memberId}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const checkoutPayable = checkoutPlan ? calcFinalPrice(checkoutPlan) : 0;
  const shortfall = checkoutPlan ? Math.max(0, checkoutPayable - me.wallet.balance) : 0;
  const quickSavedCoupon = me.birthday?.today_coupon || me.streak?.latest_coupon || null;

  return (
    <div class="space-y-3.5">
      {/* Top Shop Header + Clickable Balance */}
      <div class="flex items-center justify-between gap-2 px-0.5">
        <div class="flex items-center gap-2 font-extrabold text-sm">
          <IosTile color="green" icon={Store} size={15} />
          <span>{t("shop_header_title")}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setTopupPrefill(undefined);
            setTopupOpen(true);
          }}
          class="text-xs font-bold text-[var(--text-secondary)] hover:opacity-80"
        >
          {t("shop_balance_label")}{" "}
          <span class="text-status-success font-extrabold">
            {fmtToman(me.wallet.balance, lang)} {t("toman")}
          </span>
        </button>
      </div>

      {/* Category Segmented Track with Icons */}
      <div class="glass-card rounded-3xl p-1.5 grid grid-cols-3 gap-1">
        {(
          [
            ["plans", t("shop_tab_plans"), Crown, "cyan"],
            ["addons", t("shop_tab_addons"), Zap, "amber"],
            ["team", t("shop_tab_team"), Users, "violet"],
          ] as const
        ).map(([id, label, Icon, color]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setTab(id);
              }}
              class={`rounded-2xl py-2 px-2 flex flex-col items-center gap-1 transition text-[11px] font-bold min-w-0 ${
                active ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <IosTile color={color} icon={Icon} size={14} />
              <span class="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </div>

      {tab === "plans" && (
        <div class="space-y-3">
          {flashActive && flash && (
            <div class="notice-warning-box px-3.5 py-2.5 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <Flame size={16} class="text-status-warning shrink-0" />
                  <div class="min-w-0">
                    <div class="font-extrabold text-xs text-status-warning truncate">
                      {flash.title || (lang === "fa" ? "فروش شگفت‌انگیز محدود" : "Limited Flash Sale")}
                    </div>
                    <div class="text-[10.5px] text-[var(--text-secondary)]">
                      {flash.min_price_toman > 0
                        ? lang === "fa"
                          ? `${flash.discount_pct}% تخفیف خودکار برای پلن‌های بالای ${fmtToman(flash.min_price_toman, lang)}`
                          : `${flash.discount_pct}% off plans over ${fmtToman(flash.min_price_toman, lang)}`
                        : lang === "fa"
                          ? `${flash.discount_pct}% تخفیف خودکار روی همه بسته‌ها`
                          : `${flash.discount_pct}% automatic discount on all plans`}
                      {flashHoursLeft !== null && (
                        <span class="mx-1.5 text-status-warning font-bold tabular-nums">
                          - {flashHoursLeft >= 48 ? t("shop_days_left", { days: Math.ceil(flashHoursLeft / 24) }) : t("shop_time_left", { hours: flashHoursLeft })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span class="badge-warning px-2.5 py-1 rounded-full text-[11px] font-black shrink-0 tabular-nums">
                  -{flash.discount_pct}%
                </span>
              </div>
              {flashHoursLeft !== null && (
                <div class="h-1.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(6, Math.min(100, Math.round((flashHoursLeft / 48) * 100)))}%`,
                      backgroundColor: "var(--status-warning)",
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Compact Collapsible Free vs VIP Comparison Strip */}
          <div class="glass-card rounded-3xl p-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setCompareOpen((v) => !v);
              }}
              class="w-full flex items-center justify-between gap-2 text-start"
            >
              <span class="text-xs font-bold flex items-center gap-1.5 min-w-0">
                <Sparkles size={13} class="text-[var(--accent)] shrink-0" />
                <span class="truncate">{t("shop_compare_title")}</span>
              </span>
              <div class="flex items-center gap-1.5 shrink-0">
                {(me.loyalty?.discount_percent || 0) > 0 && (
                  <span class="px-2 py-0.5 rounded-full badge-success text-[10.5px] font-bold tabular-nums">
                    {t("shop_loyalty_live", { pct: me.loyalty!.discount_percent })}
                  </span>
                )}
                <span class="w-6 h-6 rounded-full inset-box flex items-center justify-center text-[var(--text-secondary)]">
                  <ChevronDown size={13} class={`transition-transform duration-200 ${compareOpen ? "rotate-180" : ""}`} />
                </span>
              </div>
            </button>
            {compareOpen && (
              <div class="overflow-x-auto no-scrollbar pt-1">
                <table class="w-full text-[10.5px] border-separate border-spacing-y-1">
                  <thead>
                    <tr class="text-[var(--text-secondary)]">
                      <th class="text-start font-bold px-2 pb-1">{lang === "en" ? "Feature" : "ویژگی"}</th>
                      <th class="text-center font-bold px-1.5 pb-1">{t("shop_compare_free")}</th>
                      {me.plans.slice(0, 3).map((pl) => (
                        <th key={pl.id} class="text-center font-bold px-1.5 pb-1 text-[var(--accent)] truncate max-w-[72px]">
                          {lang === "en" ? pl.name_en : pl.name_fa}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      {
                        label: lang === "en" ? "Daily Quota" : "سهمیه روزانه",
                        free: "10",
                        val: (pl: (typeof me.plans)[number]) => (pl.daily_quota <= 0 ? "∞" : String(pl.daily_quota)),
                      },
                      {
                        label: lang === "en" ? "Max Size" : "سقف حجم",
                        free: "50MB",
                        val: (pl: (typeof me.plans)[number]) => `${pl.max_file_mb}MB`,
                      },
                      {
                        label: lang === "en" ? "Max Quality" : "سقف کیفیت",
                        free: "720p",
                        val: (pl: (typeof me.plans)[number]) => pl.max_quality.toUpperCase(),
                      },
                      {
                        label: lang === "en" ? "AI Tools" : "ابزار AI",
                        free: "×",
                        val: (pl: (typeof me.plans)[number]) => (pl.allow_ai_tools ? "✓" : "×"),
                      },
                      {
                        label: lang === "en" ? "Priority Queue" : "صف ویژه",
                        free: "×",
                        val: (pl: (typeof me.plans)[number]) => (pl.priority_queue ? "✓" : "×"),
                      },
                    ].map((row) => (
                      <tr key={row.label} class="inset-box">
                        <td class="px-2 py-1.5 font-semibold rounded-s-xl">{row.label}</td>
                        <td dir="ltr" class="px-1.5 py-1.5 text-center text-[var(--text-secondary)] tabular-nums">{row.free}</td>
                        {me.plans.slice(0, 3).map((pl, idx, arr) => {
                          const v = row.val(pl);
                          return (
                            <td
                              key={pl.id}
                              dir="ltr"
                              class={`px-1.5 py-1.5 text-center font-bold tabular-nums ${
                                idx === arr.length - 1 ? "rounded-e-xl" : ""
                              } ${v === "✓" ? "text-status-success" : v === "×" ? "text-[var(--text-secondary)]" : "text-[var(--text-primary)]"}`}
                            >
                              {v}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {me.plans.map((p, idx) => {
            const isCurrent = me.entitlements.is_paid && (me.entitlements.plan_name === p.name_fa || me.entitlements.plan_name === p.name_en);
            const hasLimit = typeof p.max_purchases === "number" && p.max_purchases > 0;
            const remaining = hasLimit ? Math.max(0, (p.max_purchases || 0) - (p.purchases_count || 0)) : null;
            const soldOut = hasLimit && remaining === 0;
            const saleLeftMs = p.sale_ends_at ? new Date(p.sale_ends_at).getTime() - nowMs : null;
            const saleExpired = saleLeftMs !== null && saleLeftMs <= 0;
            const isUnavailable = soldOut || saleExpired;
            const saleHours = saleLeftMs && saleLeftMs > 0 ? Math.ceil(saleLeftMs / 3600000) : null;
            const finalPrice = calcFinalPrice(p);
            const compareAt = p.original_price_toman && p.original_price_toman > finalPrice
              ? p.original_price_toman
              : finalPrice < p.price_toman
                ? p.price_toman
                : null;
            const ribbon = p.badge_text || (hasLimit ? t("shop_limited_badge") : idx === 0 ? t("shop_badge_value") : idx === 1 ? t("shop_badge_popular") : null);
            const ribbonTone = hasLimit || idx === 1 ? "popular" : "value";
            const englishTitle = p.name_en || p.name_fa;
            const stockPct = hasLimit ? Math.min(100, Math.round(((p.purchases_count || 0) / (p.max_purchases || 1)) * 100)) : 0;
            const discountPct = compareAt && compareAt > finalPrice ? Math.round(((compareAt - finalPrice) / compareAt) * 100) : 0;
            const loyaltyPct = me.loyalty?.discount_percent || 0;
            const isFeatured = idx === 1 && !isCurrent;
            const tierMeta =
              idx >= 2 || (p.max_quality === "4k" && idx > 1)
                ? { ring: "loyalty-ring-diamond", Icon: Gem, label: t("shop_tier_diamond") }
                : idx === 1 || p.allow_private_ig
                  ? { ring: "loyalty-ring-gold", Icon: Crown, label: t("shop_tier_gold") }
                  : { ring: "loyalty-ring-silver", Icon: Shield, label: t("shop_tier_silver") };
            const TierIcon = tierMeta.Icon;

            return (
              <div
                key={p.id}
                class={`relative overflow-hidden rounded-3xl transition-all ${
                  isFeatured ? "remna-plan-featured plan-featured-glow" : "remna-plan-card"
                }`}
              >
                {ribbon && (
                  <div
                    class={`${
                      badgeSide === "right" || (badgeSide === "auto" && lang === "en")
                        ? "shop-ribbon-right"
                        : "shop-ribbon-left"
                    } z-10 ${ribbonTone === "popular" ? "shop-ribbon-popular" : "shop-ribbon-value"}`}
                  >
                    {hasLimit ? <Flame size={10} /> : <Sparkles size={10} />}
                    <span>{ribbon}</span>
                  </div>
                )}

                {/* Remnabot-style Plan Header Band */}
                <div class={`remna-plan-header px-4 pb-3 space-y-2 ${ribbon ? "pt-7" : "pt-3.5"}`}>
                  {(isCurrent || discountPct > 0 || loyaltyPct > 0) && (
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div class="flex items-center gap-1.5">
                        {isCurrent && (
                          <span class="px-2.5 py-0.5 rounded-full badge-success text-[10px] font-bold inline-flex items-center gap-1">
                            <CheckCircle2 size={10} />
                            <span>{t("shop_current_plan")}</span>
                          </span>
                        )}
                        <span class="px-2 py-0.5 rounded-full inset-box text-[10px] font-bold text-[var(--text-secondary)]">
                          {tierMeta.label}
                        </span>
                      </div>
                      {discountPct > 0 && (
                        <span class="px-2 py-0.5 rounded-full badge-danger text-[10px] font-bold tabular-nums">
                          {t("shop_discount_off", { pct: discountPct })}
                        </span>
                      )}
                    </div>
                  )}

                  <div dir="ltr" class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class={`w-7 h-7 rounded-xl flex items-center justify-center text-[var(--text-on-accent)] shrink-0 shadow-sm ${tierMeta.ring}`}>
                        <TierIcon size={14} strokeWidth={2.2} />
                      </span>
                      <div class="min-w-0">
                        <div class="font-bold text-[13.5px] truncate">{englishTitle}</div>
                      </div>
                    </div>
                    <div dir={lang === "en" ? "ltr" : "rtl"} class="shrink-0 text-end">
                      {compareAt && (
                        <div class="text-[10px] text-[var(--text-secondary)] line-through tabular-nums">
                          {fmtToman(compareAt, lang)}
                        </div>
                      )}
                      <div class="flex items-baseline justify-end gap-1">
                        <span class="font-bold text-base leading-none text-[var(--accent)] tabular-nums">
                          {fmtToman(finalPrice, lang)}
                        </span>
                        <span class="text-[11px] text-[var(--text-secondary)]">{t("toman")}</span>
                      </div>
                      {p.duration_days > 1 && finalPrice > 0 && (
                        <div class="text-[10px] font-semibold text-[var(--text-secondary)] mt-0.5 tabular-nums">
                          {lang === "en"
                            ? `≈ ${fmtToman(Math.round(finalPrice / p.duration_days), lang)} / day`
                            : `فقط روزی ${fmtToman(Math.round(finalPrice / p.duration_days), lang)}`}
                        </div>
                      )}
                      {loyaltyPct > 0 && finalPrice < p.price_toman && (
                        <div class="text-[10px] font-semibold text-status-success mt-0.5 tabular-nums">
                          {t("shop_loyalty_live", { pct: loyaltyPct })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div class="p-4 pt-3 space-y-3">
                  <p class="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                    {lang === "en" ? p.description_en || p.description_fa : p.description_fa}
                  </p>

                  {(hasLimit || saleHours !== null) && (
                    <div class="inset-box rounded-2xl px-3 py-2 space-y-1.5 text-[10.5px]">
                      <div class="flex items-center justify-between gap-2 font-bold">
                        {hasLimit && (
                          <span class={soldOut ? "text-status-danger" : (remaining || 0) <= 3 ? "text-status-warning" : "text-[var(--accent)]"}>
                            {soldOut
                              ? t("shop_sold_out")
                              : t("shop_stock_left", { left: remaining || 0, total: p.max_purchases || 0 })}
                          </span>
                        )}
                        {saleHours !== null && (
                          <span class="text-status-warning inline-flex items-center gap-1 tabular-nums">
                            <Clock size={11} />
                            <span>
                              {saleHours >= 48
                                ? t("shop_days_left", { days: Math.ceil(saleHours / 24) })
                                : t("shop_time_left", { hours: saleHours })}
                            </span>
                          </span>
                        )}
                      </div>
                      {hasLimit && (
                        <div class="h-1.5 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
                          <div
                            class="h-full rounded-full bg-[var(--accent)] transition-all"
                            style={{ width: `${stockPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4 Key Plan Specs in 1 Single Horizontal Remnabot Line (No /روز) */}
                  {!isCurrent && (p.daily_quota === 0 && me.entitlements.daily_quota > 0 || p.daily_quota > me.entitlements.daily_quota) && (
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="badge-success px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums inline-flex items-center gap-1">
                        {p.daily_quota === 0 ? (
                          <span>{lang === "en" ? "Unlimited daily quota" : "سهمیه روزانه نامحدود"}</span>
                        ) : lang === "en" ? (
                          <span>+{p.daily_quota - me.entitlements.daily_quota} DL / day vs current</span>
                        ) : (
                          <>
                            <span dir="ltr">+{p.daily_quota - me.entitlements.daily_quota}</span>
                            <span>دانلود بیشتر در روز</span>
                          </>
                        )}
                      </span>
                      {p.max_file_mb > me.entitlements.max_file_mb && (
                        <span class="badge-info px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums">
                          {lang === "en"
                            ? `Up to ${fmtMbLimit(p.max_file_mb)}`
                            : `تا ${fmtMbLimit(p.max_file_mb)}`}
                        </span>
                      )}
                    </div>
                  )}
                  <div class="soft-grid-4">
                    <div class="min-w-0 px-0.5">
                      <div class="text-[10px] text-[var(--text-secondary)] flex items-center justify-center gap-0.5 truncate">
                        <Zap size={9} class="text-[var(--accent)] shrink-0" />
                        <span class="truncate">{t("shop_spec_quota")}</span>
                      </div>
                      <div class="font-bold text-[10.5px] mt-0.5 truncate tabular-nums">
                        {p.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: p.daily_quota })}
                      </div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-[10px] text-[var(--text-secondary)] flex items-center justify-center gap-0.5 truncate">
                        <Clock size={9} class="text-status-info shrink-0" />
                        <span class="truncate">{t("shop_spec_days")}</span>
                      </div>
                      <div class="font-bold text-[10.5px] mt-0.5 truncate tabular-nums">
                        {p.duration_days} {lang === "en" ? "d" : "روز"}
                      </div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-[10px] text-[var(--text-secondary)] flex items-center justify-center gap-0.5 truncate">
                        <Sparkles size={9} class="text-status-warning shrink-0" />
                        <span class="truncate">{t("shop_spec_quality")}</span>
                      </div>
                      <div class="font-bold text-[10.5px] mt-0.5 truncate">{p.max_quality}</div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-[10px] text-[var(--text-secondary)] flex items-center justify-center gap-0.5 truncate">
                        <HardDrive size={9} class="text-status-success shrink-0" />
                        <span class="truncate">{t("shop_spec_size")}</span>
                      </div>
                      <div dir="ltr" class="font-bold text-[10.5px] mt-0.5 truncate tabular-nums">
                        {fmtMbLimit(p.max_file_mb)}
                      </div>
                    </div>
                  </div>

                  {/* Clean Action Row: Features Modal Button + Buy CTA */}
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setDetailPlan(p);
                      }}
                      class="px-3.5 py-2.5 rounded-full inset-box text-xs font-bold flex items-center justify-center gap-1 shrink-0 transition active:scale-[0.98]"
                    >
                      <span>{t("shop_features_btn")}</span>
                      <ChevronDown
                        size={13}
                        class={`text-[var(--accent)] transition-transform ${detailPlan?.id === p.id ? "rotate-180" : ""}`}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={isUnavailable}
                      onClick={() => handleSelectPlan(p)}
                      class={`${
                        ribbon && ribbonTone === "value"
                          ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-md ring-1 ring-[var(--accent)]"
                          : "btn-teal-action"
                      } py-2.5 rounded-full flex-1 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-45`}
                    >
                      <Store size={14} />
                      <span>
                        {soldOut
                          ? t("shop_sold_out")
                          : saleExpired
                            ? lang === "en"
                              ? "Sale Ended"
                              : "فروش پایان یافت"
                            : isCurrent
                              ? t("shop_renew_current")
                              : t("shop_buy_now")}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Coupon Input Row + Apply Pill (at bottom of plans list) */}
          <div class="glass-card rounded-3xl p-3 space-y-2">
            <div class="flex items-center gap-2">
              <input
                type="text"
                dir={couponInput ? "ltr" : undefined}
                value={couponInput}
                onInput={(e) => setCouponInput((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && couponInput.trim()) {
                    applyCouponCode(couponInput);
                  }
                }}
                placeholder={t("shop_coupon_ph")}
                class={`input-base rounded-2xl flex-1 text-xs text-start ${couponInput ? "font-mono" : ""}`}
              />
              {appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon("");
                    setCouponInput("");
                    setCouponPreview(null);
                  }}
                  class="px-3 py-2.5 rounded-full badge-danger font-bold text-xs flex items-center gap-1 shrink-0"
                >
                  <X size={13} />
                  <span>{appliedCoupon}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!couponInput.trim() || busy}
                  onClick={() => applyCouponCode(couponInput)}
                  class="btn-teal-action px-4 py-2.5 rounded-full font-bold text-xs flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  <Zap size={13} />
                  <span>{t("shop_coupon_apply")}</span>
                </button>
              )}
            </div>

            {quickSavedCoupon && !appliedCoupon && (
              <div class="inset-box rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span class="flex items-center gap-1.5 font-bold truncate">
                  <Ticket size={13} class="text-status-danger shrink-0" />
                  <code dir="ltr" class="font-mono truncate">{quickSavedCoupon}</code>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => applyCouponCode(quickSavedCoupon)}
                  class="px-3 py-1 rounded-full badge-accent font-bold shrink-0"
                >
                  {t("shop_coupon_use")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "addons" && (
        <div class="space-y-3 anim-fade-up">
          {/* Modern Extra Downloads Balance Hero Card */}
          <div class="remna-plan-featured rounded-3xl p-4 space-y-3">
            <div class="flex items-start justify-between gap-2.5">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="amber" icon={Zap} size={17} solid />
                <div class="min-w-0 space-y-0.5">
                  <div class="font-extrabold text-[13.5px] leading-snug">{t("addon_hero_title")}</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">{t("addon_hero_sub")}</div>
                </div>
              </div>
              <span class="px-2.5 py-0.5 rounded-full badge-success text-[10px] font-bold shrink-0">
                {t("addon_no_expiry")} ∞
              </span>
            </div>

            <div class="inset-box rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
              <div class="flex items-baseline gap-1.5 tabular-nums">
                <span class="text-2xl font-black text-[var(--accent)]">
                  {fmtToman(me.entitlements.extra_quota_balance || 0, lang)}
                </span>
                <span class="text-[11px] font-bold text-[var(--text-secondary)]">
                  {t("addon_remaining_unit")}
                </span>
              </div>
              <span class="px-2.5 py-1 rounded-full badge-muted text-[10px] font-bold shrink-0">
                {lang === "en" ? "Lifetime Credit" : "اعتبار دائمی"}
              </span>
            </div>
          </div>

          {!me.addon_packs?.length ? (
            <div class="glass-card rounded-3xl p-6 text-xs text-[var(--text-secondary)] text-center">—</div>
          ) : (() => {
            const packs = me.addon_packs;
            const unitCosts = packs.map((pk) =>
              pk.price_toman > 0 ? pk.price_toman / Math.max(1, pk.downloads_count) : Number.POSITIVE_INFINITY,
            );
            const maxUnitCost = Math.max(...unitCosts.filter((c) => Number.isFinite(c)), 0);
            const minUnitCost = Math.min(...unitCosts.filter((c) => Number.isFinite(c)), Number.POSITIVE_INFINITY);
            const bestIdx = packs.length > 1 ? unitCosts.indexOf(minUnitCost) : 0;

            return (
              <div class="space-y-2.5">
                {packs.map((pack, idx) => {
                  const perDl =
                    pack.price_toman > 0
                      ? Math.max(1, Math.round(pack.price_toman / Math.max(1, pack.downloads_count)))
                      : 0;
                  const savePct =
                    maxUnitCost > 0 && perDl > 0 && perDl < maxUnitCost
                      ? Math.round(((maxUnitCost - perDl) / maxUnitCost) * 100)
                      : 0;
                  const packTitle = lang === "en" ? pack.name_en || pack.name_fa : pack.name_fa;
                  const isBest = idx === bestIdx;

                  return (
                    <div
                      key={pack.id}
                      class={`rounded-3xl p-4 space-y-3 transition ${
                        isBest ? "remna-plan-featured" : "glass-card"
                      }`}
                    >
                      <div class="flex items-start justify-between gap-2.5">
                        <div class="flex items-start gap-2.5 min-w-0 flex-1">
                          <IosTile
                            color={isBest ? "amber" : idx % 2 === 0 ? "cyan" : "violet"}
                            icon={isBest ? Crown : Zap}
                            size={15}
                            solid={isBest}
                          />
                          <div class="min-w-0 flex-1 space-y-1.5">
                            <div class="flex items-start justify-between gap-2">
                              <div class="font-extrabold text-[13px] leading-snug">{packTitle}</div>
                              {isBest && (
                                <span class="px-2 py-0.5 rounded-full badge-warning text-[9.5px] font-extrabold shrink-0">
                                  {lang === "en" ? "Best Value" : "به‌صرفه‌ترین"}
                                </span>
                              )}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="px-2.5 py-0.5 rounded-full badge-info text-[10px] font-bold inline-flex items-center gap-1 tabular-nums">
                                <span dir="ltr">+{pack.downloads_count}</span>
                                <span>{lang === "en" ? "DL" : "دانلود"}</span>
                              </span>
                              <span class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold">
                                {t("addon_no_expiry")}
                              </span>
                              {savePct >= 5 && (
                                <span class="px-2 py-0.5 rounded-full badge-success text-[10px] font-bold tabular-nums">
                                  {lang === "en" ? `${savePct}% off` : `${savePct}% صرفه‌جویی`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center justify-between gap-3 pt-2.5 border-t border-[var(--border-subtle)]">
                        <div class="min-w-0">
                          <div class="flex items-baseline gap-1 tabular-nums">
                            <span class="text-base font-black text-[var(--text-primary)]">
                              {fmtToman(pack.price_toman, lang)}
                            </span>
                            <span class="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                              {t("toman")}
                            </span>
                          </div>
                          {perDl > 0 && (
                            <div class="text-[10px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                              {t("addon_per_dl", { price: fmtToman(perDl, lang) })}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            hapticImpact("light");
                            setConfirmAddon(pack);
                          }}
                          class={`${
                            isBest ? "btn-emerald-instant" : "btn-teal-action"
                          } px-4 py-2 rounded-2xl font-bold text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50`}
                        >
                          <Zap size={13} />
                          <span>{lang === "en" ? "Buy Pack" : "خرید بسته"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {tab === "team" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div>
            <div class="font-bold text-sm">{t("team_title")}</div>
            <p class="text-[11px] text-[var(--text-secondary)] mt-0.5">{t("team_desc")}</p>
          </div>
          {!me.entitlements.is_team_member && (
            <div class="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={teamMemberId}
                onInput={(e) => setTeamMemberId((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !busy && teamMemberId.trim()) {
                    addTeamMember();
                  }
                }}
                placeholder={t("team_add_ph")}
                class="input-base rounded-2xl flex-1"
              />
              <button type="button" disabled={busy || !teamMemberId.trim()} onClick={addTeamMember} class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0">
                {t("team_add_btn")}
              </button>
            </div>
          )}
          {me.team_members && me.team_members.length > 0 ? (
            <div class="space-y-1.5">
              {me.team_members.map((m) => (
                <div key={m.telegram_id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between text-xs">
                  <span class="font-bold">{m.name}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeTeamMember(m.telegram_id)}
                    class="w-8 h-8 rounded-full badge-danger flex items-center justify-center shrink-0 disabled:opacity-50"
                    aria-label="Remove"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div class="inset-box p-4 rounded-2xl text-xs text-[var(--text-secondary)] text-center space-y-1.5">
              <Users size={22} class="mx-auto text-[var(--accent)] opacity-75" />
              <div>{me.entitlements.is_team_member ? t("team_inherited") : t("team_empty_hint")}</div>
            </div>
          )}
        </div>
      )}

      {/* Smart Addon Suggestion Modal (Screenshot 1) */}
      <SheetModal
        open={Boolean(suggestPlan)}
        onClose={() => setSuggestPlan(null)}
        title={t("shop_suggest_title")}
        icon={Zap}
        iconColor="amber"
        maxWidthClass="max-w-[400px]"
      >
        {suggestPlan && (
          <div class="space-y-2.5">
            <div class="inset-box p-3 rounded-2xl flex items-start gap-2.5 text-xs leading-relaxed">
              <IosTile color="amber" icon={Lightbulb} size={14} />
              <span>{t("shop_suggest_p1", { plan: me.entitlements.plan_name })}</span>
            </div>
            <div class="inset-box p-3 rounded-2xl flex items-start gap-2.5 text-xs leading-relaxed">
              <IosTile color="amber" icon={Zap} size={14} />
              <span>{t("shop_suggest_p2")}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setSuggestPlan(null);
                setTab("addons");
              }}
              class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <Zap size={14} />
              <span>{t("shop_suggest_go_addons")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const chosen = suggestPlan;
                setSuggestPlan(null);
                setCheckoutPlan(chosen);
              }}
              class="btn-secondary rounded-full w-full"
            >
              {t("shop_suggest_continue")}
            </button>
          </div>
        )}
      </SheetModal>

      {/* Pre-Invoice Checkout Modal (Screenshot 2) */}
      <SheetModal
        open={Boolean(checkoutPlan)}
        onClose={() => setCheckoutPlan(null)}
        badgeText={t("invoice_badge")}
        title={t("invoice_title")}
        icon={Store}
        iconColor="green"
        busy={busy}
        maxWidthClass="max-w-[400px]"
      >
        {checkoutPlan && (
          <>
            {(me.store_logo_url || me.invoice_company_name) && (
              <div class="flex items-center gap-2.5 pb-1">
                {me.store_logo_url && (
                  <img src={me.store_logo_url} alt={me.invoice_company_name || me.app_name} class="w-8 h-8 rounded-xl object-contain inset-box p-0.5 shrink-0" />
                )}
                {me.invoice_company_name && (
                  <span class="text-xs font-extrabold truncate">{me.invoice_company_name}</span>
                )}
              </div>
            )}
            <div class="inset-box divide-y divide-[var(--border-subtle)] rounded-2xl overflow-hidden text-xs">
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_plan_row")}</span>
                <span dir="ltr" class="font-extrabold flex items-center gap-1">
                  <Award size={13} class="text-status-warning" />
                  <span>{checkoutPlan.name_en || checkoutPlan.name_fa}</span>
                </span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_quota_row")}</span>
                <span class="font-bold text-[var(--accent)]">
                  {checkoutPlan.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: checkoutPlan.daily_quota })}
                </span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_duration_row")}</span>
                <span class="font-bold">
                  {checkoutPlan.duration_days} {lang === "en" ? "days" : "روز"}
                </span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_quality_row")}</span>
                <span class="font-bold">{checkoutPlan.max_quality}</span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_file_limit_row")}</span>
                <span dir="ltr" class="font-bold tabular-nums">{fmtMbLimit(checkoutPlan.max_file_mb)}</span>
              </div>
              {appliedCoupon && (
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span class="text-[var(--text-secondary)]">{t("shop_coupon_discount")}</span>
                  <div class="flex items-center gap-1.5">
                    <code dir="ltr" class="px-2 py-0.5 rounded-full badge-success font-mono font-bold text-[11px]">
                      {appliedCoupon}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon("");
                        setCouponInput("");
                        setCouponPreview(null);
                      }}
                      aria-label="Clear coupon"
                      class="w-5 h-5 rounded-full badge-muted flex items-center justify-center shrink-0"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              )}
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_payable_row")}</span>
                <div class="text-end">
                  {checkoutPayable < checkoutPlan.price_toman && (
                    <span class="text-[10.5px] text-[var(--text-secondary)] line-through me-1.5 tabular-nums">
                      {fmtToman(checkoutPlan.price_toman, lang)}
                    </span>
                  )}
                  <span class="font-bold text-sm text-status-success tabular-nums">
                    {fmtToman(checkoutPayable, lang)} {t("toman")}
                  </span>
                </div>
              </div>
            </div>

            <div class="inset-box px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-xs">
              <span class="text-[var(--text-secondary)]">{t("checkout_your_balance")}</span>
              <span class="font-bold">
                {fmtToman(me.wallet.balance, lang)} {t("toman")}
              </span>
            </div>

            {shortfall > 0 && (
              <div class="notice-danger-box p-3 space-y-1 text-xs">
                <div class="flex items-center justify-between font-extrabold text-status-danger">
                  <span class="flex items-center gap-1.5">
                    <AlertTriangle size={14} />
                    <span>{t("invoice_shortfall_title")}</span>
                  </span>
                  <span>
                    {fmtToman(shortfall, lang)} {t("toman")}
                  </span>
                </div>
                <p class="text-[11px] text-[var(--text-secondary)]">{t("invoice_shortfall_sub")}</p>
              </div>
            )}

            <div class="space-y-2">
              {shortfall > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setTopupPrefill(shortfall);
                    setCheckoutPlan(null);
                    setTopupOpen(true);
                  }}
                  class="btn-emerald-instant w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Wallet size={14} />
                  <span>{t("shop_topup_shortfall", { amount: `${fmtToman(shortfall, lang)} ${t("toman")}` })}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => buyPlan(checkoutPlan.id)}
                  class="btn-emerald-instant w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Wallet size={14} />
                  <span>{t("checkout_wallet_btn")}</span>
                </button>
              )}

              {createdPaylink && (
                <div class="inset-box p-2.5 rounded-2xl space-y-1.5 text-[11px]">
                  <div class="font-bold text-status-info">
                    {lang === "en" ? "Shareable Payment Link:" : "لینک پرداخت مشترک آماده شد:"}
                  </div>
                  <div class="flex items-center gap-1.5">
                    <code dir="ltr" class="flex-1 truncate font-mono text-[10.5px] bg-[var(--bg-surface)] px-2 py-1 rounded-xl">
                      {createdPaylink.url}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          .writeText(createdPaylink.url)
                          .then(() => onNotify(t("paylink_copied")))
                          .catch(() => {});
                      }}
                      class="badge-accent px-2.5 py-1 rounded-xl font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Copy size={12} />
                      <span>{t("copy_btn")}</span>
                    </button>
                  </div>
                </div>
              )}

              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sharePaylink(checkoutPlan.id)}
                  class="btn-secondary rounded-full flex items-center justify-center gap-1.5 text-[11px]"
                >
                  <Send size={13} class="text-status-info" />
                  <span class="truncate">{t("invoice_send_friend")}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCreatedPaylink(null);
                    setCheckoutPlan(null);
                  }}
                  class="btn-secondary rounded-full text-[11px]"
                >
                  {t("invoice_cancel")}
                </button>
              </div>
            </div>
          </>
        )}
      </SheetModal>

      <SheetModal
        open={Boolean(confirmAddon)}
        onClose={() => setConfirmAddon(null)}
        badgeText={t("addon_confirm_badge")}
        title={confirmAddon ? (lang === "en" ? confirmAddon.name_en || confirmAddon.name_fa : confirmAddon.name_fa) : ""}
        icon={Zap}
        iconColor="amber"
        busy={busy}
        maxWidthClass="max-w-[390px]"
      >
        {confirmAddon && (
          <div class="space-y-3">
            <div class="inset-box divide-y divide-[var(--border-subtle)] rounded-2xl overflow-hidden text-xs">
              <div class="px-3.5 py-2.5 flex items-center justify-between">
                <span class="text-[var(--text-secondary)]">{t("addon_confirm_badge")}</span>
                <span dir="ltr" class="font-bold text-[var(--accent)] tabular-nums">+{confirmAddon.downloads_count} DL</span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between">
                <span class="text-[var(--text-secondary)]">{t("invoice_payable_row")}</span>
                <span class="font-bold text-status-success tabular-nums">
                  {fmtToman(confirmAddon.price_toman, lang)} {t("toman")}
                </span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between">
                <span class="text-[var(--text-secondary)]">{t("checkout_your_balance")}</span>
                <span class="font-bold tabular-nums">
                  {fmtToman(me.wallet.balance, lang)} {t("toman")}
                </span>
              </div>
            </div>

            {confirmAddon.price_toman > me.wallet.balance ? (
              <button
                type="button"
                onClick={() => {
                  setTopupPrefill(Math.max(0, confirmAddon.price_toman - me.wallet.balance));
                  setConfirmAddon(null);
                  setTopupOpen(true);
                }}
                class="btn-emerald-instant w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Wallet size={14} />
                <span>{t("invoice_topup_cta")}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => buyAddon(confirmAddon.id)}
                class="btn-emerald-instant w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Zap size={14} />
                <span>{t("addon_confirm_btn")}</span>
              </button>
            )}
          </div>
        )}
      </SheetModal>

      <TopupModal
        open={topupOpen}
        me={me}
        lang={lang}
        initialAmount={topupPrefill}
        onClose={() => setTopupOpen(false)}
        onReloadMe={onReloadMe}
        onNotify={onNotify}
      />

      {/* Plan Full Features & Permissions Modal */}
      <SheetModal
        open={Boolean(detailPlan)}
        onClose={() => setDetailPlan(null)}
        title={detailPlan ? detailPlan.name_en || detailPlan.name_fa : ""}
        subtitle={t("shop_features_modal_sub")}
        icon={ListChecks}
        iconColor="cyan"
        maxWidthClass="max-w-[400px]"
        footer={
          detailPlan ? (() => {
            const hasLim = typeof detailPlan.max_purchases === "number" && detailPlan.max_purchases > 0;
            const sold = hasLim && Math.max(0, (detailPlan.max_purchases || 0) - (detailPlan.purchases_count || 0)) === 0;
            const exp = detailPlan.sale_ends_at ? new Date(detailPlan.sale_ends_at).getTime() <= Date.now() : false;
            const unavail = sold || exp;
            return (
              <button
                type="button"
                disabled={unavail}
                onClick={() => {
                  if (unavail) return;
                  const chosen = detailPlan;
                  setDetailPlan(null);
                  handleSelectPlan(chosen);
                }}
                class="btn-teal-action w-full py-2.5 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Store size={14} />
                <span>{sold ? t("shop_sold_out") : exp ? (lang === "en" ? "Sale Ended" : "پایان فروش") : t("shop_buy_now")}</span>
              </button>
            );
          })() : undefined
        }
      >
        {detailPlan && (
          <div class="space-y-3 pb-1">
            <div class="inset-box rounded-2xl p-3 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-xs text-[var(--text-secondary)]">{t("invoice_payable_row")}</span>
                <span class="font-bold text-sm text-[var(--accent)] tabular-nums">
                  {fmtToman(calcFinalPrice(detailPlan), lang)} {t("toman")}
                </span>
              </div>
              <p class="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                {lang === "en" ? detailPlan.description_en || detailPlan.description_fa : detailPlan.description_fa}
              </p>
            </div>

            <div class="soft-grid-4">
              <div class="min-w-0">
                <div class="text-[10px] text-[var(--text-secondary)]">{t("shop_spec_quota")}</div>
                <div class="font-bold text-[11px] mt-0.5 truncate tabular-nums">
                  {detailPlan.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: detailPlan.daily_quota })}
                </div>
              </div>
              <div class="min-w-0">
                <div class="text-[10px] text-[var(--text-secondary)]">{t("shop_spec_days")}</div>
                <div class="font-bold text-[11px] mt-0.5 truncate tabular-nums">
                  {detailPlan.duration_days} {lang === "en" ? "d" : "روز"}
                </div>
              </div>
              <div class="min-w-0">
                <div class="text-[10px] text-[var(--text-secondary)]">{t("shop_spec_quality")}</div>
                <div class="font-bold text-[11px] mt-0.5 truncate">{detailPlan.max_quality}</div>
              </div>
              <div class="min-w-0">
                <div class="text-[10px] text-[var(--text-secondary)]">{t("shop_spec_size")}</div>
                <div dir="ltr" class="font-bold text-[11px] mt-0.5 truncate tabular-nums">
                  {fmtMbLimit(detailPlan.max_file_mb)}
                </div>
              </div>
            </div>

            <div class="inset-box rounded-2xl divide-y divide-[var(--border-subtle)] overflow-hidden">
              {(
                [
                  { key: "playlist", label: t("perm_playlist"), enabled: detailPlan.allow_playlist ?? true },
                  { key: "convert", label: t("perm_convert"), enabled: detailPlan.allow_format_convert ?? true },
                  { key: "ig", label: t("perm_private_ig"), enabled: Boolean(detailPlan.allow_private_ig) },
                  { key: "ai", label: t("perm_ai_tools"), enabled: Boolean(detailPlan.allow_ai_tools) },
                  { key: "vip", label: t("perm_vip_queue"), enabled: Boolean(detailPlan.priority_queue) },
                ] as const
              ).map((perm) => (
                <div key={perm.key} class="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-2 min-w-0">
                    <span
                      class={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                        perm.enabled ? "badge-success" : "badge-muted"
                      }`}
                    >
                      {perm.enabled ? <Check size={12} strokeWidth={2.6} /> : <Lock size={11} />}
                    </span>
                    <span class={perm.enabled ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}>
                      {perm.label}
                    </span>
                  </div>
                  <span
                    class={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      perm.enabled ? "badge-success" : "badge-muted"
                    }`}
                  >
                    {perm.enabled ? t("shop_perm_included") : t("shop_perm_locked")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </SheetModal>
    </div>
  );
}

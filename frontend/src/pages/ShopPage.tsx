import { useEffect, useState } from "preact/hooks";
import { ProgressBar } from "../components/ProgressBar";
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
import {
  ShopCheckoutModal,
  ShopConfirmAddonModal,
  ShopPlanFeaturesModal,
  ShopSuggestAddonModal,
} from "../components/shop/ShopModals";
import { CustomPlanBuilder } from "../components/shop/CustomPlanBuilder";
import { TopupModal } from "../components/wallet/TopupModal";
import { api } from "../lib/api";
import { copyToClipboard } from "../lib/clipboard";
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
        copiedOk = await copyToClipboard(fallbackUrl);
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
        <div class="flex items-center gap-2 font-extrabold text-subhead">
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
          class="text-body font-bold text-secondary hover:opacity-80"
        >
          {t("shop_balance_label")}{" "}
          <span class="text-status-success font-extrabold">
            {fmtToman(me.wallet.balance, lang)} {t("toman")}
          </span>
        </button>
      </div>

      {/* Category Segmented Track with Icons */}
      <div class="glass-card rounded-card p-1.5 grid grid-cols-3 gap-1">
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
              class={`rounded-card py-2 px-2 flex flex-col items-center gap-1 transition text-meta font-bold min-w-0 ${
                active ? "ios-segment-active text-primary" : "text-secondary"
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
                    <div class="font-extrabold text-body text-status-warning truncate">
                      {flash.title || (lang === "fa" ? "فروش شگفت‌انگیز محدود" : "Limited Flash Sale")}
                    </div>
                    <div class="field-hint">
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
                <span class="badge-warning badge-pill-md font-black shrink-0 tabular-nums">
                  -{flash.discount_pct}%
                </span>
              </div>
              {flashHoursLeft !== null && (
                <ProgressBar
                  value={Math.max(6, Math.round((flashHoursLeft / 48) * 100))}
                  size="sm"
                  tone="warning"
                  durationClass="duration-500"
                />
              )}
            </div>
          )}

          {/* Loyalty Progress Strip */}
          {me.loyalty && (
            <div class="glass-card rounded-card p-3 space-y-1.5 text-meta">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold">
                  {lang === "en" ? "Loyalty Level" : "سطح وفاداری"}:{" "}
                  <span class="text-accent">
                    {lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa}
                  </span>
                </span>
                <span class="badge-success badge-pill-md tabular-nums">
                  {me.loyalty.points} {lang === "en" ? "pts" : "امتیاز"}
                </span>
              </div>
              {me.loyalty.next_target_points != null && me.loyalty.next_target_points > me.loyalty.points && (
                <>
                  <ProgressBar
                    value={Math.min(100, Math.round((me.loyalty.points / Math.max(1, me.loyalty.next_target_points)) * 100))}
                    size="sm"
                    tone="accent"
                  />
                  <div class="text-badge text-secondary">
                    {lang === "en"
                      ? `${me.loyalty.next_target_points - me.loyalty.points} pts to next discount tier`
                      : `${me.loyalty.next_target_points - me.loyalty.points} امتیاز تا سطح تخفیف بعدی`}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Smart Plan Recommendation */}
          {me.entitlements && (
            <div class="glass-card rounded-card p-3 flex items-center justify-between gap-2 text-meta">
              <div class="min-w-0">
                <div class="font-bold truncate">
                  {lang === "en" ? "Smart Recommendation" : "پیشنهاد هوشمند بر اساس مصرف"}
                </div>
                <div class="text-badge text-secondary truncate">
                  {me.entitlements.used_today >= Math.max(1, me.entitlements.daily_quota) && me.entitlements.daily_quota > 0
                    ? lang === "en"
                      ? "You hit today's quota — a custom or Pro plan fits best."
                      : "سقف امروز پر شده — پلن حرفه‌ای یا دلخواه به‌صرفه‌تر است."
                    : lang === "en"
                      ? `Current plan: ${me.entitlements.plan_name} · ${me.entitlements.used_today}/${me.entitlements.daily_quota || "∞"} today`
                      : `پلن فعلی: ${me.entitlements.plan_name} · مصرف امروز: ${me.entitlements.used_today}/${me.entitlements.daily_quota || "∞"}`}
                </div>
              </div>
              <span class="badge-info badge-pill-md shrink-0">
                {me.entitlements.max_quality.toUpperCase()}
              </span>
            </div>
          )}

          {/* Dynamic Plan Builder */}
          <CustomPlanBuilder
            lang={lang}
            balance={me.wallet.balance}
            activePaidPlanName={me.entitlements.is_paid ? me.entitlements.plan_name : undefined}
            onPurchased={onReloadMe}
            onNotify={onNotify}
          />

          {/* Compact Collapsible Free vs VIP Comparison Strip */}
          <div class="glass-card rounded-card p-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setCompareOpen((v) => !v);
              }}
              class="w-full flex items-center justify-between gap-2 text-start"
            >
              <span class="text-body font-bold flex items-center gap-1.5 min-w-0">
                <Sparkles size={13} class="text-accent shrink-0" />
                <span class="truncate">{t("shop_compare_title")}</span>
              </span>
              <div class="flex items-center gap-1.5 shrink-0">
                {(me.loyalty?.discount_percent || 0) > 0 && (
                  <span class="badge-success badge-pill-md tabular-nums">
                    {t("shop_loyalty_live", { pct: me.loyalty!.discount_percent })}
                  </span>
                )}
                <span class="btn-icon-xs badge-muted  text-secondary">
                  <ChevronDown size={13} class={`transition-transform duration-200 ${compareOpen ? "rotate-180" : ""}`} />
                </span>
              </div>
            </button>
            {compareOpen && (
              <div class="overflow-x-auto no-scrollbar pt-1">
                <table class="w-full text-meta border-separate border-spacing-y-1">
                  <thead>
                    <tr class="text-secondary">
                      <th class="text-start font-bold px-2 pb-1">{lang === "en" ? "Feature" : "ویژگی"}</th>
                      <th class="text-center font-bold px-1.5 pb-1">{t("shop_compare_free")}</th>
                      {me.plans.slice(0, 3).map((pl) => (
                        <th key={pl.id} class="text-center font-bold px-1.5 pb-1 text-accent truncate max-w-[72px]">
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
                        <td dir="ltr" class="px-1.5 py-1.5 text-center text-secondary tabular-nums">{row.free}</td>
                        {me.plans.slice(0, 3).map((pl, idx, arr) => {
                          const v = row.val(pl);
                          return (
                            <td
                              key={pl.id}
                              dir="ltr"
                              class={`px-1.5 py-1.5 text-center font-bold tabular-nums ${
                                idx === arr.length - 1 ? "rounded-e-xl" : ""
                              } ${v === "✓" ? "text-status-success" : v === "×" ? "text-secondary" : "text-primary"}`}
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
                          <span class="badge-success badge-pill-md">
                            <CheckCircle2 size={10} />
                            <span>{t("shop_current_plan")}</span>
                          </span>
                        )}
                        <span class="px-2 py-0.5 rounded-full inset-box text-badge font-bold text-secondary">
                          {tierMeta.label}
                        </span>
                      </div>
                      {discountPct > 0 && (
                        <span class="badge-danger badge-pill tabular-nums">
                          {t("shop_discount_off", { pct: discountPct })}
                        </span>
                      )}
                    </div>
                  )}

                  <div dir="ltr" class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class={`w-7 h-7 rounded-control flex items-center justify-center text-on-accent shrink-0 shadow-sm ${tierMeta.ring}`}>
                        <TierIcon size={14} strokeWidth={2.2} />
                      </span>
                      <div class="min-w-0">
                        <div class="font-bold text-title truncate">{englishTitle}</div>
                      </div>
                    </div>
                    <div dir={lang === "en" ? "ltr" : "rtl"} class="shrink-0 text-end">
                      {compareAt && (
                        <div class="text-badge text-secondary line-through tabular-nums">
                          {fmtToman(compareAt, lang)}
                        </div>
                      )}
                      <div class="flex items-baseline justify-end gap-1">
                        <span class="font-bold text-heading leading-none text-accent tabular-nums">
                          {fmtToman(finalPrice, lang)}
                        </span>
                        <span class="field-hint">{t("toman")}</span>
                      </div>
                      {p.duration_days > 1 && finalPrice > 0 && (
                        <div class="text-badge font-semibold text-secondary mt-0.5 tabular-nums">
                          {lang === "en"
                            ? `≈ ${fmtToman(Math.round(finalPrice / p.duration_days), lang)} / day`
                            : `فقط روزی ${fmtToman(Math.round(finalPrice / p.duration_days), lang)}`}
                        </div>
                      )}
                      {loyaltyPct > 0 && finalPrice < p.price_toman && (
                        <div class="text-badge font-semibold text-status-success mt-0.5 tabular-nums">
                          {t("shop_loyalty_live", { pct: loyaltyPct })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div class="p-4 pt-3 space-y-3">
                  <p class="text-meta text-secondary leading-relaxed">
                    {lang === "en" ? p.description_en || p.description_fa : p.description_fa}
                  </p>

                  {(hasLimit || saleHours !== null) && (
                    <div class="inset-box px-3 py-2 space-y-1.5 text-meta">
                      <div class="flex items-center justify-between gap-2 font-bold">
                        {hasLimit && (
                          <span class={soldOut ? "text-status-danger" : (remaining || 0) <= 3 ? "text-status-warning" : "text-accent"}>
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
                      {hasLimit && <ProgressBar value={stockPct} size="sm" tone="accent" />}
                    </div>
                  )}

                  {/* 4 Key Plan Specs in 1 Single Horizontal Remnabot Line (No /روز) */}
                  {!isCurrent && (p.daily_quota === 0 && me.entitlements.daily_quota > 0 || p.daily_quota > me.entitlements.daily_quota) && (
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="badge-success badge-pill tabular-nums">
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
                        <span class="badge-info badge-pill tabular-nums">
                          {lang === "en"
                            ? `Up to ${fmtMbLimit(p.max_file_mb)}`
                            : `تا ${fmtMbLimit(p.max_file_mb)}`}
                        </span>
                      )}
                    </div>
                  )}
                  <div class="soft-grid-4">
                    <div class="min-w-0 px-0.5">
                      <div class="text-badge text-secondary flex items-center justify-center gap-0.5 truncate">
                        <Zap size={9} class="text-accent shrink-0" />
                        <span class="truncate">{t("shop_spec_quota")}</span>
                      </div>
                      <div class="font-bold text-meta mt-0.5 truncate tabular-nums">
                        {p.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: p.daily_quota })}
                      </div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-badge text-secondary flex items-center justify-center gap-0.5 truncate">
                        <Clock size={9} class="text-status-info shrink-0" />
                        <span class="truncate">{t("shop_spec_days")}</span>
                      </div>
                      <div class="font-bold text-meta mt-0.5 truncate tabular-nums">
                        {p.duration_days} {lang === "en" ? "d" : "روز"}
                      </div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-badge text-secondary flex items-center justify-center gap-0.5 truncate">
                        <Sparkles size={9} class="text-status-warning shrink-0" />
                        <span class="truncate">{t("shop_spec_quality")}</span>
                      </div>
                      <div class="font-bold text-meta mt-0.5 truncate">{p.max_quality}</div>
                    </div>
                    <div class="min-w-0 px-0.5">
                      <div class="text-badge text-secondary flex items-center justify-center gap-0.5 truncate">
                        <HardDrive size={9} class="text-status-success shrink-0" />
                        <span class="truncate">{t("shop_spec_size")}</span>
                      </div>
                      <div dir="ltr" class="font-bold text-meta mt-0.5 truncate tabular-nums">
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
                      class="px-3.5 py-2.5 rounded-full inset-box text-body font-bold flex items-center justify-center gap-1 shrink-0 transition active:scale-95"
                    >
                      <span>{t("shop_features_btn")}</span>
                      <ChevronDown
                        size={13}
                        class={`text-accent transition-transform ${detailPlan?.id === p.id ? "rotate-180" : ""}`}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={isUnavailable}
                      onClick={() => handleSelectPlan(p)}
                      class={`${
                        ribbon && ribbonTone === "value"
                          ? "bg-accent-solid text-on-accent shadow-md ring-1 ring-accent"
                          : "btn-teal-action"
                      } py-2.5 rounded-full flex-1 font-bold text-body flex items-center justify-center gap-1.5 disabled:opacity-45`}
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
          <div class="glass-card rounded-card p-3 space-y-2">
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
                class={`input-base flex-1 text-body text-start ${couponInput ? "font-mono" : ""}`}
              />
              {appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon("");
                    setCouponInput("");
                    setCouponPreview(null);
                  }}
                  class="btn-danger btn-md btn-pill px-3 shrink-0"
                >
                  <X size={13} />
                  <span>{appliedCoupon}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!couponInput.trim() || busy}
                  onClick={() => applyCouponCode(couponInput)}
                  class="btn-teal-action btn-md btn-pill gap-1 shrink-0"
                >
                  <Zap size={13} />
                  <span>{t("shop_coupon_apply")}</span>
                </button>
              )}
            </div>

            {quickSavedCoupon && !appliedCoupon && (
              <div class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-meta">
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
          {!me.addon_packs?.length ? (
            <div class="glass-card rounded-card p-6 text-body text-secondary text-center">—</div>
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
                              <div class="font-extrabold text-title leading-snug">{packTitle}</div>
                              {isBest && (
                                <span class="badge-warning badge-pill font-extrabold shrink-0">
                                  {lang === "en" ? "Best Value" : "به‌صرفه‌ترین"}
                                </span>
                              )}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="badge-info badge-pill-md tabular-nums">
                                <span dir="ltr">+{pack.downloads_count}</span>
                                <span>{lang === "en" ? "DL" : "دانلود"}</span>
                              </span>
                              <span class="badge-muted badge-pill">
                                {t("addon_no_expiry")}
                              </span>
                              {savePct >= 5 && (
                                <span class="badge-success badge-pill tabular-nums">
                                  {lang === "en" ? `${savePct}% off` : `${savePct}% صرفه‌جویی`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center justify-between gap-3 pt-2.5 border-t border-subtle">
                        <div class="min-w-0">
                          <div class="flex items-baseline gap-1 tabular-nums">
                            <span class="text-heading font-black text-primary">
                              {fmtToman(pack.price_toman, lang)}
                            </span>
                            <span class="text-meta font-semibold text-secondary">
                              {t("toman")}
                            </span>
                          </div>
                          {perDl > 0 && (
                            <div class="text-badge text-secondary tabular-nums mt-0.5">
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
                          } px-4 py-2 rounded-card font-bold text-body inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50`}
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
        <div class="glass-card rounded-card p-4 space-y-3">
          <div>
            <div class="font-bold text-subhead">{t("team_title")}</div>
            <p class="field-hint mt-0.5">{t("team_desc")}</p>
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
                class="input-base flex-1"
              />
              <button type="button" disabled={busy || !teamMemberId.trim()} onClick={addTeamMember} class="btn-teal-action px-4 btn-pill shrink-0">
                {t("team_add_btn")}
              </button>
            </div>
          )}
          {me.team_members && me.team_members.length > 0 ? (
            <div class="space-y-1.5">
              {me.team_members.map((m) => (
                <div key={m.telegram_id} class="inset-box px-3 py-2 flex items-center justify-between text-body">
                  <span class="font-bold">{m.name}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeTeamMember(m.telegram_id)}
                    class="btn-icon badge-danger disabled:opacity-50"
                    aria-label="Remove"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div class="inset-box p-4 text-body text-secondary text-center space-y-1.5">
              <Users size={22} class="mx-auto text-accent opacity-75" />
              <div>{me.entitlements.is_team_member ? t("team_inherited") : t("team_empty_hint")}</div>
            </div>
          )}
        </div>
      )}

      <ShopSuggestAddonModal
        suggestPlan={suggestPlan}
        me={me}
        lang={lang}
        onClose={() => setSuggestPlan(null)}
        onGoAddons={() => setTab("addons")}
        onContinueCheckout={(plan) => setCheckoutPlan(plan)}
      />

      <ShopCheckoutModal
        checkoutPlan={checkoutPlan}
        me={me}
        lang={lang}
        busy={busy}
        appliedCoupon={appliedCoupon}
        checkoutPayable={checkoutPayable}
        shortfall={shortfall}
        createdPaylink={createdPaylink}
        onClearCoupon={() => {
          setAppliedCoupon("");
          setCouponInput("");
          setCouponPreview(null);
        }}
        onTopupShortfall={(amount) => {
          setTopupPrefill(amount);
          setCheckoutPlan(null);
          setTopupOpen(true);
        }}
        onBuyPlan={buyPlan}
        onSharePaylink={sharePaylink}
        onClose={() => {
          setCreatedPaylink(null);
          setCheckoutPlan(null);
        }}
        onNotify={onNotify}
      />

      <ShopConfirmAddonModal
        addon={confirmAddon}
        me={me}
        lang={lang}
        busy={busy}
        onTopup={(amount) => {
          setTopupPrefill(amount);
          setConfirmAddon(null);
          setTopupOpen(true);
        }}
        onBuyAddon={buyAddon}
        onClose={() => setConfirmAddon(null)}
      />

      <TopupModal
        open={topupOpen}
        me={me}
        lang={lang}
        initialAmount={topupPrefill}
        onClose={() => setTopupOpen(false)}
        onReloadMe={onReloadMe}
        onNotify={onNotify}
      />

      <ShopPlanFeaturesModal
        plan={detailPlan}
        lang={lang}
        calcFinalPrice={calcFinalPrice}
        onSelectPlan={handleSelectPlan}
        onClose={() => setDetailPlan(null)}
      />
    </div>
  );
}

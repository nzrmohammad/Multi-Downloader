import { useState } from "preact/hooks";
import {
  AlertTriangle,
  Award,
  Crown,
  Lightbulb,
  Send,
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
import { fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { AddonPackItem, MePayload, PlanItem } from "../types";

type ShopTab = "plans" | "addons" | "team";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ShopPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [tab, setTab] = useState<ShopTab>("plans");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [suggestPlan, setSuggestPlan] = useState<PlanItem | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<PlanItem | null>(null);
  const [confirmAddon, setConfirmAddon] = useState<AddonPackItem | null>(null);
  const [topupOpen, setTopupOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  function handleSelectPlan(plan: PlanItem) {
    hapticImpact("light");
    if (me.entitlements.is_paid && (me.addon_packs?.length || 0) > 0) {
      setSuggestPlan(plan);
    } else {
      setCheckoutPlan(plan);
    }
  }

  function applyCouponCode(codeRaw: string) {
    const clean = codeRaw.trim().toUpperCase();
    if (!clean) return;
    setCouponInput(clean);
    setAppliedCoupon(clean);
    hapticNotify("success");
    onNotify(t("shop_coupon_applied_toast", { code: clean }));
  }

  async function buyPlan(planId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/plans/buy", {
        plan_id: planId,
        coupon_code: appliedCoupon || couponInput.trim() || null,
      });
      hapticNotify("success");
      onNotify(`🎉 ${res.message}`);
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
      const res = await api.post<{ share_url: string }>("/api/user/paylinks", { plan_id: planId });
      await navigator.clipboard.writeText(res.share_url).catch(() => {});
      hapticNotify("success");
      onNotify(t("paylink_copied"));
      setCheckoutPlan(null);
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
    if (!teamMemberId.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/team", { member_telegram_id: teamMemberId.trim() });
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
    try {
      await api.del(`/api/user/team/${memberId}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  const shortfall = checkoutPlan ? Math.max(0, checkoutPlan.price_toman - me.wallet.balance) : 0;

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
          {me.plans.map((p, idx) => {
            const ribbon = idx === 0 ? t("shop_badge_value") : idx === 1 ? t("shop_badge_popular") : null;
            const englishTitle = p.name_en || p.name_fa;
            return (
              <div key={p.id} class={`relative overflow-hidden glass-card rounded-3xl p-4 space-y-3 ${ribbon ? "pt-6" : ""}`}>
                {/* Top-Left Corner Ribbon Badge */}
                {ribbon && (
                  <div class={`shop-ribbon-left ${idx === 0 ? "shop-ribbon-value" : "shop-ribbon-popular"}`}>
                    <Sparkles size={10} />
                    <span>{ribbon}</span>
                  </div>
                )}

                {/* English Name on Left, Price on Right */}
                <div dir="ltr" class="flex items-center justify-between gap-2">
                  <div class="font-extrabold text-sm flex items-center gap-1.5 min-w-0">
                    <Award size={16} class="text-status-warning shrink-0" />
                    <span class="truncate">{englishTitle}</span>
                  </div>
                  <div dir="rtl" class="shrink-0">
                    <span class="font-extrabold text-base text-[var(--accent)]">
                      {fmtToman(p.price_toman, lang)}
                    </span>{" "}
                    <span class="text-[11px] text-[var(--text-secondary)]">{t("toman")}</span>
                  </div>
                </div>

                <p class="text-[11px] text-[var(--text-secondary)]">
                  {lang === "en" ? p.description_en || p.description_fa : p.description_fa}
                </p>

                <div class="soft-grid-2 text-[11px]">
                  <div>
                    <div class="text-[9.5px] text-[var(--text-secondary)]">{t("shop_feature_quota")}</div>
                    <div class="font-extrabold truncate tabular-nums">
                      {p.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: p.daily_quota })}
                    </div>
                  </div>
                  <div>
                    <div class="text-[9.5px] text-[var(--text-secondary)]">{t("shop_feature_days")}</div>
                    <div class="font-extrabold truncate tabular-nums">
                      {p.duration_days} {lang === "en" ? "days" : "روز"}
                    </div>
                  </div>
                  <div>
                    <div class="text-[9.5px] text-[var(--text-secondary)]">{t("shop_feature_quality")}</div>
                    <div class="font-extrabold truncate">{t("max_quality_badge", { q: p.max_quality })}</div>
                  </div>
                  <div>
                    <div class="text-[9.5px] text-[var(--text-secondary)]">{t("shop_feature_size")}</div>
                    <div class="font-extrabold truncate tabular-nums">{t("max_file_badge", { mb: p.max_file_mb })}</div>
                  </div>
                </div>

                {(p.allow_private_ig || p.priority_queue) && (
                  <div class="grid grid-cols-2 gap-1.5 text-[10.5px] font-bold">
                    {p.allow_private_ig && (
                      <span class="px-2.5 py-1 rounded-xl badge-ig text-center truncate">
                        IG Private
                      </span>
                    )}
                    {p.priority_queue && (
                      <span class="px-2.5 py-1 rounded-xl badge-warning text-center truncate">
                        VIP Queue
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleSelectPlan(p)}
                  class="btn-teal-action py-2.5 rounded-full w-full font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Store size={14} />
                  <span>{t("shop_buy_now")}</span>
                </button>
              </div>
            );
          })}

          {/* Coupon Input Row + Apply Pill */}
          <div class="glass-card rounded-3xl p-3 flex items-center gap-2">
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
            <button
              type="button"
              disabled={!couponInput.trim()}
              onClick={() => applyCouponCode(couponInput)}
              class="btn-teal-action px-4 py-2.5 rounded-full font-extrabold text-xs flex items-center gap-1 shrink-0 disabled:opacity-50"
            >
              <Zap size={13} />
              <span>{t("shop_coupon_apply")}</span>
            </button>
          </div>

          {/* Saved Streak / Lucky Coupon Quick-Use Card */}
          {me.streak?.latest_coupon && (
            <div class="space-y-1.5 pt-0.5">
              <div class="text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1.5 px-1">
                <Ticket size={13} class="text-status-danger" />
                <span>{t("shop_lucky_coupons_title")}</span>
              </div>
              <div class="glass-card rounded-3xl p-3 flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div dir="ltr" class="font-mono font-extrabold text-xs flex items-center gap-1.5 truncate">
                    <Ticket size={13} class="text-status-danger shrink-0" />
                    <span class="truncate">{me.streak.latest_coupon}</span>
                  </div>
                  <div class="text-[11px] font-bold text-status-success mt-0.5">30% {lang === "en" ? "OFF" : "تخفیف"}</div>
                </div>
                <button
                  type="button"
                  onClick={() => applyCouponCode(me.streak!.latest_coupon!)}
                  class="btn-teal-action px-4 py-2 rounded-full font-extrabold text-xs flex items-center gap-1 shrink-0"
                >
                  <Zap size={12} />
                  <span>{t("shop_coupon_use")}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "addons" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="font-bold text-sm">{t("addons_title")}</div>
            <span class="text-[11px] px-2.5 py-0.5 rounded-full badge-accent font-bold">
              {t("addons_remaining", { count: me.entitlements.extra_quota_balance || 0 })}
            </span>
          </div>
          {!me.addon_packs?.length ? (
            <div class="text-xs text-[var(--text-secondary)] text-center py-4">—</div>
          ) : (
            <div class="grid grid-cols-2 gap-2.5">
              {me.addon_packs.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    hapticImpact("light");
                    setConfirmAddon(pack);
                  }}
                  class="inset-box p-3.5 rounded-2xl text-start space-y-2 hover:border-[var(--accent)] transition flex flex-col justify-between"
                >
                  <div class="space-y-1">
                    <div class="flex items-center justify-between gap-1">
                      <span dir="ltr" class="px-2 py-0.5 rounded-full badge-info text-[10px] font-extrabold tabular-nums">
                        +{pack.downloads_count} DL
                      </span>
                      <span class="text-[9.5px] font-bold text-[var(--text-secondary)]">
                        {t("addon_no_expiry")}
                      </span>
                    </div>
                    <div class="font-bold text-xs pt-0.5">{lang === "en" ? pack.name_en || pack.name_fa : pack.name_fa}</div>
                  </div>
                  <div class="text-[11px] text-[var(--accent)] font-extrabold tabular-nums">
                    {fmtToman(pack.price_toman, lang)} {t("toman")}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "team" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div>
            <div class="font-bold text-sm">{t("team_title")}</div>
            <p class="text-[11px] text-[var(--text-secondary)] mt-0.5">{t("team_desc")}</p>
          </div>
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
            <button type="button" disabled={busy || !teamMemberId.trim()} onClick={addTeamMember} class="btn-teal-action px-4 rounded-full font-extrabold text-xs shrink-0">
              {t("team_add_btn")}
            </button>
          </div>
          {me.team_members && me.team_members.length > 0 ? (
            <div class="space-y-1.5">
              {me.team_members.map((m) => (
                <div key={m.telegram_id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between text-xs">
                  <span class="font-bold">{m.name}</span>
                  <button
                    type="button"
                    onClick={() => removeTeamMember(m.telegram_id)}
                    class="w-8 h-8 rounded-full badge-danger flex items-center justify-center shrink-0"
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
              <div>{me.entitlements.is_team_member ? t("team_inherited") : t("plans_title")}</div>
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
                <span class="font-bold">
                  {t("max_quality_badge", { q: checkoutPlan.max_quality })}
                </span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-[var(--text-secondary)]">{t("invoice_file_limit_row")}</span>
                <span class="font-bold tabular-nums">
                  {t("max_file_badge", { mb: checkoutPlan.max_file_mb })}
                </span>
              </div>
              {(appliedCoupon || couponInput.trim()) && (
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span class="text-[var(--text-secondary)]">{t("shop_coupon_discount")}</span>
                  <div class="flex items-center gap-1.5">
                    <code dir="ltr" class="px-2 py-0.5 rounded-full badge-success font-mono font-bold text-[11px]">
                      {appliedCoupon || couponInput.trim().toUpperCase()}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon("");
                        setCouponInput("");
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
                <span class="font-extrabold text-sm text-status-success tabular-nums">
                  {fmtToman(checkoutPlan.price_toman, lang)} {t("toman")}
                </span>
              </div>
            </div>

            <div class="inset-box px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-xs">
              <span class="text-[var(--text-secondary)]">{t("checkout_your_balance")}</span>
              <span class="font-extrabold">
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
                    setCheckoutPlan(null);
                    setTopupOpen(true);
                  }}
                  class="btn-emerald-instant w-full py-3 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <Wallet size={14} />
                  <span>{t("invoice_topup_cta")}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => buyPlan(checkoutPlan.id)}
                  class="btn-emerald-instant w-full py-3 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Wallet size={14} />
                  <span>{t("checkout_wallet_btn")}</span>
                </button>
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
                  onClick={() => setCheckoutPlan(null)}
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
                <span dir="ltr" class="font-extrabold text-[var(--accent)] tabular-nums">+{confirmAddon.downloads_count} DL</span>
              </div>
              <div class="px-3.5 py-2.5 flex items-center justify-between">
                <span class="text-[var(--text-secondary)]">{t("invoice_payable_row")}</span>
                <span class="font-extrabold text-status-success tabular-nums">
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
                  setConfirmAddon(null);
                  setTopupOpen(true);
                }}
                class="btn-emerald-instant w-full py-3 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5"
              >
                <Wallet size={14} />
                <span>{t("invoice_topup_cta")}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => buyAddon(confirmAddon.id)}
                class="btn-emerald-instant w-full py-3 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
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
        onClose={() => setTopupOpen(false)}
        onReloadMe={onReloadMe}
        onNotify={onNotify}
      />
    </div>
  );
}

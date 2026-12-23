import { AlertTriangle, Award, Check, Copy, Lightbulb, ListChecks, Lock, Send, Store, Wallet, X, Zap } from "lucide-preact";
import { IosTile } from "../IosTile";
import { SheetModal } from "../SheetModal";
import { copyWithToast } from "../../lib/clipboard";
import { fmtMbLimit, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { AddonPackItem, MePayload, PlanItem } from "../../types";

export function ShopSuggestAddonModal({
  suggestPlan,
  me,
  lang,
  onClose,
  onGoAddons,
  onContinueCheckout,
}: {
  suggestPlan: PlanItem | null;
  me: MePayload;
  lang: Lang;
  onClose: () => void;
  onGoAddons: () => void;
  onContinueCheckout: (plan: PlanItem) => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal open={Boolean(suggestPlan)} onClose={onClose} title={t("shop_suggest_title")} icon={Zap} iconColor="amber" size="md">
      {suggestPlan && (
        <div class="space-y-2.5">
          <div class="inset-box p-3 flex items-start gap-2.5 text-body leading-relaxed">
            <IosTile color="amber" icon={Lightbulb} size={14} />
            <span>{t("shop_suggest_p1", { plan: me.entitlements.plan_name })}</span>
          </div>
          <div class="inset-box p-3 flex items-start gap-2.5 text-body leading-relaxed">
            <IosTile color="amber" icon={Zap} size={14} />
            <span>{t("shop_suggest_p2")}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onClose();
              onGoAddons();
            }}
            class="btn-teal-action w-full py-2.5 btn-pill"
          >
            <Zap size={14} />
            <span>{t("shop_suggest_go_addons")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const chosen = suggestPlan;
              onClose();
              onContinueCheckout(chosen);
            }}
            class="btn-secondary btn-pill w-full"
          >
            {t("shop_suggest_continue")}
          </button>
        </div>
      )}
    </SheetModal>
  );
}

export function ShopCheckoutModal({
  checkoutPlan,
  me,
  lang,
  busy,
  appliedCoupon,
  checkoutPayable,
  shortfall,
  createdPaylink,
  onClearCoupon,
  onTopupShortfall,
  onBuyPlan,
  onSharePaylink,
  onClose,
  onNotify,
}: {
  checkoutPlan: PlanItem | null;
  me: MePayload;
  lang: Lang;
  busy: boolean;
  appliedCoupon: string;
  checkoutPayable: number;
  shortfall: number;
  createdPaylink: { url: string } | null;
  onClearCoupon: () => void;
  onTopupShortfall: (amount: number) => void;
  onBuyPlan: (planId: number) => void;
  onSharePaylink: (planId: number) => void;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal open={Boolean(checkoutPlan)} onClose={onClose} badgeText={t("invoice_badge")} title={t("invoice_title")} icon={Store} iconColor="green" busy={busy} size="md">
      {checkoutPlan && (
        <>
          {(me.store_logo_url || me.invoice_company_name) && (
            <div class="flex items-center gap-2.5 pb-1">
              {me.store_logo_url && (
                <img src={me.store_logo_url} alt={me.invoice_company_name || me.app_name} class="w-8 h-8 object-contain inset-box p-0.5 shrink-0" />
              )}
              {me.invoice_company_name && <span class="text-body font-extrabold truncate">{me.invoice_company_name}</span>}
            </div>
          )}
          <div class="inset-box divide-y divide-subtle overflow-hidden text-body">
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_plan_row")}</span>
              <span dir="ltr" class="font-extrabold flex items-center gap-1">
                <Award size={13} class="text-status-warning" />
                <span>{checkoutPlan.name_en || checkoutPlan.name_fa}</span>
              </span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_quota_row")}</span>
              <span class="font-bold text-accent">
                {checkoutPlan.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: checkoutPlan.daily_quota })}
              </span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_duration_row")}</span>
              <span class="font-bold">
                {checkoutPlan.duration_days} {lang === "en" ? "days" : "روز"}
              </span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_quality_row")}</span>
              <span class="font-bold">{checkoutPlan.max_quality}</span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_file_limit_row")}</span>
              <span dir="ltr" class="font-bold tabular-nums">{fmtMbLimit(checkoutPlan.max_file_mb)}</span>
            </div>
            {appliedCoupon && (
              <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span class="text-secondary">{t("shop_coupon_discount")}</span>
                <div class="flex items-center gap-1.5">
                  <code dir="ltr" class="px-2 py-0.5 rounded-full badge-success font-mono font-bold text-meta">
                    {appliedCoupon}
                  </code>
                  <button type="button" onClick={onClearCoupon} aria-label="Clear coupon" class="w-5 h-5 rounded-full badge-muted flex items-center justify-center shrink-0">
                    <X size={11} />
                  </button>
                </div>
              </div>
            )}
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span class="text-secondary">{t("invoice_payable_row")}</span>
              <div class="text-end">
                {checkoutPayable < checkoutPlan.price_toman && (
                  <span class="field-hint line-through me-1.5 tabular-nums">{fmtToman(checkoutPlan.price_toman, lang)}</span>
                )}
                <span class="font-bold text-subhead text-status-success tabular-nums">
                  {fmtToman(checkoutPayable, lang)} {t("toman")}
                </span>
              </div>
            </div>
          </div>

          <div class="inset-box px-3.5 py-2.5 flex items-center justify-between text-body">
            <span class="text-secondary">{t("checkout_your_balance")}</span>
            <span class="font-bold">
              {fmtToman(me.wallet.balance, lang)} {t("toman")}
            </span>
          </div>

          {shortfall > 0 && (
            <div class="notice-danger-box p-3 space-y-1 text-body">
              <div class="flex items-center justify-between font-extrabold text-status-danger">
                <span class="flex items-center gap-1.5">
                  <AlertTriangle size={14} />
                  <span>{t("invoice_shortfall_title")}</span>
                </span>
                <span>
                  {fmtToman(shortfall, lang)} {t("toman")}
                </span>
              </div>
              <p class="field-hint">{t("invoice_shortfall_sub")}</p>
            </div>
          )}

          <div class="space-y-2">
            {shortfall > 0 ? (
              <button
                type="button"
                onClick={() => onTopupShortfall(shortfall)}
                class="btn-emerald-instant w-full py-3 rounded-full"
              >
                <Wallet size={14} />
                <span>{t("shop_topup_shortfall", { amount: `${fmtToman(shortfall, lang)} ${t("toman")}` })}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => onBuyPlan(checkoutPlan.id)}
                class="btn-emerald-instant w-full py-3 rounded-full"
              >
                <Wallet size={14} />
                <span>{t("checkout_wallet_btn")}</span>
              </button>
            )}

            {createdPaylink && (
              <div class="inset-box p-2.5 space-y-1.5 text-meta">
                <div class="font-bold text-status-info">
                  {lang === "en" ? "Shareable Payment Link:" : "لینک پرداخت مشترک آماده شد:"}
                </div>
                <div class="flex items-center gap-1.5">
                  <code dir="ltr" class="flex-1 truncate font-mono text-meta bg-surface px-2 py-1 rounded-xl">
                    {createdPaylink.url}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyWithToast(createdPaylink.url, onNotify, t("paylink_copied"))}
                    class="badge-accent px-2.5 py-1 rounded-xl font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy size={12} />
                    <span>{t("copy_btn")}</span>
                  </button>
                </div>
              </div>
            )}

            <div class="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => onSharePaylink(checkoutPlan.id)} class="btn-secondary btn-pill text-meta">
                <Send size={13} class="text-status-info" />
                <span class="truncate">{t("invoice_send_friend")}</span>
              </button>
              <button type="button" disabled={busy} onClick={onClose} class="btn-secondary btn-pill text-meta">
                {t("invoice_cancel")}
              </button>
            </div>
          </div>
        </>
      )}
    </SheetModal>
  );
}

export function ShopConfirmAddonModal({
  addon,
  me,
  lang,
  busy,
  onTopup,
  onBuyAddon,
  onClose,
}: {
  addon: AddonPackItem | null;
  me: MePayload;
  lang: Lang;
  busy: boolean;
  onTopup: (shortfall: number) => void;
  onBuyAddon: (addonId: number) => void;
  onClose: () => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal
      open={Boolean(addon)}
      onClose={onClose}
      badgeText={t("addon_confirm_badge")}
      title={addon ? (lang === "en" ? addon.name_en || addon.name_fa : addon.name_fa) : ""}
      icon={Zap}
      iconColor="amber"
      busy={busy}
      size="md"
    >
      {addon && (
        <div class="space-y-3">
          <div class="inset-box divide-y divide-subtle overflow-hidden text-body">
            <div class="px-3.5 py-2.5 flex items-center justify-between">
              <span class="text-secondary">{t("addon_confirm_badge")}</span>
              <span dir="ltr" class="font-bold text-accent tabular-nums">+{addon.downloads_count} DL</span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between">
              <span class="text-secondary">{t("invoice_payable_row")}</span>
              <span class="font-bold text-status-success tabular-nums">
                {fmtToman(addon.price_toman, lang)} {t("toman")}
              </span>
            </div>
            <div class="px-3.5 py-2.5 flex items-center justify-between">
              <span class="text-secondary">{t("checkout_your_balance")}</span>
              <span class="font-bold tabular-nums">
                {fmtToman(me.wallet.balance, lang)} {t("toman")}
              </span>
            </div>
          </div>

          {addon.price_toman > me.wallet.balance ? (
            <button
              type="button"
              onClick={() => onTopup(Math.max(0, addon.price_toman - me.wallet.balance))}
              class="btn-emerald-instant w-full py-3 rounded-full font-bold text-body flex items-center justify-center gap-1.5"
            >
              <Wallet size={14} />
              <span>{t("invoice_topup_cta")}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onBuyAddon(addon.id)}
              class="btn-emerald-instant w-full py-3 rounded-full font-bold text-body flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Zap size={14} />
              <span>{t("addon_confirm_btn")}</span>
            </button>
          )}
        </div>
      )}
    </SheetModal>
  );
}

export function ShopPlanFeaturesModal({
  plan,
  lang,
  calcFinalPrice,
  onSelectPlan,
  onClose,
}: {
  plan: PlanItem | null;
  lang: Lang;
  calcFinalPrice: (plan: PlanItem) => number;
  onSelectPlan: (plan: PlanItem) => void;
  onClose: () => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal
      open={Boolean(plan)}
      onClose={onClose}
      title={plan ? plan.name_en || plan.name_fa : ""}
      subtitle={t("shop_features_modal_sub")}
      icon={ListChecks}
      iconColor="cyan"
      size="md"
      footer={
        plan ? (() => {
          const hasLim = typeof plan.max_purchases === "number" && plan.max_purchases > 0;
          const sold = hasLim && Math.max(0, (plan.max_purchases || 0) - (plan.purchases_count || 0)) === 0;
          const exp = plan.sale_ends_at ? new Date(plan.sale_ends_at).getTime() <= Date.now() : false;
          const unavail = sold || exp;
          return (
            <button
              type="button"
              disabled={unavail}
              onClick={() => {
                if (unavail) return;
                onClose();
                onSelectPlan(plan);
              }}
              class="btn-teal-action w-full py-2.5 btn-pill"
            >
              <Store size={14} />
              <span>{sold ? t("shop_sold_out") : exp ? (lang === "en" ? "Sale Ended" : "پایان فروش") : t("shop_buy_now")}</span>
            </button>
          );
        })() : undefined
      }
    >
      {plan && (
        <div class="space-y-3 pb-1">
          <div class="inset-box p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-body text-secondary">{t("invoice_payable_row")}</span>
              <span class="font-bold text-subhead text-accent tabular-nums">
                {fmtToman(calcFinalPrice(plan), lang)} {t("toman")}
              </span>
            </div>
            <p class="text-meta text-secondary leading-relaxed">
              {lang === "en" ? plan.description_en || plan.description_fa : plan.description_fa}
            </p>
          </div>

          <div class="soft-grid-4">
            <div class="min-w-0">
              <div class="text-badge text-secondary">{t("shop_spec_quota")}</div>
              <div class="font-bold text-meta mt-0.5 truncate tabular-nums">
                {plan.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: plan.daily_quota })}
              </div>
            </div>
            <div class="min-w-0">
              <div class="text-badge text-secondary">{t("shop_spec_days")}</div>
              <div class="font-bold text-meta mt-0.5 truncate tabular-nums">
                {plan.duration_days} {lang === "en" ? "d" : "روز"}
              </div>
            </div>
            <div class="min-w-0">
              <div class="text-badge text-secondary">{t("shop_spec_quality")}</div>
              <div class="font-bold text-meta mt-0.5 truncate">{plan.max_quality}</div>
            </div>
            <div class="min-w-0">
              <div class="text-badge text-secondary">{t("shop_spec_size")}</div>
              <div dir="ltr" class="font-bold text-meta mt-0.5 truncate tabular-nums">
                {fmtMbLimit(plan.max_file_mb)}
              </div>
            </div>
          </div>

          <div class="inset-box divide-y divide-subtle overflow-hidden">
            {(
              [
                { key: "playlist", label: t("perm_playlist"), enabled: plan.allow_playlist ?? true },
                { key: "convert", label: t("perm_convert"), enabled: plan.allow_format_convert ?? true },
                { key: "ig", label: t("perm_private_ig"), enabled: Boolean(plan.allow_private_ig) },
                { key: "ai", label: t("perm_ai_tools"), enabled: Boolean(plan.allow_ai_tools) },
                { key: "vip", label: t("perm_vip_queue"), enabled: Boolean(plan.priority_queue) },
              ] as const
            ).map((perm) => (
              <div key={perm.key} class="px-3.5 py-2.5 flex items-center justify-between gap-2 text-body">
                <div class="flex items-center gap-2 min-w-0">
                  <span class={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${perm.enabled ? "badge-success" : "badge-muted"}`}>
                    {perm.enabled ? <Check size={12} strokeWidth={2.6} /> : <Lock size={11} />}
                  </span>
                  <span class={perm.enabled ? "font-semibold text-primary" : "text-secondary"}>{perm.label}</span>
                </div>
                <span class={`px-2 py-0.5 rounded-full text-badge font-bold shrink-0 ${perm.enabled ? "badge-success" : "badge-muted"}`}>
                  {perm.enabled ? t("shop_perm_included") : t("shop_perm_locked")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SheetModal>
  );
}

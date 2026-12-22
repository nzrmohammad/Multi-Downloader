import { ArrowUpRight, BarChart3, Clock, Crown, Sparkles, Zap } from "lucide-preact";
import { fmtJalaliDate } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { QuotaModeId, QuotaStyleId } from "../../lib/themePresets";
import type { MePayload } from "../../types";
import { AnimatedNumber } from "../AnimatedNumber";
import { IosTile } from "../IosTile";

interface Props {
  me: MePayload;
  lang: Lang;
  quotaStyle?: QuotaStyleId;
  quotaMode?: QuotaModeId;
  onOpenShop?: () => void;
}

export function DashboardQuotaCard({ me, lang, quotaStyle = "ring", quotaMode = "remaining", onOpenShop }: Props) {
  const t = createT(lang);
  const remaining = me.entitlements.remaining_today;
  const total = me.entitlements.daily_quota;
  const used = me.entitlements.used_today;
  const remainingPct =
    remaining === null || total <= 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((remaining / total) * 100)));
  const usedPct =
    remaining === null || total <= 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((used / total) * 100)));

  const displayPct = quotaMode === "used" ? usedPct : remainingPct;
  const displayRatio =
    remaining === null
      ? quotaMode === "used"
        ? String(used)
        : "∞"
      : quotaMode === "used"
        ? `${used} / ${total}`
        : `${remaining} / ${total}`;
  const displayLabel = quotaMode === "used" ? t("quota_used_short") : t("quota_ring_short");
  const lowQuota = remaining !== null && remainingPct <= 25;
  const criticalQuota = remaining !== null && usedPct >= 90;
  const ringStartColor = criticalQuota
    ? "var(--status-danger)"
    : usedPct >= 70
      ? "var(--status-warning)"
      : "var(--accent)";
  const ringEndColor = criticalQuota
    ? "var(--status-warning)"
    : usedPct >= 70
      ? "var(--accent)"
      : "var(--status-info)";

  const headerBadges = (
    <div class="flex items-center gap-1.5 flex-wrap">
      {me.streak && me.streak.days > 0 && (
        <span class="text-[10.5px] px-2 py-0.5 rounded-full badge-warning font-bold tabular-nums">
          {t("streak_badge", { days: me.streak.days })}
        </span>
      )}
      {me.entitlements.happy_hour_active && (
        <span class="text-[10.5px] px-2 py-0.5 rounded-full badge-success font-bold">
          {t("happy_hour_badge")}
        </span>
      )}
      <span class="text-[10.5px] px-2.5 py-0.5 rounded-full badge-accent font-bold inline-flex items-center gap-1">
        {me.entitlements.is_paid ? <Crown size={11} /> : <Zap size={11} />}
        <span>{me.entitlements.plan_name}</span>
      </span>
    </div>
  );

  if (quotaStyle === "compact") {
    return (
      <div class="relative overflow-hidden glass-card rounded-3xl p-3.5 space-y-2.5">
        <div
          class="quota-top-strip"
          style={{
            background: criticalQuota
              ? "linear-gradient(90deg, var(--status-danger), var(--status-warning))"
              : usedPct >= 85
                ? "linear-gradient(90deg, var(--status-warning), var(--accent))"
                : "linear-gradient(90deg, var(--accent-solid), var(--accent))",
          }}
        />
        <div class="flex items-center justify-between gap-2 text-xs font-bold">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="cyan" icon={Zap} size={14} />
            <span class="truncate">{t("dash_quota_header")}</span>
          </div>
          {headerBadges}
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2 text-[11px] font-bold">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <span class="text-[var(--text-secondary)]">
                {quotaMode === "used" ? t("quota_used_today") : t("quota_ring_remaining")}:
              </span>
              <span dir="ltr" class="text-[var(--text-primary)] tabular-nums">
                {remaining === null ? t("unlimited") : <AnimatedNumber value={displayPct} format={(n) => `${n}%`} />}
              </span>
              {(me.entitlements.extra_quota_balance || 0) > 0 && (
                <span class="px-2 py-0.5 rounded-full badge-accent text-[10.5px] font-bold tabular-nums inline-flex items-center gap-1">
                  <span dir="ltr">+{me.entitlements.extra_quota_balance}</span>
                  <span>{t("extra_suffix")}</span>
                </span>
              )}
            </div>
            <span dir="ltr" class="font-bold text-[var(--accent)] tabular-nums shrink-0">
              {remaining === null ? t("unlimited") : displayRatio}
            </span>
          </div>
          <div class="h-2 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-500 progress-shimmer"
              style={{
                width: `${displayPct > 0 ? Math.max(4, displayPct) : 0}%`,
                background: criticalQuota
                  ? "var(--status-danger)"
                  : usedPct >= 70
                    ? "var(--status-warning)"
                    : "linear-gradient(90deg, var(--accent-solid) 0%, var(--accent) 100%)",
              }}
            />
          </div>
        </div>

        {lowQuota && onOpenShop && (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onOpenShop();
            }}
            class="w-full py-1.5 px-3 rounded-2xl badge-warning text-[11px] font-bold flex items-center justify-between gap-2"
          >
            <span>{t("dash_low_quota_cta")}</span>
            <ArrowUpRight size={13} class="shrink-0" />
          </button>
        )}
      </div>
    );
  }

  /* Remna Hub Style: Clean Header + Centered Large Ring + 2 Crisp Bottom Sub-Cards */
  const radius = 68;
  const ringCircumference = 2 * Math.PI * radius;
  const ringOffset = ringCircumference * (1 - displayPct / 100);

  return (
    <div class="relative overflow-hidden glass-card rounded-3xl px-4 pt-4 pb-4 flex flex-col gap-4">
      <div
        class="quota-top-strip"
        style={{
          background: criticalQuota
            ? "linear-gradient(90deg, var(--status-danger), var(--status-warning))"
            : usedPct >= 85
              ? "linear-gradient(90deg, var(--status-warning), var(--accent))"
              : "linear-gradient(90deg, var(--accent-solid), var(--accent))",
        }}
      />
      <div class="flex items-center justify-between gap-2 text-sm font-bold">
        <div class="flex items-center gap-2 min-w-0">
          <IosTile color="cyan" icon={Zap} size={15} />
          <span class="truncate">{t("dash_quota_header")}</span>
        </div>
        {headerBadges}
      </div>

      <div class="flex justify-center py-1">
        <div class="relative w-[164px] h-[164px] flex items-center justify-center">
          <svg class="w-full h-full -rotate-90" viewBox="0 0 164 164">
            <defs>
              <linearGradient id="quotaRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color={ringStartColor} />
                <stop offset="100%" stop-color={ringEndColor} />
              </linearGradient>
            </defs>
            <circle cx="82" cy="82" r={radius} fill="none" stroke="var(--border-subtle)" strokeWidth="11" />
            <circle
              cx="82"
              cy="82"
              r={radius}
              fill="none"
              stroke="url(#quotaRingGrad)"
              strokeWidth="11"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              style={{ transition: "stroke-dashoffset 0.55s ease" }}
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center px-5">
            <span class="text-3xl font-extrabold leading-none tabular-nums">
              {remaining === null ? "♾" : `${displayPct}%`}
            </span>
            <span class="text-xs text-[var(--text-secondary)] mt-1.5 leading-none">
              {displayLabel}
            </span>
            <span dir="ltr" class="mt-2 px-3 py-1 rounded-full inset-box text-xs font-bold text-[var(--accent)] tabular-nums">
              {displayRatio}
            </span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2.5">
        <div class="inset-box px-3.5 py-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 text-center">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="green" icon={BarChart3} size={13} compact />
            <span class="text-xs font-semibold text-[var(--text-secondary)] truncate">
              {t("quota_used_today")}
            </span>
          </div>
          <span class="font-extrabold text-lg text-[var(--accent)] tabular-nums">{used}</span>
        </div>

        <div class="inset-box px-3.5 py-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 text-center">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile
              color={me.entitlements.expires_at ? "amber" : "indigo"}
              icon={me.entitlements.expires_at ? Clock : Sparkles}
              size={13}
              compact
            />
            <span class="text-xs font-semibold text-[var(--text-secondary)] truncate">
              {me.entitlements.expires_at ? t("plan_expires") : t("extra_suffix")}
            </span>
          </div>
          <span
            dir="ltr"
            class={`font-extrabold tabular-nums ${
              me.entitlements.expires_at
                ? "text-xs text-status-warning"
                : "text-lg text-[var(--text-primary)]"
            }`}
          >
            {me.entitlements.expires_at
              ? fmtJalaliDate(me.entitlements.expires_at, lang)
              : `+${me.entitlements.extra_quota_balance || 0}`}
          </span>
        </div>
      </div>

      {lowQuota && onOpenShop && (
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onOpenShop();
          }}
          class="w-full py-1.5 px-3 rounded-2xl badge-warning text-[11px] font-bold flex items-center justify-between gap-2"
        >
          <span>{t("dash_low_quota_cta")}</span>
          <ArrowUpRight size={13} class="shrink-0" />
        </button>
      )}
    </div>
  );
}

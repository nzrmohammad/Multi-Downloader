import { ArrowUpRight, Zap } from "lucide-preact";
import { fmtJalaliDate } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { MePayload } from "../../types";
import { IosTile } from "../IosTile";

interface Props {
  me: MePayload;
  lang: Lang;
  onOpenShop?: () => void;
}

export function DashboardQuotaCard({ me, lang, onOpenShop }: Props) {
  const t = createT(lang);
  const remaining = me.entitlements.remaining_today;
  const quotaPct =
    remaining === null || me.entitlements.daily_quota <= 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((remaining / me.entitlements.daily_quota) * 100)));
  const radius = 38;
  const ringCircumference = 2 * Math.PI * radius;
  const ringOffset = ringCircumference * (1 - quotaPct / 100);
  const lowQuota = remaining !== null && quotaPct <= 25;

  return (
    <div class="glass-card rounded-3xl p-4 space-y-3">
      <div class="flex items-center justify-between text-xs font-bold">
        <div class="flex items-center gap-2">
          <IosTile color="cyan" icon={Zap} size={14} />
          <span>{me.entitlements.plan_name}</span>
        </div>
        <div class="flex items-center gap-1.5">
          {me.streak && me.streak.days > 0 && (
            <span class="text-[10px] px-2 py-0.5 rounded-full badge-warning font-bold tabular-nums">
              {t("streak_badge", { days: me.streak.days })}
            </span>
          )}
          {me.entitlements.happy_hour_active && (
            <span class="text-[10px] px-2 py-0.5 rounded-full badge-success font-bold">
              {t("happy_hour_badge")}
            </span>
          )}
        </div>
      </div>

      <div dir="ltr" class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div class="space-y-1.5 text-center">
          <div class="inset-box px-2 py-1.5 rounded-2xl">
            <div class="text-[9.5px] text-[var(--text-secondary)]">{t("quota_used_today")}</div>
            <div class="font-extrabold text-[11px] text-[var(--accent)] tabular-nums">
              {me.entitlements.used_today}
            </div>
          </div>
          <div class="inset-box px-2 py-1.5 rounded-2xl">
            <div class="text-[9.5px] text-[var(--text-secondary)]">{t("today_quota")}</div>
            <div class="font-extrabold text-[11px] tabular-nums">
              {remaining === null ? t("unlimited") : `${remaining} / ${me.entitlements.daily_quota}`}
            </div>
          </div>
        </div>

        <div class="relative w-[104px] h-[104px] shrink-0 flex items-center justify-center">
          <svg class="w-full h-full -rotate-90" viewBox="0 0 88 88">
            <defs>
              <linearGradient id="quotaRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="var(--accent)" />
                <stop offset="100%" stop-color={lowQuota ? "var(--status-warning)" : "var(--status-info)"} />
              </linearGradient>
            </defs>
            <circle cx="44" cy="44" r={radius} fill="none" stroke="var(--border-subtle)" strokeWidth="6.5" />
            <circle
              cx="44"
              cy="44"
              r={radius}
              fill="none"
              stroke="url(#quotaRingGrad)"
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              style={{ transition: "stroke-dashoffset 0.5s ease" }}
            />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
            <span class="text-base font-black leading-none tabular-nums">
              {remaining === null ? "♾" : `${quotaPct}%`}
            </span>
            <span class="text-[8.5px] text-[var(--text-secondary)] mt-1 leading-none">
              {t("quota_ring_short")}
            </span>
          </div>
        </div>

        <div class="space-y-1.5 text-center">
          <div class="inset-box px-2 py-1.5 rounded-2xl">
            <div class="text-[9.5px] text-[var(--text-secondary)]">{t("active_plan")}</div>
            <div class="font-extrabold text-[11px] truncate">{me.entitlements.plan_name}</div>
          </div>
          <div class="inset-box px-2 py-1.5 rounded-2xl">
            <div class="text-[9.5px] text-[var(--text-secondary)]">
              {me.entitlements.expires_at ? t("plan_expires") : t("extra_suffix")}
            </div>
            <div class="font-extrabold text-[11px] truncate text-[var(--accent)] tabular-nums">
              {me.entitlements.expires_at
                ? fmtJalaliDate(me.entitlements.expires_at, lang)
                : `+${me.entitlements.extra_quota_balance || 0}`}
            </div>
          </div>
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

import type { Lang } from "../lib/i18n";
import type { UserBadgeItem } from "../types";

export function loyaltyRingClass(points = 0): string {
  if (points >= 1000) return "loyalty-ring-diamond";
  if (points >= 400) return "loyalty-ring-gold";
  if (points >= 150) return "loyalty-ring-silver";
  return "loyalty-ring-bronze";
}

interface Props {
  badge: UserBadgeItem;
  lang: Lang;
}

export function BadgeCard({ badge, lang }: Props) {
  const pct = Math.min(100, Math.round((badge.progress / Math.max(1, badge.target)) * 100));
  return (
    <div
      class={`inset-box p-2.5 space-y-1.5 text-[11px] rounded-2xl transition ${
        badge.earned ? "badge-earned-glow" : "opacity-80"
      }`}
    >
      <div class="flex items-center gap-2">
        <span class="text-lg shrink-0">{badge.icon}</span>
        <div class="min-w-0 flex-1">
          <div class="font-bold truncate">{lang === "en" ? badge.title_en : badge.title_fa}</div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums">
            {badge.progress}/{badge.target}
          </div>
        </div>
      </div>
      <div class="h-1.5 w-full rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
        <div class="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }} />
      </div>
    </div>
  );
}

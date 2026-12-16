import { Moon, Sparkles } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import type { Entitlements } from "../types";

interface Props {
  entitlements: Entitlements;
  lang: Lang;
}

export function HappyHourBanner({ entitlements, lang }: Props) {
  if (!entitlements.happy_hour_active) return null;
  const t = createT(lang);
  const isHalf = entitlements.happy_hour_mode === "half";

  return (
    <div class="happy-hour-banner rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs anim-fade-up">
      <div class="w-8 h-8 rounded-xl ios-tile-amber flex items-center justify-center shrink-0">
        <Moon size={16} />
      </div>
      <div class="min-w-0 flex-1">
        <div class="font-extrabold flex items-center gap-1.5 text-[var(--text-primary)]">
          <span>{t("happy_hour_banner_title")}</span>
          <Sparkles size={12} class="text-status-warning shrink-0" />
        </div>
        <div class="text-[11px] text-[var(--text-secondary)]">
          {isHalf ? t("happy_hour_banner_half") : t("happy_hour_banner_free")}
        </div>
      </div>
    </div>
  );
}

import type { ComponentChildren } from "preact";
import { ChevronDown, type LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";
import { IosTile, type IosTileColor } from "./IosTile";

interface Props {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "muted" | "accent" | "success" | "warning";
  color: IosTileColor;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  children: ComponentChildren;
}

const BADGE_CLASS: Record<NonNullable<Props["badgeTone"]>, string> = {
  muted: "badge-muted",
  accent: "badge-accent",
  success: "badge-success",
  warning: "badge-warning",
};

export function AccordionGroup({
  title,
  subtitle,
  badge,
  badgeTone = "muted",
  color,
  icon,
  open,
  onToggle,
  children,
}: Props) {
  return (
    <div class="glass-card rounded-3xl overflow-hidden transition-all">
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          onToggle();
        }}
        class="w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-start"
      >
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <IosTile color={color} icon={icon} size={17} />
          <div class="min-w-0 flex-1">
            <div class="font-semibold text-[13px] leading-snug truncate">{title}</div>
            {subtitle && (
              <div class="text-[11px] font-normal text-[var(--text-secondary)] mt-0.5 truncate">{subtitle}</div>
            )}
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          {badge && (
            <span
              dir={badge.includes("/") ? "ltr" : undefined}
              class={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${BADGE_CLASS[badgeTone]}`}
            >
              {badge}
            </span>
          )}
          <ChevronDown
            size={16}
            class={`text-[var(--text-secondary)] shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>
      {open && (
        <div class="px-3.5 pb-3.5 pt-2.5 border-t border-[var(--border-subtle)] space-y-2.5 anim-pop">
          {children}
        </div>
      )}
    </div>
  );
}

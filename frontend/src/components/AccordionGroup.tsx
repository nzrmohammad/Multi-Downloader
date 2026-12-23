import type { ComponentChildren } from "preact";
import { ChevronDown, type LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";
import { IosTile, type IosTileColor } from "./IosTile";

interface Props {
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "muted" | "accent" | "success" | "warning" | "danger";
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
  danger: "badge-danger",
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
    <div class="glass-card rounded-[var(--radius-card)] overflow-hidden transition-all">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          hapticImpact("light");
          onToggle();
        }}
        class="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-start"
      >
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <IosTile color={color} icon={icon} size={15} />
          <div class="min-w-0 flex-1">
            <div class="font-bold text-[12px] leading-snug">{title}</div>
            {subtitle && (
              <div class="text-[10.5px] font-normal leading-tight text-[var(--text-secondary)] mt-0.5 truncate">
                {subtitle}
              </div>
            )}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          {badge && (
            <span
              dir={badge.includes("/") ? "ltr" : undefined}
              class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold whitespace-nowrap ${BADGE_CLASS[badgeTone]}`}
            >
              {badge}
            </span>
          )}
          <ChevronDown
            size={14}
            class={`text-[var(--text-secondary)] shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </div>
      </button>
      {open && (
        <div class="px-4 pb-3.5 pt-2.5 border-t border-[var(--border-subtle)] space-y-2 anim-pop">
          {children}
        </div>
      )}
    </div>
  );
}

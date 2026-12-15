import type { ComponentChildren } from "preact";
import { ChevronDown, type LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";
import { IosTile, type IosTileColor } from "./IosTile";

interface Props {
  title: string;
  subtitle?: string;
  color: IosTileColor;
  icon: LucideIcon;
  open: boolean;
  onToggle: () => void;
  children: ComponentChildren;
}

export function AccordionGroup({ title, subtitle, color, icon, open, onToggle, children }: Props) {
  return (
    <div class="glass-card rounded-[22px] overflow-hidden transition-all">
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          onToggle();
        }}
        class="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-start"
      >
        <div class="flex items-center gap-3 min-w-0">
          <IosTile color={color} icon={icon} size={17} />
          <div class="min-w-0">
            <div class="font-bold text-[13px] leading-tight truncate">{title}</div>
            {subtitle && (
              <div class="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">{subtitle}</div>
            )}
          </div>
        </div>
        <ChevronDown
          size={16}
          class={`text-[var(--text-secondary)] shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div class="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] space-y-2.5 anim-pop">
          {children}
        </div>
      )}
    </div>
  );
}

import type { LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";

export interface NavPillItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  dot?: boolean;
  badge?: number;
}

interface Props<T extends string> {
  items: NavPillItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  iconSize?: number;
}

export function NavPillBar<T extends string>({ items, active, onSelect, iconSize = 18 }: Props<T>) {
  const gridClass = items.length >= 6 ? "nav-grid-6" : "nav-grid-5";
  return (
    <nav class="app-bottom-nav fixed bottom-3 inset-x-3 z-40 max-w-lg mx-auto ios-glass-pill px-2 py-1.5">
      <div class={gridClass}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                onSelect(item.id);
              }}
              class={`app-bottom-nav-btn relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-all duration-200 ${
                isActive
                  ? "ios-segment-active text-[var(--accent)] font-bold scale-[1.02]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={iconSize} strokeWidth={isActive ? 2.3 : 1.8} />
              <span class={`${items.length >= 6 ? "text-[9.5px] px-0.5" : "text-[10.5px] px-1"} truncate max-w-full`}>
                {item.label}
              </span>
              {item.dot && (
                <span class="absolute top-1.5 end-3.5 status-dot-pulse status-dot-ok" />
              )}
              {item.badge && item.badge > 0 ? (
                <span class="absolute top-0.5 end-2 min-w-[15px] h-[15px] px-1 rounded-full bg-status-warning text-[var(--text-on-warning)] text-[9.5px] font-bold tabular-nums flex items-center justify-center">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

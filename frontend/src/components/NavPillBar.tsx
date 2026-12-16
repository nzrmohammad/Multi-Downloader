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
  return (
    <nav class="app-bottom-nav fixed bottom-3 inset-x-3 z-40 max-w-lg mx-auto ios-glass-pill px-2 py-1.5">
      <div class="nav-grid-5">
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
                  ? "ios-segment-active text-[var(--accent)] font-extrabold scale-[1.02]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={iconSize} strokeWidth={isActive ? 2.4 : 1.8} />
              <span class="text-[10px] truncate max-w-full px-1">{item.label}</span>
              {item.dot && (
                <span class="absolute top-1 end-3 w-2 h-2 rounded-full bg-status-success" />
              )}
              {item.badge && item.badge > 0 ? (
                <span class="absolute top-0.5 end-2 min-w-[15px] h-[15px] px-1 rounded-full bg-status-warning text-[var(--text-on-warning)] text-[9px] font-extrabold tabular-nums flex items-center justify-center">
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

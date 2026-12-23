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
  const gridClass =
    items.length >= 6
      ? "nav-grid-6"
      : items.length === 5
        ? "nav-grid-5"
        : items.length === 4
          ? "nav-grid-4"
          : "nav-grid-3";
  const activeIdx = Math.max(0, items.findIndex((i) => i.id === active));
  const widthPct = 100 / Math.max(1, items.length);
  return (
    <nav class="app-bottom-nav fixed bottom-3 inset-x-3 z-40 max-w-lg mx-auto ios-glass-pill px-2 py-1.5">
      <div class={`relative ${gridClass}`}>
        <span
          aria-hidden="true"
          class="ios-segment-active pointer-events-none absolute inset-y-0 rounded-full transition-transform duration-300"
          style={{
            width: `${widthPct}%`,
            insetInlineStart: 0,
            transform: `translateX(calc(${activeIdx * 100}% * var(--nav-dir, -1)))`,
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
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
              class={`app-bottom-nav-btn relative z-10 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-all duration-200 ${
                isActive
                  ? "text-accent font-bold scale-[1.03]"
                  : "text-secondary hover:text-primary"
              }`}
            >
              <Icon size={iconSize} strokeWidth={isActive ? 2.3 : 1.8} />
              <span class={`${items.length >= 6 ? "text-badge px-0.5" : "text-meta px-1"} truncate max-w-full`}>
                {item.label}
              </span>
              {item.dot && (
                <span class="absolute top-1.5 end-3.5 status-dot-pulse status-dot-ok" />
              )}
              {item.badge && item.badge > 0 ? (
                <span class="absolute top-0.5 end-2 min-w-[15px] h-[15px] px-1 rounded-full bg-status-warning text-on-warning text-badge font-bold tabular-nums flex items-center justify-center">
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

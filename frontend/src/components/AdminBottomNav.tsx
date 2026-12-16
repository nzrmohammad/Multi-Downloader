import { BarChart3, Crown, Receipt, Server, Users } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact } from "../lib/telegram";

export type AdminSubTab = "overview" | "finance" | "plans" | "users" | "pools";

interface Props {
  active: AdminSubTab;
  lang: Lang;
  pendingTopupsCount?: number;
  onSelect: (tab: AdminSubTab) => void;
}

export function AdminBottomNav({ active, lang, pendingTopupsCount = 0, onSelect }: Props) {
  const t = createT(lang);
  const items: { id: AdminSubTab; label: string; icon: typeof BarChart3; badge?: number }[] = [
    { id: "overview", label: t("admin_overview"), icon: BarChart3 },
    { id: "finance", label: t("admin_finance"), icon: Receipt, badge: pendingTopupsCount },
    { id: "plans", label: t("admin_plans"), icon: Crown },
    { id: "users", label: t("admin_users"), icon: Users },
    { id: "pools", label: t("admin_pools"), icon: Server },
  ];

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
              <Icon size={18} strokeWidth={isActive ? 2.4 : 1.8} />
              <span class="text-[10px] truncate max-w-full px-1">{item.label}</span>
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

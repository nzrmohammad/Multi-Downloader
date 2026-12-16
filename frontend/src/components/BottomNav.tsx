import { Download, FolderHeart, Settings, Trophy, Wallet } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact } from "../lib/telegram";

export type TabId = "home" | "library" | "rewards" | "wallet" | "settings";

interface Props {
  active: TabId;
  lang: Lang;
  wheelReady?: boolean;
  onSelect: (tab: TabId) => void;
}

export function BottomNav({ active, lang, wheelReady = false, onSelect }: Props) {
  const t = createT(lang);
  const items: { id: TabId; label: string; icon: typeof Download; dot?: boolean }[] = [
    { id: "home", label: t("nav_home"), icon: Download },
    { id: "library", label: t("nav_library"), icon: FolderHeart },
    { id: "rewards", label: t("nav_rewards"), icon: Trophy, dot: wheelReady },
    { id: "wallet", label: t("nav_wallet"), icon: Wallet },
    { id: "settings", label: t("nav_settings"), icon: Settings },
  ];

  return (
    <nav class="fixed bottom-3 inset-x-3 z-40 max-w-lg mx-auto ios-glass-pill px-2 py-1.5">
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
              class={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition-all duration-200 ${
                isActive
                  ? "ios-segment-active text-[var(--accent)] font-bold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={19} strokeWidth={isActive ? 2.4 : 1.8} />
              <span class="text-[10px] truncate max-w-full px-1">{item.label}</span>
              {item.dot && (
                <span class="absolute top-1 end-3 w-2 h-2 rounded-full bg-status-success" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

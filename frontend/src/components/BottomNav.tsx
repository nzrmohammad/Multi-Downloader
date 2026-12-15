import { Download, FolderHeart, Settings, ShieldCheck, Wallet } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact } from "../lib/telegram";

export type TabId = "home" | "library" | "wallet" | "settings" | "admin";

interface Props {
  active: TabId;
  isAdmin: boolean;
  lang: Lang;
  onSelect: (tab: TabId) => void;
}

export function BottomNav({ active, isAdmin, lang, onSelect }: Props) {
  const t = createT(lang);
  const items: { id: TabId; label: string; icon: typeof Download }[] = [
    { id: "home", label: t("nav_home"), icon: Download },
    { id: "library", label: t("nav_library"), icon: FolderHeart },
    { id: "wallet", label: t("nav_wallet"), icon: Wallet },
    { id: "settings", label: t("nav_settings"), icon: Settings },
  ];
  if (isAdmin) {
    items.push({ id: "admin", label: t("nav_admin"), icon: ShieldCheck });
  }

  return (
    <nav class="fixed bottom-3 inset-x-3 z-40 ios-glass-pill px-2 py-1.5">
      <div class="flex items-center justify-around gap-0.5">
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
              class={`flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-full transition-all duration-200 ${
                isActive
                  ? "ios-segment-active text-[var(--accent)] font-bold"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon size={19} strokeWidth={isActive ? 2.4 : 1.8} />
              <span class="text-[10px]">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

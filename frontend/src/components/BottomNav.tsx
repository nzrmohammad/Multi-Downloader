import { BarChart3, LayoutGrid, Store, User, Wallet } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { NavPillBar, type NavPillItem } from "./NavPillBar";

export type TabId = "home" | "library" | "shop" | "wallet" | "account";

interface Props {
  active: TabId;
  lang: Lang;
  activeJobsCount?: number;
  onSelect: (tab: TabId) => void;
}

export function BottomNav({ active, lang, activeJobsCount = 0, onSelect }: Props) {
  const t = createT(lang);
  const items: NavPillItem<TabId>[] = [
    { id: "home", label: t("nav_home"), icon: LayoutGrid, badge: activeJobsCount > 0 ? activeJobsCount : undefined },
    { id: "library", label: t("nav_library"), icon: BarChart3 },
    { id: "shop", label: t("nav_shop"), icon: Store },
    { id: "wallet", label: t("nav_wallet"), icon: Wallet },
    { id: "account", label: t("nav_account"), icon: User },
  ];

  return <NavPillBar items={items} active={active} onSelect={onSelect} iconSize={19} />;
}

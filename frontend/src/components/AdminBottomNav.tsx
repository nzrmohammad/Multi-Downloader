import { BarChart3, Receipt, Server, Settings, ShoppingBag, Users } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { NavPillBar, type NavPillItem } from "./NavPillBar";

export type AdminSubTab = "overview" | "users" | "plans" | "pools" | "finance" | "settings";

interface Props {
  active: AdminSubTab;
  lang: Lang;
  pendingTopupsCount?: number;
  onSelect: (tab: AdminSubTab) => void;
}

export function AdminBottomNav({ active, lang, pendingTopupsCount = 0, onSelect }: Props) {
  const t = createT(lang);
  const items: NavPillItem<AdminSubTab>[] = [
    { id: "overview", label: t("admin_overview"), icon: BarChart3 },
    { id: "users", label: t("admin_users"), icon: Users },
    { id: "plans", label: t("admin_plans"), icon: ShoppingBag },
    { id: "pools", label: t("admin_pools"), icon: Server },
    { id: "finance", label: t("admin_finance"), icon: Receipt, badge: pendingTopupsCount },
    { id: "settings", label: t("admin_settings"), icon: Settings },
  ];

  return <NavPillBar items={items} active={active} onSelect={onSelect} iconSize={15} />;
}

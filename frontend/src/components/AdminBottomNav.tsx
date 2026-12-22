import { BarChart3, Receipt, Server, Settings, ShoppingBag, Users } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { NavPillBar, type NavPillItem } from "./NavPillBar";

export type AdminSubTab = "overview" | "users" | "plans" | "pools" | "finance" | "settings";

export function allowedAdminTabs(role?: "superadmin" | "finance" | "support" | null): AdminSubTab[] {
  if (role === "finance") return ["overview", "users", "plans", "finance"];
  if (role === "support") return ["overview", "users", "finance"];
  return ["overview", "users", "plans", "pools", "finance", "settings"];
}

interface Props {
  active: AdminSubTab;
  lang: Lang;
  adminRole?: "superadmin" | "finance" | "support" | null;
  pendingTopupsCount?: number;
  onSelect: (tab: AdminSubTab) => void;
}

export function AdminBottomNav({ active, lang, adminRole, pendingTopupsCount = 0, onSelect }: Props) {
  const t = createT(lang);
  const allowed = new Set(allowedAdminTabs(adminRole));
  const items: NavPillItem<AdminSubTab>[] = (
    [
      { id: "overview" as const, label: t("admin_overview"), icon: BarChart3 },
      { id: "users" as const, label: t("admin_users"), icon: Users },
      { id: "plans" as const, label: t("admin_plans"), icon: ShoppingBag },
      { id: "pools" as const, label: t("admin_pools"), icon: Server },
      { id: "finance" as const, label: t("admin_finance"), icon: Receipt, badge: pendingTopupsCount },
      { id: "settings" as const, label: t("admin_settings"), icon: Settings },
    ] satisfies NavPillItem<AdminSubTab>[]
  ).filter((item) => allowed.has(item.id));

  return <NavPillBar items={items} active={active} onSelect={onSelect} iconSize={14} />;
}

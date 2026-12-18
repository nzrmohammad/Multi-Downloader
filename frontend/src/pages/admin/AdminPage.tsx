import { useEffect, useRef, useState } from "preact/hooks";
import type { AdminSubTab } from "../../components/AdminBottomNav";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import type {
  AccessInviteItem,
  AdminAnalytics,
  AdminAuditLogItem,
  AdminDashboardAnalytics,
  AdminDetailedReport,
  AdminOverview,
  AdminQueueJobItem,
  GiftCodeItem,
  HappyHourConfig,
  ProxyItem,
  ProxyLatencySample,
  ServerTelemetry,
  SponsorItem,
  SupportTicketItem,
  SystemAccessPolicy,
  WaitlistEntry,
} from "../../types";
import { AdminFinanceTab } from "./AdminFinanceTab";
import { AdminOverviewTab } from "./AdminOverviewTab";
import { AdminPlansTab } from "./AdminPlansTab";
import { AdminPoolsTab } from "./AdminPoolsTab";
import { AdminSettingsTab } from "./AdminSettingsTab";
import { AdminUsersTab } from "./AdminUsersTab";
import type { AdminAddonPack, AdminCoupon, AdminPlan, AdminUser } from "./adminTypes";

interface Props {
  lang: Lang;
  subTab: AdminSubTab;
  adminRole?: "superadmin" | "finance" | "support" | null;
  onPendingCountChange?: (count: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminPage({ lang, subTab, adminRole, onPendingCountChange, onNotify }: Props) {
  const t = createT(lang);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [dashboard, setDashboard] = useState<AdminDashboardAnalytics | null>(null);
  const [detailedReport, setDetailedReport] = useState<AdminDetailedReport | null>(null);
  const [queueJobs, setQueueJobs] = useState<AdminQueueJobItem[]>([]);
  const [queueActiveCount, setQueueActiveCount] = useState(0);
  const [proxyHistory, setProxyHistory] = useState<ProxyLatencySample[]>([]);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [addons, setAddons] = useState<AdminAddonPack[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [gifts, setGifts] = useState<GiftCodeItem[]>([]);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [autoProxyEnabled, setAutoProxyEnabled] = useState(false);
  const [telemetry, setTelemetry] = useState<ServerTelemetry | null>(null);
  const [happyHour, setHappyHour] = useState<HappyHourConfig>({ enabled: false, start_hour: 2, end_hour: 7, mode: "free" });
  const [accessPolicy, setAccessPolicy] = useState<SystemAccessPolicy>({
    maintenance_mode: false,
    maintenance_message: "",
    maintenance_eta: "",
    drain_mode: false,
    invite_only: false,
    vip_only_mode: false,
    antispam_cooldown_sec: 0,
    global_webhook_url: "",
  });
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [adminInvites, setAdminInvites] = useState<AccessInviteItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const initialSearchMountRef = useRef(true);

  async function safeGet<T>(url: string, fallback: T): Promise<T> {
    try {
      return await api.get<T>(url);
    } catch {
      return fallback;
    }
  }

  async function loadAll(searchOverride?: string) {
    setLoading(true);
    const activeQ = searchOverride !== undefined ? searchOverride : userSearch;
    const isSuper = !adminRole || adminRole === "superadmin";
    const canPlans = isSuper || adminRole === "finance";
    const canTickets = isSuper || adminRole === "support";
    try {
      const ov = await api.get<AdminOverview>("/api/admin/overview");
      const [pl, ad, cp, us, tk, an, dbRes, gf, sp, pr, tl, hh, al, dr, qRes, apRes] = await Promise.all([
        canPlans ? safeGet<{ ok: boolean; plans: AdminPlan[] }>("/api/admin/plans", { ok: true, plans: [] }) : Promise.resolve({ ok: true, plans: [] }),
        canPlans ? safeGet<{ ok: boolean; addons: AdminAddonPack[] }>("/api/admin/addons", { ok: true, addons: [] }) : Promise.resolve({ ok: true, addons: [] }),
        canPlans ? safeGet<{ ok: boolean; coupons: AdminCoupon[] }>("/api/admin/coupons", { ok: true, coupons: [] }) : Promise.resolve({ ok: true, coupons: [] }),
        safeGet<{ ok: boolean; users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(activeQ)}`, { ok: true, users: [] }),
        canTickets ? safeGet<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/admin/tickets", { ok: true, tickets: [] }) : Promise.resolve({ ok: true, tickets: [] }),
        safeGet<({ ok: boolean } & AdminAnalytics) | null>("/api/admin/analytics", null),
        safeGet<({ ok: boolean } & AdminDashboardAnalytics) | null>("/api/admin/dashboard", null),
        canPlans ? safeGet<{ ok: boolean; gifts: GiftCodeItem[] }>("/api/admin/gifts", { ok: true, gifts: [] }) : Promise.resolve({ ok: true, gifts: [] }),
        isSuper ? safeGet<{ ok: boolean; sponsors: SponsorItem[] }>("/api/admin/sponsors", { ok: true, sponsors: [] }) : Promise.resolve({ ok: true, sponsors: [] }),
        isSuper
          ? safeGet<{ ok: boolean; proxies: ProxyItem[]; auto_config?: { enabled: boolean } }>("/api/admin/proxies", {
              ok: true,
              proxies: [],
            })
          : Promise.resolve<{ ok: boolean; proxies: ProxyItem[]; auto_config?: { enabled: boolean } }>({
              ok: true,
              proxies: [],
            }),
        safeGet<({ ok: boolean } & ServerTelemetry) | null>("/api/admin/telemetry", null),
        isSuper ? safeGet<({ ok: boolean } & HappyHourConfig) | null>("/api/admin/happy-hour", null) : Promise.resolve(null),
        isSuper ? safeGet<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs", { ok: true, logs: [] }) : Promise.resolve({ ok: true, logs: [] }),
        safeGet<({ ok: boolean } & AdminDetailedReport) | null>("/api/admin/reports/detailed", null),
        safeGet<{ ok: boolean; active_count: number; jobs: AdminQueueJobItem[]; proxy_history: ProxyLatencySample[] }>(
          "/api/admin/ops/queue",
          { ok: true, active_count: 0, jobs: [], proxy_history: [] },
        ),
        isSuper
          ? safeGet<{ ok: boolean; policy?: SystemAccessPolicy; waitlist: WaitlistEntry[]; invites: AccessInviteItem[] }>(
              "/api/admin/access-policy",
              { ok: true, waitlist: [], invites: [] },
            )
          : Promise.resolve<{
              ok: boolean;
              policy?: SystemAccessPolicy;
              waitlist: WaitlistEntry[];
              invites: AccessInviteItem[];
            }>({ ok: true, waitlist: [], invites: [] }),
      ]);
      setData(ov);
      onPendingCountChange?.(dbRes?.kpis?.pending_topups_count ?? ov.pending_topups.length);
      setPlans(pl.plans || []);
      setAddons(ad.addons || []);
      setCoupons(cp.coupons || []);
      setUsers(us.users || []);
      setTickets(tk.tickets || []);
      setAnalytics(an);
      setDashboard(dbRes);
      setGifts(gf.gifts || []);
      setSponsors(sp.sponsors || []);
      setProxies(pr.proxies || []);
      if (pr.auto_config) setAutoProxyEnabled(Boolean(pr.auto_config.enabled));
      setTelemetry(tl);
      if (hh) setHappyHour({ enabled: hh.enabled, start_hour: hh.start_hour, end_hour: hh.end_hour, mode: hh.mode });
      setAuditLogs(al.logs || []);
      setDetailedReport(dr);
      setQueueJobs(qRes.jobs || []);
      setQueueActiveCount(qRes.active_count || 0);
      setProxyHistory(qRes.proxy_history || []);
      if (apRes.policy) setAccessPolicy(apRes.policy);
      setWaitlist(apRes.waitlist || []);
      setAdminInvites(apRes.invites || []);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (initialSearchMountRef.current) {
      initialSearchMountRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      safeGet<{ ok: boolean; users: AdminUser[] }>(
        `/api/admin/users?q=${encodeURIComponent(userSearch.trim())}`,
        { ok: true, users: [] },
      ).then((res) => {
        if (res.users) setUsers(res.users);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

  if (loading && !data) {
    return (
      <div class="glass-card rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
        {t("loading")}
      </div>
    );
  }
  if (!data) return null;

  return (
    <div class="space-y-3.5">

      {subTab === "overview" && (
        <AdminOverviewTab
          lang={lang}
          adminRole={adminRole}
          data={data}
          telemetry={telemetry}
          analytics={analytics}
          dashboard={dashboard}
          detailedReport={detailedReport}
          queueJobs={queueJobs}
          queueActiveCount={queueActiveCount}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {subTab === "finance" && (
        <AdminFinanceTab lang={lang} adminRole={adminRole} data={data} tickets={tickets} onReload={loadAll} onNotify={onNotify} />
      )}

      {subTab === "plans" && (
        <AdminPlansTab
          lang={lang}
          plans={plans}
          addons={addons}
          coupons={coupons}
          gifts={gifts}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {subTab === "users" && (
        <AdminUsersTab
          lang={lang}
          users={users}
          plans={plans}
          userSearch={userSearch}
          onUserSearchChange={setUserSearch}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {subTab === "pools" && (
        <AdminPoolsTab
          lang={lang}
          data={data}
          proxies={proxies}
          proxyHistory={proxyHistory}
          autoProxyEnabled={autoProxyEnabled}
          setAutoProxyEnabled={setAutoProxyEnabled}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {subTab === "settings" && (
        <AdminSettingsTab
          providers={data.providers}
          sponsors={sponsors}
          auditLogs={auditLogs}
          accessPolicy={accessPolicy}
          setAccessPolicy={setAccessPolicy}
          waitlist={waitlist}
          adminInvites={adminInvites}
          happyHour={happyHour}
          setHappyHour={setHappyHour}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

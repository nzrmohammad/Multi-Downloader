import { lazy, Suspense } from "preact/compat";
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
import type { AdminAddonPack, AdminCoupon, AdminPlan, AdminUser } from "./adminTypes";

const AdminOverviewTab = lazy(() => import("./AdminOverviewTab").then((m) => ({ default: m.AdminOverviewTab })));
const AdminFinanceTab = lazy(() => import("./AdminFinanceTab").then((m) => ({ default: m.AdminFinanceTab })));
const AdminPlansTab = lazy(() => import("./AdminPlansTab").then((m) => ({ default: m.AdminPlansTab })));
const AdminUsersTab = lazy(() => import("./AdminUsersTab").then((m) => ({ default: m.AdminUsersTab })));
const AdminPoolsTab = lazy(() => import("./AdminPoolsTab").then((m) => ({ default: m.AdminPoolsTab })));
const AdminSettingsTab = lazy(() => import("./AdminSettingsTab").then((m) => ({ default: m.AdminSettingsTab })));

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
  const loadedTabsRef = useRef<Set<AdminSubTab>>(new Set());
  const subTabRef = useRef<AdminSubTab>(subTab);
  subTabRef.current = subTab;

  async function safeGet<T>(url: string, fallback: T): Promise<T> {
    try {
      return await api.get<T>(url);
    } catch {
      return fallback;
    }
  }

  async function loadTabData(targetTab: AdminSubTab, opts?: { includeOverview?: boolean; searchOverride?: string }) {
    const includeOverview = opts?.includeOverview ?? false;
    const activeQ = opts?.searchOverride !== undefined ? opts.searchOverride : userSearch;
    const isSuper = !adminRole || adminRole === "superadmin";
    const canPlans = isSuper || adminRole === "finance";
    const canTickets = isSuper || adminRole === "support";
    const tasks: Promise<void>[] = [];

    if (includeOverview || !data) {
      tasks.push(
        api.get<AdminOverview>("/api/admin/overview").then((ov) => {
          setData(ov);
          onPendingCountChange?.(ov.pending_topups.length);
        }),
      );
    }

    if (targetTab === "overview") {
      tasks.push(
        safeGet<({ ok: boolean } & AdminAnalytics) | null>("/api/admin/analytics", null).then(setAnalytics),
        safeGet<({ ok: boolean } & AdminDashboardAnalytics) | null>("/api/admin/dashboard", null).then((dbRes) => {
          setDashboard(dbRes);
          if (dbRes?.kpis?.pending_topups_count != null) {
            onPendingCountChange?.(dbRes.kpis.pending_topups_count);
          }
        }),
        safeGet<({ ok: boolean } & ServerTelemetry) | null>("/api/admin/telemetry", null).then(setTelemetry),
        safeGet<({ ok: boolean } & AdminDetailedReport) | null>("/api/admin/reports/detailed", null).then(
          setDetailedReport,
        ),
        safeGet<{ ok: boolean; active_count: number; jobs: AdminQueueJobItem[]; proxy_history: ProxyLatencySample[] }>(
          "/api/admin/ops/queue",
          { ok: true, active_count: 0, jobs: [], proxy_history: [] },
        ).then((qRes) => {
          setQueueJobs(qRes.jobs || []);
          setQueueActiveCount(qRes.active_count || 0);
          setProxyHistory(qRes.proxy_history || []);
        }),
      );
    } else if (targetTab === "finance") {
      if (canTickets) {
        tasks.push(
          safeGet<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/admin/tickets", { ok: true, tickets: [] }).then(
            (tk) => setTickets(tk.tickets || []),
          ),
        );
      }
    } else if (targetTab === "plans") {
      if (canPlans) {
        tasks.push(
          safeGet<{ ok: boolean; plans: AdminPlan[] }>("/api/admin/plans", { ok: true, plans: [] }).then((pl) =>
            setPlans(pl.plans || []),
          ),
          safeGet<{ ok: boolean; addons: AdminAddonPack[] }>("/api/admin/addons", { ok: true, addons: [] }).then((ad) =>
            setAddons(ad.addons || []),
          ),
          safeGet<{ ok: boolean; coupons: AdminCoupon[] }>("/api/admin/coupons", { ok: true, coupons: [] }).then((cp) =>
            setCoupons(cp.coupons || []),
          ),
          safeGet<{ ok: boolean; gifts: GiftCodeItem[] }>("/api/admin/gifts", { ok: true, gifts: [] }).then((gf) =>
            setGifts(gf.gifts || []),
          ),
        );
      }
    } else if (targetTab === "users") {
      tasks.push(
        safeGet<{ ok: boolean; users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(activeQ)}`, {
          ok: true,
          users: [],
        }).then((us) => setUsers(us.users || [])),
      );
      if (canPlans) {
        tasks.push(
          safeGet<{ ok: boolean; plans: AdminPlan[] }>("/api/admin/plans", { ok: true, plans: [] }).then((pl) =>
            setPlans(pl.plans || []),
          ),
        );
      }
    } else if (targetTab === "pools") {
      if (isSuper) {
        tasks.push(
          safeGet<{ ok: boolean; proxies: ProxyItem[]; auto_config?: { enabled: boolean } }>("/api/admin/proxies", {
            ok: true,
            proxies: [],
          }).then((pr) => {
            setProxies(pr.proxies || []);
            if (pr.auto_config) setAutoProxyEnabled(Boolean(pr.auto_config.enabled));
          }),
        );
      }
      tasks.push(
        safeGet<{ ok: boolean; active_count: number; jobs: AdminQueueJobItem[]; proxy_history: ProxyLatencySample[] }>(
          "/api/admin/ops/queue",
          { ok: true, active_count: 0, jobs: [], proxy_history: [] },
        ).then((qRes) => {
          setQueueJobs(qRes.jobs || []);
          setQueueActiveCount(qRes.active_count || 0);
          setProxyHistory(qRes.proxy_history || []);
        }),
      );
    } else if (targetTab === "settings" && isSuper) {
      tasks.push(
        safeGet<{ ok: boolean; sponsors: SponsorItem[] }>("/api/admin/sponsors", { ok: true, sponsors: [] }).then(
          (sp) => setSponsors(sp.sponsors || []),
        ),
        safeGet<({ ok: boolean } & HappyHourConfig) | null>("/api/admin/happy-hour", null).then((hh) => {
          if (hh) setHappyHour({ enabled: hh.enabled, start_hour: hh.start_hour, end_hour: hh.end_hour, mode: hh.mode });
        }),
        safeGet<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs", { ok: true, logs: [] }).then(
          (al) => setAuditLogs(al.logs || []),
        ),
        safeGet<{ ok: boolean; policy?: SystemAccessPolicy; waitlist: WaitlistEntry[]; invites: AccessInviteItem[] }>(
          "/api/admin/access-policy",
          { ok: true, waitlist: [], invites: [] },
        ).then((apRes) => {
          if (apRes.policy) setAccessPolicy(apRes.policy);
          setWaitlist(apRes.waitlist || []);
          setAdminInvites(apRes.invites || []);
        }),
      );
    }

    await Promise.all(tasks);
    loadedTabsRef.current.add(targetTab);
  }

  async function loadAll(searchOverride?: string) {
    setLoading(true);
    try {
      await loadTabData(subTabRef.current, { includeOverview: true, searchOverride });
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!loadedTabsRef.current.has(subTab)) {
      if (!data) setLoading(true);
      loadTabData(subTab, { includeOverview: !data })
        .catch((err) => onNotify((err as Error).message, true))
        .finally(() => setLoading(false));
    }
  }, [subTab]);

  useEffect(() => {
    if (initialSearchMountRef.current) {
      initialSearchMountRef.current = false;
      return;
    }
    if (subTabRef.current !== "users") return;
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
    <Suspense
      fallback={
        <div class="glass-card rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
          {t("loading")}
        </div>
      }
    >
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
    </Suspense>
  );
}

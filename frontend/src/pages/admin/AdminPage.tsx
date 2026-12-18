import { useEffect, useState } from "preact/hooks";
import { RefreshCw } from "lucide-preact";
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
  onPendingCountChange?: (count: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminPage({ lang, subTab, onPendingCountChange, onNotify }: Props) {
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

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, pl, ad, cp, us, tk, an, dbRes, gf, sp, pr, tl, hh, al, dr, qRes, apRes] = await Promise.all([
        api.get<AdminOverview>("/api/admin/overview"),
        api.get<{ ok: boolean; plans: AdminPlan[] }>("/api/admin/plans"),
        api.get<{ ok: boolean; addons: AdminAddonPack[] }>("/api/admin/addons"),
        api.get<{ ok: boolean; coupons: AdminCoupon[] }>("/api/admin/coupons"),
        api.get<{ ok: boolean; users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`),
        api.get<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/admin/tickets"),
        api.get<{ ok: boolean } & AdminAnalytics>("/api/admin/analytics"),
        api.get<{ ok: boolean } & AdminDashboardAnalytics>("/api/admin/dashboard"),
        api.get<{ ok: boolean; gifts: GiftCodeItem[] }>("/api/admin/gifts"),
        api.get<{ ok: boolean; sponsors: SponsorItem[] }>("/api/admin/sponsors"),
        api.get<{ ok: boolean; proxies: ProxyItem[]; auto_config?: { enabled: boolean } }>("/api/admin/proxies"),
        api.get<{ ok: boolean } & ServerTelemetry>("/api/admin/telemetry"),
        api.get<{ ok: boolean } & HappyHourConfig>("/api/admin/happy-hour"),
        api.get<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs"),
        api.get<{ ok: boolean } & AdminDetailedReport>("/api/admin/reports/detailed"),
        api.get<{ ok: boolean; active_count: number; jobs: AdminQueueJobItem[]; proxy_history: ProxyLatencySample[] }>(
          "/api/admin/ops/queue",
        ),
        api.get<{ ok: boolean; policy: SystemAccessPolicy; waitlist: WaitlistEntry[]; invites: AccessInviteItem[] }>(
          "/api/admin/access-policy",
        ),
      ]);
      setData(ov);
      onPendingCountChange?.(ov.pending_topups.length);
      setPlans(pl.plans);
      setAddons(ad.addons || []);
      setCoupons(cp.coupons);
      setUsers(us.users);
      setTickets(tk.tickets);
      setAnalytics(an);
      setDashboard(dbRes);
      setGifts(gf.gifts);
      setSponsors(sp.sponsors);
      setProxies(pr.proxies);
      if (pr.auto_config) setAutoProxyEnabled(Boolean(pr.auto_config.enabled));
      setTelemetry(tl);
      setHappyHour({ enabled: hh.enabled, start_hour: hh.start_hour, end_hour: hh.end_hour, mode: hh.mode });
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

  if (loading && !data) {
    return (
      <div class="glass-card rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
        {t("loading")}
      </div>
    );
  }
  if (!data) return null;

  const healthyProviders = data.providers.filter((p) => !p.health_status || p.health_status === "healthy").length;

  return (
    <div class="space-y-3.5">
      {/* Compact Live Admin Status Bar */}
      <div class="glass-card rounded-3xl px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 flex-wrap min-w-0">
          <span class="px-2.5 py-1 rounded-full badge-success text-[10.5px] font-bold inline-flex items-center gap-1.5 tabular-nums">
            <span class="w-1.5 h-1.5 rounded-full bg-status-success" />
            <span>{healthyProviders}/{data.providers.length} سرویس سالم</span>
          </span>
          <span class="px-2.5 py-1 rounded-full badge-info text-[10.5px] font-bold tabular-nums">
            {queueActiveCount} صف فعال
          </span>
          {data.pending_topups.length > 0 && (
            <span class="px-2.5 py-1 rounded-full badge-warning text-[10.5px] font-bold tabular-nums">
              {data.pending_topups.length} واریز منتظر
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0 transition active:scale-95 disabled:opacity-60"
          aria-label="Refresh"
        >
          <RefreshCw size={14} class={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {subTab === "overview" && (
        <AdminOverviewTab
          lang={lang}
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
        <AdminFinanceTab lang={lang} data={data} tickets={tickets} onReload={loadAll} onNotify={onNotify} />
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
          happyHour={happyHour}
          setHappyHour={setHappyHour}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

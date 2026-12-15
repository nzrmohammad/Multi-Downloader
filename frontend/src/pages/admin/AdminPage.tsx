import { useEffect, useState } from "preact/hooks";
import {
  Ban,
  BarChart3,
  Check,
  Gift,
  Megaphone,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Ticket,
  Trash2,
  X,
} from "lucide-preact";
import { api } from "../../lib/api";
import { fmtBytes, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type {
  AdminAnalytics,
  AdminAuditLogItem,
  AdminDetailedReport,
  AdminOverview,
  AdminQueueJobItem,
  BackupPreviewInfo,
  GiftCodeItem,
  HappyHourConfig,
  ProxyItem,
  ProxyLatencySample,
  ServerTelemetry,
  SponsorItem,
  SupportTicketItem,
  SystemAccessPolicy,
  WaitlistEntry,
  AccessInviteItem,
} from "../../types";

interface Props {
  lang: Lang;
  onNotify: (msg: string, isError?: boolean) => void;
}

type AdminSubTab = "overview" | "finance" | "plans" | "users" | "pools";

interface AdminPlan {
  id: number;
  slug: string;
  name_fa: string;
  price_toman: number;
  duration_days: number;
  daily_quota: number;
  max_quality: string;
  is_active: boolean;
}

interface AdminCoupon {
  id: number;
  code: string;
  discount_percent: number;
  max_uses: number;
  used_count: number;
  is_active: boolean;
}

interface AdminUser {
  telegram_id: number;
  username: string | null;
  full_name: string | null;
  phone_number: string | null;
  is_banned: boolean;
  balance: number;
  plan_name: string;
}

export function AdminPage({ lang, onNotify }: Props) {
  const t = createT(lang);
  const [subTab, setSubTab] = useState<AdminSubTab>("overview");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [detailedReport, setDetailedReport] = useState<AdminDetailedReport | null>(null);
  const [queueJobs, setQueueJobs] = useState<AdminQueueJobItem[]>([]);
  const [queueActiveCount, setQueueActiveCount] = useState(0);
  const [proxyHistory, setProxyHistory] = useState<ProxyLatencySample[]>([]);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [gifts, setGifts] = useState<GiftCodeItem[]>([]);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [proxies, setProxies] = useState<ProxyItem[]>([]);
  const [autoProxyEnabled, setAutoProxyEnabled] = useState(false);
  const [warpInfo, setWarpInfo] = useState<{ configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string } | null>(null);
  const [proxyBusy, setProxyBusy] = useState(false);
  const [telemetry, setTelemetry] = useState<ServerTelemetry | null>(null);
  const [happyHour, setHappyHour] = useState<HappyHourConfig>({
    enabled: false,
    start_hour: 2,
    end_hour: 7,
    mode: "free",
  });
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
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [backupPreview, setBackupPreview] = useState<BackupPreviewInfo | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Forms
  const [userSearch, setUserSearch] = useState("");
  const [broadcastText, setBroadcastText] = useState("");
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});

  const [planSlug, setPlanSlug] = useState("");
  const [planName, setPlanName] = useState("");
  const [planPrice, setPlanPrice] = useState("149000");

  const [couponCode, setCouponCode] = useState("");
  const [couponPct, setCouponPct] = useState("20");

  const [giftCode, setGiftCode] = useState("");
  const [giftDownloads, setGiftDownloads] = useState("10");
  const [giftDays, setGiftDays] = useState("0");

  const [sponsorTitle, setSponsorTitle] = useState("");
  const [sponsorChat, setSponsorChat] = useState("");
  const [sponsorLink, setSponsorLink] = useState("");
  const [proxyUrl, setProxyUrl] = useState("");
  const [proxyLabel, setProxyLabel] = useState("");

  const [igLabel, setIgLabel] = useState("");
  const [igUser, setIgUser] = useState("");
  const [igCookie, setIgCookie] = useState("");
  const [igProxy, setIgProxy] = useState("");

  const [ubLabel, setUbLabel] = useState("");
  const [ubPhone, setUbPhone] = useState("");
  const [ubSession, setUbSession] = useState("");

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, pl, cp, us, tk, an, gf, sp, pr, tl, hh, al, dr, qRes, apRes] = await Promise.all([
        api.get<AdminOverview>("/api/admin/overview"),
        api.get<{ ok: boolean; plans: AdminPlan[] }>("/api/admin/plans"),
        api.get<{ ok: boolean; coupons: AdminCoupon[] }>("/api/admin/coupons"),
        api.get<{ ok: boolean; users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`),
        api.get<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/admin/tickets"),
        api.get<{ ok: boolean } & AdminAnalytics>("/api/admin/analytics"),
        api.get<{ ok: boolean; gifts: GiftCodeItem[] }>("/api/admin/gifts"),
        api.get<{ ok: boolean; sponsors: SponsorItem[] }>("/api/admin/sponsors"),
        api.get<{
          ok: boolean;
          proxies: ProxyItem[];
          auto_config?: { enabled: boolean; warp_proxy_url?: string };
        }>("/api/admin/proxies"),
        api.get<{ ok: boolean } & ServerTelemetry>("/api/admin/telemetry"),
        api.get<{ ok: boolean } & HappyHourConfig>("/api/admin/happy-hour"),
        api.get<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs"),
        api.get<{ ok: boolean } & AdminDetailedReport>("/api/admin/reports/detailed"),
        api.get<{
          ok: boolean;
          active_count: number;
          jobs: AdminQueueJobItem[];
          proxy_history: ProxyLatencySample[];
        }>("/api/admin/ops/queue"),
        api.get<{
          ok: boolean;
          policy: SystemAccessPolicy;
          waitlist: WaitlistEntry[];
          invites: AccessInviteItem[];
        }>("/api/admin/access-policy"),
      ]);
      setData(ov);
      setPlans(pl.plans);
      setCoupons(cp.coupons);
      setUsers(us.users);
      setTickets(tk.tickets);
      setAnalytics(an);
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

  async function toggleProvider(platformId: string) {
    hapticImpact("light");
    try {
      await api.post(`/api/admin/providers/${platformId}/toggle`);
      hapticNotify("success");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function decideTopup(id: number, approved: boolean) {
    hapticImpact("medium");
    try {
      await api.post(`/api/admin/topups/${id}/decide`, { approved });
      hapticNotify("success");
      onNotify(approved ? "✅ فیش تایید شد." : "❌ فیش رد شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function replyTicket(ticketId: number) {
    const reply = (replyMap[ticketId] || "").trim();
    if (!reply) return;
    try {
      await api.post(`/api/admin/tickets/${ticketId}/reply`, { reply });
      hapticNotify("success");
      onNotify("💬 پاسخ تیکت برای کاربر ارسال شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function createPlan() {
    if (!planSlug.trim() || !planName.trim()) return;
    try {
      await api.post("/api/admin/plans", {
        slug: planSlug.trim(),
        name_fa: planName.trim(),
        price_toman: Number(planPrice || 0),
        duration_days: 30,
        daily_quota: 0,
        max_quality: "4k",
        max_file_mb: 2000,
      });
      setPlanSlug("");
      setPlanName("");
      hapticNotify("success");
      onNotify("✅ پلن جدید ساخته شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function createCoupon() {
    if (!couponCode.trim()) return;
    try {
      await api.post("/api/admin/coupons", {
        code: couponCode.trim(),
        discount_percent: Number(couponPct || 10),
        max_uses: 100,
      });
      setCouponCode("");
      hapticNotify("success");
      onNotify("🎟 کد تخفیف ساخته شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function toggleBan(tgId: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/ban`);
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function giftWallet(tgId: number, delta: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/wallet`, { delta });
      hapticNotify("success");
      onNotify(`💰 ${fmtToman(delta)} تومان به کیف پول کاربر اضافه شد.`);
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function grantPlan(tgId: number, planId: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/grant-plan`, { plan_id: planId });
      hapticNotify("success");
      onNotify("🎁 اشتراک هدیه فعال شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function sendBroadcast() {
    if (!broadcastText.trim()) return;
    try {
      const res = await api.post<{ sent: number; failed: number }>("/api/admin/broadcast", {
        text: broadcastText.trim(),
      });
      setBroadcastText("");
      hapticNotify("success");
      onNotify(`📣 ارسال همگانی تمام شد: ${res.sent} موفق، ${res.failed} ناموفق`);
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function addIGSession() {
    if (!igLabel.trim() || !igUser.trim() || !igCookie.trim()) return;
    try {
      await api.post("/api/admin/ig-sessions", {
        label: igLabel.trim(),
        username: igUser.trim(),
        cookies: igCookie.trim(),
        proxy_url: igProxy.trim() || null,
      });
      setIgLabel("");
      setIgUser("");
      setIgCookie("");
      setIgProxy("");
      hapticNotify("success");
      onNotify("✅ اکانت اینستاگرام به استخر اضافه شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function resetIG(id: number) {
    try {
      await api.post(`/api/admin/ig-sessions/${id}/reset`);
      onNotify("سشن ریست شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function addTGUserbot() {
    if (!ubLabel.trim() || !ubSession.trim()) return;
    try {
      await api.post("/api/admin/tg-userbots", {
        label: ubLabel.trim(),
        phone_hint: ubPhone.trim() || null,
        session_string: ubSession.trim(),
      });
      setUbLabel("");
      setUbPhone("");
      setUbSession("");
      hapticNotify("success");
      onNotify("🤖 یوزربات MTProto اضافه شد.");
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function deleteUserbot(id: number) {
    try {
      await api.del(`/api/admin/tg-userbots/${id}`);
      await loadAll();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  if (loading && !data) {
    return (
      <div class="glass-card rounded-3xl p-8 text-center text-xs text-[var(--text-secondary)]">
        {t("loading")}
      </div>
    );
  }
  if (!data) return null;

  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="font-extrabold text-base flex items-center gap-2">
          <Shield size={18} class="text-[var(--accent)]" />
          <span>{t("admin_title")}</span>
        </h2>
        <button type="button" onClick={loadAll} class="p-2 rounded-xl glass-card">
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Sub-navigation */}
      <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ["overview", t("admin_overview")],
            ["finance", `${t("admin_finance")} (${data.pending_topups.length})`],
            ["plans", t("admin_plans")],
            ["users", t("admin_users")],
            ["pools", t("admin_pools")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            class={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold ${
              subTab === id ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "glass-card text-[var(--text-secondary)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === "overview" && (
        <>
          <div class="grid grid-cols-3 gap-2">
            <div class="glass-card rounded-2xl p-3 text-center">
              <div class="text-[11px] text-[var(--text-secondary)]">کاربران</div>
              <div class="font-extrabold text-base mt-0.5">{data.total_users}</div>
            </div>
            <div class="glass-card rounded-2xl p-3 text-center">
              <div class="text-[11px] text-[var(--text-secondary)]">فیش منتظر</div>
              <div class="font-extrabold text-base mt-0.5 text-status-warning">{data.pending_topups.length}</div>
            </div>
            <div class="glass-card rounded-2xl p-3 text-center">
              <div class="text-[11px] text-[var(--text-secondary)]">IG / Userbot</div>
              <div class="font-extrabold text-base mt-0.5 text-brand-ig">
                {data.ig_sessions.length} / {data.tg_userbots.length}
              </div>
            </div>
          </div>

          {/* Server Live Telemetry & Cleanup */}
          {telemetry && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="flex items-center justify-between text-xs font-bold">
                <span>مانیتور زنده سرور ({telemetry.cpu_cores} هسته CPU)</span>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.post<{ removed: number }>("/api/admin/telemetry/cleanup");
                    onNotify(`🧹 ${res.removed} پوشه موقت پاک‌سازی شد.`);
                    loadAll();
                  }}
                  class="px-2.5 py-1 rounded-xl badge-danger text-[11px]"
                >
                  پاک‌سازی Temp ({telemetry.temp_dir_mb} MB)
                </button>
              </div>
              <div class="grid grid-cols-3 gap-2 text-[11px] text-center">
                <div class="inset-box p-2">
                  <div class="text-[var(--text-secondary)]">RAM</div>
                  <div class="font-extrabold">
                    {telemetry.ram_used_mb}/{telemetry.ram_total_mb}MB
                  </div>
                </div>
                <div class="inset-box p-2">
                  <div class="text-[var(--text-secondary)]">دیسک آزاد</div>
                  <div class="font-extrabold">{telemetry.disk_free_gb} GB</div>
                </div>
                <div class="inset-box p-2">
                  <div class="text-[var(--text-secondary)]">Redis</div>
                  <div class={`font-extrabold ${telemetry.redis_connected ? "text-status-success" : "text-status-warning"}`}>
                    {telemetry.redis_connected ? "متصل" : "محلی"}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Encrypted Backup & Restore */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-xs">💾 بکاپ رمزنگاری‌شده و بازیابی (Backup & Restore)</div>
              <button
                type="button"
                disabled={backupBusy}
                onClick={async () => {
                  setBackupBusy(true);
                  try {
                    const q = backupPassword.trim()
                      ? `?password=${encodeURIComponent(backupPassword.trim())}`
                      : "";
                    const blob = await api.downloadBlob(`/api/admin/backup/download${q}`);
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "mediapulse_backup.zip";
                    a.click();
                    URL.revokeObjectURL(url);
                    onNotify("✅ فایل بکاپ رمزنگاری‌شده دانلود شد.");
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setBackupBusy(false);
                  }
                }}
                class="badge-accent px-2.5 py-1 rounded-xl text-[11px] font-bold"
              >
                ⬇ دانلود بکاپ کامل (.zip)
              </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <input
                type="password"
                value={backupPassword}
                onInput={(e) => setBackupPassword((e.target as HTMLInputElement).value)}
                placeholder="رمز دلخواه (اختیاری)"
                class="input-base py-1.5"
              />
              <label class="input-base py-1.5 text-center cursor-pointer truncate text-[11px]">
                <span>{backupFile ? backupFile.name : "انتخاب فایل بکاپ (.zip)"}</span>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  class="hidden"
                  onChange={(e) => {
                    const f = (e.target as HTMLInputElement).files?.[0] || null;
                    setBackupFile(f);
                    setBackupPreview(null);
                  }}
                />
              </label>
            </div>
            {backupFile && (
              <div class="flex gap-2">
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      const fd = new FormData();
                      fd.append("file", backupFile);
                      if (backupPassword.trim()) fd.append("password", backupPassword.trim());
                      const info = await api.upload<{ ok: boolean } & BackupPreviewInfo>("/api/admin/backup/preview", fd);
                      setBackupPreview(info);
                      onNotify(`🔍 پیش‌نمایش سالم: ${info.total_records} رکورد`);
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                  class="btn-secondary flex-1 py-1.5 text-[11px]"
                >
                  🔍 پیش‌نمایش (Dry-Run)
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      const fd = new FormData();
                      fd.append("file", backupFile);
                      fd.append("mode", "merge");
                      if (backupPassword.trim()) fd.append("password", backupPassword.trim());
                      const res = await api.upload<{ total_restored: number }>("/api/admin/backup/restore", fd);
                      onNotify(`✅ بازیابی Merge انجام شد (${res.total_restored} رکورد)`);
                      setBackupPreview(null);
                      loadAll();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                  class="badge-success px-3 py-1.5 rounded-xl text-[11px] font-bold"
                >
                  🔄 بازیابی Merge
                </button>
                <button
                  type="button"
                  disabled={backupBusy}
                  onClick={async () => {
                    setBackupBusy(true);
                    try {
                      const fd = new FormData();
                      fd.append("file", backupFile);
                      fd.append("mode", "replace");
                      if (backupPassword.trim()) fd.append("password", backupPassword.trim());
                      const res = await api.upload<{ total_restored: number }>("/api/admin/backup/restore", fd);
                      onNotify(`⚠️ جایگزینی کامل انجام شد (${res.total_restored} رکورد)`);
                      setBackupPreview(null);
                      loadAll();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setBackupBusy(false);
                    }
                  }}
                  class="badge-danger px-3 py-1.5 rounded-xl text-[11px] font-bold"
                >
                  ⚠ Replace
                </button>
              </div>
            )}
            {backupPreview && (
              <div class="inset-box p-2.5 text-[11px] space-y-1">
                <div>
                  تاریخ: <b>{backupPreview.exported_at}</b> · مجموع: <b>{backupPreview.total_records}</b> · SHA-256:{" "}
                  {backupPreview.checksum_verified ? "✅" : "⚠️"}
                </div>
                <div class="text-[var(--text-secondary)] truncate">
                  کاربران: {backupPreview.counts.users || 0} · پلن‌ها: {backupPreview.counts.plans || 0} · سفارش‌ها:{" "}
                  {backupPreview.counts.orders || 0}
                </div>
              </div>
            )}
          </div>

          {/* Audit Log Viewer */}
          {auditLogs.length > 0 && (
            <div class="glass-card rounded-3xl p-4 space-y-2">
              <div class="font-bold text-xs flex items-center gap-1.5">
                <Shield size={14} class="text-[var(--accent)]" />
                <span>لاگ ممیزی عملیات ادمین (Audit Log)</span>
              </div>
              <div class="space-y-1.5 max-h-40 overflow-y-auto">
                {auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} class="inset-box px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                    <span class="font-bold truncate">
                      {log.action} {log.target ? `· ${log.target}` : ""}
                    </span>
                    <span class="text-[10px] text-[var(--text-secondary)] shrink-0">
                      #{log.admin_telegram_id}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Analytics Chart & Server Disk */}
          {analytics && (
            <div class="glass-card rounded-3xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div class="font-bold text-xs flex items-center gap-1.5">
                  <BarChart3 size={15} class="text-[var(--accent)]" />
                  <span>آمار ۷ روز اخیر ({analytics.period_downloads} دانلود · {fmtBytes(analytics.period_traffic_bytes)})</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.post("/api/admin/reports/send-nightly");
                    onNotify("📊 گزارش شبانه به تاپیک ادمین ارسال شد!");
                  }}
                  class="px-2.5 py-1 rounded-xl badge-accent text-[11px] font-bold flex items-center gap-1"
                >
                  <Send size={11} />
                  <span>گزارش</span>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-2 text-xs">
                <div class="inset-box p-2.5">
                  <div class="text-[11px] text-[var(--text-secondary)]">فروش پلن‌ها</div>
                  <div class="font-extrabold text-status-success">{fmtToman(analytics.total_order_revenue_toman)} ت</div>
                </div>
                <div class="inset-box p-2.5">
                  <div class="text-[11px] text-[var(--text-secondary)]">فضای آزاد سرور</div>
                  <div class="font-extrabold">{analytics.disk_free_gb} GB ({100 - analytics.disk_used_pct}%)</div>
                </div>
              </div>

              <div class="flex items-end gap-1.5 h-20 pt-2">
                {analytics.daily_series.map((pt) => {
                  const maxVal = Math.max(1, ...analytics.daily_series.map((d) => d.count));
                  const pct = Math.max(10, Math.round((pt.count / maxVal) * 100));
                  return (
                    <div key={pt.date} class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        class="w-full rounded-t-lg transition-all"
                        style={{ height: `${pct}%`, backgroundColor: "var(--accent)" }}
                        title={`${pt.date}: ${pt.count}`}
                      />
                      <span class="text-[9px] text-[var(--text-secondary)]">{pt.date}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Detailed Admin Reporting: Bandwidth by Platform, Cache Savings & CSV */}
          {detailedReport && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="font-bold text-xs">📈 گزارش تفصیلی پهنای‌باند، کش و درآمد</div>
                <button
                  type="button"
                  onClick={async () => {
                    const blob = await api.downloadBlob("/api/admin/reports/export.csv");
                    const u = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = u;
                    a.download = "mediapulse_admin_report.csv";
                    a.click();
                    URL.revokeObjectURL(u);
                  }}
                  class="badge-info px-2.5 py-1 rounded-xl text-[10px] font-bold"
                >
                  ⬇ CSV گزارش
                </button>
              </div>
              <div class="grid grid-cols-2 gap-2 text-[11px]">
                <div class="inset-box p-2.5">
                  <div class="text-[var(--text-secondary)]">صرفه‌جویی کش (Cache Hits)</div>
                  <div class="font-extrabold text-status-success">
                    {detailedReport.cache_savings.total_cache_hits} بار ({fmtBytes(detailedReport.cache_savings.saved_bytes_estimate)})
                  </div>
                </div>
                <div class="inset-box p-2.5">
                  <div class="text-[var(--text-secondary)]">درآمد کریپتو</div>
                  <div class="font-extrabold">
                    {detailedReport.revenue_breakdown.crypto_paid_count} پرداخت ({fmtToman(detailedReport.revenue_breakdown.crypto_toman)} ت)
                  </div>
                </div>
              </div>
              {detailedReport.platform_breakdown.slice(0, 6).map((pb) => (
                <div key={pb.platform} class="inset-box px-3 py-1.5 flex items-center justify-between text-[11px]">
                  <span class="font-bold">{pb.platform}</span>
                  <span class="text-[var(--text-secondary)]">
                    {pb.done}/{pb.total} ({pb.success_rate_pct}%) · {fmtBytes(pb.total_bytes)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* ARQ Queue Inspector & Worker Jobs */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex items-center justify-between text-xs font-bold">
              <span>⚙️ صف زنده Worker و جاب‌ها ({queueActiveCount} فعال)</span>
              <button type="button" onClick={loadAll} class="badge-accent px-2 py-0.5 rounded-lg text-[10px]">
                بروزرسانی
              </button>
            </div>
            <div class="space-y-1.5 max-h-48 overflow-y-auto">
              {queueJobs.slice(0, 10).map((qj) => (
                <div key={qj.job_uid} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <div class="min-w-0 flex-1">
                    <div class="font-bold truncate">
                      {qj.title} ({qj.platform})
                    </div>
                    <div class="text-[10px] text-[var(--text-secondary)]">
                      #{qj.user_telegram_id} · {qj.status} ({qj.progress}%)
                    </div>
                  </div>
                  <div class="flex gap-1 shrink-0">
                    {(qj.status === "failed" || qj.status === "cancelled") && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/admin/ops/jobs/${qj.job_uid}/retry`);
                          onNotify("🔄 جاب مجدداً به صف اضافه شد.");
                          loadAll();
                        }}
                        class="px-2 py-1 rounded-lg badge-success font-bold text-[10px]"
                      >
                        Retry
                      </button>
                    )}
                    {qj.status !== "done" && qj.status !== "failed" && qj.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/admin/ops/jobs/${qj.job_uid}/cancel`);
                          onNotify("❌ جاب لغو شد.");
                          loadAll();
                        }}
                        class="px-2 py-1 rounded-lg badge-danger font-bold text-[10px]"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-xs text-[var(--text-secondary)]">کنترل زنده سرویس‌های دانلود (Plugins)</div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await api.post<{ results: Record<string, { ok: boolean }> }>("/api/admin/health/canary");
                    const entries = Object.values(res.results || {});
                    const healthy = entries.filter((x) => x.ok).length;
                    onNotify(`🧪 تست سلامت Canary تکمیل شد: ${healthy}/${entries.length} سالم`);
                    loadAll();
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  }
                }}
                class="badge-accent px-2.5 py-1 rounded-xl text-[11px] font-bold shrink-0"
              >
                🧪 تست سلامت Canary
              </button>
            </div>
            {data.providers.map((p) => (
              <div
                key={p.platform_id}
                class="inset-box flex items-center justify-between px-3 py-2 gap-2"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.accent_color }} />
                  <span class="text-xs font-bold truncate">{p.display_name}</span>
                  {p.health_status && p.health_status !== "healthy" && (
                    <span class={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${p.health_status === "down" ? "badge-danger" : "badge-warning"}`}>
                      {p.health_status}
                    </span>
                  )}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  {p.health_status && p.health_status !== "healthy" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.post(`/api/admin/providers/${p.platform_id}/reset-health`);
                        onNotify("وضعیت سلامت سرویس ریست شد.");
                        loadAll();
                      }}
                      title="ریست سلامت سرویس"
                      class="p-1.5 rounded-xl badge-accent"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleProvider(p.platform_id)}
                    class={`px-3 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 ${
                      p.is_enabled ? "badge-success" : "badge-danger"
                    }`}
                  >
                    <Power size={12} />
                    <span>{p.is_enabled ? "فعال" : "غیرفعال"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {subTab === "finance" && (
        <div class="space-y-3">
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs text-status-warning">فیش‌های کارت‌به‌کارت در انتظار ({data.pending_topups.length})</div>
            {data.pending_topups.length === 0 ? (
              <div class="text-xs text-[var(--text-secondary)]">فیش در انتظاری وجود ندارد.</div>
            ) : (
              data.pending_topups.map((t) => (
                <div key={t.id} class="inset-box p-3 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-xs font-bold">#{t.id} · {fmtToman(t.amount)} تومان</div>
                    <div class="text-[11px] text-[var(--text-secondary)] truncate">
                      کاربر: {t.user_telegram_id} · {t.tracking_code || "بدون کد"}
                    </div>
                  </div>
                  <div class="flex gap-1.5 shrink-0">
                    <button type="button" onClick={() => decideTopup(t.id, true)} class="p-2 rounded-xl badge-success">
                      <Check size={15} />
                    </button>
                    <button type="button" onClick={() => decideTopup(t.id, false)} class="p-2 rounded-xl badge-danger">
                      <X size={15} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <Ticket size={14} class="text-[var(--accent)]" />
              <span>تیکت‌های پشتیبانی</span>
            </div>
            {tickets.map((tk) => (
              <div key={tk.id} class="inset-box p-3 space-y-2 text-xs">
                <div class="flex justify-between font-bold">
                  <span>#{tk.id} · {tk.subject} (کاربر {tk.user_telegram_id})</span>
                  <span class={tk.status === "answered" ? "text-status-success" : "text-status-warning"}>{tk.status}</span>
                </div>
                <div class="text-[var(--text-secondary)]">{tk.message}</div>
                <div class="flex gap-2">
                  <input
                    type="text"
                    value={replyMap[tk.id] || ""}
                    onInput={(e) => setReplyMap({ ...replyMap, [tk.id]: (e.target as HTMLInputElement).value })}
                    placeholder="پاسخ به کاربر..."
                    class="input-base flex-1 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => replyTicket(tk.id)}
                    class="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--text-on-accent)] font-bold"
                  >
                    ارسال
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "plans" && (
        <div class="space-y-3">
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs">مدیریت پلن‌های اشتراک</div>
            {plans.map((p) => (
              <div key={p.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span class="font-bold">{p.name_fa}</span> · {fmtToman(p.price_toman)} ت
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/admin/plans/${p.id}/toggle`);
                    loadAll();
                  }}
                  class={`px-2.5 py-1 rounded-xl font-bold ${p.is_active ? "badge-success" : "badge-danger"}`}
                >
                  {p.is_active ? "فعال" : "غیرفعال"}
                </button>
              </div>
            ))}
            <div class="grid grid-cols-3 gap-2 pt-2">
              <input
                type="text"
                dir="ltr"
                value={planSlug}
                onInput={(e) => setPlanSlug((e.target as HTMLInputElement).value)}
                placeholder="slug"
                class="input-base py-2"
              />
              <input
                type="text"
                value={planName}
                onInput={(e) => setPlanName((e.target as HTMLInputElement).value)}
                placeholder="نام فارسی"
                class="input-base py-2"
              />
              <input
                type="number"
                value={planPrice}
                onInput={(e) => setPlanPrice((e.target as HTMLInputElement).value)}
                placeholder="قیمت ت"
                class="input-base py-2"
              />
            </div>
            <button type="button" onClick={createPlan} class="btn-primary py-2">
              + افزودن پلن
            </button>
          </div>

          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs">کدهای تخفیف</div>
            {coupons.map((c) => (
              <div key={c.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
                <div>
                  <code class="font-bold">{c.code}</code> · {c.discount_percent}% ({c.used_count}/{c.max_uses})
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/admin/coupons/${c.id}/toggle`);
                    loadAll();
                  }}
                  class={`px-2.5 py-1 rounded-xl font-bold ${c.is_active ? "badge-success" : "badge-danger"}`}
                >
                  {c.is_active ? "فعال" : "غیرفعال"}
                </button>
              </div>
            ))}
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                dir="ltr"
                value={couponCode}
                onInput={(e) => setCouponCode((e.target as HTMLInputElement).value)}
                placeholder="OFF30"
                class="input-base py-2"
              />
              <input
                type="number"
                value={couponPct}
                onInput={(e) => setCouponPct((e.target as HTMLInputElement).value)}
                placeholder="درصد تخفیف"
                class="input-base py-2"
              />
            </div>
            <button type="button" onClick={createCoupon} class="w-full py-2 rounded-xl bg-brand-music text-[var(--text-on-accent)] font-bold text-xs">
              + ساخت کد تخفیف
            </button>
          </div>

          {/* System Access Policy: Maintenance, Drain, Invite-Only, VIP-Only & Global Webhook */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs">🛡 کنترل دسترسی، تعمیرات، Invite-Only و وب‌هوک n8n</div>
            <div class="grid grid-cols-2 gap-1.5 text-[11px]">
              <label class="inset-box px-2.5 py-2 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accessPolicy.maintenance_mode}
                  onChange={(e) => setAccessPolicy({ ...accessPolicy, maintenance_mode: (e.target as HTMLInputElement).checked })}
                />
                <span>🛠 حالت تعمیرات</span>
              </label>
              <label class="inset-box px-2.5 py-2 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accessPolicy.drain_mode}
                  onChange={(e) => setAccessPolicy({ ...accessPolicy, drain_mode: (e.target as HTMLInputElement).checked })}
                />
                <span>⏳ تخلیه صف (Drain)</span>
              </label>
              <label class="inset-box px-2.5 py-2 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accessPolicy.invite_only}
                  onChange={(e) => setAccessPolicy({ ...accessPolicy, invite_only: (e.target as HTMLInputElement).checked })}
                />
                <span>🔐 فقط با دعوت‌نامه</span>
              </label>
              <label class="inset-box px-2.5 py-2 flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={accessPolicy.vip_only_mode}
                  onChange={(e) => setAccessPolicy({ ...accessPolicy, vip_only_mode: (e.target as HTMLInputElement).checked })}
                />
                <span>💎 فقط کاربران VIP</span>
              </label>
            </div>
            <input
              type="text"
              value={accessPolicy.maintenance_message}
              onInput={(e) => setAccessPolicy({ ...accessPolicy, maintenance_message: (e.target as HTMLInputElement).value })}
              placeholder="پیام تعمیرات به کاربران..."
              class="input-base text-xs"
            />
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={accessPolicy.maintenance_eta}
                onInput={(e) => setAccessPolicy({ ...accessPolicy, maintenance_eta: (e.target as HTMLInputElement).value })}
                placeholder="زمان بازگشت (مثلاً 14:30)"
                class="input-base text-xs"
              />
              <input
                type="number"
                min={0}
                max={300}
                value={accessPolicy.antispam_cooldown_sec}
                onInput={(e) => setAccessPolicy({ ...accessPolicy, antispam_cooldown_sec: Number((e.target as HTMLInputElement).value || 0) })}
                placeholder="تاخیر ضداسپم (ثانیه)"
                class="input-base text-xs"
              />
            </div>
            <input
              type="url"
              dir="ltr"
              value={accessPolicy.global_webhook_url}
              onInput={(e) => setAccessPolicy({ ...accessPolicy, global_webhook_url: (e.target as HTMLInputElement).value })}
              placeholder="Global n8n/Zapier Webhook URL (optional)"
              class="input-base text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                await api.post("/api/admin/access-policy", accessPolicy);
                onNotify("🛡 سیاست دسترسی سیستم ذخیره شد.");
                loadAll();
              }}
              class="btn-primary py-1.5 text-xs"
            >
              ذخیره سیاست دسترسی و تعمیرات
            </button>

            <div class="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs">
              <span class="font-bold">🎟 کدهای دعوت ({adminInvites.length})</span>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.post<{ code: string }>("/api/admin/access-policy/invites", { max_uses: 5 });
                  onNotify(`🎟 کد ساخته شد: ${res.code}`);
                  loadAll();
                }}
                class="badge-info px-2.5 py-1 rounded-lg font-bold text-[10px]"
              >
                + ساخت کد ۵ بار مصرف
              </button>
            </div>
            {adminInvites.slice(0, 4).map((c) => (
              <div key={c.code} dir="ltr" class="inset-box px-2.5 py-1 flex justify-between text-[10px] font-mono">
                <span>{c.code}</span>
                <span class="text-[var(--text-secondary)]">{c.used_count}/{c.max_uses}</span>
              </div>
            ))}
            {waitlist.length > 0 && (
              <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                <div class="font-bold text-[11px]">📋 صف انتظار تایید ({waitlist.length})</div>
                {waitlist.slice(0, 6).map((wl) => (
                  <div key={wl.user_telegram_id} class="inset-box px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                    <span>#{wl.user_telegram_id}</span>
                    <div class="flex gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/admin/access-policy/waitlist/${wl.user_telegram_id}/decide`, { approved: true });
                          onNotify(`✅ کاربر #${wl.user_telegram_id} تایید شد.`);
                          loadAll();
                        }}
                        class="badge-success px-2 py-0.5 rounded font-bold text-[10px]"
                      >
                        تایید
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/admin/access-policy/waitlist/${wl.user_telegram_id}/decide`, { approved: false });
                          loadAll();
                        }}
                        class="badge-danger px-2 py-0.5 rounded font-bold text-[10px]"
                      >
                        رد
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Happy Hour & Night Mode */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex items-center justify-between">
              <div class="font-bold text-xs">🌙 ساعت آزاد / دانلود نیم‌بهای شبانه (Happy Hour)</div>
              <label class="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={happyHour.enabled}
                  onChange={(e) =>
                    setHappyHour({ ...happyHour, enabled: (e.target as HTMLInputElement).checked })
                  }
                />
                <span>{happyHour.enabled ? "فعال" : "خاموش"}</span>
              </label>
            </div>
            <div class="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={0}
                max={23}
                value={happyHour.start_hour}
                onInput={(e) =>
                  setHappyHour({ ...happyHour, start_hour: Number((e.target as HTMLInputElement).value || 0) })
                }
                placeholder="ساعت شروع"
                class="input-base py-1.5"
              />
              <input
                type="number"
                min={0}
                max={23}
                value={happyHour.end_hour}
                onInput={(e) =>
                  setHappyHour({ ...happyHour, end_hour: Number((e.target as HTMLInputElement).value || 0) })
                }
                placeholder="ساعت پایان"
                class="input-base py-1.5"
              />
              <select
                value={happyHour.mode}
                onChange={(e) =>
                  setHappyHour({ ...happyHour, mode: (e.target as HTMLSelectElement).value as "free" | "half" })
                }
                class="input-base py-1.5"
              >
                <option value="free">دانلود آزاد</option>
                <option value="half">سهمیه ۲ برابر</option>
              </select>
            </div>
            <button
              type="button"
              onClick={async () => {
                await api.post("/api/admin/happy-hour", happyHour);
                onNotify("🌙 تنظیمات ساعت آزاد ذخیره شد.");
                loadAll();
              }}
              class="btn-secondary w-full py-1.5 text-xs"
            >
              ذخیره تنظیمات Happy Hour
            </button>
          </div>

          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <Gift size={14} class="text-[var(--accent)]" />
              <span>کدهای هدیه (Gift Codes)</span>
            </div>
            {gifts.map((g) => (
              <div key={g.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
                <div>
                  <code class="font-bold">{g.code}</code> · +{g.bonus_downloads} DL / +{g.bonus_days}d ({g.used_count}/{g.max_uses})
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/admin/gifts/${g.id}/toggle`);
                    loadAll();
                  }}
                  class={`px-2.5 py-1 rounded-xl font-bold ${g.is_active ? "badge-success" : "badge-danger"}`}
                >
                  {g.is_active ? "فعال" : "غیرفعال"}
                </button>
              </div>
            ))}
            <div class="grid grid-cols-3 gap-2">
              <input
                type="text"
                dir="ltr"
                value={giftCode}
                onInput={(e) => setGiftCode((e.target as HTMLInputElement).value)}
                placeholder="GIFT50"
                class="input-base py-2"
              />
              <input
                type="number"
                value={giftDownloads}
                onInput={(e) => setGiftDownloads((e.target as HTMLInputElement).value)}
                placeholder="تعداد دانلود"
                class="input-base py-2"
              />
              <input
                type="number"
                value={giftDays}
                onInput={(e) => setGiftDays((e.target as HTMLInputElement).value)}
                placeholder="روز VIP"
                class="input-base py-2"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!giftCode.trim()) return;
                await api.post("/api/admin/gifts", {
                  code: giftCode.trim(),
                  bonus_downloads: Number(giftDownloads) || 0,
                  bonus_days: Number(giftDays) || 0,
                });
                setGiftCode("");
                loadAll();
              }}
              class="btn-primary py-2"
            >
              + ساخت کد هدیه
            </button>
          </div>
        </div>
      )}

      {subTab === "users" && (
        <div class="space-y-3">
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <Shield size={14} class="text-[var(--accent)]" />
              <span>اسپانسری و عضویت اجباری چندکاناله</span>
            </div>
            {sponsors.map((sp) => (
              <div key={sp.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span class="font-bold">{sp.title}</span> · <code dir="ltr">{sp.chat_id}</code>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.del(`/api/admin/sponsors/${sp.id}`);
                    loadAll();
                  }}
                  class="p-1.5 rounded-lg badge-danger"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <div class="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                value={sponsorTitle}
                onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
                placeholder="عنوان"
                class="input-base py-1.5"
              />
              <input
                type="text"
                dir="ltr"
                value={sponsorChat}
                onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
                placeholder="@channel"
                class="input-base py-1.5"
              />
              <input
                type="text"
                dir="ltr"
                value={sponsorLink}
                onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
                placeholder="https://t.me/..."
                class="input-base py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!sponsorChat.trim()) return;
                await api.post("/api/admin/sponsors", {
                  title: sponsorTitle.trim() || sponsorChat.trim(),
                  chat_id: sponsorChat.trim(),
                  invite_link: sponsorLink.trim(),
                });
                setSponsorTitle("");
                setSponsorChat("");
                setSponsorLink("");
                loadAll();
              }}
              class="btn-secondary w-full py-2"
            >
              + افزودن کانال اسپانسر
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ sent: number }>("/api/admin/retention/run");
                onNotify(`💌 کمپین بازگشت کاربر اجرا شد (${res.sent} تخفیف ارسال شد).`);
              }}
              class="w-full py-2 rounded-xl badge-warning font-bold text-xs"
            >
              🚀 ارسال خودکار کد تخفیف به کاربران منقضی‌شده (Winback)
            </button>
          </div>
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <Megaphone size={14} class="text-[var(--accent)]" />
              <span>ارسال پیام همگانی (Broadcast)</span>
            </div>
            <textarea
              rows={2}
              value={broadcastText}
              onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
              placeholder="متن پیام همگانی (HTML پشتیبانی می‌شود)..."
              class="input-base"
            />
            <button type="button" onClick={sendBroadcast} class="btn-primary py-2">
              ارسال به تمام کاربران
            </button>
          </div>

          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex gap-2">
              <input
                type="text"
                value={userSearch}
                onInput={(e) => setUserSearch((e.target as HTMLInputElement).value)}
                placeholder="جستجوی نام، یوزرنیم یا موبایل..."
                class="input-base flex-1 py-2"
              />
              <button type="button" onClick={loadAll} class="px-3 py-2 rounded-xl badge-accent">
                <Search size={15} />
              </button>
            </div>
            {users.map((u) => (
              <div key={u.telegram_id} class="inset-box p-3 space-y-2 text-xs">
                <div class="flex items-center justify-between">
                  <div class="font-bold">
                    {u.full_name || u.username || u.telegram_id} · <span class="text-[var(--accent)]">{u.plan_name}</span>
                  </div>
                  <div class="text-[var(--text-secondary)]">{fmtToman(u.balance)} ت</div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => giftWallet(u.telegram_id, 50_000)}
                    class="px-2.5 py-1 rounded-xl badge-success font-bold"
                  >
                    +۵۰ هزار ت
                  </button>
                  {plans[0] && (
                    <button
                      type="button"
                      onClick={() => grantPlan(u.telegram_id, plans[0].id)}
                      class="px-2.5 py-1 rounded-xl badge-accent font-bold flex items-center gap-1"
                    >
                      <Gift size={12} />
                      <span>هدیه {plans[0].name_fa}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleBan(u.telegram_id)}
                    class={`px-2.5 py-1 rounded-xl font-bold flex items-center gap-1 ${
                      u.is_banned ? "badge-success" : "badge-danger"
                    }`}
                  >
                    <Ban size={12} />
                    <span>{u.is_banned ? "رفع مسدودی" : "مسدود"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "pools" && (
        <div class="space-y-3">
          {/* Instagram Pool */}
          <div class="glass-card rounded-3xl p-4 space-y-3">
            <div class="font-bold text-xs text-brand-ig">استخر اکانت‌های لاگین اینستاگرام + پروکسی</div>
            {data.ig_sessions.map((s) => (
              <div key={s.id} class="inset-box p-2.5 flex items-center justify-between">
                <div class="min-w-0">
                  <div class="text-xs font-bold">{s.label} (@{s.username})</div>
                  <div class="text-[11px] text-[var(--text-secondary)]">
                    وضعیت: <span class="font-semibold">{s.status}</span> · درخواست: {s.request_count}
                  </div>
                </div>
                {s.status !== "healthy" && (
                  <button type="button" onClick={() => resetIG(s.id)} class="p-2 rounded-xl badge-accent">
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            ))}

            <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div class="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={igLabel}
                  onInput={(e) => setIgLabel((e.target as HTMLInputElement).value)}
                  placeholder="برچسب (acc-1)"
                  class="input-base py-2"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={igUser}
                  onInput={(e) => setIgUser((e.target as HTMLInputElement).value)}
                  placeholder="IG Username"
                  class="input-base py-2"
                />
              </div>
              <input
                type="text"
                dir="ltr"
                value={igProxy}
                onInput={(e) => setIgProxy((e.target as HTMLInputElement).value)}
                placeholder="Proxy (socks5://user:pass@ip:port)"
                class="input-base py-2"
              />
              <textarea
                rows={2}
                dir="ltr"
                value={igCookie}
                onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                placeholder="sessionid یا cookies.txt"
                class="input-base"
              />
              <button
                type="button"
                onClick={addIGSession}
                class="w-full py-2 rounded-xl bg-brand-ig text-[var(--text-on-accent)] font-bold text-xs flex items-center justify-center gap-1"
              >
                <Plus size={15} />
                <span>افزودن اکانت به استخر</span>
              </button>
            </div>
          </div>

          {/* Telegram MTProto Userbot Pool */}
          <div class="glass-card rounded-3xl p-4 space-y-3">
            <div class="font-bold text-xs text-brand-tg">استخر یوزربات MTProto تلگرام</div>
            {data.tg_userbots.map((b) => (
              <div key={b.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span class="font-bold">{b.label}</span> {b.phone_hint ? `(${b.phone_hint})` : ""}
                </div>
                <button type="button" onClick={() => deleteUserbot(b.id)} class="p-1.5 rounded-xl badge-danger">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div class="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={ubLabel}
                  onInput={(e) => setUbLabel((e.target as HTMLInputElement).value)}
                  placeholder="نام (bot-1)"
                  class="input-base py-2"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={ubPhone}
                  onInput={(e) => setUbPhone((e.target as HTMLInputElement).value)}
                  placeholder="+98912..."
                  class="input-base py-2"
                />
              </div>
              <textarea
                rows={2}
                dir="ltr"
                value={ubSession}
                onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
                placeholder="Pyrogram / Kurigram String Session"
                class="input-base"
              />
              <button type="button" onClick={addTGUserbot} class="w-full py-2 rounded-xl bg-brand-tg text-[var(--text-on-accent)] font-bold text-xs">
                + افزودن Userbot تلگرام
              </button>
            </div>
          </div>

          {/* Smart Proxy Rotator + Auto Fetch + Cloudflare WARP + Latency Chart */}
          <div class="glass-card rounded-3xl p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-bold text-xs text-status-info">استخر پروکسی، دریافت خودکار و WARP</div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={proxyBusy}
                  onClick={async () => {
                    setProxyBusy(true);
                    try {
                      const res = await api.post<{ verified_count: number; warp?: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string } }>("/api/admin/proxies/auto-fetch");
                      if (res.warp) setWarpInfo(res.warp);
                      onNotify(`🔄 ${res.verified_count} پروکسی سالم جدید دریافت و جایگزین شد!`);
                      loadAll();
                    } finally {
                      setProxyBusy(false);
                    }
                  }}
                  class="badge-success px-2.5 py-1 rounded-xl text-[10px] font-bold"
                >
                  {proxyBusy ? "⏳ در حال دریافت..." : "🔄 دریافت خودکار پروکسی"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.get<{ warp: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string } }>("/api/admin/proxies/warp-status");
                    setWarpInfo(res.warp);
                    onNotify(res.warp.active ? `🛡 WARP فعال (${res.warp.colo || res.warp.ip})` : res.warp.configured ? "⚠️ WARP در دسترس نیست" : "ℹ️ WARP_PROXY_URL تنظیم نشده است");
                  }}
                  class="badge-warning px-2.5 py-1 rounded-xl text-[10px] font-bold"
                >
                  🛡 وضعیت WARP
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.post<{ direct_latency_ms: number }>("/api/admin/proxies/speedtest");
                    onNotify(`⚡ تست سرعت انجام شد (Direct: ${res.direct_latency_ms}ms)`);
                    loadAll();
                  }}
                  class="badge-info px-2.5 py-1 rounded-xl text-[10px] font-bold"
                >
                  ⚡ تست سرعت کلی
                </button>
              </div>
            </div>
            <div class="inset-box p-2.5 flex items-center justify-between gap-2 text-[11px]">
              <div class="min-w-0">
                <div class="font-bold">به‌روزرسانی خودکار پروکسی (هر ۶ ساعت)</div>
                {warpInfo && (
                  <div class="text-[10px] text-[var(--text-secondary)]">
                    WARP: {warpInfo.active ? `✅ متصل (${warpInfo.colo || warpInfo.ip})` : warpInfo.configured ? `❌ ${warpInfo.warp}` : "پیکربندی نشده"}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  const nextVal = !autoProxyEnabled;
                  await api.post("/api/admin/proxies/auto-config", { enabled: nextVal });
                  setAutoProxyEnabled(nextVal);
                  onNotify(nextVal ? "✅ دریافت خودکار ۶ ساعته فعال شد" : "⏸ دریافت خودکار متوقف شد");
                }}
                class={`px-2.5 py-1 rounded-xl font-bold text-[10px] ${autoProxyEnabled ? "badge-success" : "badge-danger"}`}
              >
                {autoProxyEnabled ? "فعال" : "خاموش"}
              </button>
            </div>
            {proxyHistory.length > 0 && (
              <div class="inset-box p-2.5 space-y-1">
                <div class="text-[10px] text-[var(--text-secondary)]">نمودار پینگ اخیر (ms)</div>
                <div class="flex items-end gap-1 h-12">
                  {proxyHistory.slice(-15).map((pt, idx) => {
                    const maxMs = Math.max(100, ...proxyHistory.slice(-15).map((x) => x.latency_ms || 0));
                    const hPct = Math.max(12, Math.round(((pt.latency_ms || 50) / maxMs) * 100));
                    return (
                      <div
                        key={`${pt.ts}-${idx}`}
                        class={`flex-1 rounded-t-sm ${pt.healthy ? "bg-status-success" : "bg-status-danger"}`}
                        style={{ height: `${hPct}%` }}
                        title={`${pt.label}: ${pt.latency_ms}ms (${pt.ts})`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
            {proxies.map((px) => (
              <div key={px.id} class="inset-box p-2.5 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{px.label}</div>
                  <div class="text-[10px] text-[var(--text-secondary)] truncate">
                    {px.healthy ? "✅ سالم" : "❌ خطا"} {px.latency_ms ? `· ${px.latency_ms}ms` : ""}
                  </div>
                </div>
                <div class="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/admin/proxies/${px.id}/check`);
                      loadAll();
                    }}
                    class="px-2 py-1 rounded-xl badge-info font-bold text-[10px]"
                  >
                    تست
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.del(`/api/admin/proxies/${px.id}`);
                      loadAll();
                    }}
                    class="p-1.5 rounded-xl badge-danger"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
            <div class="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={proxyUrl}
                onInput={(e) => setProxyUrl((e.target as HTMLInputElement).value)}
                placeholder="socks5://ip:port"
                class="input-base col-span-2 py-1.5"
              />
              <input
                type="text"
                value={proxyLabel}
                onInput={(e) => setProxyLabel((e.target as HTMLInputElement).value)}
                placeholder="برچسب"
                class="input-base py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!proxyUrl.trim()) return;
                await api.post("/api/admin/proxies", { url: proxyUrl.trim(), label: proxyLabel.trim() });
                setProxyUrl("");
                setProxyLabel("");
                loadAll();
              }}
              class="btn-primary py-2"
            >
              + افزودن پروکسی چرخشی
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

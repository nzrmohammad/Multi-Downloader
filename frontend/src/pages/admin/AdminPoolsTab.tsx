import { useMemo, useState } from "preact/hooks";
import {
  Activity,
  Bot,
  Camera,
  FlaskConical,
  Globe,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Zap,
} from "lucide-preact";
import { AddPoolAccountModal, AddProxyModal } from "../../components/admin/AdminPoolModals";
import { IosTile } from "../../components/IosTile";
import { PlatformBrandTile } from "../../components/PlatformThumb";
import { SearchPillInput } from "../../components/SearchPillInput";
import { IosToggleRow } from "../../components/settings/SettingControls";
import { api } from "../../lib/api";
import { type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminOverview, ProxyItem, ProxyLatencySample } from "../../types";

interface Props {
  lang: Lang;
  data: AdminOverview;
  proxies: ProxyItem[];
  proxyHistory: ProxyLatencySample[];
  autoProxyEnabled: boolean;
  setAutoProxyEnabled: (v: boolean) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type PoolsSubtab = "network" | "sessions" | "providers";
type SessionFilter = "all" | "ig" | "tg";
type ProviderFilter = "all" | "active" | "issues";

function detectProtocol(url: string): string {
  const lower = url.toLowerCase();
  if (lower.startsWith("socks5")) return "SOCKS5";
  if (lower.startsWith("socks4")) return "SOCKS4";
  if (lower.startsWith("https")) return "HTTPS";
  return "HTTP";
}

export function AdminPoolsTab({
  data,
  proxies,
  proxyHistory,
  autoProxyEnabled,
  setAutoProxyEnabled,
  onReload,
  onNotify,
}: Props) {
  const [subtab, setSubtab] = useState<PoolsSubtab>("network");
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>("all");
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>("all");
  const [providerQuery, setProviderQuery] = useState("");

  const [warpInfo, setWarpInfo] = useState<{
    configured: boolean;
    active: boolean;
    ip?: string;
    colo?: string;
    warp?: string;
  } | null>(null);
  const [nativeTunnels, setNativeTunnels] = useState<
    { id: string; label: string; configured: boolean; active: boolean; url: string; default_url: string; ip?: string; latency_ms?: number | null }[]
  >([]);
  const [tunnelsBusy, setTunnelsBusy] = useState(false);
  const [proxyBusy, setProxyBusy] = useState(false);
  const [canaryBusy, setCanaryBusy] = useState(false);

  const [addProxyOpen, setAddProxyOpen] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [addAccountKind, setAddAccountKind] = useState<"ig" | "tg">("ig");

  const healthyProxies = proxies.filter((px) => px.healthy).length;
  const healthyIg = data.ig_sessions.filter((s) => s.status === "healthy").length;
  const totalIgRequests = data.ig_sessions.reduce((acc, s) => acc + (s.request_count || 0), 0);
  const healthyProviders = data.providers.filter((p) => !p.health_status || p.health_status === "healthy").length;
  const enabledProviders = data.providers.filter((p) => p.is_enabled).length;

  const recentLatencySamples = proxyHistory.slice(-16);
  const avgLatencyMs = useMemo(() => {
    const valid = recentLatencySamples.filter((x) => x.latency_ms > 0);
    if (valid.length === 0) return 0;
    return Math.round(valid.reduce((sum, x) => sum + x.latency_ms, 0) / valid.length);
  }, [recentLatencySamples]);

  const filteredProviders = useMemo(() => {
    const q = providerQuery.trim().toLowerCase();
    return data.providers.filter((p) => {
      if (q && !`${p.display_name} ${p.platform_id}`.toLowerCase().includes(q)) return false;
      if (providerFilter === "active" && !p.is_enabled) return false;
      if (
        providerFilter === "issues" &&
        p.is_enabled &&
        (!p.health_status || p.health_status === "healthy")
      ) {
        return false;
      }
      return true;
    });
  }, [data.providers, providerFilter, providerQuery]);

  async function toggleProvider(platformId: string) {
    hapticImpact("light");
    try {
      await api.post(`/api/admin/providers/${platformId}/toggle`);
      hapticNotify("success");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function resetIG(id: number) {
    hapticImpact("light");
    try {
      await api.post(`/api/admin/ig-sessions/${id}/reset`);
      hapticNotify("success");
      onNotify("✅ وضعیت سشن اینستاگرام ریست شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function deleteIG(id: number) {
    try {
      await api.del(`/api/admin/ig-sessions/${id}`);
      hapticNotify("success");
      onNotify("🗑 سشن اینستاگرام حذف شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function deleteUserbot(id: number) {
    try {
      await api.del(`/api/admin/tg-userbots/${id}`);
      hapticNotify("success");
      onNotify("🗑 یوزربات MTProto حذف شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3">
      {/* 1. 2x2 Infrastructure Health Bento Grid (Remna Hub Style, Icons on Right) */}
      <div class="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("network");
          }}
          class={`glass-card rounded-3xl p-3 space-y-1 text-start transition ${
            subtab === "network" ? "border-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="cyan" icon={Globe} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">پروکسی‌های شبکه</span>
          </div>
          <div class="font-extrabold text-base tabular-nums" dir="ltr">
            {healthyProxies}/{proxies.length}
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            {avgLatencyMs > 0 ? `میانگین پینگ ${avgLatencyMs}ms` : autoProxyEnabled ? "چرخش خودکار فعال" : "چرخش دستی"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
            setSessionFilter("ig");
          }}
          class={`glass-card rounded-3xl p-3 space-y-1 text-start transition ${
            subtab === "sessions" && sessionFilter !== "tg" ? "border-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="pink" icon={Camera} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">سشن اینستاگرام</span>
          </div>
          <div class="font-extrabold text-base tabular-nums" dir="ltr">
            {healthyIg}/{data.ig_sessions.length}
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            {totalIgRequests} درخواست ثبت‌شده
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
            setSessionFilter("tg");
          }}
          class={`glass-card rounded-3xl p-3 space-y-1 text-start transition ${
            subtab === "sessions" && sessionFilter === "tg" ? "border-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="blue" icon={Bot} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">یوزربات MTProto</span>
          </div>
          <div class="font-extrabold text-base tabular-nums">{data.tg_userbots.length} سشن</div>
          <div class="text-[10px] text-[var(--text-secondary)] truncate">کانال و لینک‌های خصوصی</div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("providers");
          }}
          class={`glass-card rounded-3xl p-3 space-y-1 text-start transition ${
            subtab === "providers" ? "border-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="violet" icon={Power} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">پلتفرم‌های دانلود</span>
          </div>
          <div class="font-extrabold text-base tabular-nums text-status-success" dir="ltr">
            {healthyProviders}/{data.providers.length}
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            {enabledProviders} سرویس روشن
          </div>
        </button>
      </div>

      {/* 2. Top 3-Segment Navigation Switcher */}
      <div class="ios-segment-track">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("network");
          }}
          class={`ios-segment-btn flex items-center justify-center gap-1 ${
            subtab === "network" ? "ios-segment-active" : ""
          }`}
        >
          <Globe size={12} class="text-status-info" />
          <span>پروکسی و WARP</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
          }}
          class={`ios-segment-btn flex items-center justify-center gap-1 ${
            subtab === "sessions" ? "ios-segment-active" : ""
          }`}
        >
          <Camera size={12} class="text-brand-ig" />
          <span>سشن و یوزربات</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("providers");
          }}
          class={`ios-segment-btn flex items-center justify-center gap-1 ${
            subtab === "providers" ? "ios-segment-active" : ""
          }`}
        >
          <Power size={12} class="text-status-success" />
          <span>پلتفرم‌ها</span>
        </button>
      </div>

      {/* ================================================================ */}
      {/* SUBTAB 1: Proxies, Auto-Fetch & WARP                             */}
      {/* ================================================================ */}
      {subtab === "network" && (
        <div class="space-y-2.5">
          {/* Header Row + Primary CTA */}
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <IosTile color="cyan" icon={Globe} size={14} compact />
              <span class="font-extrabold text-xs">استخر پروکسی و WARP</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAddProxyOpen(true);
              }}
              class="btn-primary w-auto px-3.5 py-1.5 rounded-full text-[11px] flex items-center gap-1"
            >
              <Plus size={13} />
              <span>پروکسی جدید</span>
            </button>
          </div>

          {/* 3-Button Operations Strip */}
          <div class="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={proxyBusy}
              onClick={async () => {
                setProxyBusy(true);
                try {
                  const res = await api.post<{
                    verified_count: number;
                    warp?: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string };
                  }>("/api/admin/proxies/auto-fetch");
                  if (res.warp) setWarpInfo(res.warp);
                  onNotify(`🔄 ${res.verified_count} پروکسی سالم جدید دریافت و جایگزین شد!`);
                  await onReload();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setProxyBusy(false);
                }
              }}
              class="badge-success py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <RefreshCw size={12} class={proxyBusy ? "animate-spin" : ""} />
              <span class="truncate">{proxyBusy ? "دریافت..." : "دریافت خودکار"}</span>
            </button>
            <button
              type="button"
              disabled={tunnelsBusy}
              onClick={async () => {
                setTunnelsBusy(true);
                try {
                  const res = await api.get<{
                    tunnels: {
                      id: string;
                      label: string;
                      configured: boolean;
                      active: boolean;
                      url: string;
                      default_url: string;
                      ip?: string;
                      latency_ms?: number | null;
                    }[];
                  }>("/api/admin/proxies/tunnels-status?probe_defaults=1");
                  setNativeTunnels(res.tunnels || []);
                  const activeCount = (res.tunnels || []).filter((x) => x.active).length;
                  onNotify(`🛡 وضعیت تونل‌های بومی بررسی شد: ${activeCount}/${(res.tunnels || []).length} فعال`);
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setTunnelsBusy(false);
                }
              }}
              class="badge-warning py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <Shield size={12} class={tunnelsBusy ? "animate-pulse" : ""} />
              <span class="truncate">{tunnelsBusy ? "بررسی..." : "وضعیت تونل‌ها"}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.post<{ direct_latency_ms: number }>("/api/admin/proxies/speedtest");
                  onNotify(`⚡ تست سرعت انجام شد (Direct: ${res.direct_latency_ms}ms)`);
                  await onReload();
                } catch (err) {
                  onNotify((err as Error).message, true);
                }
              }}
              class="badge-info py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <Zap size={12} />
              <span class="truncate">تست سرعت</span>
            </button>
          </div>

          {/* Native Sidecars (WARP · Opera Proxy · Psiphon) */}
          <div class="glass-card rounded-3xl p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="text-[11px] font-extrabold">تونل‌های بومی (WARP · Opera · Psiphon)</div>
              <span class="text-[9.5px] text-[var(--text-secondary)]">افزودن یک‌کلیکی به استخر</span>
            </div>
            <div class="grid grid-cols-3 gap-1.5">
              {(
                nativeTunnels.length > 0
                  ? nativeTunnels
                  : [
                      { id: "warp", label: "WARP", configured: false, active: false, url: "", default_url: "socks5://warp:1080" },
                      { id: "opera", label: "Opera", configured: false, active: false, url: "", default_url: "http://opera-proxy:18080" },
                      { id: "psiphon", label: "Psiphon", configured: false, active: false, url: "", default_url: "socks5://psiphon:1080" },
                    ]
              ).map((tun) => {
                const alreadyInPool = proxies.some(
                  (px) => px.url === (tun.url || tun.default_url) || px.url === tun.default_url,
                );
                return (
                  <button
                    key={tun.id}
                    type="button"
                    onClick={async () => {
                      hapticImpact("light");
                      try {
                        await api.post("/api/admin/proxies/quick-add-tunnel", { tunnel_id: tun.id });
                        hapticNotify("success");
                        onNotify(`✅ ${tun.label} به استخر چرخشی اضافه و تست شد.`);
                        await onReload();
                      } catch (err) {
                        onNotify((err as Error).message, true);
                      }
                    }}
                    class={`inset-box p-2 rounded-2xl text-center space-y-1 transition ${
                      tun.active ? "border-[var(--status-success)]" : ""
                    }`}
                  >
                    <div class="text-[10.5px] font-extrabold truncate">{tun.label}</div>
                    <div class="text-[9.5px] font-bold">
                      {tun.active ? (
                        <span class="text-status-success tabular-nums">متصل · {tun.latency_ms}ms</span>
                      ) : alreadyInPool ? (
                        <span class="text-[var(--accent)]">در استخر</span>
                      ) : (
                        <span class="text-[var(--text-secondary)]">+ افزودن</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* WARP & Auto-Rotation Config Card */}
          <div class="glass-card rounded-3xl p-3 space-y-2">
            <IosToggleRow
              title="به‌روزرسانی خودکار پروکسی (هر ۶ ساعت)"
              subtitle={
                warpInfo
                  ? `WARP: ${
                      warpInfo.active
                        ? `متصل (${warpInfo.colo || warpInfo.ip || "Active"})`
                        : warpInfo.configured
                          ? warpInfo.warp || "قطع"
                          : "تنظیم نشده"
                    }`
                  : "بررسی خودکار و جایگزینی پروکسی‌های سالم"
              }
              checked={autoProxyEnabled}
              onToggle={async () => {
                const nextVal = !autoProxyEnabled;
                try {
                  await api.post("/api/admin/proxies/auto-config", { enabled: nextVal });
                  setAutoProxyEnabled(nextVal);
                  onNotify(nextVal ? "✅ دریافت خودکار ۶ ساعته فعال شد" : "⏸ دریافت خودکار متوقف شد");
                } catch (err) {
                  onNotify((err as Error).message, true);
                }
              }}
            />
          </div>

          {/* Latency History Chart Card */}
          {recentLatencySamples.length > 0 && (
            <div class="glass-card rounded-3xl p-3 space-y-2">
              <div class="flex items-center justify-between text-[10.5px]">
                <div class="flex items-center gap-1.5 font-bold">
                  <Activity size={13} class="text-[var(--accent)]" />
                  <span>نمودار پینگ اخیر پروکسی‌ها</span>
                </div>
                <span class="badge-info px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums" dir="ltr">
                  Avg {avgLatencyMs}ms
                </span>
              </div>
              <div class="inset-box p-2.5 flex items-end gap-1 h-14">
                {recentLatencySamples.map((pt, idx) => {
                  const maxMs = Math.max(100, ...recentLatencySamples.map((x) => x.latency_ms || 0));
                  const hPct = Math.max(14, Math.round(((pt.latency_ms || 50) / maxMs) * 100));
                  return (
                    <div
                      key={`${pt.ts}-${idx}`}
                      class={`flex-1 rounded-t-sm transition-all ${pt.healthy ? "bg-status-success" : "bg-status-danger"}`}
                      style={{ height: `${hPct}%` }}
                      title={`${pt.label}: ${pt.latency_ms}ms (${pt.ts})`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Proxy Cards List */}
          {proxies.length === 0 ? (
            <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
              هیچ پروکسی ثبت نشده است. با «پروکسی جدید» یا «دریافت خودکار» شروع کنید.
            </div>
          ) : (
            <div class="space-y-2">
              {proxies.map((px) => (
                <div key={px.id} class="glass-card rounded-3xl p-3 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        class={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          px.healthy ? "bg-status-success" : "bg-status-danger"
                        }`}
                      />
                      <span class="font-bold text-xs truncate">{px.label || "Proxy"}</span>
                      <span class="badge-muted px-2 py-0.5 rounded-md text-[9.5px] font-bold shrink-0">
                        {detectProtocol(px.url)}
                      </span>
                    </div>

                    <div class="flex items-center gap-1 shrink-0 tabular-nums">
                      {px.latency_ms != null ? (
                        <span
                          dir="ltr"
                          class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                            px.healthy ? "badge-success" : "badge-danger"
                          }`}
                        >
                          {px.latency_ms}ms
                        </span>
                      ) : (
                        <span class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${px.healthy ? "badge-success" : "badge-warning"}`}>
                          {px.healthy ? "سالم" : `خطا (${px.failures})`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div dir="ltr" class="inset-box px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] truncate text-left font-mono">
                    {px.url}
                  </div>

                  <div class="grid grid-cols-2 gap-1.5 text-[10.5px] font-bold">
                    <button
                      type="button"
                      onClick={async () => {
                        hapticImpact("light");
                        try {
                          await api.post(`/api/admin/proxies/${px.id}/check`);
                          await onReload();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-status-info"
                    >
                      <Zap size={11} />
                      <span>تست اتصال</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.del(`/api/admin/proxies/${px.id}`);
                          await onReload();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-status-danger"
                    >
                      <Trash2 size={11} />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 2: Instagram Sessions & Telegram MTProto Userbots         */}
      {/* ================================================================ */}
      {subtab === "sessions" && (
        <div class="space-y-2.5">
          {/* Header Row */}
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <IosTile color="pink" icon={Camera} size={14} compact />
              <span class="font-extrabold text-xs">سشن‌ها و یوزربات‌ها</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAddAccountKind(sessionFilter === "tg" ? "tg" : "ig");
                setAddAccountOpen(true);
              }}
              class="btn-primary w-auto px-3.5 py-1.5 rounded-full text-[11px] flex items-center gap-1"
            >
              <Plus size={13} />
              <span>افزودن اکانت</span>
            </button>
          </div>

          {/* Filter Pills */}
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: "all" as const, label: `همه (${data.ig_sessions.length + data.tg_userbots.length})` },
              { id: "ig" as const, label: `اینستاگرام (${data.ig_sessions.length})` },
              { id: "tg" as const, label: `یوزربات تلگرام (${data.tg_userbots.length})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSessionFilter(pill.id)}
                class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${
                  sessionFilter === pill.id ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* IG Sessions Cards */}
          {(sessionFilter === "all" || sessionFilter === "ig") && (
            <div class="space-y-2">
              {data.ig_sessions.length === 0 ? (
                sessionFilter === "ig" && (
                  <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
                    اکانت اینستاگرامی ثبت نشده است.
                  </div>
                )
              ) : (
                data.ig_sessions.map((s) => (
                  <div key={`ig-${s.id}`} class="glass-card rounded-3xl p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <IosTile color="pink" icon={Camera} size={14} />
                        <div class="min-w-0">
                          <div class="font-extrabold text-xs truncate">{s.label}</div>
                          <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate text-start">
                            @{s.username}
                          </div>
                        </div>
                      </div>
                      <span
                        class={`px-2.5 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                          s.status === "healthy" ? "badge-success" : "badge-warning"
                        }`}
                      >
                        {s.status === "healthy" ? "سالم" : s.status}
                      </span>
                    </div>

                    <div class="inset-box p-2 grid grid-cols-2 gap-2 text-center">
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">تعداد درخواست</div>
                        <div class="text-[11px] font-bold tabular-nums">{s.request_count}</div>
                      </div>
                      <div>
                        <div class="text-[9.5px] text-[var(--text-secondary)]">خطاهای ثبت‌شده</div>
                        <div class={`text-[11px] font-bold tabular-nums ${(s.failure_count || 0) > 0 ? "text-status-danger" : ""}`}>
                          {s.failure_count || 0}
                        </div>
                      </div>
                    </div>

                    {s.last_error && (
                      <div class="text-[10px] text-status-warning truncate px-1" dir="ltr">
                        {s.last_error}
                      </div>
                    )}

                    <div class="grid grid-cols-2 gap-1.5 text-[10.5px] font-bold">
                      <button
                        type="button"
                        onClick={() => resetIG(s.id)}
                        class="inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-[var(--accent)]"
                      >
                        <RotateCcw size={11} />
                        <span>ریست سلامت</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteIG(s.id)}
                        class="inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-status-danger"
                      >
                        <Trash2 size={11} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TG Userbot Cards */}
          {(sessionFilter === "all" || sessionFilter === "tg") && (
            <div class="space-y-2">
              {data.tg_userbots.length === 0 ? (
                sessionFilter === "tg" && (
                  <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
                    یوزربات MTProto ثبت نشده است.
                  </div>
                )
              ) : (
                data.tg_userbots.map((b) => (
                  <div key={`tg-${b.id}`} class="glass-card rounded-3xl p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2 min-w-0">
                        <IosTile color="blue" icon={Bot} size={14} />
                        <div class="min-w-0">
                          <div class="font-extrabold text-xs truncate">{b.label}</div>
                          {b.phone_hint && (
                            <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start tabular-nums">
                              {b.phone_hint}
                            </div>
                          )}
                        </div>
                      </div>
                      <span class="badge-success px-2.5 py-0.5 rounded-full text-[9.5px] font-bold">
                        {b.status || "متصل"}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => deleteUserbot(b.id)}
                      class="w-full inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-[10.5px] font-bold text-status-danger"
                    >
                      <Trash2 size={11} />
                      <span>حذف یوزربات</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {sessionFilter === "all" && data.ig_sessions.length === 0 && data.tg_userbots.length === 0 && (
            <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
              هنوز هیچ اکانت یا یوزرباتی در استخر ثبت نشده است.
            </div>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 3: Download Platforms & Canary Health                     */}
      {/* ================================================================ */}
      {subtab === "providers" && (
        <div class="space-y-2.5">
          {/* Header Row + Canary Test Button */}
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <IosTile color="violet" icon={Power} size={14} compact />
              <span class="font-extrabold text-xs">پلتفرم‌های دانلود</span>
            </div>
            <button
              type="button"
              disabled={canaryBusy}
              onClick={async () => {
                setCanaryBusy(true);
                hapticImpact("medium");
                try {
                  const res = await api.post<{ results: Record<string, { ok: boolean }> }>("/api/admin/health/canary");
                  const entries = Object.values(res.results || {});
                  const healthy = entries.filter((x) => x.ok).length;
                  hapticNotify("success");
                  onNotify(`🧪 تست سلامت Canary تکمیل شد: ${healthy}/${entries.length} سالم`);
                  await onReload();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setCanaryBusy(false);
                }
              }}
              class="badge-accent px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1"
            >
              <FlaskConical size={12} class={canaryBusy ? "animate-pulse" : ""} />
              <span>{canaryBusy ? "در حال بررسی..." : "تست سلامت Canary"}</span>
            </button>
          </div>

          <SearchPillInput
            value={providerQuery}
            onInput={setProviderQuery}
            placeholder="جستجوی پلتفرم (YouTube, Instagram, Spotify...)"
            surface="glass"
          />

          {/* Filter Pills */}
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: "all" as const, label: `همه (${data.providers.length})` },
              { id: "active" as const, label: `روشن (${enabledProviders})` },
              {
                id: "issues" as const,
                label: `خاموش / خطادار (${data.providers.filter((p) => !p.is_enabled || (p.health_status && p.health_status !== "healthy")).length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setProviderFilter(pill.id)}
                class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap ${
                  providerFilter === pill.id ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Providers List */}
          {filteredProviders.length === 0 ? (
            <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
              پلتفرمی با این فیلتر یافت نشد.
            </div>
          ) : (
            <div class="space-y-1.5">
              {filteredProviders.map((p) => (
                <div
                  key={p.platform_id}
                  class="glass-card rounded-3xl px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div class="flex items-center gap-2.5 min-w-0">
                    <PlatformBrandTile
                      platform={p.platform_id}
                      accentColor={p.accent_color}
                      sizeClass="w-8 h-8"
                      radiusClass="rounded-xl"
                      iconSize={15}
                    />
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="text-xs font-extrabold truncate">{p.display_name}</span>
                        {p.health_status && p.health_status !== "healthy" && (
                          <span
                            class={`text-[9.5px] px-1.5 py-0.5 rounded-md font-bold ${
                              p.health_status === "down" ? "badge-danger" : "badge-warning"
                            }`}
                          >
                            {p.health_status}
                          </span>
                        )}
                      </div>
                      <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start font-mono">
                        {p.platform_id}
                      </div>
                    </div>
                  </div>

                  <div class="flex items-center gap-1.5 shrink-0">
                    {p.health_status && p.health_status !== "healthy" && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.post(`/api/admin/providers/${p.platform_id}/reset-health`);
                            onNotify("✅ وضعیت سلامت سرویس ریست شد.");
                            await onReload();
                          } catch (err) {
                            onNotify((err as Error).message, true);
                          }
                        }}
                        title="ریست سلامت سرویس"
                        class="w-7 h-7 rounded-full badge-accent flex items-center justify-center"
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleProvider(p.platform_id)}
                      class={`px-3 py-1 rounded-full text-[10.5px] font-bold flex items-center gap-1 ${
                        p.is_enabled ? "badge-success" : "badge-danger"
                      }`}
                    >
                      <Power size={11} />
                      <span>{p.is_enabled ? "فعال" : "غیرفعال"}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <AddProxyModal
        open={addProxyOpen}
        onClose={() => setAddProxyOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />
      <AddPoolAccountModal
        open={addAccountOpen}
        initialKind={addAccountKind}
        onClose={() => setAddAccountOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />
    </div>
  );
}

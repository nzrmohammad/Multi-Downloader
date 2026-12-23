import { useEffect, useMemo, useState } from "preact/hooks";
import {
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
import {
  AddPoolAccountModal,
  AddProxyModal,
  ConfirmDeleteProxyModal,
  PoolActionResultModal,
  type NativeTunnelItem,
  type PoolResultModalState,
} from "../../components/admin/AdminPoolModals";
import { PoolsProvidersSubtab } from "../../components/admin/pools/PoolsProvidersSubtab";
import { PoolsSessionsSubtab } from "../../components/admin/pools/PoolsSessionsSubtab";
import { ConfirmActionModal } from "../../components/ConfirmActionModal";
import { IosTile } from "../../components/IosTile";
import { PlatformBrandTile } from "../../components/PlatformThumb";
import { IosToggleRow, SegmentedBar } from "../../components/settings/SettingControls";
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
  const [optimisticEnabled, setOptimisticEnabled] = useState<Record<string, boolean>>({});
  const [pendingToggleIds, setPendingToggleIds] = useState<Record<string, boolean>>({});

  const [warpInfo, setWarpInfo] = useState<{
    configured: boolean;
    active: boolean;
    ip?: string;
    colo?: string;
    warp?: string;
  } | null>(null);
  const [nativeTunnels, setNativeTunnels] = useState<NativeTunnelItem[]>([]);
  const [tunnelsBusy, setTunnelsBusy] = useState(false);
  const [proxyBusy, setProxyBusy] = useState(false);
  const [speedtestBusy, setSpeedtestBusy] = useState(false);
  const [canaryBusy, setCanaryBusy] = useState(false);
  const [testingProxyId, setTestingProxyId] = useState<string | null>(null);
  const [confirmDeleteProxy, setConfirmDeleteProxy] = useState<ProxyItem | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState<{
    kind: "ig" | "tg";
    id: number;
    label: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [resultModal, setResultModal] = useState<PoolResultModalState | null>(null);

  useEffect(() => {
    api
      .get<{ configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string }>("/api/admin/proxies/warp-status")
      .then((res) => setWarpInfo(res))
      .catch(() => {});
  }, []);

  const [addProxyOpen, setAddProxyOpen] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [addAccountKind, setAddAccountKind] = useState<"ig" | "tg">("ig");

  const healthyProxies = proxies.filter((px) => px.healthy).length;
  const healthyIg = data.ig_sessions.filter((s) => s.status === "healthy").length;
  const totalIgRequests = data.ig_sessions.reduce((acc, s) => acc + (s.request_count || 0), 0);
  const effectiveProviders = useMemo(
    () =>
      data.providers.map((p) =>
        Object.prototype.hasOwnProperty.call(optimisticEnabled, p.platform_id)
          ? { ...p, is_enabled: optimisticEnabled[p.platform_id] }
          : p,
      ),
    [data.providers, optimisticEnabled],
  );

  const healthyProviders = effectiveProviders.filter(
    (p) => p.is_enabled && (!p.health_status || p.health_status === "healthy"),
  ).length;
  const enabledProviders = effectiveProviders.filter((p) => p.is_enabled).length;

  const avgLatencyMs = useMemo(() => {
    const valid = proxyHistory.slice(-16).filter((x) => x.latency_ms > 0);
    if (valid.length === 0) return 0;
    return Math.round(valid.reduce((sum, x) => sum + x.latency_ms, 0) / valid.length);
  }, [proxyHistory]);

  const filteredProviders = useMemo(() => {
    return effectiveProviders.filter((p) => {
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
  }, [effectiveProviders, providerFilter]);

  async function toggleProvider(platformId: string) {
    if (pendingToggleIds[platformId]) return;
    const current = effectiveProviders.find((p) => p.platform_id === platformId);
    if (!current) return;
    const nextEnabled = !current.is_enabled;
    setOptimisticEnabled((prev) => ({ ...prev, [platformId]: nextEnabled }));
    setPendingToggleIds((prev) => ({ ...prev, [platformId]: true }));
    hapticImpact("light");
    try {
      await api.post(`/api/admin/providers/${platformId}/toggle`);
      hapticNotify("success");
      void onReload().finally(() => {
        setOptimisticEnabled((prev) => {
          const copy = { ...prev };
          delete copy[platformId];
          return copy;
        });
      });
    } catch (err) {
      setOptimisticEnabled((prev) => {
        const copy = { ...prev };
        delete copy[platformId];
        return copy;
      });
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setPendingToggleIds((prev) => {
        const copy = { ...prev };
        delete copy[platformId];
        return copy;
      });
    }
  }

  async function resetIG(id: number) {
    if (actionBusyKey) return;
    setActionBusyKey(`reset_ig_${id}`);
    hapticImpact("light");
    try {
      await api.post(`/api/admin/ig-sessions/${id}/reset`);
      hapticNotify("success");
      onNotify("✅ وضعیت سشن اینستاگرام ریست شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setActionBusyKey(null);
    }
  }

  async function deleteIG(id: number) {
    setDeleteBusy(true);
    try {
      await api.del(`/api/admin/ig-sessions/${id}`);
      hapticNotify("success");
      onNotify("🗑 سشن اینستاگرام حذف شد.");
      setConfirmDeleteAccount(null);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function deleteUserbot(id: number) {
    setDeleteBusy(true);
    try {
      await api.del(`/api/admin/tg-userbots/${id}`);
      hapticNotify("success");
      onNotify("🗑 یوزربات MTProto حذف شد.");
      setConfirmDeleteAccount(null);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div class="space-y-3">
      {/* 1. 2x2 Infrastructure Health Bento Grid (Solid Jewel Tiles) */}
      <div class="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("network");
          }}
          class={`glass-card rounded-card p-3.5 space-y-1.5 text-start transition ${
            subtab === "network" ? "ring-1 ring-accent" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="cyan" icon={Globe} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">پروکسی‌های شبکه</span>
          </div>
          <div class="font-black text-lead tabular-nums text-start" dir="ltr">
            {healthyProxies}/{proxies.length}
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            {avgLatencyMs > 0 ? `پینگ: ${avgLatencyMs}ms` : autoProxyEnabled ? "چرخش خودکار" : "چرخش دستی"}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
            setSessionFilter("ig");
          }}
          class={`glass-card rounded-card p-3.5 space-y-1.5 text-start transition ${
            subtab === "sessions" && sessionFilter !== "tg" ? "ring-1 ring-accent" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="pink" icon={Camera} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">سشن اینستاگرام</span>
          </div>
          <div class="font-black text-lead tabular-nums text-start" dir="ltr">
            {healthyIg}/{data.ig_sessions.length}
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            {totalIgRequests} درخواست
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
            setSessionFilter("tg");
          }}
          class={`glass-card rounded-card p-3.5 space-y-1.5 text-start transition ${
            subtab === "sessions" && sessionFilter === "tg" ? "ring-1 ring-accent" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="blue" icon={Bot} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">یوزربات MTProto</span>
          </div>
          <div class="font-black text-lead tabular-nums">{data.tg_userbots.length} سشن</div>
          <div class="text-badge font-semibold text-secondary truncate">لینک‌های خصوصی</div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("providers");
          }}
          class={`glass-card rounded-card p-3.5 space-y-1.5 text-start transition ${
            subtab === "providers" ? "ring-1 ring-accent" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="violet" icon={Power} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">پلتفرم‌های دانلود</span>
          </div>
          <div class="font-black text-lead tabular-nums text-status-success text-start" dir="ltr">
            {healthyProviders}/{data.providers.length}
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            {enabledProviders} سرویس روشن
          </div>
        </button>
      </div>

      {/* 2. Modern 3-Tab Icon Switcher (Matches Admin Overview, Finance & Plans) */}
      <div class="glass-card rounded-card p-1.5 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("network");
          }}
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-meta font-bold min-w-0 ${
            subtab === "network"
              ? "ios-segment-active text-primary"
              : "text-secondary opacity-85 hover:opacity-100"
          }`}
        >
          <IosTile color="cyan" icon={Globe} size={13} compact solid />
          <span class="truncate max-w-full">پروکسی</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("sessions");
          }}
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-meta font-bold min-w-0 ${
            subtab === "sessions"
              ? "ios-segment-active text-primary"
              : "text-secondary opacity-85 hover:opacity-100"
          }`}
        >
          <IosTile color="pink" icon={Camera} size={13} compact solid />
          <span class="truncate max-w-full">سشن‌ها</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("providers");
          }}
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-meta font-bold min-w-0 ${
            subtab === "providers"
              ? "ios-segment-active text-primary"
              : "text-secondary opacity-85 hover:opacity-100"
          }`}
        >
          <IosTile color="violet" icon={Power} size={13} compact solid />
          <span class="truncate max-w-full">پلتفرم‌ها</span>
        </button>
      </div>

      {/* ================================================================ */}
      {/* SUBTAB 1: Proxies, Auto-Fetch & WARP                             */}
      {/* ================================================================ */}
      {subtab === "network" && (
        <div class="space-y-2.5">
          {/* Header Row + Primary CTA */}
          <div class="flex items-center justify-between gap-2 px-0.5">
            <div class="flex items-center gap-2">
              <IosTile color="cyan" icon={Globe} size={13} compact solid />
              <span class="font-extrabold text-body">استخر پروکسی و WARP</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAddProxyOpen(true);
              }}
              class="btn-teal-action px-3.5 py-1.5 btn-pill text-meta inline-flex items-center gap-1"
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
                hapticImpact("light");
                try {
                  const res = await api.post<{
                    fetched_candidates: number;
                    verified_count: number;
                    total_pool: number;
                    sources?: string[];
                    proxies: ProxyItem[];
                    warp?: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string };
                  }>("/api/admin/proxies/auto-fetch");
                  if (res.warp) setWarpInfo(res.warp);
                  hapticNotify("success");
                  setResultModal({
                    kind: "auto_fetch",
                    fetched_candidates: res.fetched_candidates ?? 0,
                    verified_count: res.verified_count ?? 0,
                    total_pool: res.total_pool ?? (res.proxies || []).length,
                    sources: res.sources || [],
                    proxies: res.proxies || [],
                  });
                  await onReload();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  setProxyBusy(false);
                }
              }}
              class="badge-success py-2 px-2 rounded-2xl text-meta font-bold flex items-center justify-center gap-1"
            >
              <RefreshCw size={12} class={proxyBusy ? "animate-spin" : ""} />
              <span class="truncate">{proxyBusy ? "دریافت..." : "دریافت خودکار"}</span>
            </button>
            <button
              type="button"
              disabled={tunnelsBusy}
              onClick={async () => {
                setTunnelsBusy(true);
                hapticImpact("light");
                try {
                  const res = await api.get<{ tunnels: NativeTunnelItem[] }>(
                    "/api/admin/proxies/tunnels-status?probe_defaults=1",
                  );
                  const list = res.tunnels || [];
                  setNativeTunnels(list);
                  hapticNotify("success");
                  setResultModal({ kind: "tunnels", tunnels: list });
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  setTunnelsBusy(false);
                }
              }}
              class="badge-warning py-2 px-2 rounded-2xl text-meta font-bold flex items-center justify-center gap-1"
            >
              <Shield size={12} class={tunnelsBusy ? "animate-pulse" : ""} />
              <span class="truncate">{tunnelsBusy ? "بررسی..." : "وضعیت تونل‌ها"}</span>
            </button>
            <button
              type="button"
              disabled={speedtestBusy}
              onClick={async () => {
                setSpeedtestBusy(true);
                hapticImpact("light");
                try {
                  const res = await api.post<{
                    direct_healthy: boolean;
                    direct_latency_ms: number;
                    proxies: ProxyItem[];
                  }>("/api/admin/proxies/speedtest");
                  hapticNotify("success");
                  setResultModal({
                    kind: "speedtest",
                    direct_healthy: Boolean(res.direct_healthy),
                    direct_latency_ms: res.direct_latency_ms ?? 0,
                    proxies: res.proxies || [],
                  });
                  await onReload();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  setSpeedtestBusy(false);
                }
              }}
              class="badge-info py-2 px-2 rounded-2xl text-meta font-bold flex items-center justify-center gap-1"
            >
              <Zap size={12} class={speedtestBusy ? "animate-pulse" : ""} />
              <span class="truncate">{speedtestBusy ? "تست..." : "تست سرعت"}</span>
            </button>
          </div>

          {/* Native Sidecars — grid for all 11 tunnels */}
          <div class="glass-card rounded-card p-3 space-y-2.5">
            {(() => {
              const items =
                nativeTunnels.length > 0
                  ? nativeTunnels
                  : [
                      { id: "warp", label: "WARP", configured: false, active: false, url: "", default_url: "socks5://warp:1080" },
                      { id: "opera", label: "Opera", configured: false, active: false, url: "", default_url: "http://opera-proxy:18080" },
                      { id: "psiphon", label: "Psiphon", configured: false, active: false, url: "", default_url: "socks5://psiphon:1080" },
                      { id: "windscribe", label: "Windscribe", configured: false, active: false, url: "", default_url: "http://windscribe:8888" },
                      { id: "nordvpn", label: "NordVPN", configured: false, active: false, url: "", default_url: "http://nordvpn:8888" },
                      { id: "hideme", label: "Hide.me 1", configured: false, active: false, url: "", default_url: "socks5://hideme:1080" },
                      { id: "hideme2", label: "Hide.me 2", configured: false, active: false, url: "", default_url: "socks5://hideme-2:1080" },
                      { id: "lantern", label: "Lantern", configured: false, active: false, url: "", default_url: "socks5://lantern:1080" },
                      { id: "geph", label: "Geph5", configured: false, active: false, url: "", default_url: "socks5://geph:9909" },
                      { id: "gluetun", label: "Gluetun 1", configured: false, active: false, url: "", default_url: "http://gluetun:8888" },
                      { id: "gluetun2", label: "Gluetun 2", configured: false, active: false, url: "", default_url: "http://gluetun-2:8888" },
                    ];
              const activeCount = items.filter((t) => t.active).length;
              return (
                <>
                  <div class="flex items-center justify-between gap-2">
                    <div class="text-meta font-extrabold truncate">تونل‌های بومی (Sidecars)</div>
                    <span
                      dir="ltr"
                      class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums shrink-0 ${
                        activeCount > 0 ? "badge-success" : "badge-muted"
                      }`}
                    >
                      {activeCount} / {items.length}
                    </span>
                  </div>
                  <div class="grid grid-cols-3 gap-1.5">
                    {items.map((tun) => {
                      const alreadyInPool = proxies.some(
                        (px) => px.url === (tun.url || tun.default_url) || px.url === tun.default_url,
                      );
                      return (
                        <button
                          key={tun.id}
                          type="button"
                          disabled={actionBusyKey === `tunnel_${tun.id}`}
                          onClick={async () => {
                            if (actionBusyKey) return;
                            setActionBusyKey(`tunnel_${tun.id}`);
                            hapticImpact("light");
                            try {
                              await api.post("/api/admin/proxies/quick-add-tunnel", { tunnel_id: tun.id });
                              hapticNotify("success");
                              onNotify(`✅ ${tun.label} به استخر چرخشی اضافه و تست شد.`);
                              await onReload();
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            } finally {
                              setActionBusyKey(null);
                            }
                          }}
                          class={`inset-box p-2 rounded-2xl text-center space-y-0.5 transition disabled:opacity-60 ${
                            tun.active ? "border-status-success" : ""
                          }`}
                        >
                          <div class="text-meta font-extrabold truncate">{tun.label}</div>
                          <div class="text-badge font-bold">
                            {tun.active ? (
                              <span class="text-status-success tabular-nums" dir="ltr">
                                {tun.latency_ms != null ? `${tun.latency_ms}ms` : "فعال"}
                              </span>
                            ) : alreadyInPool ? (
                              <span class="text-accent">در استخر</span>
                            ) : (
                              <span class="text-secondary">+ افزودن</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              );
            })()}
          </div>

          {/* WARP & Auto-Rotation Config Card (Single Frame, Flat Toggle) */}
          <div class="glass-card rounded-card px-3 py-1">
            <IosToggleRow
              flat
              title="به‌روزرسانی خودکار پروکسی (هر 6 ساعت)"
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
                if (actionBusyKey === "auto_config") return;
                setActionBusyKey("auto_config");
                const nextVal = !autoProxyEnabled;
                try {
                  await api.post("/api/admin/proxies/auto-config", { enabled: nextVal });
                  setAutoProxyEnabled(nextVal);
                  onNotify(nextVal ? "✅ دریافت خودکار 6 ساعته فعال شد" : "⏸ دریافت خودکار متوقف شد");
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setActionBusyKey(null);
                }
              }}
            />
          </div>

          {/* Proxy Cards List */}
          {proxies.length === 0 ? (
            <div class="empty-state-dashed p-6 text-center text-body text-secondary">
              هیچ پروکسی ثبت نشده است. با «پروکسی جدید» یا «دریافت خودکار» شروع کنید.
            </div>
          ) : (
            <div class="space-y-2">
              {proxies.map((px) => {
                const isTesting = testingProxyId === px.id;
                return (
                  <div key={px.id} class="glass-card rounded-card p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      {/* Status / Ping badge on RIGHT side */}
                      <div class="flex items-center gap-1 shrink-0 tabular-nums">
                        {px.latency_ms != null ? (
                          <span
                            dir="ltr"
                            class={`px-2 py-0.5 rounded-full text-badge font-bold ${
                              px.healthy ? "badge-success" : "badge-danger"
                            }`}
                          >
                            {px.latency_ms}ms
                          </span>
                        ) : (
                          <span
                            class={`px-2 py-0.5 rounded-full text-badge font-bold ${
                              px.healthy ? "badge-success" : "badge-danger"
                            }`}
                          >
                            {px.healthy ? "سالم" : `خطا (${px.failures})`}
                          </span>
                        )}
                      </div>

                      {/* Protocol pill + Label + Dot on LEFT side */}
                      <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                        <span class="badge-muted px-2 py-0.5 rounded-md text-badge font-bold shrink-0">
                          {detectProtocol(px.url)}
                        </span>
                        <span class="font-bold text-body truncate">{px.label || "Proxy"}</span>
                        <span
                          class={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            px.healthy ? "bg-status-success" : "bg-status-danger"
                          }`}
                        />
                      </div>
                    </div>

                    <div dir="ltr" class="inset-box px-2.5 py-1.5 text-badge text-secondary truncate text-left font-mono">
                      {px.url}
                    </div>

                    {!px.healthy && px.last_error && (
                      <div dir="ltr" class="text-badge font-mono text-status-danger truncate text-left px-1">
                        {px.last_error}
                      </div>
                    )}

                    <div class="grid grid-cols-2 gap-1.5 text-meta font-bold">
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={async () => {
                          setTestingProxyId(px.id);
                          hapticImpact("light");
                          try {
                            const res = await api.post<{ proxy?: ProxyItem }>(`/api/admin/proxies/${px.id}/check`);
                            const updated = res.proxy;
                            if (updated?.healthy) {
                              hapticNotify("success");
                              onNotify(`✅ ${px.label || "Proxy"} متصل شد (${updated.latency_ms ?? 0}ms)`);
                            } else {
                              hapticNotify("error");
                              onNotify(
                                `❌ اتصال ناموفق: ${updated?.last_error || "عدم پاسخگویی پروکسی"}`,
                                true,
                              );
                            }
                            await onReload();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          } finally {
                            setTestingProxyId(null);
                          }
                        }}
                        class="badge-info py-1.5 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
                      >
                        <Zap size={11} class={isTesting ? "animate-spin" : ""} />
                        <span>{isTesting ? "در حال تست..." : "تست اتصال"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setConfirmDeleteProxy(px);
                        }}
                        class="btn-danger py-1.5 rounded-xl"
                      >
                        <Trash2 size={11} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subtab === "sessions" && (
        <PoolsSessionsSubtab
          data={data}
          sessionFilter={sessionFilter}
          onFilterChange={setSessionFilter}
          actionBusyKey={actionBusyKey}
          deleteBusy={deleteBusy}
          onOpenAdd={(kind) => {
            setAddAccountKind(kind);
            setAddAccountOpen(true);
          }}
          onResetIG={resetIG}
          onConfirmDelete={setConfirmDeleteAccount}
        />
      )}

      {subtab === "providers" && (
        <PoolsProvidersSubtab
          effectiveProviders={effectiveProviders}
          filteredProviders={filteredProviders}
          enabledProviders={enabledProviders}
          providerFilter={providerFilter}
          onFilterChange={setProviderFilter}
          canaryBusy={canaryBusy}
          onCanaryBusyChange={setCanaryBusy}
          pendingToggleIds={pendingToggleIds}
          actionBusyKey={actionBusyKey}
          onActionBusyKeyChange={setActionBusyKey}
          onToggleProvider={toggleProvider}
          onResultModal={setResultModal}
          onReload={onReload}
          onNotify={onNotify}
        />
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
      <ConfirmDeleteProxyModal
        proxy={confirmDeleteProxy}
        busy={deleteBusy}
        onClose={() => {
          if (!deleteBusy) setConfirmDeleteProxy(null);
        }}
        onConfirm={async (px) => {
          setDeleteBusy(true);
          try {
            await api.del(`/api/admin/proxies/${px.id}`);
            hapticNotify("success");
            onNotify(`🗑 پروکسی «${px.label || "Proxy"}» حذف شد.`);
            setConfirmDeleteProxy(null);
            await onReload();
          } catch (err) {
            hapticNotify("error");
            onNotify((err as Error).message, true);
          } finally {
            setDeleteBusy(false);
          }
        }}
      />
      <PoolActionResultModal state={resultModal} onClose={() => setResultModal(null)} />
      <ConfirmActionModal
        open={Boolean(confirmDeleteAccount)}
        title={confirmDeleteAccount?.kind === "ig" ? "حذف سشن اینستاگرام" : "حذف یوزربات MTProto"}
        message={`آیا از حذف «${confirmDeleteAccount?.label || ""}» مطمئن هستید؟`}
        confirmLabel="بله، حذف شود"
        busy={deleteBusy}
        onCancel={() => {
          if (!deleteBusy) setConfirmDeleteAccount(null);
        }}
        onConfirm={() => {
          if (!confirmDeleteAccount) return;
          if (confirmDeleteAccount.kind === "ig") {
            return deleteIG(confirmDeleteAccount.id);
          }
          return deleteUserbot(confirmDeleteAccount.id);
        }}
      />
    </div>
  );
}

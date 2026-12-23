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
  type CanaryResultEntry,
  type NativeTunnelItem,
  type PoolResultModalState,
} from "../../components/admin/AdminPoolModals";
import { ConfirmActionModal } from "../../components/ConfirmActionModal";
import { IosTile } from "../../components/IosTile";
import { PlatformBrandTile } from "../../components/PlatformThumb";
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
          class={`glass-card rounded-3xl p-3.5 space-y-1.5 text-start transition ${
            subtab === "network" ? "ring-1 ring-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="cyan" icon={Globe} size={13} compact solid />
            <span class="text-[11px] font-bold text-[var(--text-secondary)] truncate">پروکسی‌های شبکه</span>
          </div>
          <div class="font-black text-lg tabular-nums text-start" dir="ltr">
            {healthyProxies}/{proxies.length}
          </div>
          <div class="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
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
          class={`glass-card rounded-3xl p-3.5 space-y-1.5 text-start transition ${
            subtab === "sessions" && sessionFilter !== "tg" ? "ring-1 ring-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="pink" icon={Camera} size={13} compact solid />
            <span class="text-[11px] font-bold text-[var(--text-secondary)] truncate">سشن اینستاگرام</span>
          </div>
          <div class="font-black text-lg tabular-nums text-start" dir="ltr">
            {healthyIg}/{data.ig_sessions.length}
          </div>
          <div class="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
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
          class={`glass-card rounded-3xl p-3.5 space-y-1.5 text-start transition ${
            subtab === "sessions" && sessionFilter === "tg" ? "ring-1 ring-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="blue" icon={Bot} size={13} compact solid />
            <span class="text-[11px] font-bold text-[var(--text-secondary)] truncate">یوزربات MTProto</span>
          </div>
          <div class="font-black text-lg tabular-nums">{data.tg_userbots.length} سشن</div>
          <div class="text-[10px] font-semibold text-[var(--text-secondary)] truncate">لینک‌های خصوصی</div>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("providers");
          }}
          class={`glass-card rounded-3xl p-3.5 space-y-1.5 text-start transition ${
            subtab === "providers" ? "ring-1 ring-[var(--accent)]" : ""
          }`}
        >
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="violet" icon={Power} size={13} compact solid />
            <span class="text-[11px] font-bold text-[var(--text-secondary)] truncate">پلتفرم‌های دانلود</span>
          </div>
          <div class="font-black text-lg tabular-nums text-status-success text-start" dir="ltr">
            {healthyProviders}/{data.providers.length}
          </div>
          <div class="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
            {enabledProviders} سرویس روشن
          </div>
        </button>
      </div>

      {/* 2. Modern 3-Tab Icon Switcher (Matches Admin Overview, Finance & Plans) */}
      <div class="glass-card rounded-3xl p-1.5 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSubtab("network");
          }}
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
            subtab === "network"
              ? "ios-segment-active text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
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
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
            subtab === "sessions"
              ? "ios-segment-active text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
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
          class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
            subtab === "providers"
              ? "ios-segment-active text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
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
              <span class="font-extrabold text-xs">استخر پروکسی و WARP</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAddProxyOpen(true);
              }}
              class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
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
              class="badge-warning py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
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
              class="badge-info py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <Zap size={12} class={speedtestBusy ? "animate-pulse" : ""} />
              <span class="truncate">{speedtestBusy ? "تست..." : "تست سرعت"}</span>
            </button>
          </div>

          {/* Native Sidecars — grid for all 11 tunnels */}
          <div class="glass-card rounded-3xl p-3 space-y-2.5">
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
                    <div class="text-[11px] font-extrabold truncate">تونل‌های بومی (Sidecars)</div>
                    <span
                      dir="ltr"
                      class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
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
                            tun.active ? "border-[var(--status-success)]" : ""
                          }`}
                        >
                          <div class="text-[10.5px] font-extrabold truncate">{tun.label}</div>
                          <div class="text-[9.5px] font-bold">
                            {tun.active ? (
                              <span class="text-status-success tabular-nums" dir="ltr">
                                {tun.latency_ms != null ? `${tun.latency_ms}ms` : "فعال"}
                              </span>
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
                </>
              );
            })()}
          </div>

          {/* WARP & Auto-Rotation Config Card (Single Frame, Flat Toggle) */}
          <div class="glass-card rounded-3xl px-3 py-1">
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
            <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
              هیچ پروکسی ثبت نشده است. با «پروکسی جدید» یا «دریافت خودکار» شروع کنید.
            </div>
          ) : (
            <div class="space-y-2">
              {proxies.map((px) => {
                const isTesting = testingProxyId === px.id;
                return (
                  <div key={px.id} class="glass-card rounded-3xl p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      {/* Status / Ping badge on RIGHT side */}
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
                          <span
                            class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                              px.healthy ? "badge-success" : "badge-danger"
                            }`}
                          >
                            {px.healthy ? "سالم" : `خطا (${px.failures})`}
                          </span>
                        )}
                      </div>

                      {/* Protocol pill + Label + Dot on LEFT side */}
                      <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                        <span class="badge-muted px-2 py-0.5 rounded-md text-[9.5px] font-bold shrink-0">
                          {detectProtocol(px.url)}
                        </span>
                        <span class="font-bold text-xs truncate">{px.label || "Proxy"}</span>
                        <span
                          class={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            px.healthy ? "bg-status-success" : "bg-status-danger"
                          }`}
                        />
                      </div>
                    </div>

                    <div dir="ltr" class="inset-box px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] truncate text-left font-mono">
                      {px.url}
                    </div>

                    {!px.healthy && px.last_error && (
                      <div dir="ltr" class="text-[9.5px] font-mono text-status-danger truncate text-left px-1">
                        {px.last_error}
                      </div>
                    )}

                    <div class="grid grid-cols-2 gap-1.5 text-[10.5px] font-bold">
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
                        class="badge-danger py-1.5 rounded-xl flex items-center justify-center gap-1 transition active:scale-95"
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

      {/* ================================================================ */}
      {/* SUBTAB 2: Instagram Sessions & Telegram MTProto Userbots         */}
      {/* ================================================================ */}
      {subtab === "sessions" && (
        <div class="space-y-2.5">
          {/* Header Row */}
          <div class="flex items-center justify-between gap-2 px-0.5">
            <div class="flex items-center gap-2">
              <IosTile color="pink" icon={Camera} size={13} compact solid />
              <span class="font-extrabold text-xs">سشن‌ها و یوزربات‌ها</span>
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAddAccountKind(sessionFilter === "tg" ? "tg" : "ig");
                setAddAccountOpen(true);
              }}
              class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Plus size={13} />
              <span>افزودن اکانت</span>
            </button>
          </div>

          {/* Filter Segmented Control */}
          <div class="ios-segment-track p-0.5 grid grid-cols-3 gap-0.5">
            {[
              { id: "all" as const, label: `همه (${data.ig_sessions.length + data.tg_userbots.length})` },
              { id: "ig" as const, label: `اینستا (${data.ig_sessions.length})` },
              { id: "tg" as const, label: `تلگرام (${data.tg_userbots.length})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSessionFilter(pill.id)}
                class={`py-1.5 px-1 rounded-full text-[10px] font-bold truncate transition ${
                  sessionFilter === pill.id
                    ? "ios-segment-active text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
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
                          <div class="flex items-center gap-1.5 min-w-0">
                            <span class="font-extrabold text-xs truncate">{s.label}</span>
                            <span dir="ltr" class="badge-accent px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold shrink-0">
                              {s.platform || "instagram"}
                            </span>
                          </div>
                          <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate text-start tabular-nums">
                            @{s.username} · {s.used_today ?? 0}/{s.max_daily_requests ?? 25} امروز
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
                        disabled={actionBusyKey === `reset_ig_${s.id}`}
                        onClick={() => resetIG(s.id)}
                        class="inset-box py-1.5 rounded-xl flex items-center justify-center gap-1 text-[var(--accent)]"
                      >
                        <RotateCcw size={11} />
                        <span>ریست سلامت</span>
                      </button>
                      <button
                        type="button"
                        disabled={deleteBusy}
                        onClick={() => setConfirmDeleteAccount({ kind: "ig", id: s.id, label: s.label || s.username })}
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
                      disabled={deleteBusy}
                      onClick={() => setConfirmDeleteAccount({ kind: "tg", id: b.id, label: b.label })}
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
          <div class="flex items-center justify-between gap-2 px-0.5">
            <div class="flex items-center gap-2">
              <IosTile color="violet" icon={Power} size={13} compact solid />
              <span class="font-extrabold text-xs">پلتفرم‌های دانلود</span>
            </div>
            <button
              type="button"
              disabled={canaryBusy}
              onClick={async () => {
                setCanaryBusy(true);
                hapticImpact("medium");
                try {
                  const res = await api.post<{ results: Record<string, CanaryResultEntry> }>(
                    "/api/admin/health/canary",
                  );
                  hapticNotify("success");
                  setResultModal({ kind: "canary", results: res.results || {} });
                  await onReload();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  setCanaryBusy(false);
                }
              }}
              class="badge-accent px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1"
            >
              <FlaskConical size={12} class={canaryBusy ? "animate-pulse" : ""} />
              <span>{canaryBusy ? "در حال بررسی..." : "تست سرویس‌ها"}</span>
            </button>
          </div>

          {/* Filter Segmented Control */}
          <div class="ios-segment-track p-0.5 grid grid-cols-3 gap-0.5">
            {[
              { id: "all" as const, label: `همه (${effectiveProviders.length})` },
              { id: "active" as const, label: `روشن (${enabledProviders})` },
              {
                id: "issues" as const,
                label: `خطا/خاموش (${effectiveProviders.filter((p) => !p.is_enabled || (p.health_status && p.health_status !== "healthy")).length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setProviderFilter(pill.id)}
                class={`py-1.5 px-1 rounded-full text-[10px] font-bold truncate transition ${
                  providerFilter === pill.id
                    ? "ios-segment-active text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Providers List (2-Column Grid) */}
          {filteredProviders.length === 0 ? (
            <div class="empty-state-dashed p-6 text-center text-xs text-[var(--text-secondary)]">
              پلتفرمی با این فیلتر یافت نشد.
            </div>
          ) : (
            <div dir="ltr" class="grid grid-cols-2 gap-2">
              {filteredProviders.map((p) => (
                <div
                  key={p.platform_id}
                  dir="rtl"
                  class="glass-card rounded-2xl p-2.5 flex flex-col justify-center gap-1.5"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(pendingToggleIds[p.platform_id])}
                        onClick={() => toggleProvider(p.platform_id)}
                        title={p.is_enabled ? "فعال (کلیک برای غیرفعال کردن)" : "غیرفعال (کلیک برای فعال کردن)"}
                        aria-label={p.is_enabled ? `${p.display_name}: فعال` : `${p.display_name}: غیرفعال`}
                        class={`w-7 h-7 rounded-full flex items-center justify-center transition active:scale-90 ${
                          p.is_enabled ? "badge-success" : "badge-danger"
                        }`}
                      >
                        <Power size={13} />
                      </button>
                      {p.health_status && p.health_status !== "healthy" && (
                        <button
                          type="button"
                          disabled={actionBusyKey === `reset_prov_${p.platform_id}`}
                          onClick={async () => {
                            if (actionBusyKey) return;
                            setActionBusyKey(`reset_prov_${p.platform_id}`);
                            try {
                              await api.post(`/api/admin/providers/${p.platform_id}/reset-health`);
                              onNotify("✅ وضعیت سلامت سرویس ریست شد.");
                              await onReload();
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            } finally {
                              setActionBusyKey(null);
                            }
                          }}
                          title="ریست سلامت سرویس"
                          class="w-6 h-6 rounded-full badge-accent flex items-center justify-center"
                        >
                          <RotateCcw size={11} />
                        </button>
                      )}
                    </div>

                    <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                      <span class="text-[11px] font-extrabold leading-tight break-words text-end min-w-0">
                        <bdi dir="ltr">{p.display_name}</bdi>
                      </span>
                      <PlatformBrandTile
                        platform={p.platform_id}
                        accentColor={p.accent_color}
                        sizeClass="w-7 h-7"
                        radiusClass="rounded-xl"
                        iconSize={14}
                      />
                    </div>
                  </div>

                  {p.health_status && p.health_status !== "healthy" && (
                    <div class="flex justify-end">
                      <span
                        class={`text-[9px] px-1.5 py-0.5 rounded-md font-bold ${
                          p.health_status === "down" ? "badge-danger" : "badge-warning"
                        }`}
                      >
                        {p.health_status === "down" ? "قطع" : "ناپایدار"}
                      </span>
                    </div>
                  )}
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

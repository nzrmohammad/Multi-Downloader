import { useEffect, useState } from "preact/hooks";
import { Activity, AlertTriangle, Check, CheckCircle2, Gauge, RefreshCw, ShieldCheck, Wifi } from "lucide-preact";
import { PlatformBrandTile } from "./PlatformThumb";
import { SheetModal } from "./SheetModal";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { ProviderItem } from "../types";

type HealthFilter = "all" | "ok" | "issues";

interface Props {
  open: boolean;
  providers: ProviderItem[];
  lang: Lang;
  onClose: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ProviderHealthModal({ open, providers, lang, onClose, onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([]);
  const [probing, setProbing] = useState(false);
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());

  async function runLatencyCheck() {
    setProbing(true);
    const res = await api.measureLatency();
    const val = res.ok ? res.ms : -1;
    setLatencyMs(val);
    setLatencyHistory((prev) => [...prev.slice(-3), val]);
    setProbing(false);
  }

  useEffect(() => {
    if (open) {
      runLatencyCheck();
    }
  }, [open]);

  async function reportOutage(platformId: string) {
    setReportingId(platformId);
    hapticImpact("medium");
    try {
      await api.post(`/api/user/providers/${platformId}/report-outage`, { note: "Reported via Mini App status" });
      hapticNotify("success");
      setReportedIds((prev) => new Set(prev).add(platformId));
      onNotify(t("report_outage_sent"));
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setReportingId(null);
    }
  }

  const healthyCount = providers.filter((p) => p.is_enabled && (p.health_status || "healthy") === "healthy").length;
  const visibleProviders = providers
    .filter((p) => {
      const isOk = p.is_enabled && (p.health_status || "healthy") === "healthy";
      if (filter === "ok") return isOk;
      if (filter === "issues") return !isOk;
      return true;
    })
    .sort((a, b) => {
      const aOk = a.is_enabled && (a.health_status || "healthy") === "healthy" ? 1 : 0;
      const bOk = b.is_enabled && (b.health_status || "healthy") === "healthy" ? 1 : 0;
      return aOk - bOk;
    });

  const pingTier =
    latencyMs === null
      ? { badge: "badge-muted", label: "..." }
      : latencyMs < 0
        ? { badge: "badge-danger", label: "Offline" }
        : latencyMs < 280
          ? { badge: "badge-success", label: `${latencyMs}ms · ${t("latency_good")}` }
          : latencyMs < 700
            ? { badge: "badge-warning", label: `${latencyMs}ms · ${t("latency_fair")}` }
            : { badge: "badge-danger", label: `${latencyMs}ms · ${t("latency_poor")}` };

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("provider_status_title")}
      subtitle={t("provider_status_sub")}
      icon={Activity}
      iconColor="cyan"
      maxWidthClass="max-w-[400px]"
    >
      {/* Live API Latency + Last 4 Samples Sparkline */}
      <div class="inset-box p-3 rounded-2xl space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-7 h-7 rounded-2xl ios-tile-blue flex items-center justify-center shrink-0">
              <Gauge size={14} />
            </span>
            <div class="min-w-0">
              <div class="font-bold flex items-center gap-1.5 tabular-nums">
                <span>{t("latency_label")}</span>
                <span class="text-[10px] text-[var(--text-secondary)]">
                  ({healthyCount}/{providers.length})
                </span>
              </div>
              <div class="text-[10px] text-[var(--text-secondary)] flex items-center gap-1 mt-0.5">
                <ShieldCheck size={12} class="text-status-success shrink-0" />
                <span>{t("provider_health_proxy_sub")}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span dir="auto" class={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${pingTier.badge}`}>
              {probing ? t("latency_checking") : pingTier.label}
            </span>
            <button
              type="button"
              disabled={probing}
              onClick={() => {
                hapticImpact("light");
                runLatencyCheck();
              }}
              title={t("latency_check_btn")}
              class="w-7 h-7 rounded-full badge-info flex items-center justify-center"
            >
              <Wifi size={12} />
            </button>
          </div>
        </div>

        {latencyHistory.length > 1 && (
          <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)] text-[10px] text-[var(--text-secondary)]">
            <span>{t("provider_recent_pings")}</span>
            <div dir="ltr" class="flex items-center gap-1">
              {latencyHistory.map((sample, idx) => (
                <span
                  key={`${sample}-${idx}`}
                  class={`px-1.5 py-0.5 rounded-full font-mono text-[9.5px] tabular-nums ${
                    sample < 0 ? "badge-danger" : sample < 280 ? "badge-success" : sample < 700 ? "badge-warning" : "badge-danger"
                  }`}
                >
                  {sample < 0 ? "ERR" : `${sample}ms`}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Health Status Quick Filter */}
      <SegmentedBar<HealthFilter>
        compact
        value={filter}
        onChange={setFilter}
        options={[
          { id: "all", label: t("health_filter_all") },
          { id: "ok", label: t("health_filter_ok") },
          { id: "issues", label: t("health_filter_issues") },
        ]}
      />

      <div class="space-y-2 max-h-[54vh] min-h-[16rem] overflow-y-auto no-scrollbar">
        {visibleProviders.map((p) => {
          const st = p.health_status || "healthy";
          const isOk = st === "healthy" && p.is_enabled;
          const badgeClass = isOk ? "badge-success" : st === "degraded" ? "badge-warning" : "badge-danger";
          const statusLabel =
            !p.is_enabled
              ? lang === "en"
                ? "Disabled"
                : "غیرفعال"
              : isOk
                ? lang === "en"
                  ? "Healthy"
                  : "سالم"
                : st === "degraded"
                  ? lang === "en"
                    ? "Degraded"
                    : "کند"
                  : lang === "en"
                    ? "Down"
                    : "مختل";

          return (
            <div key={p.platform_id} dir="ltr" class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <PlatformBrandTile
                  platform={p.platform_id}
                  accentColor={p.accent_color || "var(--accent)"}
                  sizeClass="w-7 h-7"
                  radiusClass="rounded-xl"
                  iconSize={15}
                />
                <span class="font-bold truncate">{p.display_name}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${badgeClass}`}>
                  {isOk ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  <span>{statusLabel}</span>
                </span>
                <button
                  type="button"
                  disabled={reportingId === p.platform_id || reportedIds.has(p.platform_id)}
                  onClick={() => reportOutage(p.platform_id)}
                  class={`px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                    reportedIds.has(p.platform_id) ? "badge-success" : "badge-muted"
                  }`}
                >
                  {reportedIds.has(p.platform_id) && <Check size={10} />}
                  <span>{t("report_outage_btn")}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          runLatencyCheck();
          onRefresh();
          onNotify(lang === "fa" ? "وضعیت سرویس‌ها بروزرسانی شد." : "Provider status refreshed.");
        }}
        class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5"
      >
        <RefreshCw size={13} />
        <span>{t("provider_refresh_btn")}</span>
      </button>
    </SheetModal>
  );
}


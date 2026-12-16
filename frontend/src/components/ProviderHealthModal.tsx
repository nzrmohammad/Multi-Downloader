import { useEffect, useState } from "preact/hooks";
import { Activity, AlertTriangle, CheckCircle2, Gauge, RefreshCw, ShieldCheck, Wifi } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { ProviderItem } from "../types";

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
  const [probing, setProbing] = useState(false);

  async function runLatencyCheck() {
    setProbing(true);
    const res = await api.measureLatency();
    setLatencyMs(res.ok ? res.ms : -1);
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
      onNotify(t("report_outage_sent"));
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setReportingId(null);
    }
  }

  const healthyCount = providers.filter((p) => p.is_enabled && (p.health_status || "healthy") === "healthy").length;
  const pingTier =
    latencyMs === null
      ? { badge: "badge-muted", label: "..." }
      : latencyMs < 0
        ? { badge: "badge-danger", label: "Offline" }
        : latencyMs < 280
          ? { badge: "badge-success", label: `${latencyMs} ms · ${t("latency_good")}` }
          : latencyMs < 700
            ? { badge: "badge-warning", label: `${latencyMs} ms · ${t("latency_fair")}` }
            : { badge: "badge-danger", label: `${latencyMs} ms · ${t("latency_poor")}` };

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
      {/* Live API Latency & Engine Diagnostic Bar */}
      <div class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-7 h-7 rounded-xl ios-tile-blue flex items-center justify-center shrink-0">
            <Gauge size={14} />
          </span>
          <div class="min-w-0">
            <div class="font-bold flex items-center gap-1.5">
              <span>{t("latency_label")}</span>
              <span class="text-[10px] text-[var(--text-secondary)]">
                ({healthyCount}/{providers.length})
              </span>
            </div>
            <div class="text-[10px] text-[var(--text-secondary)] flex items-center gap-1">
              <ShieldCheck size={10} class="text-status-success" />
              <span>Cloud Proxy &amp; Auto-Fallback</span>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span dir="ltr" class={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${pingTier.badge}`}>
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
            class="p-1.5 rounded-full badge-info"
          >
            <Wifi size={12} />
          </button>
        </div>
      </div>

      <div class="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
        {providers.map((p) => {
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
            <div key={p.platform_id} class="inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.accent_color || "var(--accent)" }} />
                <span class="font-bold truncate">{p.display_name}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${badgeClass}`}>
                  {isOk ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  <span>{statusLabel}</span>
                </span>
                <button
                  type="button"
                  disabled={reportingId === p.platform_id}
                  onClick={() => reportOutage(p.platform_id)}
                  class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold"
                >
                  {t("report_outage_btn")}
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

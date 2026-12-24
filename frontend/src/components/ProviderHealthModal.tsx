import { useEffect, useState } from "preact/hooks";
import { Activity, AlertTriangle, Bell, Check, CheckCircle2, RefreshCw } from "lucide-preact";
import { PlatformBrandTile } from "./PlatformThumb";
import { SheetModal } from "./SheetModal";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { cleanProviderName } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getPlatformMeta, type PlatformCategory } from "../lib/platforms";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { ProviderItem } from "../types";

type HealthCategoryFilter = "all" | PlatformCategory;

interface Props {
  open: boolean;
  providers: ProviderItem[];
  initialRecoveryAlerts?: string[];
  lang: Lang;
  onClose: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ProviderHealthModal({
  open,
  providers,
  initialRecoveryAlerts = [],
  lang,
  onClose,
  onRefresh,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [confirmProvider, setConfirmProvider] = useState<ProviderItem | null>(null);
  const [reportNote, setReportNote] = useState("");
  const [filter, setFilter] = useState<HealthCategoryFilter>("all");
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());
  const [recoveryAlerts, setRecoveryAlerts] = useState<Set<string>>(() => new Set(initialRecoveryAlerts));
  const [lastRefreshed, setLastRefreshed] = useState<Date>(() => new Date());

  useEffect(() => {
    setRecoveryAlerts(new Set(initialRecoveryAlerts));
  }, [initialRecoveryAlerts.join(",")]);

  async function toggleRecoveryAlert(platformId: string) {
    try {
      const res = await api.post<{ ok: boolean; subscribed: boolean }>(
        `/api/user/providers/${platformId}/watch-recovery`,
      );
      setRecoveryAlerts((prev) => {
        const next = new Set(prev);
        if (res.subscribed) next.add(platformId);
        else next.delete(platformId);
        return next;
      });
      hapticNotify("success");
      onNotify(
        res.subscribed
          ? lang === "en"
            ? "You'll be notified when this service recovers."
            : "هنگام بازیابی این سرویس اطلاع داده می‌شود."
          : lang === "en"
            ? "Recovery alert removed."
            : "اعلان بازیابی لغو شد.",
      );
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function reportOutage(platformId: string, customNote?: string) {
    setReportingId(platformId);
    hapticImpact("medium");
    try {
      await api.post(`/api/user/providers/${platformId}/report-outage`, {
        note: customNote?.trim() || "Reported via Mini App status",
      });
      hapticNotify("success");
      setReportedIds((prev) => new Set(prev).add(platformId));
      setConfirmProvider(null);
      setReportNote("");
      onNotify(t("report_outage_sent"));
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setReportingId(null);
    }
  }

  const categoryMeta = (platformId: string): PlatformCategory =>
    getPlatformMeta(platformId)?.category || "special";

  const categories: { id: HealthCategoryFilter; label: string }[] = [
    { id: "all", label: lang === "en" ? "All" : "همه" },
    { id: "social", label: lang === "en" ? "Social" : "اجتماعی" },
    { id: "basic", label: lang === "en" ? "Video & Core" : "ویدیو و پایه" },
    { id: "audio", label: lang === "en" ? "Audio" : "موسیقی" },
    { id: "special", label: lang === "en" ? "Tools & Open" : "ابزار و تخصصی" },
  ];

  const healthyCount = providers.filter((p) => p.is_enabled && (p.health_status || "healthy") === "healthy").length;
  const visibleProviders = providers
    .filter((p) => (filter === "all" ? true : categoryMeta(p.platform_id) === filter))
    .sort((a, b) => {
      const aOk = a.is_enabled && (a.health_status || "healthy") === "healthy" ? 1 : 0;
      const bOk = b.is_enabled && (b.health_status || "healthy") === "healthy" ? 1 : 0;
      return aOk - bOk;
    });

  return (
    <>
    <SheetModal
      open={open}
      onClose={() => {
        if (!confirmProvider) onClose();
      }}
      title={t("provider_status_title")}
      subtitle={`${t("provider_status_sub")} · (${healthyCount}/${providers.length}) · ${lastRefreshed.toLocaleTimeString(lang === "en" ? "en-US" : "fa-IR", { hour: "2-digit", minute: "2-digit" })}`}
      icon={Activity}
      iconColor="cyan"
      size="md"
      footer={
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onRefresh();
            setLastRefreshed(new Date());
            onNotify(lang === "fa" ? "وضعیت سرویس‌ها بروزرسانی شد." : "Provider status refreshed.");
          }}
          class="btn-teal-action btn-md w-full btn-pill"
        >
          <RefreshCw size={13} />
          <span>{t("provider_refresh_btn")}</span>
        </button>
      }
    >
      {/* Service-Type Category Filter */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {categories.map((cat) => {
          const active = filter === cat.id;
          const cnt =
            cat.id === "all"
              ? providers.length
              : providers.filter((p) => categoryMeta(p.platform_id) === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setFilter(cat.id);
              }}
              class={`px-3 py-1.5 rounded-full text-badge font-bold shrink-0 inline-flex items-center gap-1 transition active:scale-95 ${
                active ? "bg-accent-solid text-on-accent shadow-sm" : "inset-box text-secondary"
              }`}
            >
              <span>{cat.label}</span>
              <span dir="ltr" class="opacity-80 tabular-nums">({cnt})</span>
            </button>
          );
        })}
      </div>

      <div class="space-y-2 pb-1">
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
            <div key={p.platform_id} dir="ltr" class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-body">
              <div class="flex items-center gap-2.5 min-w-0">
                <PlatformBrandTile
                  platform={p.platform_id}
                  accentColor={p.accent_color || "var(--accent)"}
                  sizeClass="w-7 h-7"
                  radiusClass="rounded-xl"
                  iconSize={15}
                />
                <span dir="ltr" class="font-bold truncate">{cleanProviderName(p.display_name)}</span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                {!isOk && (
                  <button
                    type="button"
                    onClick={() => toggleRecoveryAlert(p.platform_id)}
                    title={lang === "en" ? "Notify when back online" : "اطلاع هنگام بازیابی"}
                    class={`btn-icon-sm shrink-0 ${recoveryAlerts.has(p.platform_id) ? "badge-accent" : "badge-muted"}`}
                  >
                    <Bell size={12} />
                  </button>
                )}
                <span
                  title={statusLabel}
                  aria-label={statusLabel}
                  class={`btn-icon-sm  shrink-0 ${badgeClass}`}
                >
                  {isOk ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                </span>
                <button
                  type="button"
                  disabled={reportingId === p.platform_id || reportedIds.has(p.platform_id)}
                  onClick={() => {
                    hapticImpact("light");
                    setReportNote("");
                    setConfirmProvider(p);
                  }}
                  class={`px-2.5 py-0.5 rounded-full text-badge font-bold inline-flex items-center gap-1 transition active:scale-95 ${
                    reportedIds.has(p.platform_id) ? "badge-success" : "badge-muted"
                  }`}
                >
                  {reportedIds.has(p.platform_id) && <Check size={10} />}
                  <span>{reportedIds.has(p.platform_id) ? t("report_sent_short") : t("report_short_btn")}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </SheetModal>

      {/* Outage Report Confirmation Modal */}
      <SheetModal
        open={open && Boolean(confirmProvider)}
        onClose={() => {
          if (!reportingId) {
            setConfirmProvider(null);
            setReportNote("");
          }
        }}
        title={t("report_confirm_title")}
        subtitle={cleanProviderName(confirmProvider?.display_name)}
        icon={AlertTriangle}
        iconColor="amber"
        busy={Boolean(reportingId)}
        size="sm"
      >
        {confirmProvider && (
          <div class="space-y-3">
            <div dir="ltr" class="inset-box p-3 flex items-center gap-2.5">
              <PlatformBrandTile
                platform={confirmProvider.platform_id}
                accentColor={confirmProvider.accent_color || "var(--accent)"}
                sizeClass="w-8 h-8"
                radiusClass="rounded-xl"
                iconSize={16}
              />
              <span dir="ltr" class="font-bold text-subhead">{cleanProviderName(confirmProvider.display_name)}</span>
            </div>

            <p class="text-body text-secondary leading-relaxed">
              {t("report_confirm_desc", { name: cleanProviderName(confirmProvider.display_name) })}
            </p>

            <input
              type="text"
              value={reportNote}
              onInput={(e) => setReportNote((e.target as HTMLInputElement).value)}
              placeholder={t("report_confirm_note_ph")}
              class="input-base text-body"
            />

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(reportingId)}
                onClick={() => {
                  setConfirmProvider(null);
                  setReportNote("");
                }}
                class="btn-secondary btn-pill"
              >
                {t("invoice_cancel")}
              </button>
              <button
                type="button"
                disabled={Boolean(reportingId)}
                onClick={() => reportOutage(confirmProvider.platform_id, reportNote)}
                class="btn-teal-action btn-md btn-pill"
              >
                <AlertTriangle size={13} />
                <span>{t("report_confirm_send")}</span>
              </button>
            </div>
          </div>
        )}
      </SheetModal>
    </>
  );
}


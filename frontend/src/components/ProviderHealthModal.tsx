import { useEffect, useState } from "preact/hooks";
import { Activity, AlertTriangle, Check, CheckCircle2, Gauge, KeyRound, Lock, RefreshCw, ShieldAlert, Wifi } from "lucide-preact";
import { PlatformBrandTile } from "./PlatformThumb";
import { SheetModal } from "./SheetModal";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { MePayload, ProviderItem } from "../types";

type HealthFilter = "all" | "ok" | "issues";
type ModalTab = "status" | "access";

interface Props {
  open: boolean;
  providers: ProviderItem[];
  me?: MePayload | null;
  lang: Lang;
  onClose: () => void;
  onRefresh: () => void;
  onOpenShop?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ProviderHealthModal({ open, providers, me = null, lang, onClose, onRefresh, onOpenShop, onNotify }: Props) {
  const t = createT(lang);
  const [modalTab, setModalTab] = useState<ModalTab>("status");
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [confirmProvider, setConfirmProvider] = useState<ProviderItem | null>(null);
  const [reportNote, setReportNote] = useState("");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([]);
  const [probing, setProbing] = useState(false);
  const [filter, setFilter] = useState<HealthFilter>("all");
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());

  const [igCookie, setIgCookie] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [savingAuth, setSavingAuth] = useState(false);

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

  async function saveIgCookie() {
    if (!igCookie.trim()) return;
    setSavingAuth(true);
    hapticImpact("medium");
    try {
      await api.post("/api/user/ig-cookie", { cookies: igCookie.trim() });
      setIgCookie("");
      hapticNotify("success");
      onNotify(t("ig_cookie_ok"));
      onRefresh();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSavingAuth(false);
    }
  }

  async function verifyAge() {
    if (!birthDate.trim()) return;
    setSavingAuth(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/verify-age", { birth_date: birthDate.trim() });
      setBirthDate("");
      hapticNotify("success");
      onNotify(`✅ ${res.message}`);
      onRefresh();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSavingAuth(false);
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
    <>
    <SheetModal
      open={open}
      onClose={() => {
        if (!confirmProvider) onClose();
      }}
      title={t("provider_status_title")}
      subtitle={t("provider_status_sub")}
      icon={Activity}
      iconColor="cyan"
      maxWidthClass="max-w-[400px]"
    >
      <SegmentedBar<ModalTab>
        compact
        value={modalTab}
        onChange={setModalTab}
        options={[
          { id: "status", label: t("health_tab_status") },
          { id: "access", label: t("health_tab_access") },
        ]}
      />

      {modalTab === "status" ? (
        <>
          {/* Live API Latency + Last 4 Samples */}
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
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span dir="auto" class={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${pingTier.badge}`}>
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

          <div class="space-y-2 max-h-[48vh] min-h-[14rem] overflow-y-auto no-scrollbar">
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
                    {(p.platform_id === "instagram" || p.platform_id === "adult_18") && (
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setModalTab("access");
                        }}
                        class="px-2 py-0.5 rounded-full badge-info text-[9.5px] font-bold"
                      >
                        {p.platform_id === "adult_18" ? "18+" : t("health_needs_account")}
                      </button>
                    )}
                    <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${badgeClass}`}>
                      {isOk ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                      <span>{statusLabel}</span>
                    </span>
                    <button
                      type="button"
                      disabled={reportingId === p.platform_id || reportedIds.has(p.platform_id)}
                      onClick={() => {
                        hapticImpact("light");
                        setReportNote("");
                        setConfirmProvider(p);
                      }}
                      class={`px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-95 ${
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
        </>
      ) : (
        <div class="space-y-3 max-h-[60vh] overflow-y-auto no-scrollbar">
          {/* Platform Account & Auth Requirements Matrix */}
          <div class="inset-box rounded-2xl divide-y divide-[var(--border-subtle)] text-xs overflow-hidden">
            {[
              {
                platform: "instagram",
                name: "Instagram",
                free: t("access_ig_public"),
                auth: t("access_ig_private"),
              },
              {
                platform: "youtube",
                name: "YouTube",
                free: t("access_yt_public"),
                auth: t("access_yt_restricted"),
              },
              {
                platform: "twitter",
                name: "Twitter / X",
                free: t("access_x_public"),
                auth: t("access_x_restricted"),
              },
            ].map((row) => (
              <div key={row.platform} class="p-3 space-y-1.5">
                <div dir="ltr" class="flex items-center gap-2 font-extrabold">
                  <PlatformBrandTile platform={row.platform} sizeClass="w-6 h-6" radiusClass="rounded-lg" iconSize={13} />
                  <span>{row.name}</span>
                </div>
                <div class="flex items-start gap-1.5 text-[11px]">
                  <span class="px-1.5 py-0.5 rounded-md badge-success text-[9.5px] font-bold shrink-0">
                    {t("access_public_free")}
                  </span>
                  <span class="text-[var(--text-secondary)]">{row.free}</span>
                </div>
                <div class="flex items-start gap-1.5 text-[11px]">
                  <span class="px-1.5 py-0.5 rounded-md badge-warning text-[9.5px] font-bold shrink-0">
                    {t("access_auth_needed")}
                  </span>
                  <span class="text-[var(--text-secondary)]">{row.auth}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Inline Instagram Private Account / Cookie Login */}
          <div class="inset-box p-3 rounded-2xl space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold flex items-center gap-1.5">
                <KeyRound size={14} class="text-brand-ig" />
                <span>{t("ig_cookie_title")}</span>
              </span>
              {!me?.entitlements.allow_private_ig && (
                <span class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-bold inline-flex items-center gap-1">
                  <Lock size={10} />
                  <span>Pro</span>
                </span>
              )}
            </div>
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("ig_cookie_desc")}</p>
            {me?.entitlements.allow_private_ig ? (
              <div class="space-y-2">
                <textarea
                  rows={2}
                  dir="ltr"
                  value={igCookie}
                  onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                  placeholder={t("ig_cookie_ph")}
                  class="input-base rounded-2xl"
                />
                <button
                  type="button"
                  disabled={savingAuth || !igCookie.trim()}
                  onClick={saveIgCookie}
                  class="w-full py-2 rounded-full btn-gift-pink font-extrabold text-xs disabled:opacity-50"
                >
                  {t("ig_cookie_save")}
                </button>
              </div>
            ) : (
              onOpenShop && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenShop();
                  }}
                  class="w-full py-2 rounded-full badge-accent font-bold text-[11px]"
                >
                  {t("access_pro_required")}
                </button>
              )
            )}
          </div>

          {/* 18+ Adult Content & Age Verification Gate */}
          <div class="inset-box p-3 rounded-2xl space-y-2 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold flex items-center gap-1.5">
                <ShieldAlert size={14} class="text-status-danger" />
                <span>{t("age_verify_title")}</span>
              </span>
              {me?.adult_enabled && (
                <span class={`text-[10.5px] px-2 py-0.5 rounded-full font-bold ${me.user.is_age_verified ? "badge-success" : "badge-warning"}`}>
                  {me.user.is_age_verified ? t("age_verified") : t("age_unverified")}
                </span>
              )}
            </div>
            {!me?.adult_enabled ? (
              <p class="text-[11px] text-[var(--text-secondary)]">{t("access_adult_disabled")}</p>
            ) : !me.user.is_age_verified ? (
              <div class="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={birthDate}
                  onInput={(e) => setBirthDate((e.target as HTMLInputElement).value)}
                  placeholder="1380/04/15"
                  class="input-base rounded-2xl flex-1"
                />
                <button
                  type="button"
                  disabled={savingAuth || !birthDate.trim()}
                  onClick={verifyAge}
                  class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0 disabled:opacity-50"
                >
                  {t("submit_btn")}
                </button>
              </div>
            ) : (
              <p class="text-[11px] text-status-success font-bold">Pornhub · XVideos · XNXX · XHamster · SpankBang</p>
            )}
          </div>
        </div>
      )}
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
        subtitle={confirmProvider?.display_name}
        icon={AlertTriangle}
        iconColor="amber"
        busy={Boolean(reportingId)}
        maxWidthClass="max-w-[370px]"
      >
        {confirmProvider && (
          <div class="space-y-3">
            <div dir="ltr" class="inset-box p-3 rounded-2xl flex items-center gap-2.5">
              <PlatformBrandTile
                platform={confirmProvider.platform_id}
                accentColor={confirmProvider.accent_color || "var(--accent)"}
                sizeClass="w-8 h-8"
                radiusClass="rounded-xl"
                iconSize={16}
              />
              <span class="font-extrabold text-sm">{confirmProvider.display_name}</span>
            </div>

            <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
              {t("report_confirm_desc", { name: confirmProvider.display_name })}
            </p>

            <input
              type="text"
              value={reportNote}
              onInput={(e) => setReportNote((e.target as HTMLInputElement).value)}
              placeholder={t("report_confirm_note_ph")}
              class="input-base rounded-2xl text-xs"
            />

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(reportingId)}
                onClick={() => {
                  setConfirmProvider(null);
                  setReportNote("");
                }}
                class="btn-secondary rounded-full text-xs"
              >
                {t("invoice_cancel")}
              </button>
              <button
                type="button"
                disabled={Boolean(reportingId)}
                onClick={() => reportOutage(confirmProvider.platform_id, reportNote)}
                class="btn-teal-action py-2.5 px-3 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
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


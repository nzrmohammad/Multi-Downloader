import { useState } from "preact/hooks";
import { Activity, Cog, Cpu, FileSpreadsheet, Globe, RotateCcw, Trash2, X } from "lucide-preact";
import { DashboardChartCard } from "../DashboardCharts";
import { PlatformBrandTile } from "../../PlatformThumb";
import { api } from "../../../lib/api";
import { deliverAdminCsv } from "../../../lib/download";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { AdminDetailedReport, AdminOverview, AdminQueueJobItem, ServerTelemetry } from "../../../types";
import { JOB_STATUS_LABELS } from "../../../pages/admin/adminTypes";

interface Props {
  lang: Lang;
  isSuperAdmin: boolean;
  data: AdminOverview;
  telemetry: ServerTelemetry | null;
  detailedReport: AdminDetailedReport | null;
  queueJobs: AdminQueueJobItem[];
  queueActiveCount: number;
  ramPct: number;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function OverviewServerTab({
  lang,
  isSuperAdmin,
  data,
  telemetry,
  detailedReport,
  queueJobs,
  queueActiveCount,
  ramPct,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [testUrl, setTestUrl] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  return (
    <div class="space-y-3">
      <DashboardChartCard
        title="تست و شبیه‌ساز بررسی لینک"
        icon={Globe}
        color="blue"
        rightSlot={<span class="text-meta font-bold text-secondary">عیب‌یابی سریع</span>}
      >
        <div class="space-y-2">
          <div class="flex gap-2" dir="ltr">
            <input
              type="text"
              value={testUrl}
              onInput={(e) => setTestUrl((e.currentTarget as HTMLInputElement).value)}
              placeholder="https://..."
              class="input-base flex-1 py-1.5 text-body"
            />
            <button
              type="button"
              disabled={testBusy || !testUrl.trim()}
              onClick={async () => {
                setTestBusy(true);
                setTestResult(null);
                const t0 = performance.now();
                try {
                  const res = await api.post<{
                    platform: string;
                    title: string;
                    duration_sec?: number | null;
                    qualities: { label: string; filesize_mb?: number | null }[];
                  }>("/api/user/analyze", { url: testUrl.trim() });
                  const ms = Math.round(performance.now() - t0);
                  const qText = (res.qualities || [])
                    .slice(0, 4)
                    .map((q) => `${q.label}${q.filesize_mb ? ` (${q.filesize_mb}MB)` : ""}`)
                    .join(" - ");
                  setTestResult(`${res.platform.toUpperCase()} - ${ms}ms - ${qText || "OK"}`);
                } catch (err) {
                  setTestResult(`خطا: ${(err as Error).message}`);
                } finally {
                  setTestBusy(false);
                }
              }}
              class="btn-teal-action px-3 py-1.5 shrink-0"
            >
              {testBusy ? "..." : "تست"}
            </button>
          </div>
          {testResult && (
            <div dir="ltr" class="inset-box px-3 py-2 text-meta font-mono break-words text-primary">
              {testResult}
            </div>
          )}
        </div>
      </DashboardChartCard>

      {(detailedReport?.provider_timeline_24h?.length || 0) > 0 && (
        <DashboardChartCard
          title="وضعیت 24 ساعته سرویس‌ها"
          icon={Activity}
          color="green"
          rightSlot={<span class="text-meta font-bold text-secondary">24 ساعت اخیر</span>}
        >
          <div class="divide-y divide-subtle">
            {(detailedReport?.provider_timeline_24h || []).map((row) => {
              const prov = data.providers.find((p) => p.platform_id === row.platform);
              return (
                <div key={row.platform} dir="ltr" class="py-2 first:pt-0 last:pb-0 space-y-1.5">
                  <div class="flex items-center justify-between text-meta font-bold">
                    <span class="flex items-center gap-1.5 min-w-0">
                      <PlatformBrandTile
                        platform={row.platform}
                        accentColor={prov?.accent_color || "var(--accent)"}
                        sizeClass="w-5 h-5"
                        radiusClass="rounded-md"
                        iconSize={11}
                      />
                      <span class="truncate">{prov?.display_name || row.platform.toUpperCase()}</span>
                    </span>
                    <span class="text-badge text-secondary font-normal">24h → now</span>
                  </div>
                  <div class="grid gap-0.5 h-3" style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}>
                    {row.slots.map((st, idx) => (
                      <span
                        key={idx}
                        title={`${idx + 1}h: ${st}`}
                        class="rounded-sm h-full block"
                        style={{
                          backgroundColor:
                            st === "ok"
                              ? "var(--status-success)"
                              : st === "warn"
                                ? "var(--status-warning)"
                                : st === "down"
                                  ? "var(--status-danger)"
                                  : "var(--gauge-track)",
                        }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </DashboardChartCard>
      )}

      {telemetry && (
        <DashboardChartCard
          title={t("admin_telemetry_title", { cores: telemetry.cpu_cores })}
          icon={Cpu}
          color="cyan"
          rightSlot={
            <span class={`px-2 py-0.5 rounded-full text-badge font-bold ${telemetry.redis_connected ? "badge-success" : "badge-warning"}`}>
              {telemetry.redis_connected ? "Redis متصل" : "حالت محلی"}
            </span>
          }
        >
          <div class="space-y-2.5">
            <div class="space-y-1.5">
              <div class="flex items-center justify-between text-meta font-bold tabular-nums">
                <span dir="ltr">
                  {telemetry.ram_used_mb}/{telemetry.ram_total_mb} MB ({ramPct}%)
                </span>
                <span class="text-secondary">{t("admin_ram_label")}</span>
              </div>
              <div class="h-2 w-full rounded-full bg-gauge-track overflow-hidden">
                <div
                  class={`h-full rounded-full transition-all duration-300 ${
                    ramPct >= 85 ? "bg-status-danger" : ramPct >= 65 ? "bg-status-warning" : "bg-accent"
                  }`}
                  style={{ width: `${ramPct}%` }}
                />
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2 text-meta text-center pt-1">
              <div class="border border-subtle p-2.5 rounded-2xl">
                <div class="text-secondary">هسته‌ها</div>
                <div class="font-extrabold text-body tabular-nums mt-0.5">{telemetry.cpu_cores} هسته</div>
              </div>
              <div class="border border-subtle p-2.5 rounded-2xl">
                <div class="text-secondary">{t("admin_disk_label")}</div>
                <div dir="ltr" class="font-extrabold text-body tabular-nums mt-0.5">{telemetry.disk_free_gb} GB</div>
              </div>
              <div class="border border-subtle p-2.5 rounded-2xl">
                <div class="text-secondary">{t("admin_redis_label")}</div>
                <div class={`font-extrabold text-body mt-0.5 ${telemetry.redis_connected ? "text-status-success" : "text-status-warning"}`}>
                  {telemetry.redis_connected ? "متصل" : "محلی"}
                </div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  hapticImpact("medium");
                  try {
                    const res = await api.post<{ removed?: number; freed_mb?: number }>("/api/admin/telemetry/cleanup");
                    hapticNotify("success");
                    onNotify(`🧹 ${res.freed_mb ?? 0} MB (${res.removed ?? 0} مورد) پاک‌سازی شد.`);
                    await onReload();
                  } catch (err) {
                    hapticNotify("error");
                    onNotify((err as Error).message, true);
                  }
                }}
                class="py-2 px-3 rounded-2xl badge-danger text-meta font-bold flex items-center justify-between gap-1.5 tabular-nums"
              >
                <span class="inline-flex items-center gap-1 min-w-0">
                  <Trash2 size={13} class="shrink-0" />
                  <span class="truncate">پاک‌سازی Temp</span>
                </span>
                <span dir="ltr" class="shrink-0 text-badge">({telemetry.temp_dir_mb} MB)</span>
              </button>
              <button
                type="button"
                onClick={() => deliverAdminCsv("/api/admin/reports/export.csv", "mediapulse_admin_report.csv", onNotify)}
                class="py-2 px-3 rounded-2xl badge-info text-meta font-bold flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet size={13} />
                <span>خروجی CSV گزارش</span>
              </button>
            </div>
          </div>
        </DashboardChartCard>
      )}

      <DashboardChartCard
        title="صف زنده Worker و جاب‌ها"
        icon={Cog}
        color="amber"
        rightSlot={
          <span class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums ${queueActiveCount > 0 ? "badge-warning" : "badge-muted"}`}>
            {queueActiveCount} فعال
          </span>
        }
      >
        {queueJobs.length === 0 ? (
          <div class="inset-box p-4 text-center text-body text-secondary">صف پردازش ورکر در حال حاضر خالی است.</div>
        ) : (
          <div class="divide-y divide-subtle max-h-72 overflow-y-auto no-scrollbar">
            {queueJobs.map((qj) => (
              <div key={qj.job_uid} class="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2 text-meta">
                <div class="min-w-0 flex-1 text-start">
                  <div dir="auto" class="font-bold truncate">
                    {qj.title} <span class="text-secondary">({qj.platform})</span>
                  </div>
                  <div dir="ltr" class="text-badge text-secondary tabular-nums text-start">
                    #{qj.user_telegram_id} · {JOB_STATUS_LABELS[qj.status] || qj.status} ({qj.progress}%)
                  </div>
                </div>
                {isSuperAdmin && (
                  <div class="flex gap-1 shrink-0">
                    {(qj.status === "failed" || qj.status === "cancelled") && (
                      <button
                        type="button"
                        onClick={async () => {
                          hapticImpact("light");
                          try {
                            await api.post(`/api/admin/ops/jobs/${qj.job_uid}/retry`);
                            hapticNotify("success");
                            onNotify("🔄 جاب مجدداً به صف اضافه شد.");
                            await onReload();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          }
                        }}
                        class="px-2.5 py-1 rounded-full badge-success font-bold text-badge inline-flex items-center gap-1"
                      >
                        <RotateCcw size={11} />
                        <span>تلاش مجدد</span>
                      </button>
                    )}
                    {qj.status !== "done" && qj.status !== "failed" && qj.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={async () => {
                          hapticImpact("light");
                          try {
                            await api.post(`/api/admin/ops/jobs/${qj.job_uid}/cancel`);
                            hapticNotify("success");
                            onNotify("❌ جاب لغو شد.");
                            await onReload();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          }
                        }}
                        class="px-2.5 py-1 rounded-full badge-danger font-bold text-badge inline-flex items-center gap-1"
                      >
                        <X size={11} />
                        <span>لغو</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </DashboardChartCard>
    </div>
  );
}

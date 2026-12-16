import { useState } from "preact/hooks";
import { BarChart3, Power, Receipt, RotateCcw, Send, Server, Shield, Users } from "lucide-preact";
import { IosTile } from "../../components/IosTile";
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
  ServerTelemetry,
} from "../../types";

interface Props {
  lang: Lang;
  data: AdminOverview;
  telemetry: ServerTelemetry | null;
  analytics: AdminAnalytics | null;
  detailedReport: AdminDetailedReport | null;
  auditLogs: AdminAuditLogItem[];
  queueJobs: AdminQueueJobItem[];
  queueActiveCount: number;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminOverviewTab({
  lang,
  data,
  telemetry,
  analytics,
  detailedReport,
  auditLogs,
  queueJobs,
  queueActiveCount,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const ramPct =
    telemetry && telemetry.ram_total_mb > 0
      ? Math.min(100, Math.round((telemetry.ram_used_mb / telemetry.ram_total_mb) * 100))
      : 0;
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [backupPreview, setBackupPreview] = useState<BackupPreviewInfo | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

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

  async function runRestore(mode: "merge" | "replace") {
    if (!backupFile) return;
    setBackupBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", backupFile);
      fd.append("mode", mode);
      if (backupPassword.trim()) fd.append("password", backupPassword.trim());
      const res = await api.upload<{ total_restored: number }>("/api/admin/backup/restore", fd);
      onNotify(
        mode === "merge"
          ? `✅ بازیابی Merge انجام شد (${res.total_restored} رکورد)`
          : `⚠️ جایگزینی کامل انجام شد (${res.total_restored} رکورد)`,
      );
      setBackupPreview(null);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <>
      <div class="grid grid-cols-3 gap-2">
        <div class="glass-card rounded-3xl p-3 text-center space-y-1">
          <div class="flex justify-center">
            <IosTile color="blue" icon={Users} size={13} />
          </div>
          <div class="text-[10.5px] text-[var(--text-secondary)] truncate">{t("admin_kpi_users")}</div>
          <div class="font-extrabold text-base tabular-nums">{data.total_users}</div>
        </div>
        <div class="glass-card rounded-3xl p-3 text-center space-y-1">
          <div class="flex justify-center">
            <IosTile color="amber" icon={Receipt} size={13} />
          </div>
          <div class="text-[10.5px] text-[var(--text-secondary)] truncate">{t("admin_kpi_pending_topups")}</div>
          <div class="font-extrabold text-base text-status-warning tabular-nums">{data.pending_topups.length}</div>
        </div>
        <div class="glass-card rounded-3xl p-3 text-center space-y-1">
          <div class="flex justify-center">
            <IosTile color="pink" icon={Server} size={13} />
          </div>
          <div class="text-[10.5px] text-[var(--text-secondary)] truncate">{t("admin_kpi_pools")}</div>
          <div class="font-extrabold text-base text-brand-ig tabular-nums">
            {data.ig_sessions.length} / {data.tg_userbots.length}
          </div>
        </div>
      </div>

      {telemetry && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2 text-xs font-bold">
            <span class="truncate">{t("admin_telemetry_title", { cores: telemetry.cpu_cores })}</span>
            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ removed: number }>("/api/admin/telemetry/cleanup");
                onNotify(t("admin_temp_cleaned", { count: res.removed }));
                onReload();
              }}
              class="px-3 py-1 rounded-full badge-danger text-[10.5px] font-bold tabular-nums shrink-0"
            >
              {t("admin_telemetry_cleanup", { mb: telemetry.temp_dir_mb })}
            </button>
          </div>
          <div class="space-y-1">
            <div class="flex items-center justify-between text-[10.5px] font-bold tabular-nums">
              <span class="text-[var(--text-secondary)]">{t("admin_ram_label")}</span>
              <span>{telemetry.ram_used_mb}/{telemetry.ram_total_mb} MB ({ramPct}%)</span>
            </div>
            <div class="h-1.5 w-full rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                class={`h-full rounded-full transition-all duration-300 ${ramPct >= 85 ? "bg-status-danger" : ramPct >= 65 ? "bg-status-warning" : "bg-[var(--accent)]"}`}
                style={{ width: `${ramPct}%` }}
              />
            </div>
          </div>
          <div class="grid grid-cols-3 gap-2 text-[11px] text-center">
            <div class="inset-box p-2 rounded-2xl">
              <div class="text-[var(--text-secondary)]">{t("admin_ram_label")}</div>
              <div class="font-extrabold tabular-nums">
                {ramPct}%
              </div>
            </div>
            <div class="inset-box p-2 rounded-2xl">
              <div class="text-[var(--text-secondary)]">{t("admin_disk_label")}</div>
              <div class="font-extrabold tabular-nums">{telemetry.disk_free_gb} GB</div>
            </div>
            <div class="inset-box p-2 rounded-2xl">
              <div class="text-[var(--text-secondary)]">{t("admin_redis_label")}</div>
              <div class={`font-extrabold ${telemetry.redis_connected ? "text-status-success" : "text-status-warning"}`}>
                {telemetry.redis_connected ? t("admin_redis_ok") : t("admin_redis_local")}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Encrypted Backup & Restore */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="font-bold text-xs">💾 بکاپ رمزنگاری‌شده و بازیابی (Backup &amp; Restore)</div>
          <button
            type="button"
            disabled={backupBusy}
            onClick={async () => {
              setBackupBusy(true);
              try {
                const q = backupPassword.trim() ? `?password=${encodeURIComponent(backupPassword.trim())}` : "";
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
              onClick={() => runRestore("merge")}
              class="badge-success px-3 py-1.5 rounded-xl text-[11px] font-bold"
            >
              🔄 بازیابی Merge
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => runRestore("replace")}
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
                <span class="text-[10px] text-[var(--text-secondary)] shrink-0">#{log.admin_telegram_id}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {analytics && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <BarChart3 size={15} class="text-[var(--accent)]" />
              <span>
                آمار ۷ روز اخیر ({analytics.period_downloads} دانلود · {fmtBytes(analytics.period_traffic_bytes)})
              </span>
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
              <div class="font-extrabold">
                {analytics.disk_free_gb} GB ({100 - analytics.disk_used_pct}%)
              </div>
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
                {detailedReport.revenue_breakdown.crypto_paid_count} پرداخت (
                {fmtToman(detailedReport.revenue_breakdown.crypto_toman)} ت)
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

      {/* ARQ Queue Inspector */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="flex items-center justify-between text-xs font-bold">
          <span>⚙️ صف زنده Worker و جاب‌ها ({queueActiveCount} فعال)</span>
          <button type="button" onClick={onReload} class="badge-accent px-2 py-0.5 rounded-lg text-[10px]">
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
                      onReload();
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
                      onReload();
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

      {/* Plugins & Canary Health */}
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
                onReload();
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
          <div key={p.platform_id} class="inset-box flex items-center justify-between px-3 py-2 gap-2">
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
                    onReload();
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
  );
}

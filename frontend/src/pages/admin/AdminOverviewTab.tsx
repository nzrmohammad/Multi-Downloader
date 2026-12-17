import { useState } from "preact/hooks";
import {
  Activity,
  BarChart3,
  Cog,
  Cpu,
  Download,
  FileSpreadsheet,
  FlaskConical,
  HardDrive,
  Power,
  Receipt,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import { IosTile } from "../../components/IosTile";
import { PlatformBrandTile } from "../../components/PlatformThumb";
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

type OverviewGroup = "telemetry" | "analytics" | "queue" | "providers" | "backup" | "audit";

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
  const [openGroup, setOpenGroup] = useState<OverviewGroup | null>("telemetry");
  const toggleGroup = (g: OverviewGroup) => setOpenGroup((prev) => (prev === g ? null : g));

  const ramPct =
    telemetry && telemetry.ram_total_mb > 0
      ? Math.min(100, Math.round((telemetry.ram_used_mb / telemetry.ram_total_mb) * 100))
      : 0;
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupPassword, setBackupPassword] = useState("");
  const [backupPreview, setBackupPreview] = useState<BackupPreviewInfo | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const healthyCount = data.providers.filter((p) => !p.health_status || p.health_status === "healthy").length;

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
    <div class="space-y-3">
      {/* 2x2 Remna KPI Bento Grid */}
      <div class="grid grid-cols-2 gap-2.5">
        <div class="glass-card rounded-3xl p-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("admin_kpi_users")}</div>
            <div class="font-extrabold text-lg tabular-nums mt-0.5">{data.total_users}</div>
          </div>
          <IosTile color="blue" icon={Users} size={15} />
        </div>
        <div class="glass-card rounded-3xl p-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("admin_kpi_pending_topups")}</div>
            <div class="font-extrabold text-lg text-status-warning tabular-nums mt-0.5">{data.pending_topups.length}</div>
          </div>
          <IosTile color="amber" icon={Receipt} size={15} />
        </div>
        <div class="glass-card rounded-3xl p-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("admin_kpi_pools")}</div>
            <div dir="ltr" class="font-extrabold text-lg text-brand-ig tabular-nums mt-0.5">
              {data.ig_sessions.length} / {data.tg_userbots.length}
            </div>
          </div>
          <IosTile color="pink" icon={Server} size={15} />
        </div>
        <div class="glass-card rounded-3xl p-3 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[11px] text-[var(--text-secondary)] truncate">صف پردازش زنده</div>
            <div class="font-extrabold text-lg text-[var(--accent)] tabular-nums mt-0.5">{queueActiveCount} فعال</div>
          </div>
          <IosTile color="cyan" icon={Activity} size={15} />
        </div>
      </div>

      {/* 1. Server Telemetry & Disk Guard */}
      {telemetry && (
        <AccordionGroup
          title={t("admin_telemetry_title", { cores: telemetry.cpu_cores })}
          subtitle={`RAM ${ramPct}% · دیسک آزاد ${telemetry.disk_free_gb} GB`}
          badge={telemetry.redis_connected ? "Redis متصل" : "حالت محلی"}
          badgeTone={telemetry.redis_connected ? "success" : "warning"}
          color="cyan"
          icon={Cpu}
          open={openGroup === "telemetry"}
          onToggle={() => toggleGroup("telemetry")}
        >
          <div class="space-y-3">
            <div class="inset-box p-3 rounded-2xl space-y-1.5">
              <div class="flex items-center justify-between text-[11px] font-bold tabular-nums">
                <span class="text-[var(--text-secondary)]">{t("admin_ram_label")}</span>
                <span dir="ltr">{telemetry.ram_used_mb}/{telemetry.ram_total_mb} MB ({ramPct}%)</span>
              </div>
              <div class="h-2 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
                <div
                  class={`h-full rounded-full transition-all duration-300 ${
                    ramPct >= 85 ? "bg-status-danger" : ramPct >= 65 ? "bg-status-warning" : "bg-[var(--accent)]"
                  }`}
                  style={{ width: `${ramPct}%` }}
                />
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2 text-[11px] text-center">
              <div class="inset-box p-2.5 rounded-2xl">
                <div class="text-[var(--text-secondary)]">{t("admin_ram_label")}</div>
                <div class="font-extrabold text-xs tabular-nums mt-0.5">{ramPct}%</div>
              </div>
              <div class="inset-box p-2.5 rounded-2xl">
                <div class="text-[var(--text-secondary)]">{t("admin_disk_label")}</div>
                <div dir="ltr" class="font-extrabold text-xs tabular-nums mt-0.5">{telemetry.disk_free_gb} GB</div>
              </div>
              <div class="inset-box p-2.5 rounded-2xl">
                <div class="text-[var(--text-secondary)]">{t("admin_redis_label")}</div>
                <div class={`font-extrabold text-xs mt-0.5 ${telemetry.redis_connected ? "text-status-success" : "text-status-warning"}`}>
                  {telemetry.redis_connected ? t("admin_redis_ok") : t("admin_redis_local")}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ removed: number }>("/api/admin/telemetry/cleanup");
                onNotify(t("admin_temp_cleaned", { count: res.removed }));
                onReload();
              }}
              class="w-full py-2.5 px-3 rounded-2xl badge-danger text-xs font-bold flex items-center justify-center gap-1.5 tabular-nums transition active:scale-[0.98]"
            >
              <Trash2 size={14} />
              <span>{t("admin_telemetry_cleanup", { mb: telemetry.temp_dir_mb })}</span>
            </button>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Analytics & Detailed Revenue/Bandwidth Report */}
      {(analytics || detailedReport) && (
        <AccordionGroup
          title="آمار ۷ روزه و گزارش تفصیلی"
          subtitle={
            analytics
              ? `${analytics.period_downloads} دانلود · ${fmtBytes(analytics.period_traffic_bytes)}`
              : "پهنای‌باند، کش و درآمد"
          }
          badge={analytics ? `${fmtToman(analytics.total_order_revenue_toman)} ت` : undefined}
          badgeTone="success"
          color="green"
          icon={BarChart3}
          open={openGroup === "analytics"}
          onToggle={() => toggleGroup("analytics")}
        >
          <div class="space-y-3">
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  await api.post("/api/admin/reports/send-nightly");
                  onNotify("📊 گزارش شبانه به تاپیک ادمین ارسال شد!");
                }}
                class="py-2 px-3 rounded-2xl badge-accent text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <Send size={13} />
                <span>ارسال گزارش شبانه</span>
              </button>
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
                class="py-2 px-3 rounded-2xl badge-info text-[11px] font-bold flex items-center justify-center gap-1.5"
              >
                <FileSpreadsheet size={13} />
                <span>خروجی CSV گزارش</span>
              </button>
            </div>

            {analytics && (
              <>
                <div class="grid grid-cols-2 gap-2 text-xs">
                  <div class="inset-box p-3 rounded-2xl">
                    <div class="text-[11px] text-[var(--text-secondary)]">فروش پلن‌ها</div>
                    <div class="font-extrabold text-status-success tabular-nums mt-0.5">
                      {fmtToman(analytics.total_order_revenue_toman)} ت
                    </div>
                  </div>
                  <div class="inset-box p-3 rounded-2xl">
                    <div class="text-[11px] text-[var(--text-secondary)]">فضای آزاد سرور</div>
                    <div dir="ltr" class="font-extrabold tabular-nums mt-0.5 text-start">
                      {analytics.disk_free_gb} GB ({100 - analytics.disk_used_pct}%)
                    </div>
                  </div>
                </div>

                <div class="inset-box p-3 rounded-2xl">
                  <div class="flex items-end gap-1.5 h-20 pt-1">
                    {analytics.daily_series.map((pt) => {
                      const maxVal = Math.max(1, ...analytics.daily_series.map((d) => d.count));
                      const pct = Math.max(12, Math.round((pt.count / maxVal) * 100));
                      return (
                        <div key={pt.date} class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            class="w-full rounded-t-lg transition-all"
                            style={{ height: `${pct}%`, backgroundColor: "var(--accent)" }}
                            title={`${pt.date}: ${pt.count}`}
                          />
                          <span class="text-[9px] text-[var(--text-secondary)] tabular-nums">{pt.date}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {detailedReport && (
              <div class="space-y-2">
                <div class="grid grid-cols-2 gap-2 text-[11px]">
                  <div class="inset-box p-3 rounded-2xl">
                    <div class="text-[var(--text-secondary)]">صرفه‌جویی کش</div>
                    <div class="font-extrabold text-status-success tabular-nums mt-0.5">
                      {detailedReport.cache_savings.total_cache_hits} بار ({fmtBytes(detailedReport.cache_savings.saved_bytes_estimate)})
                    </div>
                  </div>
                  <div class="inset-box p-3 rounded-2xl">
                    <div class="text-[var(--text-secondary)]">درآمد کریپتو</div>
                    <div class="font-extrabold tabular-nums mt-0.5">
                      {detailedReport.revenue_breakdown.crypto_paid_count} ({fmtToman(detailedReport.revenue_breakdown.crypto_toman)} ت)
                    </div>
                  </div>
                </div>

                {detailedReport.platform_breakdown.slice(0, 6).map((pb) => (
                  <div key={pb.platform} dir="ltr" class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between text-[11px]">
                    <span class="flex items-center gap-2 font-bold uppercase">
                      <PlatformBrandTile platform={pb.platform} sizeClass="w-5 h-5" radiusClass="rounded-lg" iconSize={11} />
                      <span>{pb.platform}</span>
                    </span>
                    <span class="text-[var(--text-secondary)] tabular-nums">
                      {pb.done}/{pb.total} ({pb.success_rate_pct}%) · {fmtBytes(pb.total_bytes)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </AccordionGroup>
      )}

      {/* 3. Live ARQ Worker Queue Inspector */}
      <AccordionGroup
        title="صف زنده Worker و جاب‌ها"
        subtitle="کنترل، لغو و تلاش مجدد دانلودهای صف"
        badge={`${queueActiveCount} فعال`}
        badgeTone={queueActiveCount > 0 ? "warning" : "muted"}
        color="amber"
        icon={Cog}
        open={openGroup === "queue"}
        onToggle={() => toggleGroup("queue")}
      >
        <div class="space-y-2">
          {queueJobs.length === 0 ? (
            <div class="inset-box p-3 rounded-2xl text-center text-xs text-[var(--text-secondary)]">
              صف پردازش در حال حاضر خالی است.
            </div>
          ) : (
            <div class="space-y-1.5 max-h-60 overflow-y-auto no-scrollbar">
              {queueJobs.slice(0, 12).map((qj) => (
                <div key={qj.job_uid} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
                  <div class="min-w-0 flex-1">
                    <div class="font-bold truncate">
                      {qj.title} <span class="text-[var(--text-secondary)]">({qj.platform})</span>
                    </div>
                    <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start tabular-nums">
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
                        class="px-2.5 py-1 rounded-full badge-success font-bold text-[10px] inline-flex items-center gap-1"
                      >
                        <RotateCcw size={11} />
                        <span>Retry</span>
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
                        class="px-2.5 py-1 rounded-full badge-danger font-bold text-[10px] inline-flex items-center gap-1"
                      >
                        <X size={11} />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </AccordionGroup>

      {/* 4. Download Providers & Canary Health */}
      <AccordionGroup
        title="کنترل سرویس‌های دانلود و تست سلامت"
        subtitle="روشن/خاموش کردن پلتفرم‌ها و ریست خطا"
        badge={`${healthyCount}/${data.providers.length}`}
        badgeTone={healthyCount === data.providers.length ? "success" : "warning"}
        color="violet"
        icon={Power}
        open={openGroup === "providers"}
        onToggle={() => toggleGroup("providers")}
      >
        <div class="space-y-2">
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
            class="w-full py-2 px-3 rounded-2xl badge-accent text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <FlaskConical size={14} />
            <span>اجرای دستی تست سلامت Canary</span>
          </button>

          <div class="space-y-1.5">
            {data.providers.map((p) => (
              <div key={p.platform_id} class="inset-box rounded-2xl flex items-center justify-between px-3 py-2 gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <PlatformBrandTile platform={p.platform_id} accentColor={p.accent_color} sizeClass="w-6 h-6" radiusClass="rounded-lg" iconSize={13} />
                  <span class="text-xs font-bold truncate">{p.display_name}</span>
                  {p.health_status && p.health_status !== "healthy" && (
                    <span class={`text-[10px] px-2 py-0.5 rounded-full font-bold ${p.health_status === "down" ? "badge-danger" : "badge-warning"}`}>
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
                      class="w-7 h-7 rounded-full badge-accent flex items-center justify-center"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleProvider(p.platform_id)}
                    class={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${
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
        </div>
      </AccordionGroup>

      {/* 5. Encrypted Backup & Restore */}
      <AccordionGroup
        title="بکاپ رمزنگاری‌شده و بازیابی"
        subtitle="پشتیبان کامل دیتابیس، پلن‌ها و کاربران (.zip)"
        color="indigo"
        icon={HardDrive}
        open={openGroup === "backup"}
        onToggle={() => toggleGroup("backup")}
      >
        <div class="space-y-2.5">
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
            class="btn-primary py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5"
          >
            <Download size={14} />
            <span>دانلود بکاپ کامل (.zip)</span>
          </button>

          <div class="grid grid-cols-2 gap-2">
            <input
              type="password"
              value={backupPassword}
              onInput={(e) => setBackupPassword((e.target as HTMLInputElement).value)}
              placeholder="رمز دلخواه (اختیاری)"
              class="input-base py-2 text-xs"
            />
            <label class="input-base py-2 text-center cursor-pointer truncate text-xs flex items-center justify-center gap-1.5">
              <Upload size={13} class="text-[var(--accent)] shrink-0" />
              <span class="truncate">{backupFile ? backupFile.name : "انتخاب فایل (.zip)"}</span>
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
            <div class="grid grid-cols-3 gap-1.5">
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
                class="btn-secondary py-2 rounded-2xl text-[11px]"
              >
                پیش‌نمایش
              </button>
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => runRestore("merge")}
                class="badge-success py-2 rounded-2xl text-[11px] font-bold"
              >
                بازیابی Merge
              </button>
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => runRestore("replace")}
                class="badge-danger py-2 rounded-2xl text-[11px] font-bold"
              >
                جایگزینی کامل
              </button>
            </div>
          )}

          {backupPreview && (
            <div class="inset-box p-3 rounded-2xl text-[11px] space-y-1">
              <div>
                تاریخ: <b>{backupPreview.exported_at}</b> · مجموع: <b class="tabular-nums">{backupPreview.total_records}</b> · SHA-256:{" "}
                {backupPreview.checksum_verified ? "✅" : "⚠️"}
              </div>
              <div class="text-[var(--text-secondary)] truncate">
                کاربران: {backupPreview.counts.users || 0} · پلن‌ها: {backupPreview.counts.plans || 0} · سفارش‌ها:{" "}
                {backupPreview.counts.orders || 0}
              </div>
            </div>
          )}
        </div>
      </AccordionGroup>

      {/* 6. Admin Audit Log */}
      {auditLogs.length > 0 && (
        <AccordionGroup
          title="لاگ ممیزی عملیات ادمین"
          subtitle="گزارش اقدامات مدیریتی ثبت‌شده"
          badge={`${auditLogs.length}`}
          badgeTone="muted"
          color="pink"
          icon={ShieldCheck}
          open={openGroup === "audit"}
          onToggle={() => toggleGroup("audit")}
        >
          <div class="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
            {auditLogs.slice(0, 15).map((log) => (
              <div key={log.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
                <span class="font-bold truncate">
                  {log.action} {log.target ? `· ${log.target}` : ""}
                </span>
                <span dir="ltr" class="text-[10px] text-[var(--text-secondary)] shrink-0 tabular-nums">
                  #{log.admin_telegram_id}
                </span>
              </div>
            ))}
          </div>
        </AccordionGroup>
      )}
    </div>
  );
}

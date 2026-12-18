import { useState } from "preact/hooks";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Clock,
  Download,
  ExternalLink,
  Flame,
  HardDrive,
  TrendingUp,
} from "lucide-preact";
import { BadgeCard } from "../BadgeCard";
import { IosTile } from "../IosTile";
import { PlatformBrandTile } from "../PlatformThumb";
import { StoryCardModal } from "../StoryCardModal";
import { SegmentedBar } from "../settings/SettingControls";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { fmtBytes, fmtChartDayLabel, FORMAT_LABELS } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { MePayload, UserReportDailyPoint, UserReportPayload } from "../../types";

interface Props {
  me: MePayload | null;
  userReport: UserReportPayload | null;
  reportDays: "1" | "7" | "14" | "30";
  lang: Lang;
  onChangeDays: (days: "1" | "7" | "14" | "30") => void;
  onViewDayInArchive: (isoDate: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface ChartBarItem {
  key: string;
  label: string;
  fullLabel: string;
  isoDate?: string;
  count: number;
  completed: number;
  failed: number;
  bytes: number;
  topPlatform?: string | null;
}

function DeltaPill({ current, previous }: { current: number; previous?: number }) {
  if (previous === undefined || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return null;
  const positive = pct > 0;
  return (
    <span
      dir="ltr"
      class={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold inline-flex items-center gap-0.5 tabular-nums ${
        positive ? "badge-success" : "badge-danger"
      }`}
    >
      {positive ? <ArrowUpRight size={9} /> : <ArrowDownRight size={9} />}
      <span>{positive ? `+${pct}%` : `${pct}%`}</span>
    </span>
  );
}

function buildChartBars(
  userReport: UserReportPayload,
  reportDays: "1" | "7" | "14" | "30",
  lang: Lang,
): ChartBarItem[] {
  if (reportDays === "1" && userReport.hourly_series && userReport.hourly_series.length === 24) {
    const blocks: ChartBarItem[] = [];
    for (let start = 0; start < 24; start += 3) {
      const slice = userReport.hourly_series.slice(start, start + 3);
      const count = slice.reduce((acc, h) => acc + h.count, 0);
      const completed = slice.reduce((acc, h) => acc + h.completed, 0);
      const failed = slice.reduce((acc, h) => acc + h.failed, 0);
      const bytes = slice.reduce((acc, h) => acc + h.bytes, 0);
      const end = start + 3;
      const shortRange = `${String(start).padStart(2, "0")}`;
      const fullRange = `${String(start).padStart(2, "0")}:00–${String(end).padStart(2, "0")}:00`;
      blocks.push({
        key: `hr-${start}`,
        label: shortRange,
        fullLabel: fullRange,
        count,
        completed,
        failed,
        bytes,
      });
    }
    return blocks;
  }

  return (userReport.daily_series || []).map((pt: UserReportDailyPoint) => {
    const completed = pt.completed ?? pt.count;
    const failed = pt.failed ?? Math.max(0, pt.count - completed);
    return {
      key: pt.iso_date || pt.date,
      label: fmtChartDayLabel(pt.iso_date, pt.date, lang, "day"),
      fullLabel: fmtChartDayLabel(pt.iso_date, pt.date, lang, "short"),
      isoDate: pt.iso_date,
      count: pt.count,
      completed,
      failed,
      bytes: pt.bytes ?? 0,
      topPlatform: pt.top_platform,
    };
  });
}

export function LibraryReportsSection({
  me,
  userReport,
  reportDays,
  lang,
  onChangeDays,
  onViewDayInArchive,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [exportCsvBusy, setExportCsvBusy] = useState(false);

  async function handleExportCsv() {
    if (exportCsvBusy) return;
    setExportCsvBusy(true);
    hapticImpact("light");
    try {
      const blob = await api.downloadBlob(`/api/user/reports/export.csv?days=${reportDays}`);
      triggerBlobDownload(blob, `mediapulse_history_${reportDays}d.csv`);
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setExportCsvBusy(false);
    }
  }

  function handleOpenStoryCard() {
    hapticImpact("light");
    if (me) {
      setStoryOpen(true);
    } else {
      api
        .downloadBlob("/api/user/reports/card")
        .then((blob) => triggerBlobDownload(blob, "mediapulse_wrapped.png"))
        .catch((err) => {
          hapticNotify("error");
          onNotify((err as Error).message, true);
        });
    }
  }

  const periodDownloads = userReport ? (userReport.period_downloads ?? userReport.total_downloads) : 0;
  const periodCompleted = userReport ? (userReport.period_completed ?? userReport.completed_downloads) : 0;
  const periodFailed = userReport
    ? (userReport.period_failed ?? Math.max(0, periodDownloads - periodCompleted))
    : 0;
  const periodBytes = userReport ? (userReport.period_bytes ?? userReport.total_bytes) : 0;
  const periodRate = userReport
    ? (userReport.period_success_rate_pct ??
      (periodDownloads > 0 ? Math.round((periodCompleted / periodDownloads) * 1000) / 10 : 0))
    : 0;
  const avgBytes = userReport?.period_avg_bytes ?? 0;
  const largestBytes = userReport?.period_largest_bytes ?? 0;

  const bars = userReport ? buildChartBars(userReport, reportDays, lang) : [];
  const maxV = Math.max(1, ...bars.map((b) => b.count));
  const totalSeries = bars.reduce((acc, b) => acc + b.count, 0);
  const avgDaily =
    userReport && (userReport.daily_series?.length || 0) > 0
      ? (totalSeries / userReport.daily_series.length).toFixed(1)
      : "0";
  const peakBar = bars.reduce<ChartBarItem | null>(
    (best, b) => (!best || b.count > best.count ? b : best),
    null,
  );
  const selectedBar = bars.find((b) => b.key === selectedKey) || null;
  const showTicksSparse = bars.length > 16;

  const ratio = userReport?.period_media_ratio;
  const ratioTotal = ratio ? ratio.video + ratio.audio + ratio.image : 0;
  const topPlatforms = userReport?.period_top_platforms?.length
    ? userReport.period_top_platforms
    : userReport?.top_platforms || [];
  const topFormats = userReport?.period_formats || [];

  return (
    <div class="space-y-3 anim-fade-up">
      {/* Compact Header + Period Switcher Above The Fold */}
      <div class="glass-card rounded-3xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="amber" icon={BarChart3} size={14} />
            <span class="font-bold text-xs truncate">{t("report_title")}</span>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={exportCsvBusy}
              onClick={handleExportCsv}
              title={t("report_csv_btn")}
              aria-label={t("report_csv_btn")}
              class="badge-info py-1.5 px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Download size={11} />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleOpenStoryCard}
              class="badge-accent py-1.5 px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1"
            >
              <Award size={11} />
              <span>{t("story_card_btn")}</span>
            </button>
          </div>
        </div>

        <SegmentedBar<"1" | "7" | "14" | "30">
          compact
          value={reportDays}
          onChange={(d) => {
            setSelectedKey(null);
            onChangeDays(d);
          }}
          options={[
            { id: "1", label: t("report_period_1") },
            { id: "7", label: t("report_period_7") },
            { id: "14", label: t("report_period_14") },
            { id: "30", label: t("report_period_30") },
          ]}
        />
      </div>

      <StoryCardModal
        open={storyOpen}
        me={me}
        report={userReport}
        lang={lang}
        onClose={() => setStoryOpen(false)}
        onNotify={onNotify}
      />

      {!userReport ? (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="h-24 rounded-2xl skeleton-pulse" />
          <div class="h-16 rounded-2xl skeleton-pulse" />
        </div>
      ) : (
        <>
          {/* 4 KPI Summary Cards (2x2 Grid with Period Deltas & Proper RTL) */}
          <div class="grid grid-cols-2 gap-2.5">
            <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
              <div class="min-w-0 space-y-0.5">
                <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_total_success")}</div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-base tabular-nums">{periodCompleted}</span>
                  <DeltaPill current={periodCompleted} previous={userReport.prev_period_completed} />
                </div>
              </div>
              <IosTile color="green" icon={Download} size={14} />
            </div>

            <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
              <div class="min-w-0 space-y-0.5">
                <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_traffic")}</div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span dir="ltr" class="font-bold text-sm text-[var(--accent)] tabular-nums">
                    {fmtBytes(periodBytes)}
                  </span>
                  <DeltaPill current={periodBytes} previous={userReport.prev_period_bytes} />
                </div>
              </div>
              <IosTile color="blue" icon={TrendingUp} size={14} />
            </div>

            <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
              <div class="min-w-0 space-y-0.5">
                <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_rate")}</div>
                <div
                  dir="ltr"
                  class={`font-bold text-sm tabular-nums text-start ${
                    periodDownloads === 0
                      ? "text-[var(--text-secondary)]"
                      : periodRate >= 70
                        ? "text-status-success"
                        : periodRate >= 40
                          ? "text-status-warning"
                          : "text-status-danger"
                  }`}
                >
                  {periodDownloads > 0 ? `${periodRate}%` : "—"}
                </div>
                {periodDownloads > 0 && (
                  <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
                    {t("reports_of_total", { ok: periodCompleted, total: periodDownloads })}
                  </div>
                )}
              </div>
              <IosTile color="amber" icon={Activity} size={14} />
            </div>

            <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
              <div class="min-w-0 space-y-0.5">
                <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_avg_size")}</div>
                <div dir="ltr" class="font-bold text-sm tabular-nums text-start">
                  {avgBytes > 0 ? fmtBytes(avgBytes) : "—"}
                </div>
                {largestBytes > 0 && (
                  <div class="text-[10px] text-[var(--text-secondary)] truncate">
                    {t("reports_largest_file")}:{" "}
                    <span dir="ltr" class="tabular-nums font-semibold">
                      {fmtBytes(largestBytes)}
                    </span>
                  </div>
                )}
              </div>
              <IosTile color="violet" icon={HardDrive} size={14} />
            </div>
          </div>

          {/* Dedicated Streak Strip */}
          <div class="glass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-2 font-bold">
              <Flame size={14} class="text-status-warning shrink-0" />
              <span class="tabular-nums">{t("reports_streak_active", { days: userReport.streak_days })}</span>
            </div>
            <span class="px-2.5 py-0.5 rounded-full badge-warning text-[10px] font-bold tabular-nums">
              {t("reports_streak_best", { days: userReport.streak_best })}
            </span>
          </div>

          {/* Stacked Activity Chart (Hourly for Today, Daily Jalali for 7d/14d/30d) */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="font-bold text-[var(--text-secondary)]">
                {reportDays === "1"
                  ? t("reports_hourly_title")
                  : lang === "en"
                    ? `Daily Activity (${reportDays}d)`
                    : `نمودار فعالیت (${reportDays} روزه)`}
              </span>
              <div class="flex items-center gap-2">
                {periodFailed > 0 && (
                  <div class="flex items-center gap-2 text-[9.5px] font-bold text-[var(--text-secondary)]">
                    <span class="inline-flex items-center gap-1">
                      <span class="w-1.5 h-1.5 rounded-full bg-status-info inline-block" />
                      {t("reports_legend_ok")}
                    </span>
                    <span class="inline-flex items-center gap-1">
                      <span class="w-1.5 h-1.5 rounded-full inline-block" style={{ backgroundColor: "var(--status-danger)" }} />
                      {t("reports_legend_fail")}
                    </span>
                  </div>
                )}
                <span class="px-2 py-0.5 rounded-full badge-accent font-bold text-[10px] tabular-nums">
                  {periodDownloads} {lang === "en" ? "total" : "درخواست"}
                </span>
              </div>
            </div>

            <div class="relative h-32 pt-4">
              <div class="absolute inset-x-0 top-4 bottom-5 flex flex-col justify-between pointer-events-none">
                <div class="border-t border-dashed border-[var(--border-subtle)]" />
                <div class="border-t border-dashed border-[var(--border-subtle)]" />
                <div class="border-t border-[var(--border-subtle)]" />
              </div>
              <div class="relative flex items-end gap-1 h-full">
                {bars.map((bar, idx) => {
                  const hPct = bar.count > 0 ? Math.max(18, Math.round((bar.count / maxV) * 100)) : 6;
                  const okRatio = bar.count > 0 ? (bar.completed / bar.count) * 100 : 100;
                  const failRatio = bar.count > 0 ? Math.max(0, 100 - okRatio) : 0;
                  const isSelected = selectedKey === bar.key;
                  const isPeak = bar.count > 0 && peakBar?.key === bar.key;
                  const showLabel =
                    !showTicksSparse ||
                    idx === 0 ||
                    idx === bars.length - 1 ||
                    idx % 5 === 0 ||
                    isSelected ||
                    isPeak;

                  return (
                    <button
                      key={bar.key}
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setSelectedKey(isSelected ? null : bar.key);
                      }}
                      class="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1 focus:outline-none"
                    >
                      <div class="flex-1 w-full flex flex-col items-center justify-end">
                        {bar.count > 0 && (!showTicksSparse || isPeak || isSelected || bar.count === maxV) && (
                          <span class="text-[8.5px] font-extrabold text-[var(--accent)] leading-none mb-0.5 tabular-nums">
                            {bar.count}
                          </span>
                        )}
                        <div
                          class={`w-full max-w-[28px] mx-auto rounded-t-xl overflow-hidden flex flex-col justify-end transition-all ${
                            bar.count === 0 && !isSelected
                              ? "opacity-25"
                              : isSelected
                                ? "ring-2 ring-offset-1 ring-offset-[var(--bg-card)] ring-[var(--accent)]"
                                : ""
                          }`}
                          style={{ height: `${hPct}%` }}
                        >
                          {bar.count === 0 ? (
                            <div
                              class="w-full h-full"
                              style={{ backgroundColor: "var(--accent)" }}
                            />
                          ) : (
                            <>
                              {failRatio > 0 && (
                                <div
                                  class="w-full"
                                  style={{
                                    height: `${failRatio}%`,
                                    backgroundColor: "var(--status-danger)",
                                  }}
                                />
                              )}
                              {okRatio > 0 && (
                                <div
                                  class="w-full"
                                  style={{
                                    height: `${okRatio}%`,
                                    background: isSelected
                                      ? "var(--status-warning)"
                                      : isPeak
                                        ? "linear-gradient(180deg, var(--status-success) 0%, var(--accent) 100%)"
                                        : "linear-gradient(180deg, var(--accent) 0%, var(--status-info) 100%)",
                                  }}
                                />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                      <span class="text-[8.5px] h-3 leading-3 text-[var(--text-secondary)] truncate max-w-full tabular-nums">
                        {showLabel ? bar.label : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Drill-Down Panel for Tapped Bar */}
            {selectedBar && (
              <div class="inset-box rounded-2xl p-2.5 flex items-center justify-between gap-2 text-[11px] anim-pop">
                <div class="min-w-0 space-y-0.5">
                  <div class="font-bold text-[var(--text-primary)] truncate">{selectedBar.fullLabel}</div>
                  <div class="flex items-center gap-2 flex-wrap text-[10px] text-[var(--text-secondary)] tabular-nums">
                    <span class="text-status-success font-bold">
                      {selectedBar.completed} {t("reports_legend_ok")}
                    </span>
                    {selectedBar.failed > 0 && (
                      <span class="text-status-danger font-bold">
                        {selectedBar.failed} {t("reports_legend_fail")}
                      </span>
                    )}
                    {selectedBar.bytes > 0 && (
                      <span dir="ltr" class="font-semibold">
                        {fmtBytes(selectedBar.bytes)}
                      </span>
                    )}
                    {selectedBar.topPlatform && (
                      <span class="uppercase font-bold text-[var(--accent)]">{selectedBar.topPlatform}</span>
                    )}
                  </div>
                </div>
                {selectedBar.isoDate && selectedBar.count > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onViewDayInArchive(selectedBar.isoDate!);
                    }}
                    class="badge-accent px-2.5 py-1.5 rounded-xl text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <span>{t("reports_view_day_jobs")}</span>
                    <ExternalLink size={10} />
                  </button>
                )}
              </div>
            )}

            <div class="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-secondary)] tabular-nums">
              <span>
                {t("reports_daily_avg")}: <b class="text-[var(--text-primary)]">{avgDaily}</b>
              </span>
              {peakBar && peakBar.count > 0 && (
                <span>
                  {t("reports_peak_day")}:{" "}
                  <b class="text-status-success">
                    {peakBar.fullLabel} ({peakBar.count})
                  </b>
                </span>
              )}
            </div>
          </div>

          {/* Media Format Ratio Stacked Bar (Server-Computed for Period) */}
          {ratio && ratioTotal > 0 && (() => {
            const vPct = Math.round((ratio.video / ratioTotal) * 100);
            const aPct = Math.round((ratio.audio / ratioTotal) * 100);
            const iPct = Math.max(0, 100 - vPct - aPct);
            return (
              <div class="glass-card rounded-3xl p-4 space-y-2.5">
                <div class="text-xs font-bold text-[var(--text-primary)]">{t("lib_ratio_title")}</div>
                <div class="h-2.5 w-full rounded-full overflow-hidden flex bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
                  {vPct > 0 && <div class="h-full bg-status-info" style={{ width: `${vPct}%` }} />}
                  {aPct > 0 && <div class="h-full bg-brand-music" style={{ width: `${aPct}%` }} />}
                  {iPct > 0 && <div class="h-full bg-status-warning" style={{ width: `${iPct}%` }} />}
                </div>
                <div class="flex items-center justify-between text-[10.5px] font-bold tabular-nums">
                  <span class="text-status-info">{t("lib_type_video")} {vPct}%</span>
                  <span class="text-brand-music">{t("lib_type_audio")} {aPct}%</span>
                  <span class="text-status-warning">{t("lib_type_image")} {iPct}%</span>
                </div>
              </div>
            );
          })()}

          {/* Top Output Formats & Peak Hour (Server-Computed for Period) */}
          {topFormats.length > 0 && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold">{t("reports_formats_title")}</span>
                {userReport.period_peak_hour && (
                  <span dir="ltr" class="px-2 py-0.5 rounded-full badge-info text-[10px] font-bold inline-flex items-center gap-1 tabular-nums">
                    <Clock size={10} />
                    <span>{userReport.period_peak_hour}</span>
                  </span>
                )}
              </div>
              <div class="flex flex-wrap gap-1.5">
                {topFormats.map((item) => {
                  const pct = periodDownloads > 0 ? Math.round((item.count / periodDownloads) * 100) : 0;
                  return (
                    <span
                      key={item.format}
                      class="px-2.5 py-1 rounded-full inset-box text-[10.5px] font-bold inline-flex items-center gap-1.5 tabular-nums"
                    >
                      <span>{FORMAT_LABELS[item.format] || item.format}</span>
                      <span class="text-[var(--accent)]">{pct}%</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Period Top Platforms Breakdown */}
          {topPlatforms.length > 0 && (() => {
            const totalPlatformCount = Math.max(1, topPlatforms.reduce((acc, x) => acc + x.count, 0));
            const maxP = Math.max(1, ...topPlatforms.map((x) => x.count));
            return (
              <div class="glass-card rounded-3xl p-4 space-y-2.5">
                <div class="text-xs font-bold text-[var(--text-primary)]">{t("reports_platforms_title")}</div>
                {topPlatforms.slice(0, 6).map((pl) => {
                  const wPct = Math.max(12, Math.round((pl.count / maxP) * 100));
                  const sharePct = Math.round((pl.count / totalPlatformCount) * 100);
                  return (
                    <div key={pl.platform} class="space-y-1 text-[11px]">
                      <div dir="ltr" class="flex items-center justify-between font-bold">
                        <span class="flex items-center gap-2 uppercase">
                          <PlatformBrandTile platform={pl.platform} sizeClass="w-5 h-5" radiusClass="rounded-lg" iconSize={11} />
                          <span>{pl.platform}</span>
                        </span>
                        <span class="text-[var(--text-secondary)] tabular-nums">
                          {pl.count}× ({sharePct}%) · {fmtBytes(pl.bytes)}
                        </span>
                      </div>
                      <div class="h-1.5 w-full rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
                        <div class="h-full rounded-full" style={{ width: `${wPct}%`, backgroundColor: "var(--accent)" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Badges Grid with Earned Counter Header */}
          <div class="space-y-2">
            <div class="flex items-center justify-between px-1 text-xs font-bold">
              <span class="flex items-center gap-1.5">
                <Award size={14} class="text-status-warning" />
                <span>{t("account_badges_title")}</span>
              </span>
              <span dir="ltr" class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-extrabold tabular-nums">
                {userReport.badges.filter((b) => b.earned).length}/{userReport.badges.length}
              </span>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              {userReport.badges.map((b) => (
                <BadgeCard key={b.id} badge={b} lang={lang} />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

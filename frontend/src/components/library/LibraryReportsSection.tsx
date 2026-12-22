import { useState } from "preact/hooks";
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  HardDrive,
  Moon,
  Sun,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-preact";
import { IosTile, type IosTileColor } from "../IosTile";
import { PlatformBrandTile } from "../PlatformThumb";
import { StoryCardModal } from "../StoryCardModal";
import { ReportsAnalyticsTab } from "./ReportsAnalyticsTab";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { cleanProviderName, fmtBytes } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type {
  MePayload,
  ProviderItem,
  ReportsHubPlatformRow,
  UserReportPayload,
  UserReportsHubPayload,
  WheelQuestItem,
} from "../../types";

type HubTab = "today" | "yesterday" | "weekly" | "monthly" | "analytics";

interface Props {
  me: MePayload | null;
  providers: ProviderItem[];
  userReport: UserReportPayload | null;
  reportsHub: UserReportsHubPayload | null;
  reportDays: "1" | "7" | "14" | "30";
  monthOffset: number;
  weeklyQuests?: WheelQuestItem[];
  lang: Lang;
  onChangeDays: (days: "1" | "7" | "14" | "30") => void;
  onChangeMonthOffset: (offset: number) => void;
  onViewDayInArchive: (isoDate: string) => void;
  onFilterPlatformInArchive?: (platformId: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export interface LogoBarItem {
  key: string;
  label: string;
  fullLabel: string;
  isoDate?: string;
  count: number;
  completed?: number;
  failed?: number;
  bytes: number;
  topPlatform: string | null;
}

export function PlatformLogoBarChart({
  bars,
  providers,
  lang,
  angledLabels = false,
  barWidthClass = "w-4",
  selectedKey,
  onSelect,
  onViewDayInArchive,
}: {
  bars: LogoBarItem[];
  providers: ProviderItem[];
  lang: Lang;
  angledLabels?: boolean;
  barWidthClass?: string;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onViewDayInArchive?: (isoDate: string) => void;
}) {
  const useBytes = bars.some((b) => b.bytes > 0);
  const hasAnyData = bars.some((b) => (useBytes ? b.bytes : b.count) > 0);
  const maxVal = Math.max(1, ...bars.map((b) => (useBytes ? b.bytes : b.count)));
  const midLabel = useBytes
    ? fmtBytes(Math.round(maxVal / 2))
    : maxVal >= 2
      ? String(Math.round(maxVal / 2))
      : "";
  const bottomPadClass = angledLabels ? "pb-10" : "pb-7";
  const selectedIdx = bars.findIndex((b) => b.key === selectedKey);
  const selectedBar = selectedIdx >= 0 ? bars[selectedIdx] : null;
  const tooltipOnRight = selectedIdx >= 0 && selectedIdx < bars.length / 2;
  const provColor = (pid: string | null) =>
    pid ? providers.find((p) => p.platform_id === pid)?.accent_color : undefined;
  const provName = (pid: string | null) => {
    if (!pid) return "";
    const found = providers.find((p) => p.platform_id === pid);
    return found ? cleanProviderName(found.display_name) : pid.toUpperCase();
  };

  return (
    <div
      class="space-y-2.5"
      onClick={() => {
        if (selectedKey !== null) onSelect(null);
      }}
    >
      <div dir="ltr" class="flex items-stretch gap-1.5">
        <div
          class={`flex flex-col justify-between text-[9px] leading-none font-medium text-[var(--text-secondary)] tabular-nums ${bottomPadClass} pt-6 shrink-0 text-right whitespace-nowrap ${
            useBytes ? "min-w-[34px]" : "min-w-[14px]"
          }`}
        >
          <span>{useBytes ? fmtBytes(maxVal) : maxVal}</span>
          <span>{midLabel}</span>
          <span>{useBytes ? "0 B" : "0"}</span>
        </div>

        <div class="relative flex-1 min-w-0">
          <div
            class={`absolute inset-x-0 top-6 ${
              angledLabels ? "bottom-10" : "bottom-7"
            } flex flex-col justify-between pointer-events-none`}
          >
            <div class="border-t border-dashed border-[var(--border-subtle)]" />
            <div class="border-t border-dashed border-[var(--border-subtle)]" />
            <div class="border-t border-[var(--border-subtle)]" />
            {!hasAnyData && (
              <div class="absolute inset-0 flex items-center justify-center">
                <span class="px-3 py-1 rounded-full inset-box text-[10px] font-semibold text-[var(--text-secondary)]">
                  {lang === "en" ? "No downloads in this period yet" : "هنوز دانلودی در این بازه ثبت نشده"}
                </span>
              </div>
            )}
          </div>

          {selectedBar && (
            <div
              dir={lang === "en" ? "ltr" : "rtl"}
              class={`absolute top-2 z-20 min-w-[148px] max-w-[195px] rounded-2xl glass-card px-3 py-2 text-[10.5px] leading-relaxed shadow-lg anim-pop ${
                tooltipOnRight ? "right-1" : "left-1"
              }`}
              style={{ background: "var(--bg-modal)" }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(null);
              }}
            >
              <div class="font-bold text-[var(--text-primary)] flex items-center justify-between gap-2">
                <span class="truncate">
                  {lang === "en" ? "Slot" : "بازه"}:{" "}
                  <span dir="ltr" class="tabular-nums">{selectedBar.label}</span>
                </span>
              </div>
              <div class="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span>{lang === "en" ? "Downloads:" : "تعداد:"}</span>
                <span class="font-extrabold text-[var(--accent)] tabular-nums">
                  {selectedBar.count} {lang === "en" ? "DL" : "دانلود"}
                </span>
              </div>
              {selectedBar.bytes > 0 && (
                <div class="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                  <span>{lang === "en" ? "Volume:" : "حجم:"}</span>
                  <span dir="ltr" class="font-extrabold text-status-info tabular-nums">
                    {fmtBytes(selectedBar.bytes)}
                  </span>
                </div>
              )}
              {selectedBar.topPlatform && (
                <div class="flex items-center justify-between gap-2 pt-0.5 text-[var(--text-secondary)]">
                  <span>{lang === "en" ? "Top:" : "سرویس غالب:"}</span>
                  <span dir="ltr" class="inline-flex items-center gap-1 font-bold text-[var(--text-primary)] min-w-0">
                    <PlatformBrandTile
                      platform={selectedBar.topPlatform}
                      accentColor={provColor(selectedBar.topPlatform)}
                      sizeClass="w-3.5 h-3.5"
                      radiusClass="rounded-[4px]"
                      iconSize={8}
                    />
                    <span class="truncate max-w-[80px]">{provName(selectedBar.topPlatform)}</span>
                  </span>
                </div>
              )}
              {selectedBar.isoDate && selectedBar.count > 0 && onViewDayInArchive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    hapticImpact("light");
                    onViewDayInArchive(selectedBar.isoDate!);
                  }}
                  class="mt-1.5 w-full badge-accent py-1 rounded-xl text-[9.5px] font-bold inline-flex items-center justify-center gap-1"
                >
                  <span>{lang === "en" ? "View in Archive" : "مشاهده در آرشیو"}</span>
                  <ExternalLink size={9} />
                </button>
              )}
            </div>
          )}

          <div class={`relative flex items-end ${angledLabels ? "gap-1 h-48" : "gap-1.5 h-44"} pt-6`}>
            {bars.map((bar) => {
              const metric = useBytes ? bar.bytes : bar.count;
              const hPct = metric > 0 ? Math.max(12, Math.round((metric / maxVal) * 100)) : 0;
              const isSelected = metric > 0 && selectedKey === bar.key;
              return (
                <button
                  key={bar.key}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (metric === 0) {
                      if (selectedKey !== null) onSelect(null);
                      return;
                    }
                    hapticImpact("light");
                    onSelect(isSelected ? null : bar.key);
                  }}
                  class={`flex-1 min-w-0 flex flex-col items-center justify-end h-full focus:outline-none ${
                    metric === 0 ? "cursor-default" : "cursor-pointer"
                  }`}
                >
                  <div class="flex-1 w-full flex flex-col items-center justify-end gap-1.5">
                    {metric > 0 && bar.topPlatform && (
                      <span
                        title={provName(bar.topPlatform)}
                        class="shrink-0 transition-transform active:scale-95"
                      >
                        <PlatformBrandTile
                          platform={bar.topPlatform}
                          accentColor={provColor(bar.topPlatform)}
                          sizeClass="w-4 h-4"
                          radiusClass="rounded-[5px]"
                          iconSize={10}
                        />
                      </span>
                    )}
                    <div
                      class={`${barWidthClass} rounded-full transition-all ${
                        metric === 0
                          ? "opacity-25 bg-[var(--text-secondary)]"
                          : isSelected
                            ? "ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-card)] shadow-md"
                            : ""
                      }`}
                      style={{
                        height: metric === 0 ? "4px" : `${hPct}%`,
                        minHeight: metric === 0 ? "4px" : "10px",
                        background:
                          metric === 0
                            ? undefined
                            : "linear-gradient(180deg, var(--accent) 0%, var(--status-info) 100%)",
                      }}
                    />
                  </div>
                  {angledLabels ? (
                    <span class="relative h-10 w-full flex items-start justify-center pt-1.5 overflow-visible">
                      <span class="block text-[8.5px] leading-none font-semibold text-[var(--text-secondary)] tabular-nums whitespace-nowrap -rotate-45 origin-top-right -translate-x-1">
                        {bar.label}
                      </span>
                    </span>
                  ) : (
                    <span class="h-6 mt-1 flex items-center justify-center text-[8.5px] font-semibold text-[var(--text-secondary)] tabular-nums truncate max-w-full">
                      {bar.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function PlatformBreakdownGrid({
  rows,
  providers,
  title,
  lang,
  onSelectPlatform,
}: {
  rows: ReportsHubPlatformRow[];
  providers: ProviderItem[];
  title: string;
  lang: Lang;
  onSelectPlatform?: (platformId: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
        <div class="text-[11px] font-bold text-[var(--text-secondary)]">{title}</div>
        <div class="inset-box rounded-2xl py-4 text-center text-[11px] text-[var(--text-secondary)]">
          {lang === "en" ? "No downloads in this period." : "در این بازه دانلودی ثبت نشده است."}
        </div>
      </div>
    );
  }

  return (
    <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
      <div class="text-[11px] font-bold text-[var(--text-secondary)]">{title}</div>
      <div dir="ltr" class="grid grid-cols-2 gap-2">
        {rows.slice(0, 8).map((pl) => {
          const found = providers.find((p) => p.platform_id === pl.platform);
          const label = found ? cleanProviderName(found.display_name) : pl.platform.toUpperCase();
          return (
            <button
              key={pl.platform}
              type="button"
              onClick={() => {
                if (onSelectPlatform) {
                  hapticImpact("light");
                  onSelectPlatform(pl.platform);
                }
              }}
              class={`inset-box rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2 text-[10.5px] min-w-0 text-left ${
                onSelectPlatform ? "transition active:scale-[0.97]" : ""
              }`}
            >
              <span class="flex items-center gap-1.5 min-w-0">
                <PlatformBrandTile
                  platform={pl.platform}
                  accentColor={found?.accent_color}
                  sizeClass="w-5 h-5"
                  radiusClass="rounded-md"
                  iconSize={11}
                />
                <span class="font-bold truncate text-[var(--text-primary)]">{label}</span>
              </span>
              <span class="font-extrabold text-[var(--accent)] tabular-nums shrink-0">
                {pl.bytes > 0 ? fmtBytes(pl.bytes) : `${pl.count}×`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MetricRow({
  color,
  icon: Icon,
  label,
  value,
  valueClass = "text-[var(--text-primary)]",
}: {
  color: IosTileColor;
  icon: typeof Zap;
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div class="flex items-center justify-between gap-2 text-[12.5px] py-0.5">
      <span class="flex items-center gap-2.5 text-[var(--text-secondary)] font-semibold min-w-0">
        <IosTile color={color} icon={Icon} size={13} compact solid />
        <span class="truncate">{label}</span>
      </span>
      <span dir="ltr" class={`font-extrabold tabular-nums shrink-0 ${valueClass}`}>
        {value}
      </span>
    </div>
  );
}

export function LibraryReportsSection({
  me,
  providers,
  userReport,
  reportsHub,
  reportDays,
  monthOffset,
  weeklyQuests = [],
  lang,
  onChangeMonthOffset,
  onViewDayInArchive,
  onFilterPlatformInArchive,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [hubTab, setHubTab] = useState<HubTab>("today");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [exportCsvBusy, setExportCsvBusy] = useState(false);

  async function handleExportCsv() {
    if (exportCsvBusy) return;
    setExportCsvBusy(true);
    hapticImpact("light");
    try {
      const qs =
        hubTab === "monthly"
          ? `month_offset=${monthOffset}`
          : `days=${hubTab === "today" || hubTab === "yesterday" ? "1" : hubTab === "weekly" ? "7" : reportDays}`;
      const filename =
        hubTab === "monthly" ? `mediapulse_month_${monthOffset}.csv` : `mediapulse_history_${hubTab}.csv`;
      const blob = await api.downloadBlob(`/api/user/reports/export.csv?${qs}`);
      triggerBlobDownload(blob, filename);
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

  const tabs: { id: HubTab; label: string; icon: typeof Sun; color: IosTileColor }[] = [
    { id: "today", label: lang === "en" ? "Daily" : "روزانه", icon: Sun, color: "amber" },
    { id: "yesterday", label: lang === "en" ? "Night" : "شبانه", icon: Moon, color: "indigo" },
    { id: "weekly", label: lang === "en" ? "Weekly" : "هفتگی", icon: BarChart3, color: "blue" },
    { id: "monthly", label: lang === "en" ? "Month" : "ماهانه", icon: Calendar, color: "cyan" },
    { id: "analytics", label: lang === "en" ? "Insights" : "تحلیل", icon: TrendingUp, color: "green" },
  ];

  return (
    <div class="space-y-3 anim-fade-up">
      {/* Top 5-Tab Remna-Hub-Style Icon Segmented Bar + Actions */}
      <div class="glass-card rounded-3xl p-1.5 space-y-2">
        <div class="grid grid-cols-5 gap-1">
          {tabs.map((item) => {
            const active = hubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSelectedKey(null);
                  setHubTab(item.id);
                }}
                class={`rounded-2xl py-2 px-0.5 flex flex-col items-center gap-1.5 transition text-[10px] font-bold ${
                  active
                    ? "ios-segment-active text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
                }`}
              >
                <IosTile color={item.color} icon={item.icon} size={13} compact solid />
                <span class="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div class="flex items-center justify-between gap-2 px-2 pb-1 pt-1.5 border-t border-[var(--border-subtle)]">
          <span class="text-[11px] font-bold text-[var(--text-secondary)] truncate">
            {t("report_title")}
          </span>
          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={exportCsvBusy}
              onClick={handleExportCsv}
              class="badge-info py-1 px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Download size={10} />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleOpenStoryCard}
              class="badge-accent py-1 px-2.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1"
            >
              <Award size={10} />
              <span>{t("story_card_btn")}</span>
            </button>
          </div>
        </div>
      </div>

      <StoryCardModal
        open={storyOpen}
        me={me}
        report={userReport}
        lang={lang}
        onClose={() => setStoryOpen(false)}
        onNotify={onNotify}
      />

      {!reportsHub ? (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="h-28 rounded-2xl anim-shimmer" />
          <div class="h-36 rounded-2xl anim-shimmer" />
        </div>
      ) : hubTab === "today" || hubTab === "yesterday" ? (() => {
        const dayData = hubTab === "today" ? reportsHub.today : reportsHub.yesterday;
        const fc = reportsHub.analytics.forecast;
        const bars: LogoBarItem[] = dayData.slots_2h.map((s) => ({
          key: `${hubTab}-${s.label}`,
          label: s.label,
          fullLabel: `${dayData.date_label} - ${s.label}`,
          isoDate: dayData.iso_date,
          count: s.count,
          completed: s.completed,
          failed: s.failed,
          bytes: s.bytes,
          topPlatform: s.top_platform,
        }));
        return (
          <div class="glass-card rounded-3xl p-4 space-y-3.5 anim-fade-up">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <IosTile
                  color={hubTab === "today" ? "amber" : "indigo"}
                  icon={hubTab === "today" ? Sun : Moon}
                  size={14}
                  compact
                  solid
                />
                <span class="font-extrabold text-[13px] truncate">
                  {hubTab === "today"
                    ? (lang === "en" ? "Daily Report" : "گزارش روزانه")
                    : (lang === "en" ? "Nightly Report (Yesterday)" : "گزارش شبانه (دیروز)")}
                </span>
              </div>
              <span dir="ltr" class="text-[10.5px] font-bold text-[var(--text-secondary)] tabular-nums shrink-0">
                {dayData.date_label}
              </span>
            </div>

            <div class="space-y-2 pt-1">
              <MetricRow
                color="amber"
                icon={Zap}
                label={lang === "en" ? "Total downloads:" : "تعداد دانلود:"}
                value={`${dayData.count}`}
                valueClass="text-[var(--accent)]"
              />
              <MetricRow
                color="green"
                icon={CheckCircle2}
                label={lang === "en" ? "Completed:" : "دانلود موفق:"}
                value={`${dayData.completed}`}
                valueClass="text-status-success"
              />
              <MetricRow
                color="blue"
                icon={HardDrive}
                label={lang === "en" ? "Total volume:" : "حجم دانلودشده:"}
                value={dayData.bytes > 0 ? fmtBytes(dayData.bytes) : "0 B"}
                valueClass="text-status-info"
              />
              {hubTab === "today" && (
                <MetricRow
                  color="cyan"
                  icon={Clock}
                  label={lang === "en" ? "Quota remaining:" : "سهمیه باقی‌مانده امروز:"}
                  value={fc.remaining_today === null ? (lang === "en" ? "Unlimited" : "نامحدود") : `${fc.remaining_today}`}
                  valueClass="text-status-warning"
                />
              )}
            </div>

            <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                {hubTab === "today"
                  ? (lang === "en" ? "Hourly activity (today):" : "نمودار مصرف ساعتی امروز (24 ساعت):")
                  : (lang === "en" ? "Hourly activity (yesterday):" : "نمودار مصرف ساعتی دیشب (24 ساعت):")}
              </div>
              <PlatformLogoBarChart
                bars={bars}
                providers={providers}
                lang={lang}
                angledLabels
                barWidthClass="w-3.5"
                selectedKey={selectedKey}
                onSelect={setSelectedKey}
                onViewDayInArchive={onViewDayInArchive}
              />
            </div>

            <PlatformBreakdownGrid
              rows={dayData.platforms}
              providers={providers}
              title={lang === "en" ? "Platform breakdown:" : "تفکیک مصرف سرویس‌ها:"}
              lang={lang}
              onSelectPlatform={onFilterPlatformInArchive}
            />
          </div>
        );
      })() : hubTab === "weekly" ? (() => {
        const wk = reportsHub.weekly;
        const bars: LogoBarItem[] = wk.days.map((d) => ({
          key: d.iso_date,
          label: lang === "en" ? d.short_en : d.short_fa,
          fullLabel: lang === "en" ? d.full_en : d.full_fa,
          isoDate: d.iso_date,
          count: d.count,
          completed: d.completed,
          failed: d.failed,
          bytes: d.bytes,
          topPlatform: d.top_platform,
        }));
        const peakTxt = wk.peak_day
          ? `${lang === "en" ? wk.peak_day.full_en : wk.peak_day.full_fa} (${wk.peak_day.bytes > 0 ? fmtBytes(wk.peak_day.bytes) : `${wk.peak_day.count}×`})`
          : "—";
        return (
          <div class="glass-card rounded-3xl p-4 space-y-3.5 anim-fade-up">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <IosTile color="blue" icon={BarChart3} size={14} compact solid />
                <span class="font-extrabold text-xs truncate">
                  {lang === "en" ? "Weekly Report (Last 7 Days)" : "گزارش جامع 7 روز گذشته"}
                </span>
              </div>
              <span class="text-[10.5px] font-bold text-[var(--text-secondary)] shrink-0">
                {lang === "en" ? "7 days" : "7 روز اخیر"}
              </span>
            </div>

            <div class="space-y-2 pt-1">
              <MetricRow
                color="amber"
                icon={Zap}
                label={lang === "en" ? "Total this week:" : "کل مصرف این هفته:"}
                value={wk.bytes > 0 ? fmtBytes(wk.bytes) : `${wk.count}×`}
                valueClass="text-[var(--accent)]"
              />
              <MetricRow
                color="green"
                icon={CheckCircle2}
                label={lang === "en" ? "Total downloads:" : "تعداد دانلود موفق:"}
                value={`${wk.completed}`}
                valueClass="text-status-success"
              />
              <MetricRow
                color="amber"
                icon={Trophy}
                label={lang === "en" ? "Peak day:" : "پرمصرف‌ترین روز شما:"}
                value={peakTxt}
                valueClass="text-[var(--text-primary)]"
              />
            </div>

            <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                {lang === "en" ? "Weekly chart (last 7 days):" : "نمودار مصرف هفتگی (7 روز اخیر):"}
              </div>
              <PlatformLogoBarChart
                bars={bars}
                providers={providers}
                lang={lang}
                barWidthClass="w-4"
                selectedKey={selectedKey}
                onSelect={setSelectedKey}
                onViewDayInArchive={onViewDayInArchive}
              />
            </div>

            <PlatformBreakdownGrid
              rows={wk.platforms}
              providers={providers}
              title={lang === "en" ? "Platforms in last 7 days:" : "تفکیک مصرف سرویس‌ها در 7 روز گذشته:"}
              lang={lang}
              onSelectPlatform={onFilterPlatformInArchive}
            />
          </div>
        );
      })() : hubTab === "monthly" ? (() => {
        const mo = reportsHub.monthly;
        const bars: LogoBarItem[] = mo.weeks.map((w) => ({
          key: `w-${w.index}`,
          label: lang === "en" ? `W${w.index}` : `هفته ${w.index}`,
          fullLabel: lang === "en" ? `Week ${w.index}` : `هفته ${w.index}`,
          count: w.count,
          completed: w.completed,
          failed: w.failed,
          bytes: w.bytes,
          topPlatform: w.top_platform,
        }));
        return (
          <div class="glass-card rounded-3xl p-4 space-y-3.5 anim-fade-up">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <IosTile color="cyan" icon={Calendar} size={14} compact solid />
                <span class="font-extrabold text-xs truncate">
                  {lang === "en"
                    ? `Monthly Report · ${mo.month_label_en}`
                    : `گزارش جامع ماه ${mo.month_label_fa.split(" ")[0]}`}
                </span>
              </div>
              {mo.is_current && (
                <span class="text-[10px] font-bold text-[var(--text-secondary)] shrink-0">
                  {lang === "en" ? "Current" : "ماه جاری"}
                </span>
              )}
            </div>

            {/* Jalali Month Switcher */}
            <div class="inset-box rounded-full px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSelectedKey(null);
                  onChangeMonthOffset(Math.max(-12, monthOffset - 1));
                }}
                class="px-2.5 py-1 rounded-full badge-muted inline-flex items-center gap-1"
              >
                <ChevronRight size={12} />
                <span>{lang === "en" ? mo.prev_label_en : mo.prev_label_fa}</span>
              </button>
              <span class="font-extrabold text-[var(--text-primary)] tabular-nums">
                {lang === "en" ? mo.month_label_en : mo.month_label_fa}
              </span>
              <button
                type="button"
                disabled={!mo.can_go_next}
                onClick={() => {
                  hapticImpact("light");
                  setSelectedKey(null);
                  onChangeMonthOffset(Math.min(0, monthOffset + 1));
                }}
                class="px-2.5 py-1 rounded-full badge-muted inline-flex items-center gap-1 disabled:opacity-40"
              >
                <span>{lang === "en" ? mo.next_label_en : mo.next_label_fa}</span>
                <ChevronLeft size={12} />
              </button>
            </div>

            <div class="space-y-2">
              <MetricRow
                color="amber"
                icon={Zap}
                label={lang === "en" ? "Total monthly volume:" : "کل مصرف ماهانه اکانت:"}
                value={mo.bytes > 0 ? fmtBytes(mo.bytes) : `${mo.count}×`}
                valueClass="text-[var(--accent)]"
              />
              <MetricRow
                color="green"
                icon={CheckCircle2}
                label={lang === "en" ? "Completed downloads:" : "تعداد دانلود موفق:"}
                value={`${mo.completed}`}
                valueClass="text-status-success"
              />
            </div>

            <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                {lang === "en" ? "Monthly weeks chart:" : "نمودار مصرف هفته‌های ماه:"}
              </div>
              <PlatformLogoBarChart
                bars={bars}
                providers={providers}
                lang={lang}
                barWidthClass="w-6"
                selectedKey={selectedKey}
                onSelect={setSelectedKey}
                onViewDayInArchive={onViewDayInArchive}
              />
            </div>

            <PlatformBreakdownGrid
              rows={mo.platforms}
              providers={providers}
              title={lang === "en" ? "Platform breakdown:" : "تفکیک مصرف سرویس‌ها:"}
              lang={lang}
              onSelectPlatform={onFilterPlatformInArchive}
            />
          </div>
        );
      })() : (
        <ReportsAnalyticsTab
          hub={reportsHub}
          me={me}
          weeklyQuests={weeklyQuests}
          lang={lang}
        />
      )}
    </div>
  );
}

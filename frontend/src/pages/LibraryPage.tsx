import { useEffect, useState } from "preact/hooks";
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarClock,
  Clock,
  CloudUpload,
  Copy,
  Download,
  Flame,
  FolderHeart,
  FolderPlus,
  HardDrive,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
  TrendingUp,
  X,
} from "lucide-preact";
import { BadgeCard } from "../components/BadgeCard";
import { ConfirmActionModal } from "../components/ConfirmActionModal";
import { FloatingAudioPlayer } from "../components/FloatingAudioPlayer";
import { IosTile } from "../components/IosTile";
import { PlatformBrandTile, PlatformThumb } from "../components/PlatformThumb";
import { SearchPillInput } from "../components/SearchPillInput";
import { SheetModal } from "../components/SheetModal";
import { StoryCardModal } from "../components/StoryCardModal";
import { SegmentedBar } from "../components/settings/SettingControls";
import { api } from "../lib/api";
import { triggerBlobDownload } from "../lib/download";
import { cleanMediaTitle, cleanProviderName, fmtBytes, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getInitData, getWebSessionToken, hapticImpact, hapticNotify } from "../lib/telegram";
import type { BadgeSideId } from "../lib/themePresets";
import type {
  DownloadJobItem,
  LibraryCollectionItem,
  MePayload,
  ProviderItem,
  ScheduledPostItem,
  UserReportPayload,
} from "../types";

interface Props {
  me?: MePayload | null;
  jobs: DownloadJobItem[];
  providers: ProviderItem[];
  lang: Lang;
  badgeSide?: BadgeSideId;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const AUDIO_FORMATS = new Set(["mp3", "m4a", "flac", "voice"]);

export function LibraryPage({ me = null, jobs, providers, lang, badgeSide = "auto", onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<"archive" | "collections" | "reports" | "scheduled">("archive");
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [reportDays, setReportDays] = useState<"1" | "7" | "14" | "30">("14");
  const [selectedDay, setSelectedDay] = useState<{ date: string; count: number } | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [mediaFilter, setMediaFilter] = useState<"all" | "video" | "audio" | "image">("all");
  const [sortBy, setSortBy] = useState<"recent" | "size">("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const pageSize = Math.max(5, me?.history_page_size || 20);
  const [visibleLimit, setVisibleLimit] = useState(pageSize);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [downloadingUid, setDownloadingUid] = useState<string | null>(null);
  const [playingJob, setPlayingJob] = useState<DownloadJobItem | null>(null);
  const [queueUids, setQueueUids] = useState<string[]>([]);

  const [collections, setCollections] = useState<LibraryCollectionItem[]>([]);
  const [activeColId, setActiveColId] = useState<number | null>(null);
  const [newColName, setNewColName] = useState("");
  const [colBusy, setColBusy] = useState(false);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<LibraryCollectionItem | null>(null);

  const [schedulingUid, setSchedulingUid] = useState<string | null>(null);
  const [targetChannel, setTargetChannel] = useState("");
  const [delayMin, setDelayMin] = useState("30");
  const [schedBusy, setSchedBusy] = useState(false);
  const [exportCsvBusy, setExportCsvBusy] = useState(false);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostItem[]>([]);
  const [loadedScheduled, setLoadedScheduled] = useState(false);
  const [errorJob, setErrorJob] = useState<DownloadJobItem | null>(null);

  async function loadCollections() {
    try {
      const res = await api.get<{ ok: boolean; collections: LibraryCollectionItem[] }>("/api/user/collections");
      setCollections(res.collections || []);
    } catch {
      // ignore
    }
  }

  async function loadReport(days = Number(reportDays)) {
    try {
      const res = await api.get<{ ok: boolean } & UserReportPayload>(`/api/user/reports?days=${days}`);
      setUserReport(res);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadCollections();
  }, []);

  const activeCol = collections.find((c) => c.id === activeColId) || null;

  const visible = jobs
    .filter((j) => {
      if (activeCol && !activeCol.job_uids.includes(j.job_uid)) return false;
      if (filter !== "all" && j.platform !== filter) return false;
      if (mediaFilter === "audio" && !["audio", "voice"].includes(j.media_type || "") && !AUDIO_FORMATS.has(j.target_format)) {
        return false;
      }
      if (mediaFilter === "video" && !["video", "video_note"].includes(j.media_type || "") && !["mp4", "original"].includes(j.target_format)) {
        return false;
      }
      if (mediaFilter === "image" && !["photo", "animation", "sticker"].includes(j.media_type || "") && !["thumbnail", "storyboard", "gif"].includes(j.target_format)) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const tagHit = (j.tags || []).some((tg) => tg.toLowerCase().includes(q));
        return tagHit || (j.title || "").toLowerCase().includes(q) || (j.source_url || "").toLowerCase().includes(q);
      }
      return true;
    })
    .sort((a, b) => (sortBy === "size" ? (b.file_size_bytes || 0) - (a.file_size_bytes || 0) : 0));

  function playNextInQueue() {
    if (!playingJob || queueUids.length === 0) return;
    const idx = queueUids.indexOf(playingJob.job_uid);
    const nextUid = idx >= 0 && idx + 1 < queueUids.length ? queueUids[idx + 1] : null;
    if (!nextUid) {
      setQueueUids([]);
      return;
    }
    const nextJob = jobs.find((j) => j.job_uid === nextUid && isPlayableMedia(j));
    if (nextJob) {
      setPlayingJob(nextJob);
    } else {
      setQueueUids([]);
    }
  }

  async function loadScheduled() {
    try {
      const res = await api.get<{ ok: boolean; posts: ScheduledPostItem[] }>("/api/user/scheduled-posts");
      setScheduledPosts(res.posts || []);
      setLoadedScheduled(true);
    } catch {
      // ignore
    }
  }

  function isPlayableMedia(job: DownloadJobItem): boolean {
    if (!job.has_file_id) return false;
    return (
      job.media_type === "audio" ||
      job.media_type === "voice" ||
      job.media_type === "video" ||
      AUDIO_FORMATS.has(job.target_format)
    );
  }

  function buildStreamUrl(jobUid: string): string {
    const initData = getInitData();
    const webToken = getWebSessionToken();
    const authQ = initData ? `initData=${encodeURIComponent(initData)}` : `webToken=${encodeURIComponent(webToken)}`;
    return `/api/user/jobs/${jobUid}/stream?${authQ}`;
  }

  async function resend(jobUid: string) {
    setSendingUid(jobUid);
    hapticImpact("light");
    try {
      await api.post(`/api/user/jobs/${jobUid}/resend`);
      hapticNotify("success");
      onNotify(t("resend_ok"));
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSendingUid(null);
    }
  }

  async function exportCloud(jobUid: string) {
    hapticImpact("light");
    try {
      const res = await api.post<{ download_url: string }>(`/api/user/jobs/${jobUid}/export`);
      if (res.download_url) {
        await navigator.clipboard.writeText(res.download_url).catch(() => {});
      }
      hapticNotify("success");
      onNotify(t("export_copied"));
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function downloadJobFile(job: DownloadJobItem) {
    if (downloadingUid) return;
    setDownloadingUid(job.job_uid);
    hapticImpact("light");
    try {
      const blob = await api.downloadBlob(`/api/user/jobs/${job.job_uid}/stream`);
      const ext =
        job.target_format && job.target_format !== "original"
          ? job.target_format
          : job.media_type === "audio" || job.media_type === "voice"
            ? "mp3"
            : job.media_type === "photo"
              ? "jpg"
              : "mp4";
      const safeTitle = (cleanMediaTitle(job.title) || job.job_uid).replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
      triggerBlobDownload(blob, `${safeTitle}.${ext}`);
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setDownloadingUid(null);
    }
  }

  async function submitSchedule() {
    if (!schedulingUid || !targetChannel.trim() || schedBusy) return;
    setSchedBusy(true);
    try {
      await api.post("/api/user/scheduled-posts", {
        target_chat_id: targetChannel.trim(),
        job_uid: schedulingUid,
        delay_minutes: Math.max(1, Number(delayMin) || 30),
      });
      setSchedulingUid(null);
      hapticNotify("success");
      onNotify(t("schedule_ok"));
      loadScheduled();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSchedBusy(false);
    }
  }

  async function createCollection() {
    const clean = newColName.trim();
    if (!clean || colBusy) return;
    setColBusy(true);
    try {
      const res = await api.post<{ collection: LibraryCollectionItem }>("/api/user/collections", {
        name: clean,
      });
      setNewColName("");
      setActiveColId(res.collection.id);
      loadCollections();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setColBusy(false);
    }
  }

  async function deleteCollection(col: LibraryCollectionItem) {
    if (colBusy) return;
    setColBusy(true);
    try {
      await api.del(`/api/user/collections/${col.id}`);
      if (activeColId === col.id) setActiveColId(null);
      setConfirmDeleteCol(null);
      hapticNotify("success");
      onNotify(lang === "en" ? "Collection deleted." : "کالکشن حذف شد.");
      loadCollections();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setColBusy(false);
    }
  }

  async function cancelSchedule(postId: number) {
    try {
      await api.del(`/api/user/scheduled-posts/${postId}`);
      loadScheduled();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <IosTile color="blue" icon={FolderHeart} size={15} />
          <h2 class="font-bold text-sm truncate">{t("library_title")}</h2>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          class="w-9 h-9 rounded-2xl glass-card text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center justify-center shrink-0 transition"
          aria-label="Refresh"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Icon Segmented Control (Screenshot 2 style) */}
      <div class="glass-card rounded-3xl p-1.5 grid grid-cols-4 gap-1">
        {(
          [
            ["archive", t("lib_tab_archive"), FolderHeart, "blue"],
            ["collections", t("lib_tab_collections"), ListMusic, "violet"],
            ["reports", t("lib_tab_reports"), BarChart3, "amber"],
            ["scheduled", t("lib_tab_scheduled"), CalendarClock, "green"],
          ] as const
        ).map(([id, label, Icon, color]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSection(id);
              if (id === "scheduled" && !loadedScheduled) loadScheduled();
              if (id === "reports" && !userReport) loadReport();
            }}
            class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1 transition text-[10px] font-bold ${
              section === id ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
            }`}
          >
            <IosTile color={color} icon={Icon} size={13} />
            <span class="truncate max-w-full">{label}</span>
          </button>
        ))}
      </div>

      {section === "reports" && (
        <div class="space-y-3 anim-fade-up">
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="amber" icon={BarChart3} size={14} />
              <span>{t("report_title")}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exportCsvBusy}
                onClick={async () => {
                  if (exportCsvBusy) return;
                  setExportCsvBusy(true);
                  try {
                    const blob = await api.downloadBlob("/api/user/reports/export.csv");
                    triggerBlobDownload(blob, "mediapulse_history.csv");
                  } catch (err) {
                    hapticNotify("error");
                    onNotify((err as Error).message, true);
                  } finally {
                    setExportCsvBusy(false);
                  }
                }}
                class="badge-info py-2 px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                <Download size={13} />
                <span>{t("report_csv_btn")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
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
                }}
                class="badge-accent py-2 px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Award size={13} />
                <span>{t("story_card_btn")}</span>
              </button>
            </div>

            {/* Period Switcher (Today | 7d | 14d | 30d) */}
            <SegmentedBar<"1" | "7" | "14" | "30">
              compact
              value={reportDays}
              onChange={(d) => {
                setReportDays(d);
                setSelectedDay(null);
                loadReport(Number(d));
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
              {/* 4 KPI Summary Cards (2x2 clean grid) */}
              {(() => {
                const cutoffMs = Date.now() - Number(reportDays) * 86_400_000;
                const periodJobs = jobs.filter((j) => {
                  const ts = new Date(j.created_at).getTime();
                  return Number.isNaN(ts) || ts >= cutoffMs;
                });
                const sizedJobs = periodJobs.filter((j) => (j.file_size_bytes || 0) > 0);
                const avgBytes = sizedJobs.length
                  ? Math.round(sizedJobs.reduce((acc, j) => acc + (j.file_size_bytes || 0), 0) / sizedJobs.length)
                  : 0;
                const largestBytes = sizedJobs.reduce((m, j) => Math.max(m, j.file_size_bytes || 0), 0);
                return (
                  <div class="grid grid-cols-2 gap-2.5">
                    <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_total_success")}</div>
                        <div class="font-bold text-base tabular-nums mt-0.5">
                          {userReport.period_completed ?? userReport.completed_downloads}
                        </div>
                      </div>
                      <IosTile color="green" icon={Download} size={14} />
                    </div>
                    <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_traffic")}</div>
                        <div dir="ltr" class="font-bold text-sm text-[var(--accent)] tabular-nums mt-0.5">
                          {fmtBytes(userReport.period_bytes ?? userReport.total_bytes)}
                        </div>
                      </div>
                      <IosTile color="blue" icon={TrendingUp} size={14} />
                    </div>
                    <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_rate")}</div>
                        <div class="font-bold text-sm text-status-success tabular-nums mt-0.5">
                          {userReport.success_rate_pct}% · {userReport.streak_best}d
                        </div>
                      </div>
                      <IosTile color="amber" icon={Flame} size={14} />
                    </div>
                    <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="text-[10.5px] text-[var(--text-secondary)]">{t("reports_avg_size")}</div>
                        <div dir="ltr" class="font-bold text-sm tabular-nums mt-0.5">
                          {avgBytes > 0 ? fmtBytes(avgBytes) : "—"}
                        </div>
                        {largestBytes > 0 && (
                          <div dir="ltr" class="text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                            {t("reports_largest_file")}: {fmtBytes(largestBytes)}
                          </div>
                        )}
                      </div>
                      <IosTile color="violet" icon={HardDrive} size={14} />
                    </div>
                  </div>
                );
              })()}

              {/* Upgraded Daily Activity Bar Chart with Peak & Daily Avg Footer */}
              {(() => {
                const series = userReport.daily_series || [];
                const maxV = Math.max(1, ...series.map((d) => d.count));
                const totalSeries = series.reduce((acc, d) => acc + d.count, 0);
                const avgDaily = series.length > 0 ? (totalSeries / series.length).toFixed(1) : "0";
                const peakPt = series.reduce(
                  (best, d) => (d.count > best.count ? d : best),
                  series[0] || { date: "", count: 0 },
                );
                return (
                  <div class="glass-card rounded-3xl p-4 space-y-2.5">
                    <div class="flex items-center justify-between text-[11px]">
                      <span class="font-bold text-[var(--text-secondary)]">
                        {selectedDay
                          ? t("chart_selected_day", { date: selectedDay.date, count: selectedDay.count })
                          : lang === "en"
                            ? `Daily Activity (${reportDays}d)`
                            : `نمودار فعالیت (${reportDays} روزه)`}
                      </span>
                      <span class="px-2 py-0.5 rounded-full badge-accent font-bold text-[10px] tabular-nums">
                        {userReport.period_downloads ?? userReport.total_downloads} {lang === "en" ? "total" : "درخواست"}
                      </span>
                    </div>
                    <div class="relative h-28 pt-4">
                      <div class="absolute inset-x-0 top-4 bottom-5 flex flex-col justify-between pointer-events-none">
                        <div class="border-t border-dashed border-[var(--border-subtle)]" />
                        <div class="border-t border-dashed border-[var(--border-subtle)]" />
                        <div class="border-t border-[var(--border-subtle)]" />
                      </div>
                      <div class="relative flex items-end gap-1.5 h-full">
                        {series.map((pt) => {
                          const hPct = pt.count > 0 ? Math.max(18, Math.round((pt.count / maxV) * 100)) : 6;
                          const isSelected = selectedDay?.date === pt.date;
                          const isPeak = pt.count > 0 && pt.date === peakPt.date;
                          return (
                            <button
                              key={pt.date}
                              type="button"
                              onClick={() => {
                                hapticImpact("light");
                                setSelectedDay(isSelected ? null : pt);
                              }}
                              class="flex-1 flex flex-col items-center justify-end h-full gap-1 focus:outline-none"
                            >
                              <div class="flex-1 w-full flex flex-col items-center justify-end">
                                {pt.count > 0 && (
                                  <span class="text-[9px] font-extrabold text-[var(--accent)] leading-none mb-0.5 tabular-nums">
                                    {pt.count}
                                  </span>
                                )}
                                <div
                                  class={`w-full max-w-[30px] mx-auto rounded-t-xl transition-all ${
                                    pt.count === 0 && !isSelected ? "opacity-25" : isSelected ? "ring-2 ring-offset-1 ring-offset-[var(--bg-card)] ring-[var(--accent)]" : ""
                                  }`}
                                  style={{
                                    height: `${hPct}%`,
                                    background: isSelected
                                      ? "var(--status-warning)"
                                      : isPeak
                                        ? "linear-gradient(180deg, var(--status-success) 0%, var(--accent) 100%)"
                                        : "linear-gradient(180deg, var(--accent) 0%, var(--status-info) 100%)",
                                  }}
                                />
                              </div>
                              <span class="text-[8.5px] text-[var(--text-secondary)] truncate max-w-full tabular-nums">
                                {pt.date.slice(8)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div class="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                      <span>
                        {t("reports_daily_avg")}: <b class="text-[var(--text-primary)]">{avgDaily}</b>
                      </span>
                      {peakPt && peakPt.count > 0 && (
                        <span>
                          {t("reports_peak_day")}:{" "}
                          <b class="text-status-success">
                            {peakPt.date.slice(5)} ({peakPt.count})
                          </b>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Media Format Ratio Stacked Bar */}
              {(() => {
                const cutoffMs = Date.now() - Number(reportDays) * 86_400_000;
                const periodJobs = jobs.filter((j) => {
                  const ts = new Date(j.created_at).getTime();
                  return Number.isNaN(ts) || ts >= cutoffMs;
                });
                const videoCount = periodJobs.filter(
                  (j) => ["video", "video_note"].includes(j.media_type || "") || ["mp4", "original"].includes(j.target_format),
                ).length;
                const audioCount = periodJobs.filter(
                  (j) => ["audio", "voice"].includes(j.media_type || "") || AUDIO_FORMATS.has(j.target_format),
                ).length;
                const imageCount = Math.max(0, periodJobs.length - videoCount - audioCount);
                const total = Math.max(1, videoCount + audioCount + imageCount);
                const vPct = Math.round((videoCount / total) * 100);
                const aPct = Math.round((audioCount / total) * 100);
                const iPct = Math.max(0, 100 - vPct - aPct);
                if (periodJobs.length === 0) return null;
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

              {/* Top Output Formats & Peak Download Hour */}
              {(() => {
                const cutoffMs = Date.now() - Number(reportDays) * 86_400_000;
                const periodJobs = jobs.filter((j) => {
                  const ts = new Date(j.created_at).getTime();
                  return Number.isNaN(ts) || ts >= cutoffMs;
                });
                if (periodJobs.length === 0) return null;
                const fmtMap = new Map<string, number>();
                const hourBuckets = new Array<number>(24).fill(0);
                for (const j of periodJobs) {
                  const f = j.target_format || "original";
                  fmtMap.set(f, (fmtMap.get(f) || 0) + 1);
                  const dt = new Date(j.created_at);
                  if (!Number.isNaN(dt.getTime())) {
                    hourBuckets[dt.getHours()] += 1;
                  }
                }
                const topFormats = Array.from(fmtMap.entries())
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4);
                let peakHour = 0;
                for (let h = 1; h < 24; h += 1) {
                  if (hourBuckets[h] > hourBuckets[peakHour]) peakHour = h;
                }
                const peakHourLabel = `${String(peakHour).padStart(2, "0")}:00`;
                return (
                  <div class="glass-card rounded-3xl p-4 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold">{t("reports_formats_title")}</span>
                      {hourBuckets[peakHour] > 0 && (
                        <span dir="ltr" class="px-2 py-0.5 rounded-full badge-info text-[10px] font-bold inline-flex items-center gap-1 tabular-nums">
                          <Clock size={10} />
                          <span>{peakHourLabel}</span>
                        </span>
                      )}
                    </div>
                    <div class="flex flex-wrap gap-1.5">
                      {topFormats.map(([fmtKey, count]) => {
                        const pct = Math.round((count / periodJobs.length) * 100);
                        return (
                          <span
                            key={fmtKey}
                            class="px-2.5 py-1 rounded-full inset-box text-[10.5px] font-bold inline-flex items-center gap-1.5 tabular-nums"
                          >
                            <span>{FORMAT_LABELS[fmtKey] || fmtKey}</span>
                            <span class="text-[var(--accent)]">{pct}%</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Top Platforms Breakdown */}
              {userReport.top_platforms && userReport.top_platforms.length > 0 && (() => {
                const totalPlatformCount = Math.max(1, userReport.top_platforms.reduce((acc, x) => acc + x.count, 0));
                return (
                  <div class="glass-card rounded-3xl p-4 space-y-2.5">
                    <div class="text-xs font-bold text-[var(--text-primary)]">
                      {t("reports_platforms_title")}
                    </div>
                    {userReport.top_platforms.slice(0, 6).map((pl) => {
                      const maxP = Math.max(1, ...userReport.top_platforms.map((x) => x.count));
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
      )}

      {/* Scheduled Channel Publisher Box */}
      {schedulingUid && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5 border border-[var(--accent)] anim-pop">
          <div class="flex items-center justify-between text-xs font-bold">
            <span>{t("schedule_title")}</span>
            <button type="button" onClick={() => setSchedulingUid(null)} aria-label={t("analyze_err_close_btn")} class="p-1 rounded-lg badge-muted">
              <X size={13} />
            </button>
          </div>
          <div class="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={targetChannel}
              onInput={(e) => setTargetChannel((e.target as HTMLInputElement).value)}
              placeholder={t("schedule_chat_ph")}
              class="input-base flex-1"
            />
            <input
              type="number"
              min={1}
              value={delayMin}
              onInput={(e) => setDelayMin((e.target as HTMLInputElement).value)}
              class="input-base w-20 text-center"
            />
          </div>
          <button type="button" disabled={schedBusy || !targetChannel.trim()} onClick={submitSchedule} class="btn-primary py-2 disabled:opacity-50">
            {schedBusy ? t("loading") : t("schedule_submit")}
          </button>
        </div>
      )}

      {section === "scheduled" && (
        <div class="glass-card rounded-3xl p-3 space-y-2">
          <div class="flex items-center justify-between">
            <div class="text-xs font-bold text-[var(--accent)] flex items-center gap-1.5">
              <CalendarClock size={14} />
              <span>{t("scheduled_list_title")}</span>
            </div>
            <button type="button" onClick={loadScheduled} aria-label="Refresh scheduled" class="p-1.5 rounded-lg badge-muted">
              <RefreshCw size={12} />
            </button>
          </div>
          {scheduledPosts.length === 0 ? (
            <div class="text-xs text-[var(--text-secondary)] text-center py-4">{t("library_empty")}</div>
          ) : (
            scheduledPosts.map((sp) => (
              <div key={sp.id} class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                <div class="min-w-0">
                  <div class="font-bold truncate">{sp.target_chat_id}</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">
                    {sp.status} · {fmtJalaliDate(sp.publish_at, lang)}
                  </div>
                </div>
                {sp.status === "pending" && (
                  <button type="button" onClick={() => cancelSchedule(sp.id)} aria-label="Cancel schedule" class="p-1.5 rounded-lg badge-danger">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      <FloatingAudioPlayer
        job={playingJob}
        lang={lang}
        streamUrl={playingJob ? buildStreamUrl(playingJob.job_uid) : ""}
        hasNext={queueUids.length > 1}
        onNext={playNextInQueue}
        onClose={() => {
          setPlayingJob(null);
          setQueueUids([]);
        }}
      />

      {/* Personal Playlists / Collections */}
      {section === "collections" && (
        <div class="glass-card rounded-3xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2 text-xs font-bold">
          <span class="flex items-center gap-2">
            <IosTile color="violet" icon={ListMusic} size={13} />
            <span>{t("collections_title")}</span>
          </span>
          {activeCol && (
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                disabled={colBusy}
                onClick={async () => {
                  if (colBusy) return;
                  setColBusy(true);
                  try {
                    const res = await api.post<{ is_public: boolean; share_slug: string | null }>(
                      `/api/user/collections/${activeCol.id}/publish`,
                      { is_public: !activeCol.is_public },
                    );
                    onNotify(
                      res.is_public
                        ? lang === "en"
                          ? `🌐 Published (#${res.share_slug})`
                          : `🌐 منتشر شد (#${res.share_slug})`
                        : lang === "en"
                          ? "🔒 Set to private"
                          : "🔒 خصوصی شد",
                    );
                    loadCollections();
                  } catch (err) {
                    hapticNotify("error");
                    onNotify((err as Error).message, true);
                  } finally {
                    setColBusy(false);
                  }
                }}
                class={`px-2.5 py-1 rounded-xl text-[11px] ${activeCol.is_public ? "badge-accent" : "badge-muted"}`}
              >
                {activeCol.is_public ? `🌐 ${activeCol.upvotes || 0}👍` : t("publish_mix_btn")}
              </button>
              {activeCol.job_uids.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const playable = jobs.filter((j) => activeCol.job_uids.includes(j.job_uid) && isPlayableMedia(j));
                    if (playable.length) {
                      setQueueUids(playable.map((j) => j.job_uid));
                      setPlayingJob(playable[0]);
                    } else {
                      hapticNotify("warning");
                      onNotify(t("collection_no_playable"), true);
                    }
                  }}
                  class="px-2.5 py-1 rounded-xl badge-success text-[11px]"
                >
                  {t("collection_play_all")} ({activeCol.job_uids.length})
                </button>
              )}
              <button
                type="button"
                disabled={colBusy}
                onClick={() => setConfirmDeleteCol(activeCol)}
                aria-label={lang === "en" ? "Delete collection" : "حذف کالکشن"}
                class="w-7 h-7 rounded-xl badge-danger flex items-center justify-center shrink-0"
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
        <div class="flex gap-2">
          <input
            type="text"
            value={newColName}
            onInput={(e) => setNewColName((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newColName.trim()) {
                createCollection();
              }
            }}
            placeholder={t("collection_new_ph")}
            class="input-base rounded-2xl py-2 px-3 flex-1"
          />
          <button
            type="button"
            disabled={colBusy || !newColName.trim()}
            onClick={createCollection}
            class="btn-teal-action rounded-2xl px-4 py-2 font-bold text-xs shrink-0 disabled:opacity-50"
          >
            {t("collection_create_btn")}
          </button>
        </div>
        {collections.length > 0 && (
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveColId(null)}
              class={`shrink-0 px-3 py-1 rounded-full text-[11px] font-bold transition ${
                activeColId === null ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
              }`}
            >
              {t("filter_all")}
            </button>
            {collections.map((col) => (
              <div key={col.id} class="shrink-0 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveColId(col.id)}
                  class={`px-3 py-1 rounded-full text-[11px] font-bold transition ${
                    activeColId === col.id ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box"
                  }`}
                >
                  {col.name} ({col.job_uids.length})
                </button>
              </div>
            ))}
          </div>
        )}
        </div>
      )}

      {section !== "scheduled" && section !== "reports" && (
        <>
          {/* Cohesive Search + Result Counter, Sort & Media Type Quick Filters Card */}
          <div class="glass-card rounded-3xl p-3 space-y-2.5">
            <SearchPillInput
              value={searchQuery}
              onInput={setSearchQuery}
              placeholder={t("lib_search_ph")}
            />
            <div class="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ["all", t("lib_type_all")],
                  ["video", t("lib_type_video")],
                  ["audio", t("lib_type_audio")],
                  ["image", t("lib_type_image")],
                ] as const
              ).map(([mId, mLabel]) => (
                <button
                  key={mId}
                  type="button"
                  onClick={() => setMediaFilter(mId)}
                  class={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                    mediaFilter === mId ? "badge-accent shadow-sm" : "inset-box text-[var(--text-secondary)]"
                  }`}
                >
                  {mLabel}
                </button>
              ))}
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <span class="text-[11px] font-bold text-[var(--text-secondary)]">{t("lib_sort_label")}</span>
              <div class="flex items-center gap-1 shrink-0 inset-box p-0.5 rounded-full">
                {(
                  [
                    ["recent", t("lib_sort_recent")],
                    ["size", t("lib_sort_size")],
                  ] as const
                ).map(([sId, sLbl]) => (
                  <button
                    key={sId}
                    type="button"
                    onClick={() => setSortBy(sId)}
                    class={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition ${
                      sortBy === sId ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {sLbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

      {(() => {
        const platformCounts = new Map<string, number>();
        for (const j of jobs) {
          platformCounts.set(j.platform, (platformCounts.get(j.platform) || 0) + 1);
        }
        const activeProviders = providers
          .filter((p) => (platformCounts.get(p.platform_id) || 0) > 0 || filter === p.platform_id)
          .sort((a, b) => (platformCounts.get(b.platform_id) || 0) - (platformCounts.get(a.platform_id) || 0));
        if (activeProviders.length === 0) return null;
        return (
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              class={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition tabular-nums ${
                filter === "all" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm" : "glass-card text-[var(--text-secondary)]"
              }`}
            >
              {t("filter_all")} ({jobs.length})
            </button>
            {activeProviders.map((p) => {
              const cnt = platformCounts.get(p.platform_id) || 0;
              return (
                <button
                  key={p.platform_id}
                  type="button"
                  dir="ltr"
                  onClick={() => setFilter(p.platform_id)}
                  class={`shrink-0 ps-1.5 pe-3 py-1 rounded-full text-xs font-semibold transition inline-flex items-center gap-1.5 tabular-nums ${
                    filter === p.platform_id ? "text-[var(--text-on-accent)] shadow-sm" : "glass-card text-[var(--text-secondary)]"
                  }`}
                  style={filter === p.platform_id ? { backgroundColor: p.accent_color } : undefined}
                >
                  <PlatformBrandTile
                    platform={p.platform_id}
                    accentColor={p.accent_color}
                    sizeClass="w-5 h-5"
                    radiusClass="rounded-full"
                    iconSize={11}
                  />
                  <span dir="ltr">{cleanProviderName(p.display_name)}</span>
                  {cnt > 0 && <span class="opacity-75 text-[10.5px]">({cnt})</span>}
                </button>
              );
            })}
          </div>
        );
      })()}

      {visible.length === 0 ? (
        <div class="glass-card rounded-3xl p-4">
          <div class="empty-state-dashed py-7 px-4 text-center space-y-2.5">
            <div class="flex justify-center">
              <IosTile color="blue" icon={FolderHeart} size={22} />
            </div>
            <div class="font-extrabold text-sm">
              {filter !== "all" || mediaFilter !== "all" || searchQuery ? t("lib_empty_filtered") : t("library_empty")}
            </div>
            {(filter !== "all" || mediaFilter !== "all" || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  setMediaFilter("all");
                  setSearchQuery("");
                }}
                class="px-4 py-1.5 rounded-full badge-accent text-xs font-bold"
              >
                {t("lib_clear_filters")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div class={`space-y-2.5 ${playingJob ? "pb-24" : ""}`}>
          {visible.slice(0, visibleLimit).map((job) => {
            const isPlayingThis = playingJob?.job_uid === job.job_uid;
            const playable = isPlayableMedia(job);
            const cleanTitle = cleanMediaTitle(job.title);
            const matchedProv = providers.find((p) => p.platform_id === job.platform);
            const platformBadgeLabel = matchedProv ? cleanProviderName(matchedProv.display_name) : job.platform.toUpperCase();
            const platformColor = matchedProv?.accent_color || "var(--accent)";
            const isLeftRibbon = badgeSide === "left";
            const ribbonCls = isLeftRibbon ? "shop-ribbon-left" : "shop-ribbon-right";
            const isFailed = job.status === "failed";
            return (
              <div
                key={job.job_uid}
                class={`relative overflow-hidden glass-card rounded-3xl px-3.5 py-3 space-y-2.5 ${
                  isFailed ? "pb-8" : ""
                }`}
              >
                {/* Flush Corner Platform Ribbon Badge */}
                <div
                  dir="ltr"
                  class={`${ribbonCls} z-10 shadow-sm`}
                  style={{ backgroundColor: platformColor }}
                >
                  <PlatformBrandTile
                    platform={job.platform}
                    accentColor={platformColor}
                    sizeClass="w-3.5 h-3.5"
                    radiusClass="rounded-full"
                    iconSize={9}
                  />
                  <span>{platformBadgeLabel}</span>
                </div>

                {/* Flush Bottom-Left Corner Error Ribbon */}
                {isFailed && (
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setErrorJob(job);
                    }}
                    dir="auto"
                    class="shop-ribbon-bottom-left shop-ribbon-danger z-10 shadow-sm transition active:scale-[0.97]"
                  >
                    <AlertTriangle size={10} class="shrink-0" />
                    <span>{job.error_message || "Error"}</span>
                  </button>
                )}

                {/* Card Body: 56px Thumbnail on Left, Title lifted up + Date/Size directly beneath */}
                <div dir="ltr" class="flex items-start gap-3">
                  <div class={`relative w-14 h-14 rounded-2xl overflow-hidden shrink-0 ${isLeftRibbon ? "mt-5" : "-mt-0.5"}`}>
                    <PlatformThumb
                      platform={job.platform}
                      thumbnailUrl={job.thumbnail_url}
                      title={cleanTitle}
                      sizeClass="w-14 h-14"
                      iconSize={24}
                    />
                    {playable && (
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setQueueUids([]);
                          setPlayingJob(isPlayingThis ? null : job);
                        }}
                        aria-label={t("player_play")}
                        class="absolute inset-0 flex items-center justify-center text-[var(--text-on-accent)]"
                        style={{ backgroundColor: "rgba(15, 23, 42, 0.45)" }}
                      >
                        {isPlayingThis ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                    )}
                  </div>

                  <div class={`min-w-0 flex-1 space-y-1 text-left ${isLeftRibbon ? "pt-1" : "pt-3.5"}`}>
                    <div class="font-bold text-xs leading-snug line-clamp-2 break-words">
                      <bdi>{cleanTitle}</bdi>
                    </div>

                    <div class="text-[10.5px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap tabular-nums">
                      <span dir={lang === "en" ? "ltr" : "rtl"}>{fmtJalaliDate(job.created_at, lang)}</span>
                      {job.file_size_bytes > 0 && (
                        <>
                          <span>·</span>
                          <span>{fmtBytes(job.file_size_bytes)}</span>
                        </>
                      )}
                      {job.target_format && job.target_format !== "original" && (
                        <>
                          <span>·</span>
                          <span dir={lang === "en" ? "ltr" : "rtl"}>{FORMAT_LABELS[job.target_format] || job.target_format}</span>
                        </>
                      )}
                    </div>

                    {job.status === "cancelled" && (
                      <div class="text-[11px] text-status-warning truncate">{t("cancelled_label")}</div>
                    )}
                  </div>
                </div>

                {/* Bottom Row: 3 Action Icons on Left, Resend on Right */}
                {(isPlayableMedia(job) || job.has_file_id) && (
                  <div dir="ltr" class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <div class="flex items-center gap-1.5">
                      {isPlayableMedia(job) && (
                        <button
                          type="button"
                          onClick={() => {
                            hapticImpact("light");
                            setQueueUids([]);
                            setPlayingJob(isPlayingThis ? null : job);
                          }}
                          title={t("player_play")}
                          aria-label={t("player_play")}
                          class={`w-8 h-8 rounded-full flex items-center justify-center ${
                            isPlayingThis ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-music"
                          }`}
                        >
                          {isPlayingThis ? <Pause size={14} /> : <Play size={14} />}
                        </button>
                      )}
                      {job.has_file_id && (activeCol || collections[0]) && (
                        <button
                          type="button"
                          disabled={colBusy}
                          onClick={async () => {
                            if (colBusy) return;
                            setColBusy(true);
                            try {
                              const targetCol = activeCol || collections[0];
                              await api.post(`/api/user/collections/${targetCol.id}/toggle`, { job_uid: job.job_uid });
                              hapticNotify("success");
                              onNotify(`${targetCol.name} ✓`);
                              loadCollections();
                            } catch (err) {
                              hapticNotify("error");
                              onNotify((err as Error).message, true);
                            } finally {
                              setColBusy(false);
                            }
                          }}
                          title={t("lib_quick_col_add")}
                          aria-label={t("lib_quick_col_add")}
                          class="w-8 h-8 rounded-full badge-accent flex items-center justify-center"
                        >
                          <FolderPlus size={14} />
                        </button>
                      )}
                      {job.has_file_id && (
                        <>
                          <button
                            type="button"
                            disabled={downloadingUid === job.job_uid}
                            onClick={() => downloadJobFile(job)}
                            title={t("download_start_btn")}
                            aria-label={t("download_start_btn")}
                            class="w-8 h-8 rounded-full badge-success flex items-center justify-center disabled:opacity-50"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSchedulingUid(job.job_uid)}
                            title={t("schedule_btn")}
                            aria-label={t("schedule_btn")}
                            class="w-8 h-8 rounded-full badge-warning flex items-center justify-center"
                          >
                            <CalendarClock size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportCloud(job.job_uid)}
                            title={t("export_btn")}
                            aria-label={t("export_btn")}
                            class="w-8 h-8 rounded-full badge-info flex items-center justify-center"
                          >
                            <CloudUpload size={14} />
                          </button>
                        </>
                      )}
                    </div>

                    {job.has_file_id && (
                      <button
                        type="button"
                        disabled={sendingUid === job.job_uid}
                        onClick={() => resend(job.job_uid)}
                        class="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center gap-1 shrink-0"
                      >
                        <Send size={12} />
                        <span>{t("resend_btn")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {visible.length > visibleLimit && (
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + pageSize)}
              class="btn-secondary w-full py-2.5 rounded-2xl text-xs font-bold"
            >
              {lang === "en" ? `Show more (${visible.length - visibleLimit})` : `نمایش بیشتر (${visible.length - visibleLimit})`}
            </button>
          )}
        </div>
      )}
        </>
      )}

      <SheetModal
        open={Boolean(errorJob)}
        onClose={() => setErrorJob(null)}
        title={t("lib_error_modal_title")}
        icon={AlertTriangle}
        iconColor="pink"
        maxWidthClass="max-w-[400px]"
      >
        {errorJob && (
          <div class="space-y-3">
            <div dir="ltr" class="inset-box p-3 rounded-2xl flex items-center gap-3">
              <PlatformThumb
                platform={errorJob.platform}
                thumbnailUrl={errorJob.thumbnail_url}
                title={cleanMediaTitle(errorJob.title)}
                sizeClass="w-11 h-11"
                iconSize={20}
              />
              <div class="min-w-0 flex-1 text-left">
                <div class="font-bold text-xs leading-snug line-clamp-2 break-words text-[var(--text-primary)]">
                  <bdi>{cleanMediaTitle(errorJob.title)}</bdi>
                </div>
              </div>
            </div>
            <div class="notice-danger-box p-3.5 space-y-2">
              <div class="flex items-center gap-1.5 text-[11px] font-bold text-status-danger">
                <AlertTriangle size={13} />
                <span>{t("analyze_err_detail_label")}</span>
              </div>
              <div dir="auto" class="flex items-center justify-start gap-1.5 text-xs font-bold text-status-danger leading-relaxed break-words">
                <AlertTriangle size={14} class="shrink-0" />
                <span>{errorJob.error_message || "Error"}</span>
              </div>
              {me?.is_admin && errorJob.admin_error && (
                <details class="inset-box rounded-xl p-2 text-[10.5px]">
                  <summary class="cursor-pointer font-bold text-[var(--text-secondary)]">
                    {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
                  </summary>
                  <div
                    dir="ltr"
                    class="mt-1.5 font-mono text-[var(--text-secondary)] break-words max-h-28 overflow-y-auto no-scrollbar select-all"
                  >
                    {errorJob.admin_error}
                  </div>
                </details>
              )}
            </div>
            <div class={`grid gap-2 ${me?.is_admin && (errorJob.admin_error || errorJob.error_message) ? "grid-cols-2" : "grid-cols-1"}`}>
              {me?.is_admin && (errorJob.admin_error || errorJob.error_message) && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText((errorJob.admin_error || errorJob.error_message)!).catch(() => {});
                    hapticNotify("success");
                    onNotify(t("copied_toast"));
                  }}
                  class="inset-box py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Copy size={13} />
                  <span>{t("copy_error_btn")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setErrorJob(null)}
                class="btn-secondary rounded-2xl text-xs"
              >
                {t("analyze_err_close_btn")}
              </button>
            </div>
          </div>
        )}
      </SheetModal>

      <ConfirmActionModal
        open={Boolean(confirmDeleteCol)}
        title={lang === "en" ? "Delete Collection" : "حذف کالکشن"}
        message={
          lang === "en"
            ? `Delete collection "${confirmDeleteCol?.name || ""}"?`
            : `آیا از حذف کالکشن «${confirmDeleteCol?.name || ""}» مطمئن هستید؟`
        }
        confirmLabel={lang === "en" ? "Delete" : "بله، حذف شود"}
        cancelLabel={t("invoice_cancel")}
        busy={colBusy}
        onCancel={() => {
          if (!colBusy) setConfirmDeleteCol(null);
        }}
        onConfirm={() => {
          if (confirmDeleteCol) return deleteCollection(confirmDeleteCol);
        }}
      />
    </div>
  );
}

import { useEffect, useState } from "preact/hooks";
import { EmptyState } from "../components/EmptyState";
import {
  AlertTriangle,
  AtSign,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  ExternalLink,
  FolderHeart,
  LayoutGrid,
  LayoutList,
  ListMusic,
  Loader2,
  Play,
  RefreshCw,
  Rows3,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-preact";
import { ConfirmActionModal } from "../components/ConfirmActionModal";
import { EmptyStateIllustration } from "../components/EmptyStateIllustration";
import { FloatingAudioPlayer } from "../components/FloatingAudioPlayer";
import { IosTile } from "../components/IosTile";
import { PlatformBrandTile, PlatformThumb } from "../components/PlatformThumb";
import { SearchPillInput } from "../components/SearchPillInput";
import { SheetModal } from "../components/SheetModal";
import { SkeletonCard } from "../components/SkeletonCard";
import { ArchiveJobCard, type ArchiveViewMode } from "../components/library/ArchiveJobCard";
import { LibraryMediaToolsModal } from "../components/library/LibraryMediaToolsModal";
import {
  LibraryCloudExportModal,
  LibraryJobErrorModal,
  LibraryPlaylistPickerModal,
  LibraryScheduleModal,
} from "../components/library/LibraryModals";
import { LibraryReportsSection } from "../components/library/LibraryReportsSection";
import { PlaylistCollectionsView } from "../components/library/PlaylistCollectionsView";
import { SegmentedBar } from "../components/settings/SettingControls";
import { api } from "../lib/api";
import { triggerBlobDownload } from "../lib/download";
import { cleanMediaTitle, cleanProviderName, fmtChartDayLabel, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
import { readStorage, readStorageJson, writeStorage, writeStorageJson } from "../lib/storage";
import { createT, type Lang } from "../lib/i18n";
import { downloadTelegramFile, getInitData, getWebSessionToken, hapticImpact, hapticNotify, isTelegramWebView, openExternalLink } from "../lib/telegram";
import type { BadgeSideId } from "../lib/themePresets";
import type {
  DownloadJobItem,
  LibraryCollectionItem,
  MePayload,
  ProviderItem,
  ScheduledPostItem,
  UserReportPayload,
  UserReportsHubPayload,
  WheelStatusPayload,
} from "../types";
import { copyToClipboard, copyWithToast } from "../lib/clipboard";

interface Props {
  me?: MePayload | null;
  jobs: DownloadJobItem[];
  providers: ProviderItem[];
  lang: Lang;
  badgeSide?: BadgeSideId;
  wheelStatus?: WheelStatusPayload | null;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const AUDIO_FORMATS = new Set(["mp3", "m4a", "flac", "voice"]);

function getDateGroupLabel(iso: string, lang: Lang): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return lang === "en" ? "Earlier" : "قدیمی‌تر";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startItem = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startToday - startItem) / 86_400_000);
  if (diffDays <= 0) return lang === "en" ? "Today" : "امروز";
  if (diffDays === 1) return lang === "en" ? "Yesterday" : "دیروز";
  if (diffDays < 7) return lang === "en" ? "This Week" : "این هفته";
  try {
    return new Intl.DateTimeFormat(
      lang === "en" ? "en-US" : "fa-IR-u-ca-persian-nu-latn",
      { year: "numeric", month: "long" },
    ).format(dt);
  } catch {
    return lang === "en" ? "Earlier" : "قدیمی‌تر";
  }
}

export function LibraryPage({ me = null, jobs, providers, lang, badgeSide: _badgeSide = "auto", wheelStatus = null, onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<"archive" | "collections" | "reports" | "scheduled">("archive");
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [reportsHub, setReportsHub] = useState<UserReportsHubPayload | null>(null);
  const [reportDays, setReportDays] = useState<"1" | "7" | "14" | "30">("14");
  const [monthOffset, setMonthOffset] = useState(0);
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [mediaFilter, setMediaFilter] = useState<"all" | "video" | "audio" | "image" | "failed">("all");
  const [retryingFailed, setRetryingFailed] = useState(false);
  const [sortBy, setSortBy] = useState<"recent" | "size" | "duration">("recent");
  const [cachedOnly, setCachedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [ftsJobs, setFtsJobs] = useState<DownloadJobItem[] | null>(null);
  const [ftsLoading, setFtsLoading] = useState(false);
  const [searchNonce, setSearchNonce] = useState(0);
  const [savedFilters, setSavedFilters] = useState<{ name: string; filter: string; mediaFilter: "all" | "video" | "audio" | "image" | "failed"; q: string }[]>(
    () => readStorageJson("mp_saved_archive_filters") || [],
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ArchiveViewMode>("card");
  const pageSize = Math.max(5, me?.history_page_size || 20);
  const [visibleLimit, setVisibleLimit] = useState(pageSize);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [downloadingUid, setDownloadingUid] = useState<string | null>(null);
  const [retryingUid, setRetryingUid] = useState<string | null>(null);
  const [playingJob, setPlayingJob] = useState<DownloadJobItem | null>(null);
  const [lastPlayedUid, setLastPlayedUid] = useState<string>(() => readStorage("mp_last_played_uid") || "");
  const [queueUids, setQueueUids] = useState<string[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const [collections, setCollections] = useState<LibraryCollectionItem[]>([]);
  const [activeColId, setActiveColId] = useState<number | null>(null);
  const [newColName, setNewColName] = useState("");
  const [colBusy, setColBusy] = useState(false);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<LibraryCollectionItem | null>(null);
  const [confirmTryMp3Job, setConfirmTryMp3Job] = useState<DownloadJobItem | null>(null);
  const [cloudModalJob, setCloudModalJob] = useState<DownloadJobItem | null>(null);
  const [mediaToolsJob, setMediaToolsJob] = useState<DownloadJobItem | null>(null);
  const [cloudLinkUrl, setCloudLinkUrl] = useState<string>("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [playlistPickerJob, setPlaylistPickerJob] = useState<DownloadJobItem | null>(null);

  const [schedulingUid, setSchedulingUid] = useState<string | null>(null);
  const [targetChannel, setTargetChannel] = useState("");
  const [delayMin, setDelayMin] = useState("30");
  const [schedBusy, setSchedBusy] = useState(false);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostItem[]>([]);
  const [loadedScheduled, setLoadedScheduled] = useState(false);
  const [errorJob, setErrorJob] = useState<DownloadJobItem | null>(null);

  async function retryArchiveJob(job: DownloadJobItem, asMp3 = false) {
    setRetryingUid(job.job_uid);
    try {
      await api.post("/api/user/download", {
        url: job.source_url,
        quality: asMp3 ? "audio" : job.quality || "best",
        target_format: asMp3 ? "mp3" : job.target_format || "original",
        title: job.title,
        thumbnail_url: job.thumbnail_url,
      });
      hapticNotify("success");
      onNotify(
        asMp3
          ? lang === "en"
            ? "Retrying as MP3 audio..."
            : "تلاش مجدد به‌صورت فقط صدا (MP3)..."
          : lang === "en"
            ? "Queued for retry!"
            : "مجدداً در صف دانلود قرار گرفت.",
      );
      onRefresh();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setRetryingUid(null);
      setSearchNonce((v) => v + 1);
    }
  }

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

  async function loadReportsHub(offset = monthOffset) {
    try {
      const res = await api.get<{ ok: boolean } & UserReportsHubPayload>(
        `/api/user/reports/hub?month_offset=${offset}`,
      );
      setReportsHub(res);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadCollections();
  }, []);

  useEffect(() => {
    setVisibleLimit(pageSize);
    setSelectedUids(new Set());
  }, [searchQuery, filter, mediaFilter, activeColId, pageSize]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setFtsJobs(null);
      return;
    }
    let cancelled = false;
    setFtsLoading(true);
    const id = window.setTimeout(async () => {
      try {
        const platParam = filter !== "all" ? `&platform=${encodeURIComponent(filter)}` : "";
        const res = await api.get<{ ok: boolean; jobs: DownloadJobItem[] }>(
          `/api/user/archive/search?q=${encodeURIComponent(q)}${platParam}&limit=50`,
        );
        if (!cancelled) setFtsJobs(res.jobs || []);
      } catch {
        if (!cancelled) setFtsJobs(null);
      } finally {
        if (!cancelled) setFtsLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      setFtsLoading(false);
      window.clearTimeout(id);
    };
  }, [searchQuery, filter, searchNonce, jobs.length]);

  const activeCol = collections.find((c) => c.id === activeColId) || null;
  const sourceJobs = ftsJobs !== null ? ftsJobs : jobs;

  const visible = sourceJobs
    .filter((j) => {
      if (activeCol && !activeCol.job_uids.includes(j.job_uid)) return false;
      if (dateFilter) {
        const dt = new Date(j.created_at);
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, "0");
        const d = String(dt.getDate()).padStart(2, "0");
        if (`${y}-${m}-${d}` !== dateFilter) return false;
      }
      if (filter !== "all" && j.platform !== filter) return false;
      if (mediaFilter === "failed" && j.status !== "failed") return false;
      if (mediaFilter === "audio" && !["audio", "voice"].includes(j.media_type || "") && !AUDIO_FORMATS.has(j.target_format)) {
        return false;
      }
      if (mediaFilter === "video" && !["video", "video_note"].includes(j.media_type || "") && !["mp4", "original"].includes(j.target_format)) {
        return false;
      }
      if (mediaFilter === "image" && !["photo", "animation", "sticker"].includes(j.media_type || "") && !["thumbnail", "storyboard", "gif"].includes(j.target_format)) {
        return false;
      }
      if (cachedOnly && !j.from_cache) return false;
      if (searchQuery.trim() && ftsJobs === null) {
        const q = searchQuery.trim().toLowerCase();
        const tagHit = (j.tags || []).some((tg) => tg.toLowerCase().includes(q));
        return tagHit || (j.title || "").toLowerCase().includes(q) || (j.source_url || "").toLowerCase().includes(q);
      }
      return true;
    })
    .sort((a, b) =>
      sortBy === "size"
        ? (b.file_size_bytes || 0) - (a.file_size_bytes || 0)
        : sortBy === "duration"
          ? (b.duration_sec || 0) - (a.duration_sec || 0)
          : 0,
    );

  function playNextInQueue() {
    if (!playingJob || queueUids.length === 0) return;
    const idx = queueUids.indexOf(playingJob.job_uid);
    const nextUid = idx >= 0 && idx + 1 < queueUids.length ? queueUids[idx + 1] : null;
    if (!nextUid) {
      setQueueUids([]);
      return;
    }
    const nextJob = sourceJobs.find((j) => j.job_uid === nextUid && isPlayableMedia(j));
    if (nextJob) {
      setPlayingJob(nextJob);
    } else {
      setQueueUids([]);
    }
  }

  function playPrevInQueue() {
    if (!playingJob || queueUids.length === 0) return;
    const idx = queueUids.indexOf(playingJob.job_uid);
    const prevUid = idx > 0 ? queueUids[idx - 1] : null;
    if (!prevUid) return;
    const prevJob = sourceJobs.find((j) => j.job_uid === prevUid && isPlayableMedia(j));
    if (prevJob) setPlayingJob(prevJob);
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
    setCloudBusy(true);
    hapticImpact("light");
    try {
      const res = await api.post<{ download_url: string }>(`/api/user/jobs/${jobUid}/export`);
      if (res.download_url) {
        setCloudLinkUrl(res.download_url);
        await copyToClipboard(res.download_url);
      }
      hapticNotify("success");
      onNotify(t("export_copied"));
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setCloudBusy(false);
    }
  }

  async function downloadJobFile(job: DownloadJobItem) {
    if (downloadingUid) return;
    setDownloadingUid(job.job_uid);
    hapticImpact("light");
    const ext =
      job.target_format && job.target_format !== "original"
        ? job.target_format
        : job.media_type === "audio" || job.media_type === "voice"
          ? "mp3"
          : job.media_type === "photo"
            ? "jpg"
            : "mp4";
    const safeTitle = (cleanMediaTitle(job.title) || job.job_uid).replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
    const filename = `${safeTitle}.${ext}`;

    try {
      if (isTelegramWebView()) {
        onNotify(lang === "en" ? "Preparing file for download..." : "در حال آماده‌سازی فایل برای ذخیره...");
        const exp = await api.post<{ download_url: string }>(`/api/user/jobs/${job.job_uid}/export`);
        if (!exp.download_url) {
          throw new Error(lang === "en" ? "Could not generate download link." : "ساخت لینک دانلود انجام نشد.");
        }
        const mode = await downloadTelegramFile(exp.download_url, filename);
        if (mode === "native") {
          hapticNotify("success");
          onNotify(lang === "en" ? "Download started in Telegram ✓" : "ذخیره فایل در تلگرام آغاز شد ✓");
        } else if (mode === "open") {
          hapticNotify("success");
          onNotify(lang === "en" ? "Opened direct download link ✓" : "لینک مستقیم دانلود باز شد ✓");
        } else {
          openExternalLink(exp.download_url);
          await copyWithToast(
            exp.download_url,
            onNotify,
            lang === "en" ? "Download link copied to clipboard." : "لینک مستقیم دانلود کپی شد.",
          );
        }
        return;
      }

      const blob = await api.downloadBlob(`/api/user/jobs/${job.job_uid}/stream`);
      triggerBlobDownload(blob, filename);
      hapticNotify("success");
      onNotify(lang === "en" ? "File saved to device ✓" : "فایل روی دستگاه ذخیره شد ✓");
    } catch (err) {
      hapticNotify("error");
      onNotify(
        (err as Error).message ||
          (lang === "en" ? "Failed to save file." : "خطا در ذخیره فایل."),
        true,
      );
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

  async function createCollection(onCreated?: (id: number) => void) {
    const clean = newColName.trim();
    if (!clean || colBusy) return;
    setColBusy(true);
    try {
      const res = await api.post<{ collection: LibraryCollectionItem }>("/api/user/collections", {
        name: clean,
      });
      setNewColName("");
      onCreated?.(res.collection.id);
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
          <h2 class="font-bold text-subhead truncate">{t("library_title")}</h2>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          class="w-9 h-9 rounded-control glass-card text-secondary hover:text-accent flex items-center justify-center shrink-0 transition"
          aria-label="Refresh"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {/* Icon Segmented Control (Screenshot 2 style) */}
      <div class="glass-card rounded-card p-1.5 grid grid-cols-4 gap-1">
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
              if (id === "reports") {
                if (!userReport) loadReport();
                if (!reportsHub) loadReportsHub();
              }
            }}
            class={`rounded-card py-2 px-1 flex flex-col items-center gap-1 transition text-badge font-bold ${
              section === id ? "ios-segment-active text-primary" : "text-secondary"
            }`}
          >
            <IosTile color={color} icon={Icon} size={13} />
            <span class="truncate max-w-full">{label}</span>
          </button>
        ))}
      </div>

      {section === "reports" && (
        !reportsHub ? (
          <SkeletonCard count={3} />
        ) : (
          <LibraryReportsSection
          me={me}
          providers={providers}
          userReport={userReport}
          reportsHub={reportsHub}
          reportDays={reportDays}
          monthOffset={monthOffset}
          weeklyQuests={wheelStatus?.weekly_quests || []}
          lang={lang}
          onChangeDays={(d) => {
            setReportDays(d);
            loadReport(Number(d));
          }}
          onChangeMonthOffset={(offset) => {
            setMonthOffset(offset);
            loadReportsHub(offset);
          }}
          onViewDayInArchive={(isoDate) => {
            setDateFilter(isoDate);
            setSection("archive");
            setVisibleLimit(pageSize);
          }}
          onFilterPlatformInArchive={(platformId) => {
            setFilter(platformId);
            setSection("archive");
            setVisibleLimit(pageSize);
          }}
          onNotify={onNotify}
        />
        )
      )}

      {section === "scheduled" && (
        <div class="glass-card rounded-card p-4 space-y-3 anim-fade-up">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <IosTile color="green" icon={CalendarClock} size={14} compact solid />
              <span class="text-body font-extrabold truncate">{t("scheduled_list_title")}</span>
            </div>
            <button
              type="button"
              onClick={loadScheduled}
              aria-label="Refresh scheduled"
              class="btn-icon-sm badge-muted transition active:scale-95"
            >
              <RefreshCw size={12} />
            </button>
          </div>
          {scheduledPosts.length === 0 ? (
            <EmptyState class="px-4">
              {t("library_empty")}
            </EmptyState>
          ) : (
            <div class="space-y-2">
              {scheduledPosts.map((sp) => {
                const rawTarget = String(sp.target_chat_id || "").trim();
                const displayTarget = /^-?\d+$/.test(rawTarget) ? rawTarget : `@${rawTarget.replace(/^@+/, "")}`;
                const stLower = String(sp.status || "").toLowerCase();
                const isPending = stLower === "pending";
                const stLabel =
                  stLower === "pending"
                    ? (lang === "en" ? "Pending" : "در انتظار")
                    : stLower === "sent" || stLower === "done"
                      ? (lang === "en" ? "Sent" : "ارسال‌شده")
                      : stLower === "failed"
                        ? (lang === "en" ? "Failed" : "ناموفق")
                        : sp.status;
                const stBadge =
                  stLower === "pending"
                    ? "badge-warning"
                    : stLower === "sent" || stLower === "done"
                      ? "badge-success"
                      : "badge-danger";
                return (
                  <div
                    key={sp.id}
                    dir={lang === "en" ? "ltr" : "rtl"}
                    class="inset-box px-3 py-2.5 flex items-center justify-between gap-2.5 text-body"
                  >
                    {isPending ? (
                      <button
                        type="button"
                        onClick={() => cancelSchedule(sp.id)}
                        aria-label="Cancel schedule"
                        class="btn-icon badge-danger transition active:scale-95"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : (
                      <span class="btn-icon badge-muted opacity-60">
                        <CheckCircle2 size={13} />
                      </span>
                    )}
                    <div class="min-w-0 flex-1 text-end space-y-1">
                      <div class="flex items-center justify-end gap-2">
                        <span class={`px-2 py-0.5 rounded-full text-badge font-bold shrink-0 ${stBadge}`}>
                          {stLabel}
                        </span>
                        <span dir="ltr" class="font-extrabold truncate text-primary">
                          {displayTarget}
                        </span>
                      </div>
                      <div class="flex items-center justify-end gap-1 field-hint tabular-nums">
                        <span dir="ltr">{fmtJalaliDate(sp.publish_at, lang)}</span>
                        <Clock size={10} class="shrink-0 opacity-75" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <FloatingAudioPlayer
        job={playingJob}
        lang={lang}
        streamUrl={playingJob ? buildStreamUrl(playingJob.job_uid) : ""}
        hasNext={queueUids.length > 1}
        hasPrev={Boolean(playingJob && queueUids.indexOf(playingJob.job_uid) > 0)}
        onNext={playNextInQueue}
        onPrev={playPrevInQueue}
        onClose={() => {
          setPlayingJob(null);
          setQueueUids([]);
        }}
      />

      {/* Personal Playlists / Collections (Spotify-style 2x2 collage + blurred hero detail) */}
      {section === "collections" && (
        <PlaylistCollectionsView
          collections={collections}
          activeCol={activeCol}
          jobs={jobs}
          providers={providers}
          lang={lang}
          newColName={newColName}
          colBusy={colBusy}
          playingJobUid={playingJob?.job_uid || null}
          sendingUid={sendingUid}
          isPlayableMedia={isPlayableMedia}
          onNewColNameChange={setNewColName}
          onCreateCollection={createCollection}
          onSelectCollection={setActiveColId}
          onTogglePublish={async (col) => {
            if (colBusy) return;
            setColBusy(true);
            try {
              const res = await api.post<{ is_public: boolean; share_slug: string | null }>(
                `/api/user/collections/${col.id}/publish`,
                { is_public: !col.is_public },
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
          onDeleteCollection={setConfirmDeleteCol}
          onPlayQueue={(queue, shuffle) => {
            if (!queue.length) return;
            const ordered = shuffle ? [...queue].sort(() => Math.random() - 0.5) : queue;
            setQueueUids(ordered.map((j) => j.job_uid));
            setPlayingJob(ordered[0]);
          }}
          onToggleSinglePlay={(job) => {
            setQueueUids([]);
            setPlayingJob(playingJob?.job_uid === job.job_uid ? null : job);
          }}
          onRemoveTrack={async (colId, jobUid) => {
            if (colBusy) return;
            setColBusy(true);
            try {
              await api.post(`/api/user/collections/${colId}/toggle`, { job_uid: jobUid });
              hapticNotify("success");
              loadCollections();
            } catch (err) {
              hapticNotify("error");
              onNotify((err as Error).message, true);
            } finally {
              setColBusy(false);
            }
          }}
          onResendJob={resend}
          onNotify={onNotify}
        />
      )}

      {section === "archive" && (() => {
        const activeFilterCount =
          (mediaFilter !== "all" ? 1 : 0) +
          (filter !== "all" ? 1 : 0) +
          (sortBy !== "recent" ? 1 : 0);
        return (
        <>
          {/* Deferred / Off-Peak Queue Strip */}
          {(() => {
            const deferredJobs = jobs.filter((j) => j.status === "deferred");
            if (deferredJobs.length === 0) return null;
            return (
              <div class="glass-card rounded-card p-3 space-y-2">
                <div class="flex items-center justify-between text-meta font-bold">
                  <span class="inline-flex items-center gap-1.5">
                    <Clock size={13} class="text-status-info" />
                    <span>{lang === "en" ? "Deferred / Off-Peak Queue" : "صف شبانه / معلق"}</span>
                  </span>
                  <span class="badge-info badge-pill-md tabular-nums">{deferredJobs.length}</span>
                </div>
                <div class="divide-y divide-subtle">
                  {deferredJobs.slice(0, 5).map((dj) => (
                    <div key={dj.job_uid} class="py-1.5 flex items-center justify-between gap-2 text-badge">
                      <div class="min-w-0 flex-1">
                        <div class="truncate font-bold">{dj.title || dj.source_url}</div>
                        {dj.defer_until && (
                          <div class="text-secondary tabular-nums" dir="ltr">
                            {new Date(dj.defer_until).toLocaleString(lang === "en" ? "en-US" : "fa-IR", {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        )}
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.post(`/api/user/jobs/${dj.job_uid}/run-now`);
                              hapticNotify("success");
                              onNotify(lang === "en" ? "Started now!" : "اجرای فوری آغاز شد!");
                              onRefresh();
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            }
                          }}
                          class="px-2 py-0.5 rounded-full badge-accent font-bold"
                        >
                          {lang === "en" ? "Run Now" : "اجرا"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.post(`/api/user/jobs/${dj.job_uid}/cancel`);
                              onRefresh();
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            }
                          }}
                          class="px-2 py-0.5 rounded-full badge-danger font-bold"
                        >
                          {lang === "en" ? "Cancel" : "لغو"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Compact Search + Collapsible Filter Drawer + 3-Way View Switcher */}
          <div class="glass-card rounded-card p-2.5 space-y-2.5">
            {(savedFilters.length > 0 || filter !== "all" || mediaFilter !== "all" || searchQuery.trim().length > 0) && (
              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-badge">
                {(filter !== "all" || mediaFilter !== "all" || searchQuery.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const label = searchQuery.trim() || `${filter}/${mediaFilter}`;
                      const next = [{ name: label.slice(0, 18), filter, mediaFilter, q: searchQuery.trim() }, ...savedFilters].slice(0, 5);
                      setSavedFilters(next);
                      writeStorageJson("mp_saved_archive_filters", next);
                      onNotify(lang === "en" ? "Filter saved!" : "فیلتر ذخیره شد!");
                    }}
                    class="px-2 py-0.5 rounded-full badge-accent font-bold shrink-0"
                  >
                    + {lang === "en" ? "Save" : "ذخیره فیلتر"}
                  </button>
                )}
                {savedFilters.map((sf, idx) => (
                  <span
                    key={`${sf.name}-${idx}`}
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full badge-muted font-bold shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFilter(sf.filter);
                        setMediaFilter(sf.mediaFilter);
                        setSearchQuery(sf.q);
                      }}
                    >
                      {sf.name}
                    </button>
                    <button
                      type="button"
                      aria-label="Remove filter"
                      onClick={() => {
                        const next = savedFilters.filter((_, i) => i !== idx);
                        setSavedFilters(next);
                        writeStorageJson("mp_saved_archive_filters", next);
                      }}
                      class="opacity-70 hover:opacity-100"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setCachedOnly((v) => !v)}
                  class={`px-2 py-0.5 rounded-full font-bold shrink-0 ${cachedOnly ? "badge-success" : "badge-muted"}`}
                >
                  {lang === "en" ? "Cached" : "کش‌شده"}
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === "duration" ? "recent" : "duration"))}
                  class={`px-2 py-0.5 rounded-full font-bold shrink-0 ${sortBy === "duration" ? "badge-info" : "badge-muted"}`}
                >
                  {lang === "en" ? "Duration" : "مدت‌زمان"}
                </button>
                {jobs.some((j) => j.status === "failed") && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await api.post<{ ok: boolean; deleted: number }>("/api/user/jobs/clear-failed");
                        onNotify(lang === "en" ? `Removed ${res.deleted} failed.` : `${res.deleted} مورد ناموفق پاک شد.`);
                        onRefresh();
                        setSearchNonce((v) => v + 1);
                      } catch (err) {
                        onNotify((err as Error).message, true);
                      }
                    }}
                    class="px-2 py-0.5 rounded-full badge-danger font-bold shrink-0"
                  >
                    {lang === "en" ? "Clear Failed" : "پاک کردن ناموفق‌ها"}
                  </button>
                )}
              </div>
            )}
            {searchQuery.trim().length >= 2 && (
              <div class="text-badge text-secondary flex items-center justify-between">
                <span>
                  {ftsLoading
                    ? lang === "en"
                      ? "Searching full archive..."
                      : "در حال جستجو در کل آرشیو..."
                    : lang === "en"
                      ? `Found ${ftsJobs?.length ?? 0} match(es) across archive`
                      : `${ftsJobs?.length ?? 0} نتیجه از کل آرشیو`}
                </span>
                {(ftsJobs?.length ?? 0) >= 50 && (
                  <span class="badge-warning px-1.5 py-0.5 rounded-full font-bold">
                    {lang === "en" ? "Top 50 shown" : "سقف ۵۰ نتیجه"}
                  </span>
                )}
              </div>
            )}
            <div class="flex items-center gap-1.5">
              <div class="flex-1 min-w-0">
                <SearchPillInput
                  value={searchQuery}
                  onInput={setSearchQuery}
                  placeholder={t("lib_search_ph")}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setFiltersOpen((v) => !v);
                }}
                aria-label="Toggle filters"
                class={`relative btn-icon-lg-round shrink-0 transition ${
                  filtersOpen || activeFilterCount > 0
                    ? "bg-accent-solid text-on-accent shadow-sm"
                    : "inset-box text-secondary"
                }`}
              >
                <SlidersHorizontal size={14} />
                {activeFilterCount > 0 && !filtersOpen && (
                  <span class="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full badge-warning text-badge font-extrabold flex items-center justify-center tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>
              <div dir="ltr" class="inset-box rounded-full p-0.5 flex items-center shrink-0">
                {(
                  [
                    ["card", Rows3],
                    ["grid", LayoutGrid],
                    ["list", LayoutList],
                  ] as const
                ).map(([vm, VIcon]) => (
                  <button
                    key={vm}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setViewMode(vm);
                    }}
                    aria-label={`${vm} view`}
                    class={`btn-icon-sm transition ${
                      viewMode === vm
                        ? "bg-accent-solid text-on-accent"
                        : "text-secondary"
                    }`}
                  >
                    <VIcon size={12} />
                  </button>
                ))}
              </div>
            </div>

            {filtersOpen && (
              <div class="space-y-2.5 pt-2.5 border-t border-subtle anim-pop">
                {/* Media Type Row */}
                <div class="grid grid-cols-5 gap-1">
                  {(
                    [
                      ["all", t("lib_type_all")],
                      ["video", t("lib_type_video")],
                      ["audio", lang === "en" ? "Audio" : "صدا"],
                      ["image", lang === "en" ? "Image" : "عکس"],
                      ["failed", lang === "en" ? "Failed" : "ناموفق"],
                    ] as const
                  ).map(([mId, mLabel]) => (
                    <button
                      key={mId}
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setMediaFilter(mId);
                      }}
                      class={`py-1.5 px-1 rounded-control text-meta font-bold text-center truncate transition ${
                        mediaFilter === mId
                          ? "bg-accent-solid text-on-accent shadow-sm"
                          : "inset-box text-secondary"
                      }`}
                    >
                      {mLabel}
                    </button>
                  ))}
                </div>

                {/* Actions + Sort Bar */}
                <div class="flex items-center justify-between gap-2 pt-2 border-t border-subtle flex-wrap">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    {jobs.some((j) => j.status === "failed") && (
                      <button
                        type="button"
                        disabled={retryingFailed}
                        onClick={async () => {
                          setRetryingFailed(true);
                          hapticImpact("medium");
                          try {
                            const res = await api.post<{ count: number }>("/api/user/jobs/retry-failed");
                            hapticNotify("success");
                            onNotify(
                              lang === "en"
                                ? `Queued ${res.count} failed item(s) for retry.`
                                : `${res.count} دانلود ناموفق دوباره در صف قرار گرفت.`,
                            );
                            onRefresh();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          } finally {
                            setRetryingFailed(false);
                          }
                        }}
                        class="btn-danger btn-sm btn-pill"
                      >
                        <RefreshCw size={10} class={retryingFailed ? "animate-spin" : ""} />
                        <span>{lang === "en" ? "Retry failed" : "تلاش مجدد"}</span>
                      </button>
                    )}
                    {visible.some((j) => isPlayableMedia(j)) && (
                      <button
                        type="button"
                        onClick={() => {
                          const playable = visible.filter((j) => isPlayableMedia(j));
                          if (playable.length) {
                            hapticImpact("light");
                            setQueueUids(playable.map((j) => j.job_uid));
                            setPlayingJob(playable[0]);
                          }
                        }}
                        class="badge-music px-2.5 py-1.5 rounded-full text-meta font-bold inline-flex items-center gap-1"
                      >
                        <Play size={10} />
                        <span>{lang === "en" ? "Play all" : "پخش همه"}</span>
                      </button>
                    )}
                    {visible.some((j) => j.has_file_id) && (
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setSelectMode((v) => !v);
                          setSelectedUids(new Set());
                        }}
                        class={`px-2.5 py-1.5 rounded-full text-meta font-bold transition ${
                          selectMode ? "bg-accent-solid text-on-accent" : "badge-muted"
                        }`}
                      >
                        {selectMode ? (lang === "en" ? "Done" : "بستن") : (lang === "en" ? "Select" : "انتخاب")}
                      </button>
                    )}
                  </div>
                  <SegmentedBar
                    columns={2}
                    compact
                    options={[
                      { id: "recent" as const, label: t("lib_sort_recent") },
                      { id: "size" as const, label: t("lib_sort_size") },
                    ]}
                    value={sortBy}
                    onChange={setSortBy}
                  />
                </div>
              </div>
            )}

            {selectMode && selectedUids.size > 0 && (
              <div class="flex items-center justify-between gap-2 pt-2 border-t border-subtle text-meta">
                <span class="font-bold text-accent tabular-nums">
                  {selectedUids.size} {lang === "en" ? "selected" : "انتخاب‌شده"}
                </span>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={async () => {
                    setBulkBusy(true);
                    let okCount = 0;
                    for (const uid of Array.from(selectedUids)) {
                      try {
                        await api.post(`/api/user/jobs/${uid}/resend`);
                        okCount++;
                      } catch {
                        // continue remaining
                      }
                    }
                    setBulkBusy(false);
                    setSelectMode(false);
                    setSelectedUids(new Set());
                    hapticNotify(okCount > 0 ? "success" : "error");
                    onNotify(
                      lang === "en"
                        ? `Resent ${okCount} item(s).`
                        : `${okCount} فایل با موفقیت مجدد ارسال شد.`,
                    );
                  }}
                  class="badge-accent px-3 py-1.5 rounded-full font-bold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Send size={11} />
                  <span>{lang === "en" ? "Resend selected" : "ارسال گروهی"}</span>
                </button>
              </div>
            )}
          </div>

          {dateFilter && (
            <div class="flex items-center justify-between gap-2 glass-card rounded-card px-3 py-2 text-meta">
              <span class="font-bold text-accent">
                {t("reports_day_filter_chip", {
                  date: fmtChartDayLabel(dateFilter, dateFilter, lang, "short"),
                })}
              </span>
              <button
                type="button"
                onClick={() => setDateFilter(null)}
                class="p-1 rounded-full badge-muted"
                aria-label={t("analyze_err_close_btn")}
              >
                <X size={12} />
              </button>
            </div>
          )}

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
              class={`shrink-0 px-3 py-1.5 rounded-full text-body font-bold transition tabular-nums ${
                filter === "all" ? "bg-accent-solid text-on-accent shadow-sm" : "glass-card text-secondary"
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
                  class={`shrink-0 ps-1.5 pe-3 py-1 rounded-full text-body font-semibold transition inline-flex items-center gap-1.5 tabular-nums ${
                    filter === p.platform_id ? "text-on-accent shadow-sm" : "glass-card text-secondary"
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
                  {cnt > 0 && <span class="opacity-75 text-meta">({cnt})</span>}
                </button>
              );
            })}
          </div>
        );
      })()}

      {(() => {
        if (playingJob || !lastPlayedUid || section !== "archive") return null;
        const resumeJob = jobs.find((j) => j.job_uid === lastPlayedUid && isPlayableMedia(j));
        if (!resumeJob) return null;
        return (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setQueueUids([]);
              setPlayingJob(resumeJob);
            }}
            class="w-full glass-card rounded-card px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-start anim-fade-up active:scale-95"
          >
            <span
              aria-label={lang === "en" ? "Resume" : "پخش"}
              class="btn-icon badge-accent"
            >
              <Play size={13} />
            </span>
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="min-w-0 text-end">
                <div class="text-badge font-bold text-secondary">
                  {lang === "en" ? "Continue listening" : "ادامه پخش"}
                </div>
                <div dir="auto" class="text-meta font-bold truncate">
                  {cleanMediaTitle(resumeJob.title)}
                </div>
              </div>
              <IosTile color="green" icon={Play} size={12} compact />
            </div>
          </button>
        );
      })()}

      {visible.length === 0 ? (
        <div class="space-y-2.5">
          <EmptyStateIllustration
            title={filter !== "all" || mediaFilter !== "all" || searchQuery || dateFilter ? t("lib_empty_filtered") : t("library_empty")}
            subtitle={
              filter !== "all" || mediaFilter !== "all" || searchQuery || dateFilter
                ? lang === "en"
                  ? "Try clearing active filters or tags."
                  : "فیلتر یا تگ‌های فعال را پاک کنید تا همه موارد نمایش داده شوند."
                : lang === "en"
                  ? "Paste a link on Dashboard to build your archive."
                  : "برای ساخت آرشیو، یک لینک در داشبورد بررسی و دانلود کنید."
            }
          />
          {(filter !== "all" || mediaFilter !== "all" || searchQuery || dateFilter) && (
            <div class="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  setMediaFilter("all");
                  setSearchQuery("");
                  setDateFilter(null);
                }}
                class="px-4 py-1.5 rounded-full badge-accent text-body font-bold"
              >
                {t("lib_clear_filters")}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div class={`${viewMode === "grid" ? "grid grid-cols-2 gap-2.5" : viewMode === "list" ? "space-y-2" : "space-y-2.5"} ${playingJob ? "pb-24" : ""}`}>
          {(() => {
            const slice = visible.slice(0, visibleLimit);
            let lastGroup = "";
            return slice.map((job) => {
              const groupLbl = viewMode !== "grid" && sortBy === "recent" ? getDateGroupLabel(job.created_at, lang) : "";
              const showHeader = Boolean(groupLbl) && groupLbl !== lastGroup;
              if (showHeader) lastGroup = groupLbl;
              const isPlayingThis = playingJob?.job_uid === job.job_uid;
              const playable = isPlayableMedia(job);
              const cardEl = (
                <ArchiveJobCard
                  key={job.job_uid}
                  job={job}
                  viewMode={viewMode}
                  providers={providers}
                  formatLabels={FORMAT_LABELS}
                  lang={lang}
                  isPlayingThis={isPlayingThis}
                  playable={playable}
                  sendingUid={sendingUid}
                  downloadingUid={downloadingUid}
                  retryingUid={retryingUid}
                  selectMode={selectMode}
                  isSelected={selectedUids.has(job.job_uid)}
                  canQuickAddCol={Boolean(activeCol || collections[0])}
                  colBusy={colBusy}
                  onRetry={job.status === "failed" && job.source_url ? () => retryArchiveJob(job, false) : undefined}
                  onTryMp3={job.status === "failed" && job.source_url ? () => setConfirmTryMp3Job(job) : undefined}
                  onToggleSelect={() => {
                    setSelectedUids((prev) => {
                      const next = new Set(prev);
                      if (next.has(job.job_uid)) next.delete(job.job_uid);
                      else next.add(job.job_uid);
                      return next;
                    });
                  }}
                  onTogglePlay={() => {
                    setQueueUids([]);
                    if (!isPlayingThis) {
                      setLastPlayedUid(job.job_uid);
                      writeStorage("mp_last_played_uid", job.job_uid);
                    }
                    setPlayingJob(isPlayingThis ? null : job);
                  }}
                  onResend={() => resend(job.job_uid)}
                  onDownload={() => downloadJobFile(job)}
                  onQuickAddCol={async () => {
                    if (colBusy) return;
                    if (activeCol || collections.length === 1) {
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
                    } else if (collections.length > 1) {
                      hapticImpact("light");
                      setPlaylistPickerJob(job);
                    }
                  }}
                  onSchedule={() => setSchedulingUid(job.job_uid)}
                  onExportCloud={() => {
                    setCloudLinkUrl("");
                    setCloudModalJob(job);
                  }}
                  onMediaTools={() => setMediaToolsJob(job)}
                  onReconvert={async (targetFormat) => {
                    hapticImpact("light");
                    try {
                      await api.post(`/api/user/jobs/${job.job_uid}/reconvert`, { target_format: targetFormat });
                      hapticNotify("success");
                      onNotify(
                        lang === "en"
                          ? `Conversion to ${targetFormat.toUpperCase()} queued!`
                          : `تبدیل به ${FORMAT_LABELS[targetFormat] || targetFormat} در صف قرار گرفت!`,
                      );
                      onRefresh();
                    } catch (err) {
                      hapticNotify("error");
                      onNotify((err as Error).message, true);
                    }
                  }}
                  onOpenError={() => setErrorJob(job)}
                />
              );
              if (!showHeader) return cardEl;
              return (
                <div key={`grp-${job.job_uid}`} class="space-y-2">
                  <div class="sticky top-12 z-10 flex items-center gap-2 px-1 py-0.5">
                    <span class="px-2.5 py-0.5 rounded-full ios-glass-pill text-badge font-extrabold text-secondary">
                      {groupLbl}
                    </span>
                    <span class="flex-1 border-t border-subtle" />
                  </div>
                  {cardEl}
                </div>
              );
            });
          })()}
          {visible.length > visibleLimit && (
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + pageSize)}
              class={`btn-secondary w-full py-2.5 text-body font-bold ${viewMode === "grid" ? "col-span-2" : ""}`}
            >
              {lang === "en" ? `Show more (${visible.length - visibleLimit})` : `نمایش بیشتر (${visible.length - visibleLimit})`}
            </button>
          )}
        </div>
      )}
        </>
        );
      })()}

      <LibraryJobErrorModal
        errorJob={errorJob}
        isAdmin={Boolean(me?.is_admin)}
        lang={lang}
        onClose={() => setErrorJob(null)}
        onNotify={onNotify}
      />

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

      <ConfirmActionModal
        open={Boolean(confirmTryMp3Job)}
        title={lang === "en" ? "Retry as MP3 Audio?" : "دانلود مجدد به‌صورت MP3؟"}
        message={
          lang === "en"
            ? `The video "${confirmTryMp3Job?.title || ""}" exceeded the size limit. Do you want to download only its audio as MP3?`
            : `حجم ویدیوی «${confirmTryMp3Job?.title || ""}» از حد مجاز بیشتر بود. آیا می‌خواهید فقط فایل صوتی آن به‌صورت MP3 دانلود شود؟`
        }
        confirmLabel={lang === "en" ? "Yes, Download MP3" : "بله، دانلود MP3"}
        cancelLabel={t("invoice_cancel")}
        danger={false}
        busy={Boolean(confirmTryMp3Job && retryingUid === confirmTryMp3Job.job_uid)}
        onCancel={() => {
          if (!(confirmTryMp3Job && retryingUid === confirmTryMp3Job.job_uid)) {
            setConfirmTryMp3Job(null);
          }
        }}
        onConfirm={async () => {
          if (!confirmTryMp3Job) return;
          const job = confirmTryMp3Job;
          await retryArchiveJob(job, true);
          setConfirmTryMp3Job(null);
        }}
      />

      <LibraryScheduleModal
        open={Boolean(schedulingUid)}
        lang={lang}
        busy={schedBusy}
        targetChannel={targetChannel}
        delayMin={delayMin}
        onTargetChange={setTargetChannel}
        onDelayChange={setDelayMin}
        onSubmit={submitSchedule}
        onClose={() => setSchedulingUid(null)}
      />

      <LibraryPlaylistPickerModal
        job={playlistPickerJob}
        collections={collections}
        lang={lang}
        busy={colBusy}
        onBusyChange={setColBusy}
        onReloadCollections={loadCollections}
        onClose={() => setPlaylistPickerJob(null)}
        onNotify={onNotify}
      />

      <LibraryCloudExportModal
        job={cloudModalJob}
        lang={lang}
        busy={cloudBusy}
        cloudLinkUrl={cloudLinkUrl}
        onGenerate={exportCloud}
        onClose={() => {
          setCloudModalJob(null);
          setCloudLinkUrl("");
        }}
        onNotify={onNotify}
      />

      <LibraryMediaToolsModal
        job={mediaToolsJob}
        lang={lang}
        onClose={() => setMediaToolsJob(null)}
        onNotify={onNotify}
      />
    </div>
  );
}

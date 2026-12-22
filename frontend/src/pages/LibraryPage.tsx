import { useEffect, useState } from "preact/hooks";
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
import { LibraryReportsSection } from "../components/library/LibraryReportsSection";
import { PlaylistCollectionsView } from "../components/library/PlaylistCollectionsView";
import { api } from "../lib/api";
import { triggerBlobDownload } from "../lib/download";
import { cleanMediaTitle, cleanProviderName, fmtChartDayLabel, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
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
  const [sortBy, setSortBy] = useState<"recent" | "size">("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ArchiveViewMode>("card");
  const pageSize = Math.max(5, me?.history_page_size || 20);
  const [visibleLimit, setVisibleLimit] = useState(pageSize);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [downloadingUid, setDownloadingUid] = useState<string | null>(null);
  const [retryingUid, setRetryingUid] = useState<string | null>(null);
  const [playingJob, setPlayingJob] = useState<DownloadJobItem | null>(null);
  const [lastPlayedUid, setLastPlayedUid] = useState<string>(() => {
    try {
      return localStorage.getItem("mp_last_played_uid") || "";
    } catch {
      return "";
    }
  });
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

  const activeCol = collections.find((c) => c.id === activeColId) || null;

  const visible = jobs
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

  function playPrevInQueue() {
    if (!playingJob || queueUids.length === 0) return;
    const idx = queueUids.indexOf(playingJob.job_uid);
    const prevUid = idx > 0 ? queueUids[idx - 1] : null;
    if (!prevUid) return;
    const prevJob = jobs.find((j) => j.job_uid === prevUid && isPlayableMedia(j));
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
        await navigator.clipboard.writeText(res.download_url).catch(() => {});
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
          await navigator.clipboard.writeText(exp.download_url).catch(() => {});
          hapticNotify("success");
          onNotify(lang === "en" ? "Download link copied to clipboard." : "لینک مستقیم دانلود کپی شد.");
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
              if (id === "reports") {
                if (!userReport) loadReport();
                if (!reportsHub) loadReportsHub();
              }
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
        <div class="glass-card rounded-3xl p-4 space-y-3 anim-fade-up">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <IosTile color="green" icon={CalendarClock} size={14} compact solid />
              <span class="text-xs font-extrabold truncate">{t("scheduled_list_title")}</span>
            </div>
            <button
              type="button"
              onClick={loadScheduled}
              aria-label="Refresh scheduled"
              class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0 transition active:scale-95"
            >
              <RefreshCw size={12} />
            </button>
          </div>
          {scheduledPosts.length === 0 ? (
            <div class="empty-state-dashed py-6 px-4 text-center text-xs text-[var(--text-secondary)]">
              {t("library_empty")}
            </div>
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
                    class="inset-box rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2.5 text-xs"
                  >
                    {isPending ? (
                      <button
                        type="button"
                        onClick={() => cancelSchedule(sp.id)}
                        aria-label="Cancel schedule"
                        class="w-8 h-8 rounded-full badge-danger flex items-center justify-center shrink-0 transition active:scale-95"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : (
                      <span class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0 opacity-60">
                        <CheckCircle2 size={13} />
                      </span>
                    )}
                    <div class="min-w-0 flex-1 text-end space-y-1">
                      <div class="flex items-center justify-end gap-2">
                        <span class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${stBadge}`}>
                          {stLabel}
                        </span>
                        <span dir="ltr" class="font-extrabold truncate text-[var(--text-primary)]">
                          {displayTarget}
                        </span>
                      </div>
                      <div class="flex items-center justify-end gap-1 text-[10.5px] text-[var(--text-secondary)] tabular-nums">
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
          {/* Compact Search + Collapsible Filter Drawer + 3-Way View Switcher */}
          <div class="glass-card rounded-3xl p-2.5 space-y-2.5">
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
                class={`relative w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition ${
                  filtersOpen || activeFilterCount > 0
                    ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                    : "inset-box text-[var(--text-secondary)]"
                }`}
              >
                <SlidersHorizontal size={14} />
                {activeFilterCount > 0 && !filtersOpen && (
                  <span class="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full badge-warning text-[8.5px] font-extrabold flex items-center justify-center tabular-nums">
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
                    class={`w-7 h-7 rounded-full flex items-center justify-center transition ${
                      viewMode === vm
                        ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <VIcon size={12} />
                  </button>
                ))}
              </div>
            </div>

            {filtersOpen && (
              <div class="space-y-2.5 pt-2.5 border-t border-[var(--border-subtle)] anim-pop">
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
                      class={`py-1.5 px-1 rounded-xl text-[10.5px] font-bold text-center truncate transition ${
                        mediaFilter === mId
                          ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                          : "inset-box text-[var(--text-secondary)]"
                      }`}
                    >
                      {mLabel}
                    </button>
                  ))}
                </div>

                {/* Actions + Sort Bar */}
                <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] flex-wrap">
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
                        class="badge-danger px-2.5 py-1.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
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
                        class="badge-music px-2.5 py-1.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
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
                        class={`px-2.5 py-1.5 rounded-full text-[10.5px] font-bold transition ${
                          selectMode ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
                        }`}
                      >
                        {selectMode ? (lang === "en" ? "Done" : "بستن") : (lang === "en" ? "Select" : "انتخاب")}
                      </button>
                    )}
                  </div>
                  <div class="ios-segment-track p-0.5 w-full grid grid-cols-2 gap-0.5">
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
                        class={`py-1.5 px-2 rounded-full text-[10.5px] font-bold text-center transition ${
                          sortBy === sId ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm" : "text-[var(--text-secondary)]"
                        }`}
                      >
                        {sLbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {selectMode && selectedUids.size > 0 && (
              <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] text-[11px]">
                <span class="font-bold text-[var(--accent)] tabular-nums">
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
            <div class="flex items-center justify-between gap-2 glass-card rounded-2xl px-3 py-2 text-[11px]">
              <span class="font-bold text-[var(--accent)]">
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
            class="w-full glass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-start anim-fade-up active:scale-[0.98]"
          >
            <span
              aria-label={lang === "en" ? "Resume" : "پخش"}
              class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0"
            >
              <Play size={13} />
            </span>
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="min-w-0 text-end">
                <div class="text-[10px] font-bold text-[var(--text-secondary)]">
                  {lang === "en" ? "Continue listening" : "ادامه پخش"}
                </div>
                <div dir="auto" class="text-[11.5px] font-bold truncate">
                  {cleanMediaTitle(resumeJob.title)}
                </div>
              </div>
              <span class="ios-tile ios-tile-sm ios-tile-green shrink-0">
                <Play size={12} />
              </span>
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
                class="px-4 py-1.5 rounded-full badge-accent text-xs font-bold"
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
                      try {
                        localStorage.setItem("mp_last_played_uid", job.job_uid);
                      } catch {
                        // ignore storage quota errors
                      }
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
                    <span class="px-2.5 py-0.5 rounded-full ios-glass-pill text-[10px] font-extrabold text-[var(--text-secondary)]">
                      {groupLbl}
                    </span>
                    <span class="flex-1 border-t border-[var(--border-subtle)]" />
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
              class={`btn-secondary w-full py-2.5 rounded-2xl text-xs font-bold ${viewMode === "grid" ? "col-span-2" : ""}`}
            >
              {lang === "en" ? `Show more (${visible.length - visibleLimit})` : `نمایش بیشتر (${visible.length - visibleLimit})`}
            </button>
          )}
        </div>
      )}
        </>
        );
      })()}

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

      {/* Scheduled Channel Publisher Modal */}
      <SheetModal
        open={Boolean(schedulingUid)}
        onClose={() => {
          if (!schedBusy) setSchedulingUid(null);
        }}
        title={t("schedule_title")}
        icon={CalendarClock}
        iconColor="amber"
        busy={schedBusy}
      >
        <div class="space-y-3 text-xs">
          <div class="notice-warning-box px-3 py-2 text-[10.5px] leading-relaxed flex items-start gap-2">
            <AlertTriangle size={13} class="text-status-warning shrink-0 mt-0.5" />
            <span class="text-[var(--text-primary)]">
              {lang === "en"
                ? "The bot must be an admin in the target channel/group with permission to post messages, and you must be an admin of that chat."
                : "ربات باید در کانال/گروه مقصد ادمین بوده و دسترسی ارسال پیام داشته باشد. همچنین فقط ادمین‌های همان کانال می‌توانند پست زمان‌بندی کنند."}
            </span>
          </div>
          <div class="space-y-1.5">
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1">
              <AtSign size={11} class="shrink-0" />
              <span>{lang === "en" ? "Target Channel" : "کانال مقصد"}</span>
            </label>
            <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
              <Send size={14} class="text-[var(--accent)] shrink-0" />
              <input
                type="text"
                dir="ltr"
                value={targetChannel}
                onInput={(e) => setTargetChannel((e.target as HTMLInputElement).value)}
                placeholder="@mychannel"
                class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
              />
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1">
              <Clock size={11} class="shrink-0" />
              <span>{lang === "en" ? "Send Delay (minutes)" : "تاخیر ارسال (دقیقه)"}</span>
            </label>
            <div class="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["15", lang === "en" ? "15 min" : "15 دقیقه"],
                  ["30", lang === "en" ? "30 min" : "30 دقیقه"],
                  ["60", lang === "en" ? "60 min" : "60 دقیقه"],
                  ["180", lang === "en" ? "180 min" : "180 دقیقه"],
                ] as const
              ).map(([mins, lbl]) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setDelayMin(mins);
                  }}
                  class={`py-2 rounded-2xl text-[11px] font-bold transition tabular-nums ${
                    delayMin === mins
                      ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                      : "inset-box text-[var(--text-secondary)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div class="flex items-center gap-2 pt-1">
              <span class="text-[10.5px] font-semibold text-[var(--text-secondary)] shrink-0">
                {lang === "en" ? "Custom minutes:" : "زمان دلخواه (دقیقه):"}
              </span>
              <input
                type="number"
                min={1}
                dir="ltr"
                value={delayMin}
                onInput={(e) => setDelayMin((e.target as HTMLInputElement).value)}
                class="input-base flex-1 text-center text-xs font-bold tabular-nums py-2"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={schedBusy || !targetChannel.trim()}
            onClick={submitSchedule}
            class="btn-teal-action w-full py-2.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            {schedBusy ? <Loader2 size={14} class="animate-spin" /> : <Check size={15} strokeWidth={2.6} />}
            <span>{schedBusy ? t("loading") : t("schedule_submit")}</span>
          </button>
        </div>
      </SheetModal>

      {/* Playlist Picker Modal (when user has 2+ playlists) */}
      <SheetModal
        open={Boolean(playlistPickerJob)}
        onClose={() => {
          if (!colBusy) setPlaylistPickerJob(null);
        }}
        title={lang === "en" ? "Save to Playlist" : "ذخیره در پلی‌لیست"}
        icon={ListMusic}
        iconColor="violet"
        busy={colBusy}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          {collections.map((col) => {
            const inside = Boolean(playlistPickerJob && col.job_uids.includes(playlistPickerJob.job_uid));
            return (
              <button
                key={col.id}
                type="button"
                disabled={colBusy}
                onClick={async () => {
                  if (!playlistPickerJob || colBusy) return;
                  setColBusy(true);
                  try {
                    await api.post(`/api/user/collections/${col.id}/toggle`, {
                      job_uid: playlistPickerJob.job_uid,
                    });
                    hapticNotify("success");
                    onNotify(
                      inside
                        ? lang === "en"
                          ? `Removed from "${col.name}"`
                          : `از «${col.name}» حذف شد.`
                        : lang === "en"
                          ? `Saved to "${col.name}" ✓`
                          : `در «${col.name}» ذخیره شد ✓`,
                    );
                    await loadCollections();
                    setPlaylistPickerJob(null);
                  } catch (err) {
                    hapticNotify("error");
                    onNotify((err as Error).message, true);
                  } finally {
                    setColBusy(false);
                  }
                }}
                class="w-full py-2.5 flex items-center justify-between gap-2.5 text-xs transition active:scale-[0.99] disabled:opacity-50"
              >
                {inside ? (
                  <span class="badge-success px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
                    <CheckCircle2 size={11} />
                    <span>{lang === "en" ? "Saved" : "ذخیره‌شده"}</span>
                  </span>
                ) : (
                  <span class="badge-accent px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0">
                    {lang === "en" ? "+ Add" : "+ افزودن"}
                  </span>
                )}
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="min-w-0 text-end">
                    <div class="font-bold truncate">{col.name}</div>
                    <div class="text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                      {col.job_uids.length} {lang === "en" ? "items" : "فایل"}
                    </div>
                  </div>
                  <IosTile color={inside ? "green" : "violet"} icon={ListMusic} size={14} compact solid={inside} />
                </div>
              </button>
            );
          })}
        </div>
      </SheetModal>

      {/* Cloud Export Guide & Direct Link Modal */}
      <SheetModal
        open={Boolean(cloudModalJob)}
        onClose={() => {
          if (!cloudBusy) {
            setCloudModalJob(null);
            setCloudLinkUrl("");
          }
        }}
        title={lang === "en" ? "Cloud Link & Export" : "لینک مستقیم و فضای ابری"}
        subtitle={cloudModalJob ? cleanMediaTitle(cloudModalJob.title) : undefined}
        icon={CloudUpload}
        iconColor="blue"
        busy={cloudBusy}
      >
        <div class="space-y-3 text-xs">
          <div class="inset-box rounded-2xl p-3 space-y-2 leading-relaxed text-[var(--text-secondary)]">
            <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
              <span class="text-[11px] font-bold text-[var(--text-primary)]">
                {lang === "en" ? "Temporary Direct Link" : "لینک مستقیم و موقت"}
              </span>
              <span class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-bold shrink-0">
                {lang === "en" ? "Valid for 1 hour" : "اعتبار: ۱ ساعت"}
              </span>
            </div>
            <p>
              {lang === "en"
                ? "This creates a temporary direct download link (valid for 1 hour) and copies it to your clipboard so you can save it in a browser, download manager, or another device."
                : "این گزینه یک لینک دانلود مستقیم (با اعتبار ۱ ساعت) می‌سازد و در کلیپ‌بورد کپی می‌کند تا بتوانید فایل را در مرورگر، دانلود منیجر یا دستگاه دیگر ذخیره کنید."}
            </p>
            <p class="text-[11px] pt-1 border-t border-[var(--border-subtle)]">
              {lang === "en"
                ? "Note: Links are not stored permanently; regenerate anytime from this modal. For automatic webhooks, set your URL in Account → Automation."
                : "نکته: لینک‌ها دائمی ذخیره نمی‌شوند و هر زمان از همین بخش می‌توانید لینک جدید بسازید. اگر وب‌هوک را در «حساب من ← خودکار» ثبت کرده باشید، به‌صورت خودکار ارسال می‌شود."}
            </p>
          </div>

          {cloudLinkUrl && (
            <div dir="ltr" class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2">
              <code class="text-[11px] truncate text-[var(--accent)] flex-1 min-w-0 text-left">
                {cloudLinkUrl}
              </code>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(cloudLinkUrl).catch(() => {});
                  hapticNotify("success");
                  onNotify(t("copied_toast"));
                }}
                aria-label={t("copied_toast")}
                class="p-1.5 rounded-lg badge-accent shrink-0"
              >
                <Copy size={13} />
              </button>
              <a
                href={cloudLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="p-1.5 rounded-lg badge-success shrink-0"
                aria-label="Open"
              >
                <ExternalLink size={13} />
              </a>
            </div>
          )}

          <button
            type="button"
            disabled={cloudBusy || !cloudModalJob}
            onClick={() => {
              if (cloudModalJob) return exportCloud(cloudModalJob.job_uid);
            }}
            class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {cloudBusy ? <Loader2 size={14} class="animate-spin" /> : <CloudUpload size={14} />}
            <span>
              {cloudLinkUrl
                ? lang === "en"
                  ? "Regenerate & Copy Link"
                  : "ساخت مجدد و کپی لینک"
                : lang === "en"
                  ? "Generate & Copy Link"
                  : "ساخت و کپی لینک دانلود"}
            </span>
          </button>
        </div>
      </SheetModal>
    </div>
  );
}

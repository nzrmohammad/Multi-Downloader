import { useEffect, useState } from "preact/hooks";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CloudUpload,
  Copy,
  Download,
  FolderHeart,
  FolderPlus,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-preact";
import { ConfirmActionModal } from "../components/ConfirmActionModal";
import { FloatingAudioPlayer } from "../components/FloatingAudioPlayer";
import { IosTile } from "../components/IosTile";
import { PlatformBrandTile, PlatformThumb } from "../components/PlatformThumb";
import { SearchPillInput } from "../components/SearchPillInput";
import { SheetModal } from "../components/SheetModal";
import { LibraryReportsSection } from "../components/library/LibraryReportsSection";
import { api } from "../lib/api";
import { triggerBlobDownload } from "../lib/download";
import { cleanMediaTitle, cleanProviderName, fmtBytes, fmtChartDayLabel, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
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

function resolveMediaTypeLabel(job: DownloadJobItem, lang: Lang): string {
  if (job.target_format && job.target_format !== "original") {
    return FORMAT_LABELS[job.target_format] || job.target_format;
  }
  const mt = (job.media_type || "").toLowerCase();
  if (lang === "en") {
    if (mt === "video") return "Video";
    if (mt === "audio") return "Audio";
    if (mt === "voice") return "Voice";
    if (mt === "video_note") return "Video Note";
    if (mt === "photo") return "Photo";
    if (mt === "animation") return "GIF";
    if (mt === "sticker") return "Sticker";
    if (mt === "document") return "Document";
    return "Original";
  }
  if (mt === "video") return "ویدیو";
  if (mt === "audio") return "فایل صوتی";
  if (mt === "voice") return "ویس";
  if (mt === "video_note") return "ویدیو دایره‌ای";
  if (mt === "photo") return "تصویر";
  if (mt === "animation") return "گیف متحرک";
  if (mt === "sticker") return "استیکر";
  if (mt === "document") return "سند";
  return "فایل اصلی";
}

export function LibraryPage({ me = null, jobs, providers, lang, badgeSide = "auto", wheelStatus = null, onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<"archive" | "collections" | "reports" | "scheduled">("archive");
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [reportsHub, setReportsHub] = useState<UserReportsHubPayload | null>(null);
  const [reportDays, setReportDays] = useState<"1" | "7" | "14" | "30">("14");
  const [monthOffset, setMonthOffset] = useState(0);
  const [dateFilter, setDateFilter] = useState<string | null>(null);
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
  const [selectMode, setSelectMode] = useState(false);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const [collections, setCollections] = useState<LibraryCollectionItem[]>([]);
  const [activeColId, setActiveColId] = useState<number | null>(null);
  const [newColName, setNewColName] = useState("");
  const [colBusy, setColBusy] = useState(false);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState<LibraryCollectionItem | null>(null);

  const [schedulingUid, setSchedulingUid] = useState<string | null>(null);
  const [targetChannel, setTargetChannel] = useState("");
  const [delayMin, setDelayMin] = useState("30");
  const [schedBusy, setSchedBusy] = useState(false);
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
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)] flex-wrap">
              <div class="flex items-center gap-1.5">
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
                    class="badge-music px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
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
                    class={`px-2.5 py-1 rounded-full text-[10.5px] font-bold transition ${
                      selectMode ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
                    }`}
                  >
                    {selectMode ? (lang === "en" ? "Done" : "بستن") : (lang === "en" ? "Select" : "انتخاب چندتایی")}
                  </button>
                )}
              </div>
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

      {visible.length === 0 ? (
        <div class="glass-card rounded-3xl p-4">
          <div class="empty-state-dashed py-7 px-4 text-center space-y-2.5">
            <div class="flex justify-center">
              <IosTile color="blue" icon={FolderHeart} size={22} />
            </div>
            <div class="font-extrabold text-sm">
              {filter !== "all" || mediaFilter !== "all" || searchQuery || dateFilter ? t("lib_empty_filtered") : t("library_empty")}
            </div>
            {(filter !== "all" || mediaFilter !== "all" || searchQuery || dateFilter) && (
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

                {/* Card Body: 56px Thumbnail on Left, Title lifted up + Date/Size/Type directly beneath */}
                <div
                  dir="ltr"
                  onClick={() => {
                    if (selectMode && job.has_file_id) {
                      setSelectedUids((prev) => {
                        const next = new Set(prev);
                        if (next.has(job.job_uid)) next.delete(job.job_uid);
                        else next.add(job.job_uid);
                        return next;
                      });
                    }
                  }}
                  class={`flex items-start gap-3 ${
                    selectMode && job.has_file_id ? "cursor-pointer" : ""
                  } ${selectMode && selectedUids.has(job.job_uid) ? "opacity-95" : ""}`}
                >
                  {selectMode && job.has_file_id && (
                    <span
                      class={`mt-4 w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-extrabold ${
                        selectedUids.has(job.job_uid)
                          ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]"
                          : "inset-box text-[var(--text-secondary)]"
                      }`}
                    >
                      {selectedUids.has(job.job_uid) ? "✓" : ""}
                    </span>
                  )}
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
                          <span>-</span>
                          <span>{fmtBytes(job.file_size_bytes)}</span>
                        </>
                      )}
                      <span>-</span>
                      <span dir={lang === "en" ? "ltr" : "rtl"}>{resolveMediaTypeLabel(job, lang)}</span>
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

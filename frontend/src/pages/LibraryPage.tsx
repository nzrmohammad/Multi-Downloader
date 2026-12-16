import { useEffect, useState } from "preact/hooks";
import {
  Award,
  BarChart3,
  CalendarClock,
  CloudUpload,
  Download,
  Flame,
  FolderHeart,
  FolderPlus,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  SkipForward,
  Trash2,
  TrendingUp,
  Volume2,
  X,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { StoryCardModal } from "../components/StoryCardModal";
import { SegmentedBar } from "../components/settings/SettingControls";
import { api } from "../lib/api";
import { fmtBytes, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getInitData, getWebSessionToken, hapticImpact, hapticNotify } from "../lib/telegram";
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
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const AUDIO_FORMATS = new Set(["mp3", "m4a", "flac", "voice"]);

export function LibraryPage({ me = null, jobs, providers, lang, onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<"archive" | "collections" | "reports" | "scheduled">("archive");
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [reportDays, setReportDays] = useState<"1" | "7" | "14" | "30">("14");
  const [storyOpen, setStoryOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [mediaFilter, setMediaFilter] = useState<"all" | "video" | "audio" | "image">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [playingJob, setPlayingJob] = useState<DownloadJobItem | null>(null);
  const [queueUids, setQueueUids] = useState<string[]>([]);

  const [collections, setCollections] = useState<LibraryCollectionItem[]>([]);
  const [activeColId, setActiveColId] = useState<number | null>(null);
  const [newColName, setNewColName] = useState("");

  const [schedulingUid, setSchedulingUid] = useState<string | null>(null);
  const [targetChannel, setTargetChannel] = useState("");
  const [delayMin, setDelayMin] = useState(30);
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPostItem[]>([]);
  const [loadedScheduled, setLoadedScheduled] = useState(false);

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

  const visible = jobs.filter((j) => {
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
  });

  function playNextInQueue() {
    if (!playingJob || queueUids.length === 0) return;
    const idx = queueUids.indexOf(playingJob.job_uid);
    const nextUid = idx >= 0 && idx + 1 < queueUids.length ? queueUids[idx + 1] : null;
    if (!nextUid) {
      setQueueUids([]);
      return;
    }
    const nextJob = jobs.find((j) => j.job_uid === nextUid && isPlayableMedia(j));
    if (nextJob) setPlayingJob(nextJob);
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

  async function submitSchedule() {
    if (!schedulingUid || !targetChannel.trim()) return;
    try {
      await api.post("/api/user/scheduled-posts", {
        target_chat_id: targetChannel.trim(),
        job_uid: schedulingUid,
        delay_minutes: delayMin,
      });
      setSchedulingUid(null);
      hapticNotify("success");
      onNotify(t("schedule_ok"));
      loadScheduled();
    } catch (err) {
      onNotify((err as Error).message, true);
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
      <div class="flex items-center justify-between">
        <h2 class="font-extrabold text-base">{t("library_title")}</h2>
        <button
          type="button"
          onClick={onRefresh}
          class="p-2 rounded-xl glass-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Icon Segmented Control (Screenshot 2 style) */}
      <div class="glass-card rounded-2xl p-1.5 grid grid-cols-4 gap-1">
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
            class={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 transition text-[10px] font-bold ${
              section === id ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
            }`}
          >
            <IosTile color={color} icon={Icon} size={13} />
            <span class="truncate max-w-full">{label}</span>
          </button>
        ))}
      </div>

      {section === "reports" && (
        <div class="glass-card rounded-3xl p-4 space-y-3.5 anim-fade-up">
          <div class="space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="amber" icon={BarChart3} size={14} />
              <span>{t("report_title")}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  const blob = await api.downloadBlob("/api/user/reports/export.csv");
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "mediapulse_history.csv";
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                class="badge-info py-2 px-3 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                    api.downloadBlob("/api/user/reports/card").then((blob) => {
                      const u = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = u;
                      a.download = "mediapulse_wrapped.png";
                      a.click();
                      URL.revokeObjectURL(u);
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
            <div class="h-32 rounded-2xl anim-shimmer" />
          ) : (
            <>
              {/* 3 KPI Summary Cards */}
              <div class="grid grid-cols-3 gap-2 text-center">
                <div class="inset-box p-2.5 space-y-1">
                  <div class="flex justify-center">
                    <IosTile color="green" icon={Download} size={13} />
                  </div>
                  <div class="font-extrabold text-sm">{userReport.period_completed ?? userReport.completed_downloads}</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{t("reports_total_success")}</div>
                </div>
                <div class="inset-box p-2.5 space-y-1">
                  <div class="flex justify-center">
                    <IosTile color="blue" icon={TrendingUp} size={13} />
                  </div>
                  <div dir="ltr" class="font-extrabold text-sm text-[var(--accent)]">
                    {fmtBytes(userReport.period_bytes ?? userReport.total_bytes)}
                  </div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{t("reports_traffic")}</div>
                </div>
                <div class="inset-box p-2.5 space-y-1">
                  <div class="flex justify-center">
                    <IosTile color="amber" icon={Flame} size={13} />
                  </div>
                  <div class="font-extrabold text-sm text-status-success">{userReport.success_rate_pct}%</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">
                    {t("reports_rate")} · {userReport.streak_best}d
                  </div>
                </div>
              </div>

              {/* Upgraded Daily Activity Bar Chart */}
              <div class="inset-box p-3.5 space-y-2.5">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-bold text-[var(--text-secondary)]">
                    {lang === "en" ? `Daily Activity (${reportDays}d)` : `نمودار فعالیت (${reportDays} روزه)`}
                  </span>
                  <span class="px-2 py-0.5 rounded-full badge-accent font-bold text-[10px]">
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
                    {userReport.daily_series.map((pt) => {
                      const maxV = Math.max(1, ...userReport.daily_series.map((d) => d.count));
                      const hPct = pt.count > 0 ? Math.max(16, Math.round((pt.count / maxV) * 100)) : 6;
                      return (
                        <div key={pt.date} class="flex-1 flex flex-col items-center justify-end h-full gap-1">
                          <div class="flex-1 w-full flex flex-col items-center justify-end">
                            {pt.count > 0 && (
                              <span class="text-[9px] font-extrabold text-[var(--accent)] leading-none mb-0.5">
                                {pt.count}
                              </span>
                            )}
                            <div
                              class={`w-full rounded-t-full transition-all ${pt.count === 0 ? "opacity-25" : ""}`}
                              style={{ height: `${hPct}%`, backgroundColor: "var(--accent)" }}
                              title={`${pt.date}: ${pt.count}`}
                            />
                          </div>
                          <span class="text-[8.5px] text-[var(--text-secondary)] truncate max-w-full">
                            {pt.date.slice(8)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Top Platforms Breakdown */}
              {userReport.top_platforms && userReport.top_platforms.length > 0 && (
                <div class="inset-box p-3 space-y-2">
                  <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                    {t("reports_platforms_title")}
                  </div>
                  {userReport.top_platforms.slice(0, 4).map((pl) => {
                    const maxP = Math.max(1, ...userReport.top_platforms.map((x) => x.count));
                    const wPct = Math.max(12, Math.round((pl.count / maxP) * 100));
                    return (
                      <div key={pl.platform} class="space-y-1 text-[11px]">
                        <div dir="ltr" class="flex items-center justify-between font-bold">
                          <span class="uppercase">{pl.platform}</span>
                          <span class="text-[var(--text-secondary)]">
                            {pl.count}× · {fmtBytes(pl.bytes)}
                          </span>
                        </div>
                        <div class="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <div class="h-full rounded-full" style={{ width: `${wPct}%`, backgroundColor: "var(--accent)" }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Badges Grid with Progress Bars */}
              <div class="grid grid-cols-2 gap-2">
                {userReport.badges.map((b) => {
                  const pct = Math.min(100, Math.round((b.progress / Math.max(1, b.target)) * 100));
                  return (
                    <div
                      key={b.id}
                      class={`inset-box p-2.5 space-y-1.5 text-[11px] ${
                        b.earned ? "border border-[var(--accent)]" : "opacity-80"
                      }`}
                    >
                      <div class="flex items-center gap-2">
                        <span class="text-lg shrink-0">{b.icon}</span>
                        <div class="min-w-0 flex-1">
                          <div class="font-bold truncate">{lang === "en" ? b.title_en : b.title_fa}</div>
                          <div class="text-[10px] text-[var(--text-secondary)]">
                            {b.progress}/{b.target}
                          </div>
                        </div>
                      </div>
                      <div class="h-1 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <div class="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Scheduled Channel Publisher Box */}
      {schedulingUid && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5 border border-[var(--accent)]/40 anim-pop">
          <div class="flex items-center justify-between text-xs font-bold">
            <span>{t("schedule_title")}</span>
            <button type="button" onClick={() => setSchedulingUid(null)} class="p-1 rounded-lg badge-muted">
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
              onInput={(e) => setDelayMin(Number((e.target as HTMLInputElement).value))}
              class="input-base w-20 text-center"
            />
          </div>
          <button type="button" onClick={submitSchedule} class="btn-primary py-2">
            {t("schedule_submit")}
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
            <button type="button" onClick={loadScheduled} class="p-1.5 rounded-lg badge-muted">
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
                  <button type="button" onClick={() => cancelSchedule(sp.id)} class="p-1.5 rounded-lg badge-danger">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* In-App Audio Player for Archive Tracks */}
      {playingJob && (
        <div class="glass-card rounded-3xl p-3.5 space-y-2 border border-[var(--accent)]/40 anim-pop">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <div class="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Volume2 size={16} />
              </div>
              <div class="min-w-0">
                <div class="text-[10px] text-[var(--accent)] font-bold">{t("player_playing")}</div>
                <div class="text-xs font-bold truncate">{playingJob.title}</div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              {queueUids.length > 1 && (
                <button
                  type="button"
                  onClick={playNextInQueue}
                  class="p-1.5 rounded-xl badge-accent shrink-0"
                >
                  <SkipForward size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPlayingJob(null);
                  setQueueUids([]);
                }}
                title={t("player_close")}
                class="p-1.5 rounded-xl badge-muted shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          {playingJob.media_type === "video" ? (
            <video
              key={playingJob.job_uid}
              controls
              autoplay
              playsInline
              onEnded={playNextInQueue}
              class="w-full max-h-56 rounded-2xl bg-[var(--bg-inset)]"
              src={buildStreamUrl(playingJob.job_uid)}
            />
          ) : (
            <audio
              key={playingJob.job_uid}
              controls
              autoplay
              onEnded={playNextInQueue}
              class="w-full h-9"
              src={buildStreamUrl(playingJob.job_uid)}
            />
          )}
        </div>
      )}

      {/* Personal Playlists / Collections */}
      {section === "collections" && (
        <div class="glass-card rounded-3xl p-3 space-y-2">
        <div class="flex items-center justify-between gap-2 text-xs font-bold">
          <span class="flex items-center gap-1.5">
            <ListMusic size={14} class="text-[var(--accent)]" />
            <span>{t("collections_title")}</span>
          </span>
          {activeCol && (
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const res = await api.post<{ is_public: boolean; share_slug: string | null }>(
                    `/api/user/collections/${activeCol.id}/publish`,
                    { is_public: !activeCol.is_public },
                  );
                  onNotify(res.is_public ? `🌐 منتشر شد (#${res.share_slug})` : "🔒 خصوصی شد");
                  loadCollections();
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
                    }
                  }}
                  class="px-2.5 py-1 rounded-xl badge-success text-[11px]"
                >
                  {t("collection_play_all")} ({activeCol.job_uids.length})
                </button>
              )}
            </div>
          )}
        </div>
        <div class="flex gap-1.5">
          <input
            type="text"
            value={newColName}
            onInput={(e) => setNewColName((e.target as HTMLInputElement).value)}
            placeholder={t("collection_new_ph")}
            class="input-base py-1.5 flex-1"
          />
          <button
            type="button"
            disabled={!newColName.trim()}
            onClick={async () => {
              const res = await api.post<{ collection: LibraryCollectionItem }>("/api/user/collections", {
                name: newColName.trim(),
              });
              setNewColName("");
              setActiveColId(res.collection.id);
              loadCollections();
            }}
            class="btn-secondary py-1.5 shrink-0"
          >
            {t("collection_create_btn")}
          </button>
        </div>
        {collections.length > 0 && (
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveColId(null)}
              class={`shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                activeColId === null ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
              }`}
            >
              {t("filter_all")}
            </button>
            {collections.map((col) => (
              <div key={col.id} class="shrink-0 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveColId(col.id)}
                  class={`px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                    activeColId === col.id ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "inset-box"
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
          {/* Search & Media Type Quick Filters */}
          <div class="space-y-2">
        <div class="flex items-center gap-2 glass-card rounded-2xl px-3 py-1.5">
          <Search size={14} class="text-[var(--text-secondary)] shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
            placeholder={t("lib_search_ph")}
            class="w-full bg-transparent text-xs py-1 focus:outline-none"
          />
        </div>
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar">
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
              class={`shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                mediaFilter === mId ? "badge-accent" : "glass-card text-[var(--text-secondary)]"
              }`}
            >
              {mLabel}
            </button>
          ))}
        </div>
      </div>

      <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setFilter("all")}
          class={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold ${
            filter === "all" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "glass-card text-[var(--text-secondary)]"
          }`}
        >
          {t("filter_all")} ({jobs.length})
        </button>
        {providers.map((p) => (
          <button
            key={p.platform_id}
            type="button"
            onClick={() => setFilter(p.platform_id)}
            class={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold ${
              filter === p.platform_id ? "text-[var(--text-on-accent)]" : "glass-card text-[var(--text-secondary)]"
            }`}
            style={filter === p.platform_id ? { backgroundColor: p.accent_color } : undefined}
          >
            {p.display_name}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div class="glass-card rounded-3xl p-8 text-center text-sm text-[var(--text-secondary)]">
          {t("library_empty")}
        </div>
      ) : (
        <div class="space-y-2.5">
          {visible.map((job) => {
            const isPlayingThis = playingJob?.job_uid === job.job_uid;
            return (
              <div key={job.job_uid} class="glass-card rounded-2xl p-3 space-y-2.5">
                {/* Top Row: Thumbnail + Title & Single Clean Metadata Line */}
                <div class="flex items-center gap-3">
                  {job.thumbnail_url ? (
                    <img src={job.thumbnail_url} alt="" class="w-12 h-12 rounded-xl object-cover shrink-0" />
                  ) : (
                    <div class="w-12 h-12 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center font-bold text-xs shrink-0 uppercase">
                      {job.platform.slice(0, 2)}
                    </div>
                  )}

                  <div class="min-w-0 flex-1 space-y-1">
                    {/* Line 1: Title starting from Left */}
                    <div dir="ltr" class="font-bold text-xs truncate text-left">
                      {job.title}
                    </div>
                    {/* Line 2: Format, Size, Date without duplicate platform name, aligned Left */}
                    <div dir="ltr" class="text-[10.5px] text-[var(--text-secondary)] flex items-center justify-start gap-1.5 flex-wrap">
                      <span>{FORMAT_LABELS[job.target_format] || job.target_format}</span>
                      {job.file_size_bytes > 0 && (
                        <>
                          <span>·</span>
                          <span>{fmtBytes(job.file_size_bytes)}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>{fmtJalaliDate(job.created_at, lang)}</span>
                    </div>
                    {/* Line 3: Hashtags aligned Left with # on the Left */}
                    {job.tags && job.tags.length > 0 && (
                      <div dir="ltr" class="flex flex-wrap justify-start gap-1 pt-0.5">
                        {job.tags.slice(0, 3).map((tg) => {
                          const label = tg.startsWith("#") ? tg : `#${tg}`;
                          return (
                            <button
                              key={tg}
                              type="button"
                              dir="ltr"
                              onClick={() => setSearchQuery(tg)}
                              class="text-[9.5px] px-2 py-0.5 rounded-full badge-muted font-bold"
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {job.status === "failed" && (
                      <div class="text-[11px] text-status-danger truncate">{job.error_message || t("error_label")}</div>
                    )}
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
                            setPlayingJob(isPlayingThis ? null : job);
                          }}
                          title={t("player_play")}
                          class={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 ${
                            isPlayingThis ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-music"
                          }`}
                        >
                          {isPlayingThis ? <Pause size={13} /> : <Play size={13} />}
                          <span>{t("player_play")}</span>
                        </button>
                      )}
                      {job.has_file_id && activeCol && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/user/collections/${activeCol.id}/toggle`, { job_uid: job.job_uid });
                            loadCollections();
                          }}
                          class="p-1.5 rounded-xl badge-accent"
                        >
                          <FolderPlus size={14} />
                        </button>
                      )}
                      {job.has_file_id && (
                        <>
                          <a href={buildStreamUrl(job.job_uid)} download class="p-1.5 rounded-xl badge-success">
                            <Download size={14} />
                          </a>
                          <button
                            type="button"
                            onClick={() => setSchedulingUid(job.job_uid)}
                            title={t("schedule_btn")}
                            class="p-1.5 rounded-xl badge-warning"
                          >
                            <CalendarClock size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportCloud(job.job_uid)}
                            title={t("export_btn")}
                            class="p-1.5 rounded-xl badge-info"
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
        </div>
      )}
        </>
      )}
    </div>
  );
}

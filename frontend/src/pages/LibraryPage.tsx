import { useEffect, useState } from "preact/hooks";
import {
  CalendarClock,
  CloudUpload,
  Download,
  FolderPlus,
  ListMusic,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  SkipForward,
  Trash2,
  Volume2,
  X,
} from "lucide-preact";
import { api } from "../lib/api";
import { fmtBytes, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getInitData, getWebSessionToken, hapticImpact, hapticNotify } from "../lib/telegram";
import type { DownloadJobItem, LibraryCollectionItem, ProviderItem, ScheduledPostItem } from "../types";

interface Props {
  jobs: DownloadJobItem[];
  providers: ProviderItem[];
  lang: Lang;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const AUDIO_FORMATS = new Set(["mp3", "m4a", "flac", "voice"]);

export function LibraryPage({ jobs, providers, lang, onRefresh, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<"archive" | "collections" | "scheduled">("archive");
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

      {/* Segmented Control */}
      <div class="ios-segment-track">
        {(
          [
            ["archive", t("lib_tab_archive")],
            ["collections", t("lib_tab_collections")],
            ["scheduled", t("lib_tab_scheduled")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSection(id);
              if (id === "scheduled" && !loadedScheduled) loadScheduled();
            }}
            class={`ios-segment-btn ${section === id ? "ios-segment-active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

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

      {section !== "scheduled" && (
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
              <div key={job.job_uid} class="glass-card rounded-2xl p-3 flex items-center gap-3">
                {job.thumbnail_url ? (
                  <img src={job.thumbnail_url} alt="" class="w-12 h-12 rounded-xl object-cover shrink-0" />
                ) : (
                  <div class="w-12 h-12 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center font-bold text-xs shrink-0 uppercase">
                    {job.platform.slice(0, 2)}
                  </div>
                )}

                <div class="min-w-0 flex-1">
                  <div class="font-bold text-xs truncate">{job.title}</div>
                  <div class="text-[11px] text-[var(--text-secondary)] mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>{job.platform}</span>
                    <span>• {FORMAT_LABELS[job.target_format] || job.target_format}</span>
                    {job.file_size_bytes > 0 && <span>• {fmtBytes(job.file_size_bytes)}</span>}
                    <span>• {fmtJalaliDate(job.created_at, lang)}</span>
                  </div>
                  {job.tags && job.tags.length > 0 && (
                    <div class="flex flex-wrap gap-1 mt-1">
                      {job.tags.slice(0, 3).map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => setSearchQuery(tg)}
                          class="text-[9px] px-1.5 py-0.5 rounded-full badge-muted font-bold"
                        >
                          {tg}
                        </button>
                      ))}
                    </div>
                  )}
                  {job.status === "failed" && (
                    <div class="text-[11px] text-status-danger truncate mt-0.5">{job.error_message || t("error_label")}</div>
                  )}
                  {job.status === "cancelled" && (
                    <div class="text-[11px] text-status-warning truncate mt-0.5">{t("cancelled_label")}</div>
                  )}
                </div>

                <div class="flex items-center gap-1 shrink-0">
                  {isPlayableMedia(job) && (
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setPlayingJob(isPlayingThis ? null : job);
                      }}
                      title={t("player_play")}
                      class={`p-2 rounded-xl text-xs font-bold ${isPlayingThis ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-music"}`}
                    >
                      {isPlayingThis ? <Pause size={14} /> : <Play size={14} />}
                    </button>
                  )}

                  {job.has_file_id && (
                    <>
                      {activeCol && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/user/collections/${activeCol.id}/toggle`, { job_uid: job.job_uid });
                            loadCollections();
                          }}
                          class="p-2 rounded-xl badge-accent"
                        >
                          <FolderPlus size={13} />
                        </button>
                      )}
                      <a
                        href={buildStreamUrl(job.job_uid)}
                        download
                        class="p-2 rounded-xl badge-success"
                      >
                        <Download size={13} />
                      </a>
                      <button
                        type="button"
                        onClick={() => setSchedulingUid(job.job_uid)}
                        title={t("schedule_btn")}
                        class="p-2 rounded-xl badge-warning"
                      >
                        <CalendarClock size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => exportCloud(job.job_uid)}
                        title={t("export_btn")}
                        class="p-2 rounded-xl badge-info"
                      >
                        <CloudUpload size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={sendingUid === job.job_uid}
                        onClick={() => resend(job.job_uid)}
                        class="px-2.5 py-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold flex items-center gap-1"
                      >
                        <Send size={13} />
                        <span>{t("resend_btn")}</span>
                      </button>
                    </>
                  )}
                </div>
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

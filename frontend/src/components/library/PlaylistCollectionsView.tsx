import { useState } from "preact/hooks";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  Film,
  Globe,
  GraduationCap,
  Heart,
  ListMusic,
  Lock,
  Mic,
  Music2,
  Play,
  Plus,
  Send,
  Shuffle,
  Trash2,
  X,
} from "lucide-preact";
import { ConfirmActionModal } from "../ConfirmActionModal";
import { IosTile, type IosTileColor } from "../IosTile";
import { PlatformBrandTile, PlatformThumb } from "../PlatformThumb";
import { EqualizerBars } from "./ArchiveJobCard";
import { api } from "../../lib/api";
import { cleanMediaTitle, fmtBytes } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { DownloadJobItem, LibraryCollectionItem, ProviderItem } from "../../types";

export type MoodId = "music" | "video" | "podcast" | "edu" | "saved";

const MOOD_STORAGE_KEY = "mp_col_moods_v1";
const ORDER_STORAGE_KEY = "mp_col_order_v1";

function readOrderMap(): Record<string, string[]> {
  try {
    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

function saveOrderMap(map: Record<string, string[]>): void {
  try {
    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

const MOOD_OPTIONS: { id: MoodId; labelFa: string; labelEn: string; icon: typeof Music2; color: IosTileColor }[] = [
  { id: "music", labelFa: "موزیک", labelEn: "Music", icon: Music2, color: "green" },
  { id: "video", labelFa: "ویدیو", labelEn: "Video", icon: Film, color: "blue" },
  { id: "podcast", labelFa: "پادکست", labelEn: "Podcast", icon: Mic, color: "amber" },
  { id: "edu", labelFa: "آموزشی", labelEn: "Study", icon: GraduationCap, color: "cyan" },
  { id: "saved", labelFa: "ذخیره", labelEn: "Saved", icon: Heart, color: "pink" },
];

function readMoodMap(): Record<string, MoodId> {
  try {
    const raw = localStorage.getItem(MOOD_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, MoodId>) : {};
  } catch {
    return {};
  }
}

function saveMoodMap(map: Record<string, MoodId>): void {
  try {
    localStorage.setItem(MOOD_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function PlaylistCollageCover({
  items,
  mood,
  providers,
  sizeClass = "aspect-square w-full",
}: {
  items: DownloadJobItem[];
  mood: MoodId;
  providers: ProviderItem[];
  sizeClass?: string;
}) {
  const moodMeta = MOOD_OPTIONS.find((m) => m.id === mood) || MOOD_OPTIONS[0];
  const MoodIcon = moodMeta.icon;
  const thumbs = items
    .map((j) => j.thumbnail_url)
    .filter((u): u is string => Boolean(u))
    .slice(0, 4);

  if (thumbs.length >= 4) {
    return (
      <div class={`${sizeClass} rounded-2xl overflow-hidden grid grid-cols-2 grid-rows-2 gap-[1px] bg-[var(--bg-card)]`}>
        {thumbs.map((src, i) => (
          <img key={i} src={src} alt="" class="w-full h-full object-cover" />
        ))}
      </div>
    );
  }
  if (thumbs.length >= 1) {
    return (
      <div class={`${sizeClass} rounded-2xl overflow-hidden relative bg-[var(--bg-inset)]`}>
        <img src={thumbs[0]} alt="" class="w-full h-full object-cover" />
        <div class="absolute inset-0 playlist-cover-scrim pointer-events-none" />
      </div>
    );
  }
  const topPlat = items[0]?.platform;
  const topProv = topPlat ? providers.find((p) => p.platform_id === topPlat) : undefined;
  return (
    <div
      class={`${sizeClass} rounded-2xl flex items-center justify-center`}
      style={{ background: topProv?.accent_color ? `color-mix(in srgb, ${topProv.accent_color} 22%, var(--bg-inset))` : "var(--accent-soft)" }}
    >
      <IosTile color={moodMeta.color} icon={MoodIcon} size={22} />
    </div>
  );
}

interface Props {
  collections: LibraryCollectionItem[];
  activeCol: LibraryCollectionItem | null;
  jobs: DownloadJobItem[];
  providers: ProviderItem[];
  lang: Lang;
  newColName: string;
  colBusy: boolean;
  playingJobUid: string | null;
  sendingUid: string | null;
  isPlayableMedia: (job: DownloadJobItem) => boolean;
  onNewColNameChange: (val: string) => void;
  onCreateCollection: (onCreated?: (id: number) => void) => void;
  onSelectCollection: (id: number | null) => void;
  onTogglePublish: (col: LibraryCollectionItem) => void;
  onDeleteCollection: (col: LibraryCollectionItem) => void;
  onPlayQueue: (queue: DownloadJobItem[], shuffle?: boolean) => void;
  onToggleSinglePlay: (job: DownloadJobItem) => void;
  onRemoveTrack?: (colId: number, jobUid: string) => void;
  onResendJob: (jobUid: string) => void;
  onNotify?: (msg: string, isError?: boolean) => void;
}

export function PlaylistCollectionsView({
  collections,
  activeCol,
  jobs,
  providers,
  lang,
  newColName,
  colBusy,
  playingJobUid,
  sendingUid,
  isPlayableMedia,
  onNewColNameChange,
  onCreateCollection,
  onSelectCollection,
  onTogglePublish,
  onDeleteCollection,
  onPlayQueue,
  onToggleSinglePlay,
  onRemoveTrack,
  onResendJob,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [moodMap, setMoodMap] = useState<Record<string, MoodId>>(() => readMoodMap());
  const [orderMap, setOrderMap] = useState<Record<string, string[]>>(() => readOrderMap());
  const [selectedMood, setSelectedMood] = useState<"all" | MoodId>("all");
  const [confirmRemoveTrack, setConfirmRemoveTrack] = useState<{ colId: number; job: DownloadJobItem } | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  function setMoodForId(id: number, mood: MoodId) {
    const next = { ...moodMap, [String(id)]: mood };
    setMoodMap(next);
    saveMoodMap(next);
  }

  // Playlist Detail Hero View (Spotify-style blurred backdrop + numbered tracklist)
  if (activeCol) {
    const baseJobs = jobs.filter((j) => activeCol.job_uids.includes(j.job_uid));
    const savedOrder = orderMap[String(activeCol.id)] || [];
    const rankMap = new Map(savedOrder.map((uid, i) => [uid, i]));
    const colJobs = [...baseJobs].sort((a, b) => {
      const ra = rankMap.has(a.job_uid) ? rankMap.get(a.job_uid)! : 9999;
      const rb = rankMap.has(b.job_uid) ? rankMap.get(b.job_uid)! : 9999;
      return ra - rb;
    });
    const moveTrack = (index: number, delta: -1 | 1) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= colJobs.length) return;
      const ids = colJobs.map((j) => j.job_uid);
      [ids[index], ids[targetIdx]] = [ids[targetIdx], ids[index]];
      const next = { ...orderMap, [String(activeCol.id)]: ids };
      setOrderMap(next);
      saveOrderMap(next);
      hapticImpact("light");
    };
    const playable = colJobs.filter((j) => isPlayableMedia(j));
    const totalBytes = colJobs.reduce((acc, j) => acc + (j.file_size_bytes || 0), 0);
    const heroThumb = colJobs.find((j) => j.thumbnail_url)?.thumbnail_url || null;
    const mood = moodMap[String(activeCol.id)] || "music";
    const uniquePlats = Array.from(new Set(colJobs.map((j) => j.platform))).slice(0, 4);

    return (
      <div class="space-y-3 anim-fade-up">
        <div class="playlist-hero-blur glass-card rounded-3xl p-4 space-y-3.5">
          {heroThumb && (
            <div class="playlist-hero-bg" style={{ backgroundImage: `url(${heroThumb})` }} aria-hidden="true" />
          )}

          <div class="relative space-y-3">
            <div class="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onSelectCollection(null);
                }}
                class="badge-muted px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1"
              >
                <ChevronRight size={13} />
                <span>{lang === "en" ? "All Playlists" : "همه پلی‌لیست‌ها"}</span>
              </button>

              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={colBusy}
                  onClick={() => onTogglePublish(activeCol)}
                  class={`px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 ${
                    activeCol.is_public ? "badge-accent" : "badge-muted"
                  }`}
                >
                  {activeCol.is_public ? <Globe size={11} /> : <Lock size={11} />}
                  <span>
                    {activeCol.is_public
                      ? `${activeCol.upvotes || 0}👍`
                      : (lang === "en" ? "Private" : "خصوصی")}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={colBusy}
                  onClick={() => onDeleteCollection(activeCol)}
                  aria-label={lang === "en" ? "Delete playlist" : "حذف پلی‌لیست"}
                  class="w-7 h-7 rounded-full badge-danger flex items-center justify-center shrink-0"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            <div dir={lang === "en" ? "ltr" : "rtl"} class="flex items-stretch justify-between gap-3">
              <div class="min-w-0 flex-1 pt-1 text-start flex flex-col justify-between">
                <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="font-extrabold text-base leading-snug line-clamp-2">
                  {activeCol.name}
                </div>
              </div>
              <div class="flex items-end gap-2.5 shrink-0">
                <div class="flex flex-col items-end gap-1.5 pb-1">
                  <div class="flex items-center gap-1.5 whitespace-nowrap">
                    {totalBytes > 0 && (
                      <span dir="ltr" class="px-2.5 py-0.5 rounded-full badge-info text-[10.5px] font-bold tabular-nums">
                        {fmtBytes(totalBytes)}
                      </span>
                    )}
                    <span class="px-2.5 py-0.5 rounded-full badge-muted text-[10.5px] font-bold tabular-nums">
                      {colJobs.length} {lang === "en" ? "items" : "فایل"}
                    </span>
                  </div>
                  {uniquePlats.length > 0 && (
                    <div class="flex items-center gap-1">
                      {uniquePlats.map((pid) => {
                        const prov = providers.find((p) => p.platform_id === pid);
                        return (
                          <span
                            key={pid}
                            class="ring-1 ring-[var(--border-subtle)] rounded-md inline-flex"
                          >
                            <PlatformBrandTile
                              platform={pid}
                              accentColor={prov?.accent_color}
                              sizeClass="w-5 h-5"
                              radiusClass="rounded-md"
                              iconSize={11}
                            />
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div class="w-24 h-24 shrink-0 shadow-lg rounded-2xl overflow-hidden ring-1 ring-[var(--border-subtle)]">
                  <PlaylistCollageCover
                    items={colJobs}
                    mood={mood}
                    providers={providers}
                    sizeClass="w-24 h-24"
                  />
                </div>
              </div>
            </div>

            {/* Clean Full-Width Playlist Type Picker */}
            <div class="grid grid-cols-5 gap-1 p-1 rounded-2xl inset-box">
              {MOOD_OPTIONS.map((m) => {
                const Icon = m.icon;
                const active = mood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setMoodForId(activeCol.id, m.id);
                    }}
                    class={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 text-[9.5px] font-bold transition ${
                      active
                        ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                        : "text-[var(--text-secondary)] hover:opacity-100"
                    }`}
                  >
                    <Icon size={13} />
                    <span class="truncate max-w-full">{lang === "en" ? m.labelEn : m.labelFa}</span>
                  </button>
                );
              })}
            </div>

            {playable.length > 0 && (
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("medium");
                    onPlayQueue(playable, false);
                  }}
                  class="bg-[var(--accent-solid)] text-[var(--text-on-accent)] py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Play size={14} />
                  <span>{lang === "en" ? "Play All" : "پخش همه"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    onPlayQueue(playable, true);
                  }}
                  class="inset-box py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 text-[var(--text-primary)]"
                >
                  <Shuffle size={14} />
                  <span>{lang === "en" ? "Shuffle" : "پخش تصادفی"}</span>
                </button>
              </div>
            )}
            {colJobs.some((j) => Boolean(j.source_url)) && (
              <button
                type="button"
                disabled={zipBusy}
                onClick={async () => {
                  if (zipBusy) return;
                  const items = colJobs
                    .filter((j) => Boolean(j.source_url))
                    .slice(0, 15)
                    .map((j) => ({ url: j.source_url, title: j.title }));
                  if (items.length === 0) return;
                  setZipBusy(true);
                  hapticImpact("medium");
                  try {
                    const res = await api.post<{ count?: number }>("/api/user/download-batch", {
                      items,
                      quality: "best",
                      target_format: "original",
                      pack_zip: true,
                    });
                    hapticNotify("success");
                    if ((res.count || 0) > 0) {
                      onNotify?.(
                        lang === "en"
                          ? "ZIP download queued. It will be sent in Telegram."
                          : "درخواست دانلود فایل ZIP ثبت شد و در تلگرام ارسال می‌شود.",
                      );
                    } else {
                      onNotify?.(
                        lang === "en"
                          ? "No supported URLs found for ZIP export."
                          : "لینک پشتیبانی‌شده‌ای برای ساخت فایل ZIP یافت نشد.",
                        true,
                      );
                    }
                  } catch (err) {
                    hapticNotify("error");
                    onNotify?.(
                      (err as Error).message ||
                        (lang === "en" ? "Failed to queue ZIP download." : "خطا در ثبت درخواست دانلود ZIP."),
                      true,
                    );
                  } finally {
                    setZipBusy(false);
                  }
                }}
                class="w-full py-2.5 rounded-2xl inset-box text-[11px] font-bold flex items-center justify-center gap-1.5 text-[var(--accent)] disabled:opacity-50"
              >
                <Download size={13} />
                <span>
                  {zipBusy
                    ? (lang === "en" ? "Queuing ZIP..." : "در حال ثبت درخواست ZIP...")
                    : (lang === "en" ? "Download Playlist as ZIP" : "دانلود همه به‌صورت فایل ZIP")}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Numbered Track List */}
        {colJobs.length === 0 ? (
          <div class="glass-card rounded-3xl p-6 text-center text-xs text-[var(--text-secondary)]">
            {lang === "en"
              ? "This playlist is empty. Add items from Archive."
              : "این پلی‌لیست هنوز خالی است؛ از تب آرشیو فایل اضافه کنید."}
          </div>
        ) : (
          <div class="glass-card rounded-3xl divide-y divide-[var(--border-subtle)] px-3 py-1">
            {colJobs.map((job, idx) => {
              const isPlaying = playingJobUid === job.job_uid;
              const playableItem = isPlayableMedia(job);
              const cleanTitle = cleanMediaTitle(job.title);
              const prov = providers.find((p) => p.platform_id === job.platform);
              return (
                <div
                  key={job.job_uid}
                  dir="ltr"
                  class="py-2.5 flex items-center gap-2.5 text-xs"
                >
                  <span class="w-5 text-center text-[10.5px] font-bold text-[var(--text-secondary)] tabular-nums shrink-0">
                    {isPlaying ? <EqualizerBars /> : String(idx + 1).padStart(2, "0")}
                  </span>
                  <div class="relative w-10 h-10 rounded-xl overflow-hidden shrink-0">
                    <PlatformThumb
                      platform={job.platform}
                      thumbnailUrl={job.thumbnail_url}
                      title={cleanTitle}
                      accentColor={prov?.accent_color}
                      sizeClass="w-10 h-10"
                      iconSize={16}
                    />
                    {playableItem && (
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          onToggleSinglePlay(job);
                        }}
                        aria-label={t("player_play")}
                        class="absolute inset-0 flex items-center justify-center text-[var(--text-on-accent)]"
                        style={{ backgroundColor: "rgba(15, 23, 42, 0.4)" }}
                      >
                        {isPlaying ? <EqualizerBars /> : <Play size={13} />}
                      </button>
                    )}
                  </div>
                  <div class="min-w-0 flex-1 text-left">
                    <div
                      dir="auto"
                      style={{ unicodeBidi: "plaintext" }}
                      class={`font-bold truncate ${isPlaying ? "text-[var(--accent)]" : ""}`}
                    >
                      {cleanTitle}
                    </div>
                    <div class="text-[10px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5 tabular-nums">
                      <PlatformBrandTile
                        platform={job.platform}
                        accentColor={prov?.accent_color}
                        sizeClass="w-3.5 h-3.5"
                        radiusClass="rounded-[4px]"
                        iconSize={8}
                      />
                      {job.file_size_bytes > 0 && <span>{fmtBytes(job.file_size_bytes)}</span>}
                    </div>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    {colJobs.length > 1 && (
                      <div class="flex flex-col gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveTrack(idx, -1)}
                          aria-label="Move up"
                          class="w-5 h-4 rounded-md inset-box flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-30"
                        >
                          <ArrowUp size={9} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === colJobs.length - 1}
                          onClick={() => moveTrack(idx, 1)}
                          aria-label="Move down"
                          class="w-5 h-4 rounded-md inset-box flex items-center justify-center text-[var(--text-secondary)] disabled:opacity-30"
                        >
                          <ArrowDown size={9} />
                        </button>
                      </div>
                    )}
                    {job.has_file_id && (
                      <button
                        type="button"
                        disabled={sendingUid === job.job_uid}
                        onClick={() => onResendJob(job.job_uid)}
                        aria-label={t("resend_btn")}
                        class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0"
                      >
                        <Send size={12} />
                      </button>
                    )}
                    {onRemoveTrack && (
                      <button
                        type="button"
                        disabled={colBusy}
                        onClick={() => {
                          hapticImpact("light");
                          setConfirmRemoveTrack({ colId: activeCol.id, job });
                        }}
                        aria-label="Remove from playlist"
                        class="w-7 h-7 rounded-full badge-danger flex items-center justify-center shrink-0"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <ConfirmActionModal
          open={Boolean(confirmRemoveTrack)}
          title={lang === "en" ? "Remove from Playlist" : "حذف از پلی‌لیست"}
          message={
            lang === "en"
              ? `Remove "${confirmRemoveTrack ? cleanMediaTitle(confirmRemoveTrack.job.title) : ""}" from "${activeCol.name}"?`
              : `آیا «${confirmRemoveTrack ? cleanMediaTitle(confirmRemoveTrack.job.title) : ""}» از پلی‌لیست «${activeCol.name}» حذف شود؟`
          }
          confirmLabel={lang === "en" ? "Remove" : "بله، حذف شود"}
          cancelLabel={t("invoice_cancel")}
          busy={colBusy}
          onCancel={() => {
            if (!colBusy) setConfirmRemoveTrack(null);
          }}
          onConfirm={async () => {
            if (!confirmRemoveTrack || !onRemoveTrack) return;
            await onRemoveTrack(confirmRemoveTrack.colId, confirmRemoveTrack.job.job_uid);
            setConfirmRemoveTrack(null);
          }}
        />
      </div>
    );
  }

  // Collections Grid View with Spotify-style 2x2 Collage Covers
  const createMood: MoodId = selectedMood === "all" ? "music" : selectedMood;
  const filteredCollections =
    selectedMood === "all"
      ? collections
      : collections.filter((col) => (moodMap[String(col.id)] || "music") === selectedMood);

  return (
    <div class="space-y-3 anim-fade-up">
      {/* Create New Playlist with Mood/Theme Filter & Selector */}
      <div class="glass-card rounded-3xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-bold">
            <IosTile color="violet" icon={ListMusic} size={13} />
            <span>{t("collections_title")}</span>
          </div>
          <span class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold tabular-nums">
            {filteredCollections.length}
          </span>
        </div>
        <div class="flex gap-2">
          <input
            type="text"
            value={newColName}
            onInput={(e) => onNewColNameChange((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newColName.trim()) {
                onCreateCollection((id) => setMoodForId(id, createMood));
              }
            }}
            placeholder={t("collection_new_ph")}
            class="input-base rounded-2xl py-2 px-3 flex-1"
          />
          <button
            type="button"
            disabled={colBusy || !newColName.trim()}
            onClick={() => onCreateCollection((id) => setMoodForId(id, createMood))}
            class="btn-teal-action rounded-2xl px-3.5 py-2 font-bold text-xs shrink-0 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Plus size={14} />
            <span>{t("collection_create_btn")}</span>
          </button>
        </div>
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSelectedMood("all");
            }}
            class={`shrink-0 px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 transition ${
              selectedMood === "all" ? "badge-accent shadow-sm" : "inset-box text-[var(--text-secondary)]"
            }`}
          >
            <span>{lang === "en" ? "All" : "همه"}</span>
          </button>
          {MOOD_OPTIONS.map((m) => {
            const Icon = m.icon;
            const active = selectedMood === m.id;
            const count = collections.filter((c) => (moodMap[String(c.id)] || "music") === m.id).length;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSelectedMood(m.id);
                }}
                class={`shrink-0 px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 transition ${
                  active ? "badge-accent shadow-sm" : "inset-box text-[var(--text-secondary)]"
                }`}
              >
                <Icon size={11} />
                <span>{lang === "en" ? m.labelEn : m.labelFa}</span>
                {count > 0 && <span class="opacity-70 text-[9.5px] tabular-nums">({count})</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Spotify-Style Collage Cards */}
      {filteredCollections.length === 0 ? (
        <div class="glass-card rounded-3xl p-4">
          <div class="empty-state-dashed py-7 px-4 text-center space-y-2">
            <div class="flex justify-center">
              <IosTile color="violet" icon={ListMusic} size={20} />
            </div>
            <div class="font-bold text-xs">
              {collections.length === 0
                ? (lang === "en" ? "No playlists yet" : "هنوز پلی‌لیستی نساخته‌اید")
                : (lang === "en" ? "No playlists in this category" : "پلی‌لیستی در این دسته وجود ندارد")}
            </div>
            <div class="text-[11px] text-[var(--text-secondary)]">
              {collections.length === 0
                ? (lang === "en"
                    ? "Create your first playlist above to organize tracks and videos."
                    : "بالا نام و سبک را انتخاب کنید تا اولین پلی‌لیست شما ساخته شود.")
                : (lang === "en"
                    ? "Create one above with this type selected, or pick All."
                    : "یک پلی‌لیست با همین دسته بالا بسازید یا «همه» را انتخاب کنید.")}
            </div>
          </div>
        </div>
      ) : (
        <div class="grid grid-cols-2 gap-2.5">
          {filteredCollections.map((col) => {
            const colJobs = jobs.filter((j) => col.job_uids.includes(j.job_uid));
            const playable = colJobs.filter((j) => isPlayableMedia(j));
            const totalBytes = colJobs.reduce((acc, j) => acc + (j.file_size_bytes || 0), 0);
            const mood = moodMap[String(col.id)] || "music";
            const allPlats = Array.from(new Set(colJobs.map((j) => j.platform)));
            const visiblePlats = allPlats.slice(0, 3);
            const extraPlats = Math.max(0, allPlats.length - visiblePlats.length);
            return (
              <div
                key={col.id}
                onClick={() => {
                  hapticImpact("light");
                  onSelectCollection(col.id);
                }}
                class="glass-card rounded-3xl p-2.5 space-y-2 cursor-pointer transition active:scale-[0.98]"
              >
                <div class="relative">
                  <PlaylistCollageCover items={colJobs} mood={mood} providers={providers} />
                  {playable.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        hapticImpact("medium");
                        onPlayQueue(playable, false);
                      }}
                      aria-label={t("collection_play_all")}
                      class="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center shadow-lg"
                    >
                      <Play size={13} />
                    </button>
                  )}
                  {visiblePlats.length > 0 && (
                    <div
                      dir="ltr"
                      class="absolute bottom-2 left-2 flex items-center px-1 py-0.5 rounded-full backdrop-blur-md shadow-sm"
                      style={{ backgroundColor: "rgba(15, 23, 42, 0.58)" }}
                    >
                      {visiblePlats.map((pid, idx) => {
                        const prov = providers.find((p) => p.platform_id === pid);
                        return (
                          <span
                            key={pid}
                            class={`${idx > 0 ? "-ms-1.5" : ""} ring-1 ring-white/40 rounded-full inline-flex shrink-0`}
                          >
                            <PlatformBrandTile
                              platform={pid}
                              accentColor={prov?.accent_color}
                              sizeClass="w-4 h-4"
                              radiusClass="rounded-full"
                              iconSize={9}
                            />
                          </span>
                        );
                      })}
                      {extraPlats > 0 && (
                        <span class="ms-1 pe-0.5 text-[9px] font-bold text-white tabular-nums">
                          +{extraPlats}
                        </span>
                      )}
                    </div>
                  )}
                  {col.is_public && (
                    <span class="absolute top-2 left-2 px-1.5 py-0.5 rounded-full badge-accent text-[9px] font-bold">
                      🌐 {col.upvotes || 0}
                    </span>
                  )}
                </div>
                <div class="space-y-1 px-0.5">
                  <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-xs font-extrabold truncate">
                    {col.name}
                  </div>
                  <div dir="ltr" class="flex items-center gap-1 text-[10.5px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
                    <span>×{colJobs.length}</span>
                    {totalBytes > 0 && (
                      <>
                        <span>-</span>
                        <span>{fmtBytes(totalBytes)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

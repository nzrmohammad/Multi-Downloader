import { useRef, useState } from "preact/hooks";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  CloudUpload,
  Download,
  FolderPlus,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-preact";
import { PlatformBrandTile, PlatformThumb } from "../PlatformThumb";
import { cleanMediaTitle, cleanProviderName, fmtBytes, fmtDuration, fmtJalaliDate } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { DownloadJobItem, ProviderItem } from "../../types";

export type ArchiveViewMode = "card" | "grid" | "list";

export function resolveMediaTypeLabel(job: DownloadJobItem, lang: Lang, formatLabels: Record<string, string>): string {
  if (job.target_format && job.target_format !== "original") {
    return formatLabels[job.target_format] || job.target_format;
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

export function EqualizerBars() {
  return (
    <span class="eq-bars" aria-hidden="true">
      <span class="eq-bar" />
      <span class="eq-bar" />
      <span class="eq-bar" />
    </span>
  );
}

interface Props {
  job: DownloadJobItem;
  viewMode: ArchiveViewMode;
  providers: ProviderItem[];
  formatLabels: Record<string, string>;
  lang: Lang;
  isPlayingThis: boolean;
  playable: boolean;
  sendingUid: string | null;
  downloadingUid: string | null;
  retryingUid?: string | null;
  selectMode: boolean;
  isSelected: boolean;
  canQuickAddCol: boolean;
  colBusy: boolean;
  onToggleSelect: () => void;
  onTogglePlay: () => void;
  onResend: () => void;
  onDownload: () => void;
  onRetry?: () => void;
  onTryMp3?: () => void;
  onQuickAddCol: () => void;
  onSchedule: () => void;
  onExportCloud: () => void;
  onReconvert?: (targetFormat: "mp3" | "ringtone" | "vertical_9_16" | "gif") => void;
  onOpenError: () => void;
}

export function ArchiveJobCard({
  job,
  viewMode,
  providers,
  formatLabels,
  lang,
  isPlayingThis,
  playable,
  sendingUid,
  downloadingUid,
  retryingUid = null,
  selectMode,
  isSelected,
  canQuickAddCol,
  colBusy,
  onToggleSelect,
  onTogglePlay,
  onResend,
  onDownload,
  onRetry,
  onTryMp3,
  onQuickAddCol,
  onSchedule,
  onExportCloud,
  onReconvert,
  onOpenError,
}: Props) {
  const t = createT(lang);
  const [menuOpen, setMenuOpen] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const cleanTitle = cleanMediaTitle(job.title);
  const matchedProv = providers.find((p) => p.platform_id === job.platform);
  const platformColor = matchedProv?.accent_color || "var(--accent)";
  const platformLabel = matchedProv ? cleanProviderName(matchedProv.display_name) : job.platform.toUpperCase();
  const typeLabel = resolveMediaTypeLabel(job, lang, formatLabels);
  const isFailed = job.status === "failed";
  const isSizeLimitError = isFailed && /size|limit|حجم/i.test(job.error_message || "");
  const isCancelled = job.status === "cancelled";
  const isAutoDeleted = job.status === "done" && job.platform === "adult_18" && !job.has_file_id;
  const hasMoreActions = job.has_file_id;
  const savedPct =
    job.original_size_bytes && job.file_size_bytes > 0 && job.original_size_bytes > job.file_size_bytes
      ? Math.round(((job.original_size_bytes - job.file_size_bytes) / job.original_size_bytes) * 100)
      : 0;

  if (viewMode === "grid") {
    return (
      <div
        class={`glass-card rounded-3xl overflow-hidden flex flex-col min-w-0 transition ${
          isPlayingThis ? "archive-playing-ring" : ""
        } ${selectMode && isSelected ? "ring-2 ring-[var(--accent)]" : ""}`}
        onClick={() => {
          if (selectMode && job.has_file_id) onToggleSelect();
        }}
      >
        <div class="relative aspect-square w-full bg-[var(--bg-inset)] overflow-hidden">
          {job.thumbnail_url ? (
            <img src={job.thumbnail_url} alt={cleanTitle} loading="lazy" decoding="async" class="w-full h-full object-cover" />
          ) : (
            <div class="w-full h-full flex items-center justify-center">
              <PlatformBrandTile
                platform={job.platform}
                accentColor={platformColor}
                sizeClass="w-12 h-12"
                radiusClass="rounded-2xl"
                iconSize={22}
              />
            </div>
          )}
          <div class="absolute inset-0 playlist-cover-scrim pointer-events-none" />

          {/* Top-left platform badge */}
          <span
            dir="ltr"
            title={platformLabel}
            class="absolute top-2 left-2 inline-flex items-center justify-center shadow-sm"
          >
            <PlatformBrandTile
              platform={job.platform}
              accentColor={platformColor}
              sizeClass="w-5 h-5"
              radiusClass="rounded-lg"
              iconSize={11}
            />
          </span>

          {/* Top-right select check or error icon */}
          {selectMode && job.has_file_id ? (
            <span
              class={`absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold ${
                isSelected ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
              }`}
            >
              {isSelected ? "✓" : ""}
            </span>
          ) : isFailed ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenError();
              }}
              aria-label="Error details"
              class="absolute top-2 right-2 w-6 h-6 rounded-full badge-danger flex items-center justify-center"
            >
              <AlertTriangle size={11} />
            </button>
          ) : isCancelled ? (
            <span
              aria-label="Cancelled"
              class="absolute top-2 right-2 w-6 h-6 rounded-full badge-warning flex items-center justify-center"
            >
              <Ban size={11} />
            </span>
          ) : isAutoDeleted ? (
            <span
              aria-label="Auto-Deleted"
              class="absolute top-2 right-2 w-6 h-6 rounded-full badge-info flex items-center justify-center"
            >
              <Trash2 size={11} />
            </span>
          ) : null}

          {/* Center play button / equalizer */}
          {playable && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                hapticImpact("light");
                onTogglePlay();
              }}
              aria-label={t("player_play")}
              class="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-on-accent)] shadow-md"
              style={{ backgroundColor: isPlayingThis ? "var(--accent-solid)" : "rgba(15, 23, 42, 0.72)" }}
            >
              {isPlayingThis ? <EqualizerBars /> : <Play size={13} />}
            </button>
          )}

          {/* Bottom-left compact type chip */}
          <span
            dir="auto"
            class="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-lg text-[10px] font-bold text-[var(--text-on-accent)] max-w-[65%] truncate"
            style={{ backgroundColor: "rgba(15, 23, 42, 0.65)" }}
          >
            {typeLabel}
          </span>
        </div>

        <div class="p-2.5 flex-1 flex flex-col justify-between gap-2">
          <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-[11px] font-bold truncate text-left">
            {cleanTitle}
          </div>
          <div dir="ltr" class="flex items-center justify-between gap-1.5">
            <span class="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums truncate">
              {job.file_size_bytes > 0 ? fmtBytes(job.file_size_bytes) : "—"}
            </span>
            {job.has_file_id && (
              <button
                type="button"
                disabled={sendingUid === job.job_uid}
                onClick={(e) => {
                  e.stopPropagation();
                  onResend();
                }}
                aria-label={t("resend_btn")}
                class="w-7 h-7 rounded-full badge-accent flex items-center justify-center shrink-0"
              >
                <Send size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (viewMode === "list") {
    return (
      <div
        dir="ltr"
        onClick={() => {
          if (selectMode && job.has_file_id) onToggleSelect();
        }}
        class={`archive-spine-card glass-card rounded-2xl ps-3 pe-2.5 py-2 flex items-center gap-2.5 transition ${
          isPlayingThis ? "archive-playing-ring" : ""
        } ${selectMode && job.has_file_id ? "cursor-pointer" : ""}`}
      >
        <span class="archive-accent-spine" style={{ backgroundColor: platformColor }} aria-hidden="true" />
        {selectMode && job.has_file_id && (
          <span
            class={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[10px] font-extrabold ${
              isSelected ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
            }`}
          >
            {isSelected ? "✓" : ""}
          </span>
        )}
        <div class="relative w-10 h-10 rounded-xl overflow-hidden shrink-0">
          <PlatformThumb
            platform={job.platform}
            thumbnailUrl={job.thumbnail_url}
            title={cleanTitle}
            accentColor={platformColor}
            sizeClass="w-10 h-10"
            iconSize={17}
          />
          {playable && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                hapticImpact("light");
                onTogglePlay();
              }}
              aria-label={t("player_play")}
              class="absolute inset-0 flex items-center justify-center text-[var(--text-on-accent)]"
              style={{ backgroundColor: isPlayingThis ? "rgba(2, 132, 199, 0.55)" : "rgba(15, 23, 42, 0.4)" }}
            >
              {isPlayingThis ? <EqualizerBars /> : <Play size={13} />}
            </button>
          )}
        </div>

        <div class="min-w-0 flex-1 text-left">
          <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-xs font-bold truncate">
            {cleanTitle}
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5 tabular-nums truncate">
            <PlatformBrandTile
              platform={job.platform}
              accentColor={platformColor}
              sizeClass="w-3.5 h-3.5"
              radiusClass="rounded-[4px]"
              iconSize={9}
            />
            {job.file_size_bytes > 0 && <span>{fmtBytes(job.file_size_bytes)}</span>}
            <span>-</span>
            <span class="truncate">{typeLabel}</span>
          </div>
        </div>

        {isFailed ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenError();
            }}
            class="px-2 py-1 rounded-full badge-danger text-[10px] font-bold shrink-0"
          >
            {job.error_message || "Error"}
          </button>
        ) : isCancelled ? (
          <span class="px-2 py-1 rounded-full badge-warning text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
            <Ban size={10} class="shrink-0" />
            <span>Cancelled</span>
          </span>
        ) : isAutoDeleted ? (
          <span class="px-2 py-1 rounded-full badge-info text-[10px] font-bold shrink-0 inline-flex items-center gap-1">
            <Trash2 size={10} class="shrink-0" />
            <span>Auto-Deleted</span>
          </span>
        ) : job.has_file_id ? (
          <button
            type="button"
            disabled={sendingUid === job.job_uid}
            onClick={(e) => {
              e.stopPropagation();
              onResend();
            }}
            aria-label={t("resend_btn")}
            class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0"
          >
            <Send size={12} />
          </button>
        ) : null}
      </div>
    );
  }

  // Default Refined "card" mode with sleek 3px accent spine + clean simplified action bar
  return (
    <div
      class={`archive-spine-card glass-card rounded-3xl ps-4 pe-3.5 py-3 space-y-2.5 transition ${
        isPlayingThis ? "archive-playing-ring" : ""
      } ${isFailed || isCancelled || isAutoDeleted ? "pb-8" : ""}`}
      style={swipeX !== 0 ? { transform: `translateX(${swipeX}px)`, transition: "none" } : undefined}
      onTouchStart={(e) => {
        if (selectMode || !job.has_file_id || e.touches.length !== 1) return;
        touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchMove={(e) => {
        const start = touchStartRef.current;
        if (!start || !job.has_file_id) return;
        const dx = e.touches[0].clientX - start.x;
        const dy = e.touches[0].clientY - start.y;
        if (Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 10) {
          setSwipeX(Math.max(-72, Math.min(72, dx)));
        }
      }}
      onTouchEnd={() => {
        if (Math.abs(swipeX) >= 62 && job.has_file_id) {
          hapticImpact("medium");
          onResend();
        }
        touchStartRef.current = null;
        setSwipeX(0);
      }}
    >
      <span class="archive-accent-spine" style={{ backgroundColor: platformColor }} aria-hidden="true" />

      {isFailed && (
        <>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onOpenError();
            }}
            dir="auto"
            class="shop-ribbon-bottom-left shop-ribbon-danger z-10 shadow-sm transition active:scale-[0.97]"
          >
            <AlertTriangle size={10} class="shrink-0" />
            <span>{job.error_message || "Error"}</span>
          </button>
          {job.source_url && (isSizeLimitError && onTryMp3 ? (
            <button
              type="button"
              disabled={retryingUid === job.job_uid}
              onClick={() => {
                hapticImpact("light");
                onTryMp3();
              }}
              dir="ltr"
              class="absolute bottom-1 right-3 z-10 px-3 py-1 rounded-full badge-info text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-[0.97] disabled:opacity-50"
            >
              <RefreshCw size={10} class={retryingUid === job.job_uid ? "animate-spin" : ""} />
              <span>Try MP3</span>
            </button>
          ) : onRetry ? (
            <button
              type="button"
              disabled={retryingUid === job.job_uid}
              onClick={() => {
                hapticImpact("light");
                onRetry();
              }}
              dir="ltr"
              class="absolute bottom-1 right-3 z-10 px-3 py-1 rounded-full badge-accent text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-[0.97] disabled:opacity-50"
            >
              <RefreshCw size={10} class={retryingUid === job.job_uid ? "animate-spin" : ""} />
              <span>Retry</span>
            </button>
          ) : null)}
        </>
      )}
      {isCancelled && (
        <span dir="ltr" class="shop-ribbon-bottom-left shop-ribbon-warning z-10 shadow-sm">
          <Ban size={10} class="shrink-0" />
          <span>Cancelled</span>
        </span>
      )}
      {isAutoDeleted && (
        <span dir="ltr" class="shop-ribbon-bottom-left shop-ribbon-ephemeral z-10 shadow-sm">
          <Trash2 size={10} class="shrink-0" />
          <span>Auto-Deleted</span>
        </span>
      )}

      {/* Body: 56px Thumbnail with corner platform tile + clean metadata */}
      <div
        dir="ltr"
        onClick={() => {
          if (selectMode && job.has_file_id) onToggleSelect();
        }}
        class={`flex items-start gap-3 ${selectMode && job.has_file_id ? "cursor-pointer" : ""}`}
      >
        {selectMode && job.has_file_id && (
          <span
            class={`mt-4 w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-extrabold ${
              isSelected ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
            }`}
          >
            {isSelected ? "✓" : ""}
          </span>
        )}
        <div class="relative w-14 h-14 rounded-2xl shrink-0">
          <div class="w-14 h-14 rounded-2xl overflow-hidden">
            <PlatformThumb
              platform={job.platform}
              thumbnailUrl={job.thumbnail_url}
              title={cleanTitle}
              accentColor={platformColor}
              sizeClass="w-14 h-14"
              iconSize={24}
            />
          </div>
          {playable && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                hapticImpact("light");
                onTogglePlay();
              }}
              aria-label={t("player_play")}
              class="absolute inset-0 rounded-2xl flex items-center justify-center text-[var(--text-on-accent)]"
              style={{ backgroundColor: isPlayingThis ? "rgba(2, 132, 199, 0.55)" : "rgba(15, 23, 42, 0.42)" }}
            >
              {isPlayingThis ? <EqualizerBars /> : <Play size={16} />}
            </button>
          )}
          <span
            title={platformLabel}
            class="absolute -bottom-1 -right-1 ring-2 ring-[var(--bg-card)] rounded-md inline-flex"
          >
            <PlatformBrandTile
              platform={job.platform}
              accentColor={platformColor}
              sizeClass="w-4 h-4"
              radiusClass="rounded-[5px]"
              iconSize={10}
            />
          </span>
        </div>

        <div class="min-w-0 flex-1 space-y-1 text-left pt-0.5">
          <div class="font-bold text-xs leading-snug line-clamp-2 break-words">
            <bdi>{cleanTitle}</bdi>
          </div>
          <div class="text-[10.5px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap tabular-nums">
            <span dir="ltr" class="tabular-nums">{fmtJalaliDate(job.created_at, lang)}</span>
            {job.file_size_bytes > 0 && (
              <>
                <span>-</span>
                {savedPct >= 5 && job.original_size_bytes ? (
                  <span dir="ltr" class="inline-flex items-center gap-1 tabular-nums">
                    <span class="line-through opacity-70">{fmtBytes(job.original_size_bytes)}</span>
                    <span>→</span>
                    <span>{fmtBytes(job.file_size_bytes)}</span>
                    <span class="px-1.5 py-0.5 rounded-full badge-success text-[10px] font-bold">-{savedPct}%</span>
                  </span>
                ) : (
                  <span>{fmtBytes(job.file_size_bytes)}</span>
                )}
              </>
            )}
            <span>-</span>
            <span dir={lang === "en" ? "ltr" : "rtl"}>{typeLabel}</span>
            {job.from_cache && (
              <span class="px-1.5 py-0.5 rounded-full badge-success text-[10px] font-bold">
                {lang === "en" ? "Cached" : "آنی"}
              </span>
            )}
            {job.duration_sec && job.duration_sec > 0 && (
              <span dir="ltr" class="px-1.5 py-0.5 rounded-full badge-muted text-[10px] font-bold tabular-nums">
                {fmtDuration(job.duration_sec)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Simplified Action Bar: Play + Download + More (•••) on Left, Resend on Right */}
      {(playable || job.has_file_id) && (
        <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
          <div dir="ltr" class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              {playable && (
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    onTogglePlay();
                  }}
                  title={t("player_play")}
                  aria-label={t("player_play")}
                  class={`w-8 h-8 rounded-full flex items-center justify-center ${
                    isPlayingThis ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-music"
                  }`}
                >
                  {isPlayingThis ? <Pause size={13} /> : <Play size={13} />}
                </button>
              )}
              {job.has_file_id && (
                <button
                  type="button"
                  disabled={downloadingUid === job.job_uid}
                  onClick={onDownload}
                  title={t("download_start_btn")}
                  aria-label={t("download_start_btn")}
                  class="w-8 h-8 rounded-full badge-success flex items-center justify-center disabled:opacity-50"
                >
                  <Download size={13} />
                </button>
              )}
              {hasMoreActions && (
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setMenuOpen((v) => !v);
                  }}
                  aria-label="More actions"
                  class={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                    menuOpen ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
                  }`}
                >
                  <MoreHorizontal size={14} />
                </button>
              )}
            </div>

            {job.has_file_id && (
              <button
                type="button"
                disabled={sendingUid === job.job_uid}
                onClick={onResend}
                class="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center gap-1 shrink-0"
              >
                <Send size={12} />
                <span>{t("resend_btn")}</span>
              </button>
            )}
          </div>

          {menuOpen && job.has_file_id && (
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2 anim-pop">
              <div class={`grid gap-1.5 ${canQuickAddCol ? "grid-cols-3" : "grid-cols-2"}`}>
                {canQuickAddCol && (
                  <button
                    type="button"
                    disabled={colBusy}
                    onClick={() => {
                      setMenuOpen(false);
                      onQuickAddCol();
                    }}
                    class="rounded-2xl py-2 px-2 text-[10.5px] font-bold flex items-center justify-center gap-1.5 badge-accent transition active:scale-[0.97]"
                  >
                    <FolderPlus size={13} class="shrink-0" />
                    <span class="truncate">{lang === "en" ? "Playlist" : "پلی‌لیست"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSchedule();
                  }}
                  class="rounded-2xl py-2 px-2 text-[10.5px] font-bold flex items-center justify-center gap-1.5 badge-warning transition active:scale-[0.97]"
                >
                  <CalendarClock size={13} class="shrink-0" />
                  <span class="truncate">{lang === "en" ? "Schedule" : "زمان‌بندی"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onExportCloud();
                  }}
                  class="rounded-2xl py-2 px-2 text-[10.5px] font-bold flex items-center justify-center gap-1.5 badge-info transition active:scale-[0.97]"
                >
                  <CloudUpload size={13} class="shrink-0" />
                  <span class="truncate">{lang === "en" ? "Cloud Link" : "فضای ابری"}</span>
                </button>
              </div>
              {onReconvert && (
                <div class="space-y-1">
                  <div class="text-[9.5px] font-bold text-[var(--text-secondary)] px-0.5">
                    {lang === "en" ? "Quick Convert" : "تبدیل سریع"}
                  </div>
                  <div class="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ["mp3", "MP3"],
                        ["gif", "GIF"],
                        ["ringtone", lang === "en" ? "30s" : "رینگتون"],
                        ["vertical_9_16", "9:16"],
                      ] as const
                    ).map(([fmtId, fmtLbl]) => (
                      <button
                        key={fmtId}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onReconvert(fmtId);
                        }}
                        class="inset-box rounded-xl py-1.5 text-[10.5px] font-bold text-center truncate text-[var(--text-primary)] hover:border-[var(--accent)] transition active:scale-[0.96]"
                      >
                        {fmtLbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

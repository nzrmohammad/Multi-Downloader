import { useEffect, useRef, useState } from "preact/hooks";
import { ChevronUp, Music2, Repeat, SkipBack, SkipForward, Volume2, X } from "lucide-preact";
import { EqualizerBars } from "./library/ArchiveJobCard";
import { SheetModal } from "./SheetModal";
import { cleanMediaTitle } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact } from "../lib/telegram";
import type { DownloadJobItem } from "../types";

const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

interface Props {
  job: DownloadJobItem | null;
  lang: Lang;
  streamUrl: string;
  hasNext: boolean;
  hasPrev?: boolean;
  onNext: () => void;
  onPrev?: () => void;
  onClose: () => void;
}

export function FloatingAudioPlayer({
  job,
  lang,
  streamUrl,
  hasNext,
  hasPrev = false,
  onNext,
  onPrev,
  onClose,
}: Props) {
  const [mediaErr, setMediaErr] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [looping, setLooping] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const speed = SPEEDS[speedIdx];

  useEffect(() => {
    setMediaErr(false);
    setProgressPct(0);
  }, [job?.job_uid]);

  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.playbackRate = speed;
      mediaRef.current.loop = looping;
    }
  }, [speed, looping, job?.job_uid]);

  useEffect(() => {
    const root = document.documentElement;
    if (job) {
      root.classList.add("has-mini-player");
      if (job.media_type === "video") {
        root.classList.add("has-video-player");
      } else {
        root.classList.remove("has-video-player");
      }
    } else {
      root.classList.remove("has-mini-player", "has-video-player");
      setSheetOpen(false);
    }
    return () => root.classList.remove("has-mini-player", "has-video-player");
  }, [Boolean(job), job?.media_type]);

  if (!job) return null;
  const t = createT(lang);

  const handleTimeUpdate = (el: HTMLMediaElement) => {
    if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
      setProgressPct(Math.min(100, Math.round((el.currentTime / el.duration) * 100)));
    }
  };

  const cycleSpeed = () => {
    hapticImpact("light");
    setSpeedIdx((i) => (i + 1) % SPEEDS.length);
  };

  const title = cleanMediaTitle(job.title);

  return (
    <>
      <div class="playlist-hero-blur fixed bottom-20 inset-x-3 z-[38] max-w-lg mx-auto player-bar-float rounded-3xl p-3 space-y-2 anim-pop">
        {job.thumbnail_url && (
          <div
            class="playlist-hero-bg"
            style={{ backgroundImage: `url(${job.thumbnail_url})`, opacity: 0.28 }}
            aria-hidden="true"
          />
        )}
        <div class="relative flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSheetOpen(true);
            }}
            class="flex items-center gap-2.5 min-w-0 flex-1 text-start focus:outline-none"
          >
            <div class="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 shadow-sm">
              {job.thumbnail_url ? (
                <img src={job.thumbnail_url} alt="" class="w-full h-full object-cover" />
              ) : (
                <div class="w-full h-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                  <Volume2 size={16} />
                </div>
              )}
              <span
                class="absolute inset-0 flex items-center justify-center"
                style={{ backgroundColor: "rgba(15, 23, 42, 0.35)" }}
              >
                <EqualizerBars />
              </span>
            </div>
            <div class="min-w-0">
              <div class="text-[10px] text-[var(--accent)] font-bold flex items-center gap-1">
                <span>{t("player_playing")}</span>
                <ChevronUp size={11} />
              </div>
              <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-xs font-bold truncate">
                {title}
              </div>
            </div>
          </button>
          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label="Playback speed"
              class="px-2 h-8 rounded-full badge-muted text-[10px] font-bold tabular-nums shrink-0"
            >
              {speed}x
            </button>
            {hasNext && (
              <button
                type="button"
                onClick={onNext}
                class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0"
                aria-label="Next"
              >
                <SkipForward size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("player_close")}
              title={t("player_close")}
              class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {mediaErr ? (
          <div class="relative badge-danger px-3 py-2 rounded-2xl text-[11px] font-bold text-center">
            {lang === "en" ? "Unable to stream this file right now." : "پخش مستقیم این فایل ممکن نیست."}
          </div>
        ) : job.media_type === "video" ? (
          <video
            ref={(el) => {
              mediaRef.current = el;
            }}
            key={job.job_uid}
            controls
            autoplay
            playsInline
            loop={looping}
            onEnded={looping ? undefined : onNext}
            onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
            onError={() => setMediaErr(true)}
            class="relative w-full max-h-48 rounded-2xl bg-[var(--bg-inset)]"
            src={streamUrl}
          />
        ) : (
          <audio
            ref={(el) => {
              mediaRef.current = el;
            }}
            key={job.job_uid}
            controls
            autoplay
            loop={looping}
            onEnded={looping ? undefined : onNext}
            onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
            onError={() => setMediaErr(true)}
            class="relative w-full h-9"
            src={streamUrl}
          />
        )}

        <div class="absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--border-subtle)] overflow-hidden">
          <div
            class="h-full transition-all duration-300"
            style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }}
          />
        </div>
      </div>

      {/* Full-Screen Glass Now Playing Sheet */}
      <SheetModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t("player_playing")}
        subtitle={job.platform.toUpperCase()}
        icon={Music2}
        iconColor="cyan"
        maxWidthClass="max-w-[400px]"
      >
        <div class="playlist-hero-blur rounded-3xl p-4 space-y-4">
          {job.thumbnail_url && (
            <div
              class="playlist-hero-bg"
              style={{ backgroundImage: `url(${job.thumbnail_url})`, opacity: 0.25 }}
              aria-hidden="true"
            />
          )}
          <div class="relative flex justify-center">
            {job.thumbnail_url ? (
              <img
                src={job.thumbnail_url}
                alt={title}
                class="w-48 h-48 rounded-3xl object-cover shadow-xl border border-[var(--border-subtle)]"
              />
            ) : (
              <div class="w-48 h-48 rounded-3xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shadow-lg">
                <Music2 size={56} />
              </div>
            )}
          </div>
          <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="relative text-center font-extrabold text-sm leading-relaxed">
            {title}
          </div>
          <div class="relative space-y-1.5">
            <div class="h-1.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
              <div class="h-full rounded-full transition-all duration-300" style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }} />
            </div>
            <div class="flex items-center justify-between text-[10px] font-bold text-[var(--text-secondary)] tabular-nums">
              <span>{progressPct}%</span>
              <span>{speed}x</span>
            </div>
          </div>
          <div class="relative flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setLooping((v) => !v);
              }}
              aria-label="Loop"
              class={`w-10 h-10 rounded-full flex items-center justify-center ${looping ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"}`}
            >
              <Repeat size={15} />
            </button>
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              aria-label="Previous"
              class="w-10 h-10 rounded-full inset-box flex items-center justify-center disabled:opacity-40"
            >
              <SkipBack size={16} />
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              class="px-4 h-10 rounded-full badge-accent font-extrabold text-xs tabular-nums"
            >
              {speed}x
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              aria-label="Next"
              class="w-10 h-10 rounded-full inset-box flex items-center justify-center disabled:opacity-40"
            >
              <SkipForward size={16} />
            </button>
          </div>
        </div>
      </SheetModal>
    </>
  );
}

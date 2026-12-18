import { useEffect, useState } from "preact/hooks";
import { SkipForward, Volume2, X } from "lucide-preact";
import { EqualizerBars } from "./library/ArchiveJobCard";
import { cleanMediaTitle } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import type { DownloadJobItem } from "../types";

interface Props {
  job: DownloadJobItem | null;
  lang: Lang;
  streamUrl: string;
  hasNext: boolean;
  onNext: () => void;
  onClose: () => void;
}

export function FloatingAudioPlayer({ job, lang, streamUrl, hasNext, onNext, onClose }: Props) {
  const [mediaErr, setMediaErr] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  useEffect(() => {
    setMediaErr(false);
    setProgressPct(0);
  }, [job?.job_uid]);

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

  return (
    <div class="playlist-hero-blur fixed bottom-20 inset-x-3 z-[38] max-w-lg mx-auto player-bar-float rounded-3xl p-3 space-y-2 anim-pop">
      {job.thumbnail_url && (
        <div
          class="playlist-hero-bg"
          style={{ backgroundImage: `url(${job.thumbnail_url})`, opacity: 0.16 }}
          aria-hidden="true"
        />
      )}
      <div class="relative flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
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
            <div class="text-[10px] text-[var(--accent)] font-bold">{t("player_playing")}</div>
            <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-xs font-bold truncate">
              {cleanMediaTitle(job.title)}
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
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
          key={job.job_uid}
          controls
          autoplay
          playsInline
          onEnded={onNext}
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
          onError={() => setMediaErr(true)}
          class="relative w-full max-h-48 rounded-2xl bg-[var(--bg-inset)]"
          src={streamUrl}
        />
      ) : (
        <audio
          key={job.job_uid}
          controls
          autoplay
          onEnded={onNext}
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
          onError={() => setMediaErr(true)}
          class="relative w-full h-9"
          src={streamUrl}
        />
      )}

      {/* Sleek bottom-edge progress line */}
      <div class="absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--border-subtle)] overflow-hidden">
        <div
          class="h-full transition-all duration-300"
          style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }}
        />
      </div>
    </div>
  );
}

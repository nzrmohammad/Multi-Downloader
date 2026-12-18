import { useEffect, useState } from "preact/hooks";
import { SkipForward, Volume2, X } from "lucide-preact";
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

  useEffect(() => {
    setMediaErr(false);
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

  return (
    <div class="fixed bottom-20 inset-x-3 z-[38] max-w-lg mx-auto player-bar-float rounded-3xl p-3 space-y-2 anim-pop">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          {job.thumbnail_url ? (
            <img src={job.thumbnail_url} alt="" class="w-9 h-9 rounded-xl object-cover shrink-0" />
          ) : (
            <div class="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Volume2 size={16} />
            </div>
          )}
          <div class="min-w-0">
            <div class="text-[10.5px] text-[var(--accent)] font-bold">{t("player_playing")}</div>
            <div dir="auto" class="text-xs font-bold truncate">
              {cleanMediaTitle(job.title)}
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          {hasNext && (
            <button
              type="button"
              onClick={onNext}
              class="w-8 h-8 rounded-xl badge-accent flex items-center justify-center shrink-0"
              aria-label="Next"
            >
              <SkipForward size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("player_close")}
            title={t("player_close")}
            class="w-8 h-8 rounded-xl badge-muted flex items-center justify-center shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {mediaErr ? (
        <div class="badge-danger px-3 py-2 rounded-2xl text-[11px] font-bold text-center">
          {lang === "en" ? "Unable to stream this file right now." : "پخش مستقیم این فایل ممکن نیست."}
        </div>
      ) : job.media_type === "video" ? (
        <video
          key={job.job_uid}
          controls
          autoplay
          playsInline
          onEnded={onNext}
          onError={() => setMediaErr(true)}
          class="w-full max-h-48 rounded-2xl bg-[var(--bg-inset)]"
          src={streamUrl}
        />
      ) : (
        <audio
          key={job.job_uid}
          controls
          autoplay
          onEnded={onNext}
          onError={() => setMediaErr(true)}
          class="w-full h-9"
          src={streamUrl}
        />
      )}
    </div>
  );
}

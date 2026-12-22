import { useEffect, useRef, useState } from "preact/hooks";
import { Film, Music2, Repeat, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-preact";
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
  const [looping, setLooping] = useState(false);
  const [muted, setMuted] = useState(false);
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
      mediaRef.current.muted = muted;
    }
  }, [speed, looping, muted, job?.job_uid]);

  if (!job) return null;
  const t = createT(lang);
  const isVideo = job.media_type === "video";
  const title = cleanMediaTitle(job.title);

  const handleTimeUpdate = (el: HTMLMediaElement) => {
    if (el.duration && Number.isFinite(el.duration) && el.duration > 0) {
      setProgressPct(Math.min(100, Math.round((el.currentTime / el.duration) * 100)));
    }
  };

  return (
    <SheetModal
      open={Boolean(job)}
      onClose={onClose}
      title={t("player_playing")}
      subtitle={job.platform.toUpperCase()}
      icon={isVideo ? Film : Music2}
      iconColor={isVideo ? "blue" : "cyan"}
      maxWidthClass="max-w-[420px]"
    >
      <div class="space-y-3.5">
        {/* Media Preview / Video Frame */}
        {mediaErr ? (
          <div class="inset-box rounded-2xl p-6 text-center space-y-1.5">
            <div class="text-xs font-bold text-status-danger">
              {lang === "en" ? "Unable to stream this file right now." : "پخش مستقیم این فایل ممکن نیست."}
            </div>
          </div>
        ) : isVideo ? (
          <div class="inset-box rounded-2xl overflow-hidden flex items-center justify-center">
            <video
              ref={(el) => {
                mediaRef.current = el;
              }}
              key={job.job_uid}
              controls
              autoplay
              playsInline
              loop={looping}
              muted={muted}
              onEnded={looping ? undefined : onNext}
              onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
              onError={() => setMediaErr(true)}
              class="w-full max-h-64 bg-[var(--bg-surface)]"
              src={streamUrl}
            />
          </div>
        ) : (
          <div class="space-y-3">
            <div class="flex justify-center">
              {job.thumbnail_url ? (
                <img
                  src={job.thumbnail_url}
                  alt={title}
                  class="w-40 h-40 rounded-3xl object-cover shadow-md border border-[var(--border-subtle)]"
                />
              ) : (
                <div class="w-36 h-36 rounded-3xl inset-box text-[var(--accent)] flex items-center justify-center">
                  <Music2 size={48} />
                </div>
              )}
            </div>
            <audio
              ref={(el) => {
                mediaRef.current = el;
              }}
              key={job.job_uid}
              controls
              autoplay
              loop={looping}
              muted={muted}
              onEnded={looping ? undefined : onNext}
              onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
              onError={() => setMediaErr(true)}
              class="w-full h-10"
              src={streamUrl}
            />
          </div>
        )}

        {/* Track Title */}
        <div
          dir="auto"
          style={{ unicodeBidi: "plaintext" }}
          class="text-center font-bold text-xs leading-relaxed text-[var(--text-primary)] line-clamp-2"
        >
          {title}
        </div>

        {/* Clean Progress Track */}
        <div class="space-y-1">
          <div class="h-1.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }}
            />
          </div>
          <div dir="ltr" class="flex items-center justify-between text-[10px] font-bold text-[var(--text-secondary)] tabular-nums">
            <span>{progressPct}%</span>
            <span>{speed}x</span>
          </div>
        </div>

        {/* Theme-Matched Controls Row */}
        <div class="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
          <div class="flex items-center gap-1.5">
            {hasPrev && onPrev && (
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onPrev();
                }}
                aria-label="Previous"
                class="w-9 h-9 rounded-full inset-box flex items-center justify-center text-[var(--text-primary)] transition active:scale-90"
              >
                <SkipBack size={14} />
              </button>
            )}
            {hasNext && (
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onNext();
                }}
                aria-label="Next"
                class="w-9 h-9 rounded-full badge-accent flex items-center justify-center transition active:scale-90"
              >
                <SkipForward size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setLooping((v) => !v);
              }}
              aria-label="Loop"
              class={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                looping ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
              }`}
            >
              <Repeat size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setMuted((v) => !v);
              }}
              aria-label={muted ? "Unmute" : "Mute"}
              class={`w-9 h-9 rounded-full flex items-center justify-center transition active:scale-90 ${
                muted ? "badge-danger" : "inset-box text-[var(--text-secondary)]"
              }`}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
          </div>

          <div dir="ltr" class="ios-segment-track p-0.5 flex items-center gap-0.5">
            {SPEEDS.map((s, idx) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSpeedIdx(idx);
                }}
                class={`px-2 py-1 rounded-full text-[10px] font-bold tabular-nums transition ${
                  speedIdx === idx
                    ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </SheetModal>
  );
}

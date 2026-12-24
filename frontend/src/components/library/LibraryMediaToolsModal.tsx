import { useEffect, useState } from "preact/hooks";
import { Film, Info, Loader2, Sparkles } from "lucide-preact";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { fmtBytes, fmtDuration } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import type { DownloadJobItem } from "../../types";

interface MediaInfoPayload {
  format_name?: string;
  duration_sec?: number | null;
  size_bytes?: number;
  bitrate_kbps?: number | null;
  video?: { codec: string; width: number; height: number; fps: number | null } | null;
  audio?: { codec: string; sample_rate: number; channels: number } | null;
}

interface Props {
  job: DownloadJobItem | null;
  lang: Lang;
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export function LibraryMediaToolsModal({ job, lang, onClose, onNotify }: Props) {
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [info, setInfo] = useState<MediaInfoPayload | null>(null);
  const [infoErr, setInfoErr] = useState("");
  const [busyTeaser, setBusyTeaser] = useState<"mp4" | "gif" | null>(null);

  useEffect(() => {
    if (!job) {
      setInfo(null);
      setInfoErr("");
      setLoadingInfo(false);
      return;
    }
    let cancelled = false;
    setLoadingInfo(true);
    setInfo(null);
    setInfoErr("");
    api
      .post<{ ok: boolean; mediainfo: MediaInfoPayload }>("/api/user/tools/mediainfo", { job_uid: job.job_uid })
      .then((res) => {
        if (!cancelled) setInfo(res.mediainfo);
      })
      .catch((err) => {
        if (!cancelled) {
          setInfoErr(
            (err as Error).message ||
              (lang === "en" ? "Failed to read media info" : "خطا در خواندن اطلاعات فایل"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInfo(false);
      });
    return () => {
      cancelled = true;
    };
  }, [job?.job_uid, lang]);

  async function downloadTeaser(asGif: boolean) {
    if (!job || busyTeaser) return;
    setBusyTeaser(asGif ? "gif" : "mp4");
    try {
      const blob = await api.postBlob("/api/user/tools/teaser", {
        job_uid: job.job_uid,
        as_gif: asGif,
        duration_sec: 10,
      });
      triggerBlobDownload(blob, `teaser_${job.job_uid}.${asGif ? "gif" : "mp4"}`);
      onNotify(lang === "en" ? "Teaser downloaded!" : "تیزر ۱۰ ثانیه‌ای آماده و دانلود شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusyTeaser(null);
    }
  }

  return (
    <SheetModal
      open={Boolean(job)}
      title={lang === "en" ? "MediaInfo & Preview Teaser" : "جزئیات فنی و تیزر پیش‌نمایش"}
      onClose={onClose}
    >
      {job && (
        <div class="space-y-3 text-body">
          <div class="inset-box p-3 space-y-1.5">
            <div class="flex items-center gap-1.5 font-bold text-meta text-accent">
              <Info size={14} />
              <span>{lang === "en" ? "Technical Specs" : "مشخصات فنی فایل (MediaInfo)"}</span>
            </div>
            {loadingInfo ? (
              <div class="flex items-center gap-2 text-meta text-secondary py-2">
                <Loader2 size={14} class="animate-spin" />
                <span>{lang === "en" ? "Probing file..." : "در حال آنالیز فایل..."}</span>
              </div>
            ) : infoErr ? (
              <div class="text-meta text-status-danger">{infoErr}</div>
            ) : info ? (
              <div class="grid grid-cols-2 gap-1.5 text-meta">
                <div class="text-secondary">{lang === "en" ? "Size" : "حجم"}: <strong class="text-primary">{fmtBytes(info.size_bytes || 0)}</strong></div>
                <div class="text-secondary">{lang === "en" ? "Duration" : "مدت"}: <strong class="text-primary">{fmtDuration(info.duration_sec || 0)}</strong></div>
                <div class="text-secondary">{lang === "en" ? "Bitrate" : "بیت‌ریت"}: <strong class="text-primary">{info.bitrate_kbps ? `${info.bitrate_kbps} kbps` : "—"}</strong></div>
                <div class="text-secondary">{lang === "en" ? "Container" : "فرمت"}: <strong class="text-primary">{info.format_name || "—"}</strong></div>
                {info.video && (
                  <>
                    <div class="text-secondary">{lang === "en" ? "Resolution" : "رزولوشن"}: <strong class="text-primary">{info.video.width}×{info.video.height}</strong></div>
                    <div class="text-secondary">Video: <strong class="text-primary">{info.video.codec} {info.video.fps ? `(${info.video.fps} fps)` : ""}</strong></div>
                  </>
                )}
                {info.audio && (
                  <div class="col-span-2 text-secondary">
                    Audio: <strong class="text-primary">{info.audio.codec} · {info.audio.sample_rate} Hz · {info.audio.channels}ch</strong>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {job.media_type === "video" && (
            <div class="space-y-2">
              <div class="text-meta font-bold text-secondary">
                {lang === "en" ? "Generate 10s Preview" : "ساخت تیزر ۱۰ ثانیه‌ای"}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyTeaser)}
                  onClick={() => downloadTeaser(false)}
                  class="btn-accent btn-md flex items-center justify-center gap-1.5"
                >
                  {busyTeaser === "mp4" ? <Loader2 size={14} class="animate-spin" /> : <Film size={14} />}
                  <span>{lang === "en" ? "Teaser MP4" : "تیزر MP4"}</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyTeaser)}
                  onClick={() => downloadTeaser(true)}
                  class="badge-info rounded-control py-2 px-3 text-meta font-bold flex items-center justify-center gap-1.5"
                >
                  {busyTeaser === "gif" ? <Loader2 size={14} class="animate-spin" /> : <Sparkles size={14} />}
                  <span>{lang === "en" ? "Preview GIF" : "گیف پیش‌نمایش"}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </SheetModal>
  );
}

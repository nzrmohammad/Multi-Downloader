import { AlertTriangle, CheckCircle2, Download, ListMusic, Loader2, Music2, RefreshCw, X } from "lucide-preact";
import { PlatformBrandTile, PlatformThumb } from "../PlatformThumb";
import { SheetModal } from "../SheetModal";
import { SuccessCheck } from "../SuccessCheck";
import { api } from "../../lib/api";
import { cleanMediaTitle } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { DownloadJobItem } from "../../types";

export interface TrackingJobSnapshot {
  job_uid: string;
  platform: string;
  display_name: string;
  accent_color: string;
  title: string;
  thumbnail_url: string | null;
  source_url: string;
  batch_count?: number;
}

interface Props {
  trackingJob: TrackingJobSnapshot | null;
  trackedJob: DownloadJobItem | null;
  trackedTerminal: boolean;
  isAdmin: boolean;
  lang: Lang;
  cancellingUid: string | null;
  feedbackSent: "up" | "down" | null;
  onFeedbackSent: (rating: "up" | "down" | null) => void;
  onClose: () => void;
  onCancelJob: (uid: string) => Promise<void>;
  onRetryUrl: (url: string) => void;
  onRefreshJobs: () => void;
  onOpenArchive?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function HomeLiveJobModal({
  trackingJob,
  trackedJob,
  trackedTerminal,
  isAdmin,
  lang,
  cancellingUid,
  feedbackSent,
  onFeedbackSent,
  onClose,
  onCancelJob,
  onRetryUrl,
  onRefreshJobs,
  onOpenArchive,
  onNotify,
}: Props) {
  const t = createT(lang);

  async function queueMp3(sourceUrl: string, title: string, thumbnailUrl: string | null, message: string) {
    onClose();
    try {
      await api.post("/api/user/download", {
        url: sourceUrl,
        quality: "audio",
        target_format: "mp3",
        title,
        thumbnail_url: thumbnailUrl,
      });
      hapticNotify("success");
      onNotify(message);
      onRefreshJobs();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    }
  }

  return (
    <SheetModal
      open={Boolean(trackingJob)}
      onClose={onClose}
      title={
        trackedJob?.status === "done"
          ? lang === "fa"
            ? "ارسال با موفقیت انجام شد"
            : "Delivered Successfully"
          : trackedJob?.status === "failed"
            ? lang === "fa"
              ? "خطا در پردازش دانلود"
              : "Download Failed"
            : lang === "fa"
              ? "در حال دانلود و آماده‌سازی..."
              : "Downloading & Processing..."
      }
      icon={
        trackedJob?.status === "done"
          ? CheckCircle2
          : trackedJob?.status === "failed"
            ? AlertTriangle
            : Download
      }
      iconColor={trackedJob?.status === "done" ? "green" : trackedJob?.status === "failed" ? "pink" : "blue"}
      size="lg"
    >
      {trackingJob && (() => {
        const st = trackedJob?.status || "queued";
        const pct = st === "done" ? 100 : Math.max(8, trackedJob?.progress ?? 10);
        const stageLabel =
          st === "done"
            ? lang === "fa"
              ? "ارسال به تلگرام تکمیل شد"
              : "Sent to Telegram"
            : st === "failed"
              ? trackedJob?.error_message || "Error"
              : st === "cancelled"
                ? t("cancelled_label")
                : st === "uploading"
                  ? lang === "fa"
                    ? "در حال ارسال به تلگرام..."
                    : "Uploading to Telegram..."
                  : st === "converting"
                    ? lang === "fa"
                      ? "در حال تبدیل و پردازش..."
                      : "Converting media..."
                    : st === "extracting"
                      ? lang === "fa"
                        ? "در حال استخراج اطلاعات..."
                        : "Extracting stream..."
                      : st === "downloading"
                        ? lang === "fa"
                          ? "در حال دریافت فایل..."
                          : "Downloading..."
                        : lang === "fa"
                          ? "در صف پردازش..."
                          : "In queue...";

        return (
          <div class="space-y-3.5">
            {st === "done" && (
              <div class="flex justify-center pt-1">
                <SuccessCheck size={44} withConfetti />
              </div>
            )}
            <div dir="ltr" class="playlist-hero-blur inset-box p-3 flex items-start gap-3">
              {trackingJob.thumbnail_url && (
                <div
                  class="playlist-hero-bg"
                  style={{ backgroundImage: `url(${trackingJob.thumbnail_url})`, opacity: 0.22 }}
                  aria-hidden="true"
                />
              )}
              <div class="relative shrink-0">
                <PlatformThumb
                  platform={trackingJob.platform}
                  thumbnailUrl={trackingJob.thumbnail_url}
                  title={cleanMediaTitle(trackingJob.title)}
                  accentColor={trackingJob.accent_color}
                  sizeClass="w-12 h-12"
                  iconSize={22}
                />
              </div>
              <div class="relative min-w-0 flex-1 text-left">
                <div class="text-meta font-bold text-secondary flex items-center gap-1.5">
                  <span
                    title={trackingJob.display_name}
                    aria-label={trackingJob.display_name}
                    class="inline-flex shrink-0"
                  >
                    <PlatformBrandTile
                      platform={trackingJob.platform}
                      accentColor={trackingJob.accent_color}
                      sizeClass="w-4 h-4"
                      radiusClass="rounded-md"
                      iconSize={10}
                    />
                  </span>
                  {trackingJob.batch_count && trackingJob.batch_count > 1 && (
                    <span dir="ltr" class="tabular-nums text-accent">{trackingJob.batch_count} items</span>
                  )}
                </div>
                <div dir="auto" class="font-bold text-body leading-relaxed line-clamp-3 break-words mt-1 text-primary text-left bidi-plain">
                  {cleanMediaTitle(trackingJob.title)}
                </div>
              </div>
            </div>

            {st === "failed" ? (
              <div class="notice-danger-box p-3.5 space-y-2">
                <div dir="auto" class="flex items-center justify-start gap-1.5 text-body font-bold text-status-danger">
                  <AlertTriangle size={14} class="shrink-0" />
                  <span>{trackedJob?.error_message || "Error"}</span>
                </div>
                {isAdmin && trackedJob?.admin_error && (
                  <details class="inset-box p-2 text-meta">
                    <summary class="cursor-pointer font-bold text-secondary">
                      {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
                    </summary>
                    <div
                      dir="ltr"
                      class="mt-1.5 font-mono text-secondary break-words max-h-28 overflow-y-auto no-scrollbar select-all"
                    >
                      {trackedJob.admin_error}
                    </div>
                  </details>
                )}
              </div>
            ) : st === "done" ? (
              <div class="inset-box p-3.5 flex items-center gap-2.5 text-body font-bold text-status-success">
                <CheckCircle2 size={18} class="shrink-0" />
                <span>
                  {lang === "fa"
                    ? "فایل با موفقیت به چت تلگرام شما ارسال شد."
                    : "File was sent to your Telegram chat."}
                </span>
              </div>
            ) : (
              <div class="inset-box p-3.5 space-y-2.5">
                <div class="flex items-center justify-between gap-2 text-body font-bold">
                  <span class="inline-flex items-center gap-1.5 text-primary">
                    {st !== "cancelled" && <Loader2 size={14} class="animate-spin text-accent" />}
                    <span>{stageLabel}</span>
                  </span>
                  <span dir="ltr" class="tabular-nums text-accent">
                    {pct}%
                  </span>
                </div>
                <div class="h-2.5 w-full rounded-full bg-gauge-track overflow-hidden">
                  <div
                    class="h-full rounded-full progress-shimmer transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: trackingJob.accent_color
                        ? `linear-gradient(90deg, ${trackingJob.accent_color} 0%, var(--accent) 100%)`
                        : "linear-gradient(90deg, var(--accent-solid) 0%, var(--accent) 100%)",
                    }}
                  />
                </div>
              </div>
            )}

            <div class="grid grid-cols-2 gap-2">
              {!trackedTerminal ? (
                <>
                  <button
                    type="button"
                    disabled={cancellingUid === trackingJob.job_uid}
                    onClick={async () => {
                      await onCancelJob(trackingJob.job_uid);
                      onClose();
                    }}
                    class="btn-danger py-2.5 rounded-2xl"
                  >
                    <X size={13} />
                    <span>{t("queue_cancel")}</span>
                  </button>
                  <button type="button" onClick={onClose} class="btn-secondary">
                    {t("analyze_err_close_btn")}
                  </button>
                </>
              ) : st === "failed" ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const retryUrl = trackingJob.source_url;
                      onClose();
                      onRetryUrl(retryUrl);
                    }}
                    class="btn-teal-action py-2.5"
                  >
                    <RefreshCw size={13} />
                    <span>{t("analyze_err_retry_btn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      queueMp3(
                        trackingJob.source_url,
                        trackingJob.title,
                        trackingJob.thumbnail_url,
                        lang === "en" ? "Retrying as MP3 audio..." : "تلاش مجدد به‌صورت فقط صدا (MP3)...",
                      )
                    }
                    class="badge-music py-2.5 rounded-2xl font-bold text-body flex items-center justify-center gap-1.5"
                  >
                    <Music2 size={13} />
                    <span>{lang === "en" ? "Try MP3 only" : "تلاش با MP3"}</span>
                  </button>
                  <button type="button" onClick={onClose} class="col-span-2 btn-secondary">
                    {t("analyze_err_close_btn")}
                  </button>
                </>
              ) : (
                <>
                  <div class="col-span-2 flex items-center justify-between gap-2 inset-box px-3 py-2 text-meta">
                    <span class="text-secondary font-semibold">
                      {lang === "en" ? "How was this download?" : "کیفیت و سرعت دانلود چطور بود؟"}
                    </span>
                    <div class="flex items-center gap-1.5 shrink-0">
                      {(["up", "down"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          disabled={feedbackSent !== null}
                          onClick={async () => {
                            onFeedbackSent(r);
                            hapticImpact("light");
                            try {
                              await api.post(`/api/user/jobs/${trackingJob.job_uid}/feedback`, { rating: r });
                              hapticNotify("success");
                            } catch {
                              onFeedbackSent(null);
                            }
                          }}
                          class={`px-2.5 py-1 rounded-full text-body font-bold transition disabled:opacity-70 ${
                            feedbackSent === r
                              ? r === "up"
                                ? "badge-success"
                                : "badge-danger"
                              : "badge-muted"
                          }`}
                        >
                          {r === "up" ? "👍" : "👎"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {trackingJob.source_url && trackedJob?.media_type !== "audio" && (
                    <button
                      type="button"
                      onClick={() =>
                        queueMp3(
                          trackingJob.source_url,
                          trackingJob.title,
                          trackingJob.thumbnail_url,
                          lang === "en" ? "MP3 conversion queued!" : "تبدیل به MP3 در صف قرار گرفت!",
                        )
                      }
                      class="col-span-2 badge-music py-2.5 rounded-2xl font-bold text-body flex items-center justify-center gap-1.5"
                    >
                      <Music2 size={13} />
                      <span>{lang === "en" ? "Also get MP3 audio" : "دریافت نسخه صوتی (MP3)"}</span>
                    </button>
                  )}
                  {onOpenArchive && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenArchive();
                      }}
                      class="btn-teal-action py-2.5"
                    >
                      <ListMusic size={13} />
                      <span>{t("nav_library")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    class={`btn-secondary text-body ${onOpenArchive ? "" : "col-span-2"}`}
                  >
                    {t("analyze_err_close_btn")}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}
    </SheetModal>
  );
}

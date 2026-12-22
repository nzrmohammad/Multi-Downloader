import { useState } from "preact/hooks";
import { ArrowUp, History, RefreshCw, Send, X } from "lucide-preact";
import { api } from "../../lib/api";
import { cleanMediaTitle, cleanProviderName, fmtBytes, fmtJalaliDate } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { CommunityMixItem, DownloadJobItem, ProviderItem } from "../../types";
import { IosTile } from "../IosTile";
import { PlatformBrandTile, PlatformThumb } from "../PlatformThumb";

const STATUS_KEYS = {
  queued: "status_queued",
  downloading: "status_downloading",
  converting: "status_converting",
  uploading: "status_uploading",
} as const;

interface Props {
  lang: Lang;
  communityMixes: CommunityMixItem[];
  onUpdateMixes: (fn: (prev: CommunityMixItem[]) => CommunityMixItem[]) => void;
  activeJobs: DownloadJobItem[];
  recentJobs: DownloadJobItem[];
  providers?: ProviderItem[];
  priorityQueue: boolean;
  cancellingUid: string | null;
  activeColor: string;
  onCancelJob: (jobUid: string) => void;
  onOpenArchive?: () => void;
  onRedownloadUrl?: (url: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function DashboardQueueAndMixes({
  lang,
  communityMixes,
  onUpdateMixes,
  activeJobs,
  recentJobs,
  providers = [],
  priorityQueue,
  cancellingUid,
  activeColor,
  onCancelJob,
  onOpenArchive,
  onRedownloadUrl,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [upvotingMixId, setUpvotingMixId] = useState<number | null>(null);

  const SHORT_FORMAT_MAP: Record<string, string> = {
    mp4: "MP4",
    mp3: "MP3",
    m4a: "M4A",
    flac: "FLAC",
    voice: lang === "en" ? "Voice" : "ویس",
    video_note: lang === "en" ? "Note" : "دایره",
    webm_sticker: lang === "en" ? "Sticker" : "استیکر",
    gif: "GIF",
    pdf: "PDF",
    zip: "ZIP",
    vertical_9_16: "9_16",
  };

  async function boostJobPriority(jobUid: string) {
    hapticImpact("light");
    try {
      await api.post(`/api/user/jobs/${jobUid}/prioritize`);
      hapticNotify("success");
      onNotify(lang === "en" ? "Moved to higher queue priority" : "اولویت این دانلود در صف افزایش یافت");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    }
  }

  async function quickResend(jobUid: string) {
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

  return (
    <>
      {communityMixes.length > 0 && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="font-bold text-xs">{t("community_mixes_title")}</div>
          <div class="space-y-1.5">
            {communityMixes.slice(0, 5).map((mix) => (
              <div key={mix.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{mix.name}</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)]">
                    {mix.items_count} {lang === "en" ? "tracks" : "قطعه"} {mix.share_slug ? `· #${mix.share_slug}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={upvotingMixId === mix.id}
                  onClick={async () => {
                    if (upvotingMixId === mix.id) return;
                    setUpvotingMixId(mix.id);
                    try {
                      const res = await api.post<{ upvotes: number; voted: boolean }>(
                        `/api/user/collections/${mix.id}/upvote`,
                      );
                      onUpdateMixes((prev) =>
                        prev.map((m) => (m.id === mix.id ? { ...m, upvotes: res.upvotes, voted: res.voted } : m)),
                      );
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setUpvotingMixId(null);
                    }
                  }}
                  class={`px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                    mix.voted ? "badge-accent" : "badge-muted"
                  }`}
                >
                  👍 {mix.upvotes}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeJobs.length > 0 ? (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)]">
            <span>
              {t("queue_title")} ({activeJobs.length})
            </span>
            {priorityQueue && (
              <span class="px-2 py-0.5 rounded-full text-[10.5px] badge-warning">{t("queue_vip")}</span>
            )}
          </div>
          {activeJobs.map((job) => {
            const statusKey = STATUS_KEYS[job.status as keyof typeof STATUS_KEYS];
            const statusText = statusKey ? t(statusKey) : job.status;
            return (
              <div key={job.job_uid} class="inset-box rounded-2xl p-3 space-y-2">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="font-semibold truncate flex-1 flex items-center gap-2 min-w-0">
                    <span class="status-dot-pulse status-dot-ok" />
                    <span class="truncate">{job.title}</span>
                  </span>
                  <div class="flex items-center gap-1.5 shrink-0">
                    {job.queue_position && (
                      <span class="text-[10.5px] px-1.5 py-0.5 rounded-full badge-info font-bold tabular-nums">
                        {t("queue_position", { pos: job.queue_position })}
                      </span>
                    )}
                    <span class="text-[var(--accent)] font-bold tabular-nums">{job.progress}%</span>
                    {activeJobs.length > 1 && (job.status === "queued" || job.status === "pending") && (
                      <button
                        type="button"
                        onClick={() => boostJobPriority(job.job_uid)}
                        title={lang === "en" ? "Prioritize" : "اولویت بالا"}
                        aria-label={lang === "en" ? "Prioritize" : "اولویت بالا"}
                        class="p-1 rounded-lg badge-accent"
                      >
                        <ArrowUp size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={cancellingUid === job.job_uid}
                      onClick={() => onCancelJob(job.job_uid)}
                      title={t("queue_cancel")}
                      class="p-1 rounded-lg badge-danger"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <div dir="ltr" class="flex items-center justify-between text-[10.5px] text-[var(--text-secondary)]">
                  <span class="inline-flex items-center gap-1.5" title={job.platform}>
                    <PlatformBrandTile
                      platform={job.platform}
                      accentColor={providers.find((p) => p.platform_id === job.platform)?.accent_color}
                      sizeClass="w-4 h-4"
                      radiusClass="rounded-[5px]"
                      iconSize={10}
                    />
                  </span>
                  <span dir="auto">{statusText}</span>
                </div>
                <div class="h-1.5 w-full bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-full overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-300 progress-shimmer"
                    style={{ width: `${Math.max(8, job.progress)}%`, backgroundColor: activeColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : recentJobs.length > 0 && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="blue" icon={History} size={13} />
              <span>{t("dash_recent_title")}</span>
            </div>
            {onOpenArchive && (
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onOpenArchive();
                }}
                class="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full badge-accent"
              >
                {t("dash_view_all")}
              </button>
            )}
          </div>
          <div class="divide-y divide-[var(--border-subtle)]">
            {recentJobs.slice(0, 3).map((job) => {
              const cleanTitle = cleanMediaTitle(job.title);
              const matchedProv = providers.find((p) => p.platform_id === job.platform);
              const platformColor = matchedProv?.accent_color;
              const platformLabel = matchedProv ? cleanProviderName(matchedProv.display_name) : job.platform.toUpperCase();
              const fmtChip =
                job.target_format && job.target_format !== "original"
                  ? SHORT_FORMAT_MAP[job.target_format] || job.target_format.toUpperCase()
                  : null;
              return (
                <div
                  key={job.job_uid}
                  dir="ltr"
                  onClick={() => {
                    if (onOpenArchive) {
                      hapticImpact("light");
                      onOpenArchive();
                    }
                  }}
                  class={`py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2.5 text-xs ${
                    onOpenArchive ? "cursor-pointer active:opacity-80 transition" : ""
                  }`}
                >
                  <PlatformThumb
                    platform={job.platform}
                    thumbnailUrl={job.thumbnail_url}
                    title={cleanTitle}
                    accentColor={platformColor}
                    sizeClass="w-10 h-10"
                    iconSize={18}
                  />
                  <div class="min-w-0 flex-1 text-left">
                    <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="font-bold truncate text-left">
                      {cleanTitle}
                    </div>
                    <div class="text-[10.5px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap mt-0.5 tabular-nums">
                      <span title={platformLabel} aria-label={platformLabel} class="inline-flex shrink-0">
                        <PlatformBrandTile
                          platform={job.platform}
                          accentColor={platformColor}
                          sizeClass="w-4 h-4"
                          radiusClass="rounded-[5px]"
                          iconSize={10}
                        />
                      </span>
                      {job.file_size_bytes > 0 && (
                        <>
                          <span>-</span>
                          <span dir="ltr" class="tabular-nums font-medium">{fmtBytes(job.file_size_bytes)}</span>
                        </>
                      )}
                      {job.created_at && (
                        <>
                          <span>-</span>
                          <span dir="ltr" class="tabular-nums">{fmtJalaliDate(job.created_at, lang)}</span>
                        </>
                      )}
                      {fmtChip && (
                        <>
                          <span>-</span>
                          <span class="font-bold text-[var(--accent)] whitespace-nowrap">{fmtChip}</span>
                        </>
                      )}
                      {!job.has_file_id && job.platform === "adult" && (
                        <span class="px-1.5 py-0.5 rounded-full badge-warning text-[10px] font-bold">
                          {lang === "en" ? "Auto-removed" : "حذف خودکار"}
                        </span>
                      )}
                    </div>
                  </div>
                  {job.has_file_id ? (
                    <button
                      type="button"
                      disabled={sendingUid === job.job_uid}
                      onClick={(e) => {
                        e.stopPropagation();
                        quickResend(job.job_uid);
                      }}
                      title={t("resend_btn")}
                      aria-label={t("resend_btn")}
                      class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0 transition active:scale-[0.95]"
                    >
                      <Send size={13} />
                    </button>
                  ) : job.source_url && onRedownloadUrl ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        hapticImpact("light");
                        onRedownloadUrl(job.source_url);
                      }}
                      title={lang === "en" ? "Re-download" : "دانلود مجدد"}
                      aria-label={lang === "en" ? "Re-download" : "دانلود مجدد"}
                      class="w-8 h-8 rounded-full badge-warning flex items-center justify-center shrink-0 transition active:scale-[0.95]"
                    >
                      <RefreshCw size={13} />
                    </button>
                  ) : (
                    <span class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0 opacity-45">
                      <Send size={13} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

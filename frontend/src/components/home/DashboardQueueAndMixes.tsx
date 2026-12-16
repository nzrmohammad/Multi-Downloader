import { X } from "lucide-preact";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import type { CommunityMixItem, DownloadJobItem } from "../../types";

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
  priorityQueue: boolean;
  cancellingUid: string | null;
  activeColor: string;
  onCancelJob: (jobUid: string) => void;
}

export function DashboardQueueAndMixes({
  lang,
  communityMixes,
  onUpdateMixes,
  activeJobs,
  priorityQueue,
  cancellingUid,
  activeColor,
  onCancelJob,
}: Props) {
  const t = createT(lang);

  return (
    <>
      {communityMixes.length > 0 && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="font-bold text-xs">{t("community_mixes_title")}</div>
          <div class="space-y-1.5">
            {communityMixes.slice(0, 5).map((mix) => (
              <div key={mix.id} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{mix.name}</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">
                    {mix.items_count} tracks {mix.share_slug ? `· #${mix.share_slug}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.post<{ upvotes: number; voted: boolean }>(
                      `/api/user/collections/${mix.id}/upvote`,
                    );
                    onUpdateMixes((prev) =>
                      prev.map((m) => (m.id === mix.id ? { ...m, upvotes: res.upvotes, voted: res.voted } : m)),
                    );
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

      {activeJobs.length > 0 && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)]">
            <span>
              {t("queue_title")} ({activeJobs.length})
            </span>
            {priorityQueue && (
              <span class="px-2 py-0.5 rounded-full text-[10px] badge-warning">{t("queue_vip")}</span>
            )}
          </div>
          {activeJobs.map((job) => {
            const statusKey = STATUS_KEYS[job.status as keyof typeof STATUS_KEYS];
            const statusText = statusKey ? t(statusKey) : job.status;
            return (
              <div key={job.job_uid} class="bg-[var(--bg-surface)]/70 rounded-2xl p-3 space-y-2">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="font-semibold truncate flex-1">{job.title}</span>
                  <div class="flex items-center gap-1.5 shrink-0">
                    {job.queue_position && (
                      <span class="text-[10px] px-1.5 py-0.5 rounded-full badge-info font-bold">
                        {t("queue_position", { pos: job.queue_position })}
                      </span>
                    )}
                    <span class="text-[var(--accent)] font-bold">{job.progress}%</span>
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
                <div class="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                  <span>{job.platform}</span>
                  <span>{statusText}</span>
                </div>
                <div class="h-1.5 w-full bg-[var(--bg-elevated)] rounded-full overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(8, job.progress)}%`, backgroundColor: activeColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

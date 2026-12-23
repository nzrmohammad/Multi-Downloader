import {
  AlertTriangle,
  AtSign,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Copy,
  ExternalLink,
  ListMusic,
  Loader2,
  Send,
} from "lucide-preact";
import { FieldLabel } from "../FieldLabel";
import { IosTile } from "../IosTile";
import { PlatformThumb } from "../PlatformThumb";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { copyWithToast } from "../../lib/clipboard";
import { cleanMediaTitle } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { DownloadJobItem, LibraryCollectionItem } from "../../types";

export function LibraryJobErrorModal({
  errorJob,
  isAdmin,
  lang,
  onClose,
  onNotify,
}: {
  errorJob: DownloadJobItem | null;
  isAdmin: boolean;
  lang: Lang;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal
      open={Boolean(errorJob)}
      onClose={onClose}
      title={t("lib_error_modal_title")}
      icon={AlertTriangle}
      iconColor="pink"
      size="md"
    >
      {errorJob && (
        <div class="space-y-3">
          <div dir="ltr" class="inset-box p-3 flex items-center gap-3">
            <PlatformThumb
              platform={errorJob.platform}
              thumbnailUrl={errorJob.thumbnail_url}
              title={cleanMediaTitle(errorJob.title)}
              sizeClass="w-11 h-11"
              iconSize={20}
            />
            <div class="min-w-0 flex-1 text-left">
              <div class="font-bold text-body leading-snug line-clamp-2 break-words text-primary">
                <bdi>{cleanMediaTitle(errorJob.title)}</bdi>
              </div>
            </div>
          </div>
          <div class="notice-danger-box p-3.5 space-y-2">
            <div class="flex items-center gap-1.5 text-meta font-bold text-status-danger">
              <AlertTriangle size={13} />
              <span>{t("analyze_err_detail_label")}</span>
            </div>
            <div dir="auto" class="flex items-center justify-start gap-1.5 text-body font-bold text-status-danger leading-relaxed break-words">
              <AlertTriangle size={14} class="shrink-0" />
              <span>{errorJob.error_message || "Error"}</span>
            </div>
            {isAdmin && errorJob.admin_error && (
              <details class="inset-box p-2 text-meta">
                <summary class="cursor-pointer font-bold text-secondary">
                  {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
                </summary>
                <div dir="ltr" class="mt-1.5 font-mono text-secondary break-words max-h-28 overflow-y-auto no-scrollbar select-all">
                  {errorJob.admin_error}
                </div>
              </details>
            )}
          </div>
          <div class={`grid gap-2 ${isAdmin && (errorJob.admin_error || errorJob.error_message) ? "grid-cols-2" : "grid-cols-1"}`}>
            {isAdmin && (errorJob.admin_error || errorJob.error_message) && (
              <button
                type="button"
                onClick={async () => {
                  await copyWithToast((errorJob.admin_error || errorJob.error_message)!, onNotify, t("copied_toast"));
                }}
                class="btn-secondary py-2.5 px-3"
              >
                <Copy size={13} />
                <span>{t("copy_error_btn")}</span>
              </button>
            )}
            <button type="button" onClick={onClose} class="btn-secondary">
              {t("analyze_err_close_btn")}
            </button>
          </div>
        </div>
      )}
    </SheetModal>
  );
}

export function LibraryScheduleModal({
  open,
  lang,
  busy,
  targetChannel,
  delayMin,
  onTargetChange,
  onDelayChange,
  onSubmit,
  onClose,
}: {
  open: boolean;
  lang: Lang;
  busy: boolean;
  targetChannel: string;
  delayMin: string;
  onTargetChange: (v: string) => void;
  onDelayChange: (v: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal open={open} onClose={() => { if (!busy) onClose(); }} title={t("schedule_title")} icon={CalendarClock} iconColor="amber" busy={busy}>
      <div class="space-y-3 text-body">
        <div class="notice-warning-box px-3 py-2 text-meta leading-relaxed flex items-start gap-2">
          <AlertTriangle size={13} class="text-status-warning shrink-0 mt-0.5" />
          <span class="text-primary">
            {lang === "en"
              ? "The bot must be an admin in the target channel/group with permission to post messages, and you must be an admin of that chat."
              : "ربات باید در کانال/گروه مقصد ادمین بوده و دسترسی ارسال پیام داشته باشد. همچنین فقط ادمین‌های همان کانال می‌توانند پست زمان‌بندی کنند."}
          </span>
        </div>
        <div class="space-y-1.5">
          <FieldLabel icon={AtSign} label={lang === "en" ? "Target Channel" : "کانال مقصد"} inline />
          <div class="input-shell px-2.5 py-2 flex items-center gap-2">
            <Send size={14} class="text-accent shrink-0" />
            <input
              type="text"
              dir="ltr"
              value={targetChannel}
              onInput={(e) => onTargetChange((e.target as HTMLInputElement).value)}
              placeholder="@mychannel"
              class="input-shell-field text-left"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <FieldLabel icon={Clock} label={lang === "en" ? "Send Delay (minutes)" : "تاخیر ارسال (دقیقه)"} inline />
          <div class="grid grid-cols-2 gap-1.5">
            {(
              [
                ["15", lang === "en" ? "15 min" : "15 دقیقه"],
                ["30", lang === "en" ? "30 min" : "30 دقیقه"],
                ["60", lang === "en" ? "60 min" : "60 دقیقه"],
                ["180", lang === "en" ? "180 min" : "180 دقیقه"],
              ] as const
            ).map(([mins, lbl]) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onDelayChange(mins);
                }}
                class={`py-2 rounded-2xl text-meta font-bold transition tabular-nums ${
                  delayMin === mins ? "bg-accent-solid text-on-accent shadow-sm" : "inset-box text-secondary"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div class="flex items-center gap-2 pt-1">
            <span class="text-meta font-semibold text-secondary shrink-0">
              {lang === "en" ? "Custom minutes:" : "زمان دلخواه (دقیقه):"}
            </span>
            <input
              type="number"
              min={1}
              dir="ltr"
              value={delayMin}
              onInput={(e) => onDelayChange((e.target as HTMLInputElement).value)}
              class="input-base flex-1 text-center text-body font-bold tabular-nums py-2"
            />
          </div>
        </div>

        <button type="button" disabled={busy || !targetChannel.trim()} onClick={onSubmit} class="btn-teal-action w-full py-2.5 btn-pill">
          {busy ? <Loader2 size={14} class="animate-spin" /> : <Check size={15} strokeWidth={2.6} />}
          <span>{busy ? t("loading") : t("schedule_submit")}</span>
        </button>
      </div>
    </SheetModal>
  );
}

export function LibraryPlaylistPickerModal({
  job,
  collections,
  lang,
  busy,
  onBusyChange,
  onReloadCollections,
  onClose,
  onNotify,
}: {
  job: DownloadJobItem | null;
  collections: LibraryCollectionItem[];
  lang: Lang;
  busy: boolean;
  onBusyChange: (b: boolean) => void;
  onReloadCollections: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  return (
    <SheetModal open={Boolean(job)} onClose={() => { if (!busy) onClose(); }} title={lang === "en" ? "Save to Playlist" : "ذخیره در پلی‌لیست"} icon={ListMusic} iconColor="violet" busy={busy}>
      <div class="divide-y divide-subtle">
        {collections.map((col) => {
          const inside = Boolean(job && col.job_uids.includes(job.job_uid));
          return (
            <button
              key={col.id}
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!job || busy) return;
                onBusyChange(true);
                try {
                  await api.post(`/api/user/collections/${col.id}/toggle`, { job_uid: job.job_uid });
                  hapticNotify("success");
                  onNotify(
                    inside
                      ? lang === "en"
                        ? `Removed from "${col.name}"`
                        : `از «${col.name}» حذف شد.`
                      : lang === "en"
                        ? `Saved to "${col.name}" ✓`
                        : `در «${col.name}» ذخیره شد ✓`,
                  );
                  await onReloadCollections();
                  onClose();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                } finally {
                  onBusyChange(false);
                }
              }}
              class="w-full py-2.5 flex items-center justify-between gap-2.5 text-body transition active:scale-[0.98] disabled:opacity-50"
            >
              {inside ? (
                <span class="badge-success px-2.5 py-1 rounded-full text-badge font-bold inline-flex items-center gap-1 shrink-0">
                  <CheckCircle2 size={11} />
                  <span>{lang === "en" ? "Saved" : "ذخیره‌شده"}</span>
                </span>
              ) : (
                <span class="badge-accent px-2.5 py-1 rounded-full text-badge font-bold shrink-0">
                  {lang === "en" ? "+ Add" : "+ افزودن"}
                </span>
              )}
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="min-w-0 text-end">
                  <div class="font-bold truncate">{col.name}</div>
                  <div class="field-hint tabular-nums">
                    {col.job_uids.length} {lang === "en" ? "items" : "فایل"}
                  </div>
                </div>
                <IosTile color={inside ? "green" : "violet"} icon={ListMusic} size={14} compact solid={inside} />
              </div>
            </button>
          );
        })}
      </div>
    </SheetModal>
  );
}

export function LibraryCloudExportModal({
  job,
  lang,
  busy,
  cloudLinkUrl,
  onGenerate,
  onClose,
  onNotify,
}: {
  job: DownloadJobItem | null;
  lang: Lang;
  busy: boolean;
  cloudLinkUrl: string;
  onGenerate: (jobUid: string) => Promise<void> | void;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const t = createT(lang);
  return (
    <SheetModal
      open={Boolean(job)}
      onClose={() => { if (!busy) onClose(); }}
      title={lang === "en" ? "Cloud Link & Export" : "لینک مستقیم و فضای ابری"}
      subtitle={job ? cleanMediaTitle(job.title) : undefined}
      icon={CloudUpload}
      iconColor="blue"
      busy={busy}
    >
      <div class="space-y-3 text-body">
        <div class="inset-box p-3 space-y-2 leading-relaxed text-secondary">
          <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-subtle">
            <span class="text-meta font-bold text-primary">
              {lang === "en" ? "Temporary Direct Link" : "لینک مستقیم و موقت"}
            </span>
            <span class="px-2 py-0.5 rounded-full badge-warning text-badge font-bold shrink-0">
              {lang === "en" ? "Valid for 1 hour" : "اعتبار: ۱ ساعت"}
            </span>
          </div>
          <p>
            {lang === "en"
              ? "This creates a temporary direct download link (valid for 1 hour) and copies it to your clipboard so you can save it in a browser, download manager, or another device."
              : "این گزینه یک لینک دانلود مستقیم (با اعتبار ۱ ساعت) می‌سازد و در کلیپ‌بورد کپی می‌کند تا بتوانید فایل را در مرورگر، دانلود منیجر یا دستگاه دیگر ذخیره کنید."}
          </p>
          <p class="text-meta pt-1 border-t border-subtle">
            {lang === "en"
              ? "Note: Links are not stored permanently; regenerate anytime from this modal. For automatic webhooks, set your URL in Account → Automation."
              : "نکته: لینک‌ها دائمی ذخیره نمی‌شوند و هر زمان از همین بخش می‌توانید لینک جدید بسازید. اگر وب‌هوک را در «حساب من ← خودکار» ثبت کرده باشید، به‌صورت خودکار ارسال می‌شود."}
          </p>
        </div>

        {cloudLinkUrl && (
          <div dir="ltr" class="inset-box px-3 py-2 flex items-center justify-between gap-2">
            <code class="text-meta truncate text-accent flex-1 min-w-0 text-left">{cloudLinkUrl}</code>
            <button
              type="button"
              onClick={async () => {
                await copyWithToast(cloudLinkUrl, onNotify, t("copied_toast"));
              }}
              aria-label={t("copied_toast")}
              class="p-1.5 rounded-lg badge-accent shrink-0"
            >
              <Copy size={13} />
            </button>
            <a href={cloudLinkUrl} target="_blank" rel="noopener noreferrer" class="p-1.5 rounded-lg badge-success shrink-0" aria-label="Open">
              <ExternalLink size={13} />
            </a>
          </div>
        )}

        <button
          type="button"
          disabled={busy || !job}
          onClick={() => { if (job) return onGenerate(job.job_uid); }}
          class="btn-teal-action w-full py-2.5 btn-pill"
        >
          {busy ? <Loader2 size={14} class="animate-spin" /> : <CloudUpload size={14} />}
          <span>
            {cloudLinkUrl
              ? lang === "en"
                ? "Regenerate & Copy Link"
                : "ساخت مجدد و کپی لینک"
              : lang === "en"
                ? "Generate & Copy Link"
                : "ساخت و کپی لینک دانلود"}
          </span>
        </button>
      </div>
    </SheetModal>
  );
}

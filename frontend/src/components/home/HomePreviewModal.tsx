import {
  AlertTriangle,
  CheckSquare,
  Clock,
  Download,
  Eye,
  Film,
  Instagram,
  ListMusic,
  Loader2,
  Lock,
  Music2,
  Send,
  Sparkles,
  Square,
  Youtube,
  Zap,
} from "lucide-preact";
import { DashboardMediaOptions } from "./DashboardMediaOptions";
import { PlatformBrandTile, PlatformThumb } from "../PlatformThumb";
import { SheetModal } from "../SheetModal";
import { IosToggleRow } from "../settings/SettingControls";
import { api } from "../../lib/api";
import {
  cleanMediaTitle,
  cleanProviderName,
  COMPACT_FORMAT_LABELS,
  fmtDuration,
  fmtSizeMb,
  FORMAT_LABELS,
} from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AnalyzedMedia, DownloadJobItem, MePayload } from "../../types";

interface Props {
  preview: AnalyzedMedia | null;
  me: MePayload;
  jobs: DownloadJobItem[];
  url: string;
  lang: Lang;
  submitting: boolean;
  slowNetHint: boolean;
  previewExpanded: boolean;
  onTogglePreviewExpanded: () => void;
  summaryLoading: boolean;
  summaryText: string;
  summaryError: string;
  onRequestAiSummary: () => void;
  selectedEntries: Set<string>;
  onSelectedEntriesChange: (s: Set<string>) => void;
  onToggleEntry: (id: string) => void;
  packZip: boolean;
  onTogglePackZip: () => void;
  selectedQuality: string;
  onSelectQuality: (q: string) => void;
  selectedFormat: string;
  onSelectFormat: (f: string) => void;
  showTools: boolean;
  onToggleShowTools: () => void;
  trimStart: string;
  trimEnd: string;
  compressMb: string;
  liveDurationSec: string;
  privacyClean: boolean;
  autoSplit: boolean;
  gifCaption: string;
  burnSubtitles: boolean;
  subtitleLangs: string;
  audioFx: string;
  useLogoOverlay: boolean;
  useIntroOutro: boolean;
  onTrimStart: (v: string) => void;
  onTrimEnd: (v: string) => void;
  onCompressMb: (v: string) => void;
  onLiveDurationSec: (v: string) => void;
  onTogglePrivacyClean: () => void;
  onToggleAutoSplit: () => void;
  onGifCaption: (v: string) => void;
  onToggleBurnSubtitles: () => void;
  onSubtitleLangs: (v: string) => void;
  onAudioFx: (v: string) => void;
  onToggleLogoOverlay: () => void;
  onToggleIntroOutro: () => void;
  formatQualityLabel: (label: string) => string;
  getDisplayQualities: (p: AnalyzedMedia) => AnalyzedMedia["qualities"];
  getDisplayFormats: (p: AnalyzedMedia) => string[];
  estimateSelectedSize: (p: AnalyzedMedia, q: string, f: string) => { mb: number | null; exact: boolean };
  isSizeCapBlocked: (p: AnalyzedMedia) => boolean;
  onStartDownload: (defer: boolean, offPeak?: boolean) => void;
  onStartBatchDownload: () => void;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function HomePreviewModal(props: Props) {
  const { preview, me, jobs, url, lang, submitting, onClose, onNotify } = props;
  const t = createT(lang);

  return (
    <SheetModal
      open={Boolean(preview)}
      onClose={onClose}
      title={cleanProviderName(preview?.display_name) || ""}
      subtitle={preview?.author || undefined}
      icon={
        preview?.platform === "instagram"
          ? Instagram
          : preview?.platform === "youtube" || preview?.platform === "ytmusic"
            ? Youtube
            : preview?.platform === "telegram"
              ? Send
              : preview && ["spotify", "soundcloud", "apple_music", "radiojavan"].includes(preview.platform)
                ? Music2
                : Film
      }
      iconColor={preview?.platform === "instagram" ? "pink" : "blue"}
      busy={submitting}
      headerLtr
      size="lg"
    >
      {preview && (() => {
        const displayQualities = props.getDisplayQualities(preview);
        const displayFormats = props.getDisplayFormats(preview);
        const selectedSize = props.estimateSelectedSize(preview, props.selectedQuality, props.selectedFormat);
        const maxFileMb = me.entitlements.max_file_mb || 0;
        const blockedBySizeLimit = props.isSizeCapBlocked(preview);
        const canSwitchToMp3 =
          displayFormats.includes("mp3") || displayQualities.some((q) => q.id === "audio" && q.allowed);
        const previewProv = me.providers.find((p) => p.platform_id === preview.platform);
        const previewDegraded = Boolean(previewProv && previewProv.health_status && previewProv.health_status !== "healthy");
        const normUrl = (u: string) => u.trim().replace(/\/+$/, "").split("#")[0];
        const existingDuplicate = jobs.find(
          (j) => j.has_file_id && j.source_url && normUrl(j.source_url) === normUrl(url),
        );
        return (
          <div class="space-y-3.5">
            {existingDuplicate && (
              <div class="notice-success-box px-3 py-2 flex items-center justify-between gap-2 text-meta font-bold text-status-success">
                <span class="truncate">
                  {lang === "en" ? "Already in your archive — send free?" : "این فایل قبلاً در آرشیو شما موجود است!"}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.post(`/api/user/jobs/${existingDuplicate.job_uid}/resend`);
                      hapticNotify("success");
                      onNotify(t("resend_ok"));
                      onClose();
                    } catch (err) {
                      hapticNotify("error");
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="shrink-0 badge-success badge-pill-md font-extrabold"
                >
                  {lang === "en" ? "Send Free" : "ارسال آنی"}
                </button>
              </div>
            )}
            {props.slowNetHint && (
              <div class="inset-box px-3 py-1.5 text-meta font-semibold text-secondary flex items-center gap-1.5">
                <Zap size={12} class="text-status-warning shrink-0" />
                <span>
                  {lang === "en"
                    ? "Slow connection detected — lighter quality pre-selected."
                    : "اتصال ضعیف تشخیص داده شد - کیفیت سبک‌تر پیش‌انتخاب شد."}
                </span>
              </div>
            )}
            {previewDegraded && (
              <div class="notice-warning-box px-3 py-2 flex items-center gap-2 text-meta font-bold text-status-warning">
                <AlertTriangle size={13} class="shrink-0" />
                <span>
                  {lang === "en"
                    ? `${cleanProviderName(preview.display_name)} is experiencing temporary instability.`
                    : `سرویس ${cleanProviderName(preview.display_name)} در حال حاضر ممکن است با اختلال موقت مواجه باشد.`}
                </span>
              </div>
            )}
            <div dir="ltr" class="playlist-hero-blur inset-box p-3 flex gap-3 items-start">
              {preview.thumbnail_url && (
                <div
                  class="playlist-hero-bg"
                  style={{ backgroundImage: `url(${preview.thumbnail_url})`, opacity: 0.3 }}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  if (preview.thumbnail_url) {
                    hapticImpact("light");
                    props.onTogglePreviewExpanded();
                  }
                }}
                aria-label={lang === "en" ? "Toggle preview" : "پیش‌نمایش کاور"}
                class="relative shrink-0 rounded-card focus:outline-none"
              >
                <PlatformThumb
                  platform={preview.platform}
                  thumbnailUrl={preview.thumbnail_url}
                  title={cleanMediaTitle(preview.title)}
                  accentColor={preview.accent_color || "var(--accent)"}
                  sizeClass="w-12 h-12"
                  iconSize={24}
                />
                {preview.thumbnail_url && (
                  <span
                    class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-accent-solid text-on-accent flex items-center justify-center shadow-sm"
                    aria-hidden="true"
                  >
                    <Eye size={9} />
                  </span>
                )}
              </button>
              <div class="relative min-w-0 flex-1 text-left">
                <div class="field-hint flex items-center gap-1.5 flex-wrap">
                  <span title={cleanProviderName(preview.display_name)} aria-label={cleanProviderName(preview.display_name)} class="inline-flex shrink-0">
                    <PlatformBrandTile
                      platform={preview.platform}
                      accentColor={preview.accent_color || "var(--accent)"}
                      sizeClass="w-4 h-4"
                      radiusClass="rounded-md"
                      iconSize={10}
                    />
                  </span>
                  {preview.duration_sec && <span dir="ltr" class="tabular-nums">{fmtDuration(preview.duration_sec)}</span>}
                  {selectedSize.mb !== null && (
                    <span dir="ltr" class="tabular-nums font-semibold text-primary">
                      {preview.duration_sec ? "- " : ""}
                      {selectedSize.exact ? "" : "~"}
                      {fmtSizeMb(selectedSize.mb)}
                    </span>
                  )}
                </div>
                <h3 dir="auto" class="font-bold text-title leading-relaxed line-clamp-3 break-words mt-1 text-left bidi-plain">
                  {cleanMediaTitle(preview.title)}
                </h3>
              </div>
            </div>

            {props.previewExpanded && preview.thumbnail_url && (
              <div class="inset-box overflow-hidden anim-pop">
                <img src={preview.thumbnail_url} alt={cleanMediaTitle(preview.title)} class="w-full max-h-56 object-contain bg-surface" />
              </div>
            )}

            {me.ai_summarize_enabled && (
              <div class="space-y-1.5">
                <button
                  type="button"
                  disabled={props.summaryLoading}
                  onClick={props.onRequestAiSummary}
                  class="w-full py-2 px-3 inset-box text-meta font-bold flex items-center justify-center gap-1.5 transition active:scale-95 disabled:opacity-60"
                >
                  {props.summaryLoading ? <Loader2 size={13} class="animate-spin text-accent" /> : <Sparkles size={13} class="text-accent" />}
                  <span>{lang === "en" ? "AI 5-Line Summary" : "خلاصه هوشمند 5 خطی"}</span>
                </button>
                {props.summaryError && (
                  <div class="notice-warning-box px-3 py-2 text-meta text-status-warning leading-relaxed">{props.summaryError}</div>
                )}
                {props.summaryText && (
                  <div class="inset-box p-3 text-meta leading-relaxed whitespace-pre-line text-primary">{props.summaryText}</div>
                )}
              </div>
            )}

            {preview.entries && preview.entries.length > 0 && (() => {
              const maxSelectable = props.packZip ? 15 : 25;
              const selectableSlice = preview.entries.slice(0, maxSelectable);
              const allMaxSelected = selectableSlice.length > 0 && selectableSlice.every((e) => props.selectedEntries.has(e.id));
              return (
                <div class="space-y-2 inset-box p-3">
                  <div class="flex items-center justify-between text-body font-bold">
                    <span class="flex items-center gap-1.5">
                      <ListMusic size={15} class="text-accent" />
                      <span>
                        {t("playlist_select")} ({props.selectedEntries.size}/{Math.min(preview.entries.length, maxSelectable)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        props.onSelectedEntriesChange(allMaxSelected ? new Set() : new Set(selectableSlice.map((e) => e.id)))
                      }
                      class="text-meta text-accent"
                    >
                      {allMaxSelected ? t("deselect_all") : t("select_all")}
                    </button>
                  </div>
                  <div class="max-h-44 overflow-y-auto space-y-1.5 pe-0.5">
                    {preview.entries.map((entry) => {
                      const checked = props.selectedEntries.has(entry.id);
                      return (
                        <button key={entry.id} type="button" onClick={() => props.onToggleEntry(entry.id)} class="w-full flex items-center gap-2 text-start px-2.5 py-2 inset-box text-body">
                          {checked ? <CheckSquare size={15} class="text-accent shrink-0" /> : <Square size={15} class="shrink-0 opacity-50" />}
                          <span class="truncate flex-1">{entry.title}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div class="pt-1.5 border-t border-subtle">
                    <IosToggleRow title={t("pack_zip_label")} checked={props.packZip} onToggle={props.onTogglePackZip} />
                  </div>
                </div>
              );
            })()}

            <div class="space-y-1.5">
              <div class="text-body font-semibold text-secondary">{t("select_quality")}</div>
              <div class={`grid gap-1.5 ${displayQualities.length <= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                {displayQualities.map((q) => {
                  const active = props.selectedQuality === q.id;
                  const singleRow = displayQualities.length <= 3;
                  const cleanLabel = props.formatQualityLabel(q.label);
                  const maxQSize = Math.max(0, ...displayQualities.map((item) => item.filesize_mb || 0));
                  const savePct = maxQSize > 0 && q.filesize_mb && q.filesize_mb < maxQSize ? Math.round(((maxQSize - q.filesize_mb) / maxQSize) * 100) : 0;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      disabled={!q.allowed}
                      onClick={() => {
                        hapticImpact("light");
                        props.onSelectQuality(q.id);
                      }}
                      class={`rounded-card font-bold flex items-center transition ${
                        singleRow ? "flex-col justify-center text-center px-1.5 py-2 text-meta gap-0.5 leading-tight" : "justify-between gap-1.5 px-3 py-2 text-body"
                      } ${active ? "bg-accent-solid text-on-accent shadow" : "inset-box text-primary"} ${!q.allowed ? "opacity-45 cursor-not-allowed" : ""}`}
                    >
                      <span dir="ltr" class={singleRow ? "line-clamp-1 w-full" : "truncate"}>{cleanLabel}</span>
                      {(!q.allowed || (q.allowed && maxFileMb > 0 && q.filesize_mb && q.filesize_mb > maxFileMb)) && (
                        <span dir="ltr" class="text-badge opacity-85 shrink-0 tabular-nums inline-flex items-center gap-0.5">
                          {!q.allowed ? (
                            <>
                              <Lock size={10} />
                              <span>VIP</span>
                            </>
                          ) : (
                            <AlertTriangle size={10} class="text-status-warning" />
                          )}
                        </span>
                      )}
                      {singleRow && savePct >= 15 && q.allowed && (
                        <span dir="ltr" class={`text-badge font-extrabold tabular-nums ${active ? "opacity-90" : "text-status-success"}`}>
                          -{savePct}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {blockedBySizeLimit && (
                <div class="notice-warning-box px-3 py-2.5 space-y-2 text-meta">
                  <div class="font-bold text-status-warning leading-snug flex items-start gap-1.5">
                    <AlertTriangle size={13} class="shrink-0 mt-0.5" />
                    <span>
                      {lang === "en" ? (
                        <>
                          Estimated size (<span dir="ltr">{fmtSizeMb(selectedSize.mb!, false)}</span>) exceeds your{" "}
                          <span dir="ltr">{maxFileMb} MB</span> package limit. Choose lower quality, MP3, or compress below{" "}
                          <span dir="ltr">{maxFileMb} MB</span> to start.
                        </>
                      ) : (
                        <>
                          حجم تخمینی (<span dir="ltr">{fmtSizeMb(selectedSize.mb!, false)}</span>) از سقف{" "}
                          <span dir="ltr">{maxFileMb} MB</span> بسته شما بیشتر است. برای شروع دانلود، کیفیت پایین‌تر، MP3 یا فشرده‌سازی زیر سقف را انتخاب کنید.
                        </>
                      )}
                    </span>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const targetMb = Math.max(1, Math.floor(maxFileMb - 2));
                        props.onCompressMb(String(targetMb));
                        if (!props.showTools) props.onToggleShowTools();
                        hapticImpact("light");
                        onNotify(lang === "en" ? `Auto-compress set to ${targetMb} MB` : `فشرده‌سازی خودکار روی ${targetMb} MB تنظیم شد.`);
                      }}
                      class="px-2.5 py-1 rounded-full badge-warning font-extrabold whitespace-nowrap"
                    >
                      {lang === "en" ? "Compress under limit" : "فشرده‌سازی زیر سقف"}
                    </button>
                    {canSwitchToMp3 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (displayQualities.some((q) => q.id === "audio" && q.allowed)) props.onSelectQuality("audio");
                          if (displayFormats.includes("mp3")) props.onSelectFormat("mp3");
                          hapticImpact("light");
                        }}
                        class="px-2.5 py-1 rounded-full badge-music font-extrabold whitespace-nowrap"
                      >
                        {lang === "en" ? "Audio only (MP3)" : "فقط صدا (MP3)"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div class="space-y-1.5">
              <div class="text-body font-semibold text-secondary">{t("select_format")}</div>
              <div class="grid grid-cols-4 gap-1.5">
                {displayFormats.map((f) => {
                  const active = props.selectedFormat === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        props.onSelectFormat(f);
                      }}
                      title={FORMAT_LABELS[f] || f}
                      class={`px-1.5 py-2 rounded-card text-meta font-bold text-center truncate transition ${
                        active ? "bg-accent-solid text-on-accent shadow-sm" : "inset-box text-secondary"
                      }`}
                    >
                      {COMPACT_FORMAT_LABELS[f] || FORMAT_LABELS[f] || f}
                    </button>
                  );
                })}
              </div>
            </div>

            <DashboardMediaOptions
              lang={lang}
              showTools={props.showTools}
              onToggleShowTools={props.onToggleShowTools}
              selectedFormat={props.selectedFormat}
              trimStart={props.trimStart}
              trimEnd={props.trimEnd}
              compressMb={props.compressMb}
              liveDurationSec={props.liveDurationSec}
              privacyClean={props.privacyClean}
              autoSplit={props.autoSplit}
              gifCaption={props.gifCaption}
              burnSubtitles={props.burnSubtitles}
              subtitleLangs={props.subtitleLangs}
              audioFx={props.audioFx}
              hasOverlayLogo={Boolean(me.user.presets?.overlay_logo_path)}
              hasIntroOutro={Boolean(me.user.presets?.intro_clip_path || me.user.presets?.outro_clip_path)}
              useLogoOverlay={props.useLogoOverlay}
              useIntroOutro={props.useIntroOutro}
              onTrimStart={props.onTrimStart}
              onTrimEnd={props.onTrimEnd}
              onCompressMb={props.onCompressMb}
              onLiveDurationSec={props.onLiveDurationSec}
              onTogglePrivacyClean={props.onTogglePrivacyClean}
              onToggleAutoSplit={props.onToggleAutoSplit}
              onGifCaption={props.onGifCaption}
              onToggleBurnSubtitles={props.onToggleBurnSubtitles}
              onSubtitleLangs={props.onSubtitleLangs}
              onAudioFx={props.onAudioFx}
              onToggleLogoOverlay={props.onToggleLogoOverlay}
              onToggleIntroOutro={props.onToggleIntroOutro}
            />

            {preview.entries && preview.entries.length > 0 ? (
              <button
                type="button"
                disabled={submitting || props.selectedEntries.size === 0}
                onClick={props.onStartBatchDownload}
                class="w-full py-3 rounded-card font-bold text-subhead bg-accent-solid text-on-accent flex items-center justify-center gap-2 shadow-lg active:scale-95"
              >
                {submitting ? <Loader2 size={18} class="animate-spin" /> : <Download size={18} />}
                <span>{t("download_batch_btn", { count: props.selectedEntries.size })}</span>
              </button>
            ) : (
              <div class="space-y-2">
                <button
                  type="button"
                  disabled={submitting || blockedBySizeLimit}
                  onClick={() => props.onStartDownload(false)}
                  class={`w-full py-3 rounded-card font-bold text-subhead flex items-center justify-center gap-2 transition active:scale-95 ${
                    blockedBySizeLimit
                      ? "inset-box text-status-warning border border-status-warning opacity-80 cursor-not-allowed"
                      : "bg-accent-solid text-on-accent shadow-lg"
                  }`}
                >
                  {submitting ? (
                    <Loader2 size={18} class="animate-spin" />
                  ) : blockedBySizeLimit ? (
                    <AlertTriangle size={17} />
                  ) : (
                    <Download size={18} />
                  )}
                  <span>
                    {blockedBySizeLimit
                      ? lang === "en"
                        ? "Exceeds package limit"
                        : "حجم بیشتر از سقف بسته"
                      : t("download_start_btn")}
                  </span>
                </button>
                {!me.entitlements.happy_hour_active && !blockedBySizeLimit && (
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => props.onStartDownload(true, false)}
                      class="w-full py-2.5 inset-box text-meta font-bold flex items-center justify-center gap-1.5 text-secondary hover:text-primary active:scale-95 disabled:opacity-50"
                    >
                      <Clock size={13} class="text-accent" />
                      <span>{lang === "en" ? "Free Hours" : "ساعت رایگان"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => props.onStartDownload(false, true)}
                      class="w-full py-2.5 inset-box text-meta font-bold flex items-center justify-center gap-1.5 text-secondary hover:text-primary active:scale-95 disabled:opacity-50"
                    >
                      <Clock size={13} class="text-status-info" />
                      <span>{lang === "en" ? "Off-Peak Night" : "صف شبانه"}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </SheetModal>
  );
}

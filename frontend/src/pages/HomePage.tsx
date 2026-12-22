import { useEffect, useRef, useState } from "preact/hooks";
import {
  Activity,
  AlertTriangle,
  Cake,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  Eye,
  Film,
  Flame,
  Gift,
  Instagram,
  ListMusic,
  Loader2,
  Lock,
  Music2,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  X,
  Youtube,
  Zap,
} from "lucide-preact";
import { DashboardMediaOptions } from "../components/home/DashboardMediaOptions";
import { DashboardOnboardingCard } from "../components/home/DashboardOnboardingCard";
import { DashboardQueueAndMixes } from "../components/home/DashboardQueueAndMixes";
import { DashboardQuotaCard } from "../components/home/DashboardQuotaCard";
import { HappyHourBanner } from "../components/HappyHourBanner";
import { formatCountdown } from "../components/LuckyWheelModal";
import { PlatformBrandTile, PlatformThumb } from "../components/PlatformThumb";
import { SheetModal } from "../components/SheetModal";
import { SuccessCheck } from "../components/SuccessCheck";
import { IosToggleRow } from "../components/settings/SettingControls";
import { api, ApiRequestError } from "../lib/api";
import { cleanMediaTitle, cleanProviderName, COMPACT_FORMAT_LABELS, detectPlatformHint, fmtDuration, fmtSizeMb, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { QuotaModeId, QuotaStyleId } from "../lib/themePresets";
import type {
  AnalyzedMedia,
  CommunityMixItem,
  DownloadJobItem,
  MePayload,
  MusicSearchHit,
  TrendingItem,
  WheelStatusPayload,
} from "../types";

interface Props {
  me: MePayload;
  jobs: DownloadJobItem[];
  lang: Lang;
  initialUrl?: string;
  quotaStyle?: QuotaStyleId;
  quotaMode?: QuotaModeId;
  wheelStatus?: WheelStatusPayload | null;
  onOpenWheel?: () => void;
  onOpenShop?: () => void;
  onOpenHealth?: () => void;
  onOpenReferral?: () => void;
  onOpenArchive?: () => void;
  onRefreshJobs: () => void;
  onReloadMe?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

function formatQualityLabel(label: string): string {
  return label
    .replace(/بهترین کیفیت\s*\(([^)]+)\)/g, "$1")
    .replace(/^بهترین کیفیت اصلی$/, "1080p")
    .replace(/^بهترین کیفیت$/, "1080p")
    .trim();
}

function getDisplayQualities(preview: AnalyzedMedia) {
  const hasAudioOutput = preview.formats.some((f) => ["mp3", "m4a", "flac", "voice"].includes(f));
  const nonAudio = preview.qualities.filter((q) => q.id !== "audio");
  return hasAudioOutput && nonAudio.length > 0 ? nonAudio : preview.qualities;
}

function getDisplayFormats(preview: AnalyzedMedia): string[] {
  const concrete = preview.formats.filter((f) => f !== "original");
  return concrete.length > 0 ? concrete : preview.formats;
}

function estimateSelectedSize(
  preview: AnalyzedMedia,
  qualityId: string,
  formatId: string,
): { mb: number | null; exact: boolean } {
  const audioQ = preview.qualities.find((q) => q.id === "audio");
  if (["mp3", "m4a", "flac", "voice"].includes(formatId)) {
    if (audioQ?.filesize_mb) return { mb: audioQ.filesize_mb, exact: Boolean(audioQ.is_exact_size) };
    if (preview.duration_sec) {
      return {
        mb: Math.max(0.1, Math.round(((preview.duration_sec * 192) / 8192) * 10) / 10),
        exact: false,
      };
    }
    return { mb: null, exact: false };
  }
  const activeQ = preview.qualities.find((q) => q.id === qualityId);
  let baseMb: number | null = activeQ?.filesize_mb ?? null;
  let exact = Boolean(activeQ?.is_exact_size) && formatId === "original";
  if (baseMb === null && preview.duration_sec) {
    const kbps =
      qualityId === "4k"
        ? 12000
        : qualityId === "720p"
          ? 2100
          : qualityId === "480p"
            ? 1100
            : qualityId === "360p"
              ? 750
              : 4200;
    baseMb = Math.max(0.1, Math.round(((preview.duration_sec * kbps) / 8192) * 10) / 10);
    exact = false;
  }
  if (baseMb !== null && formatId === "gif") {
    return { mb: Math.max(0.1, Math.round(baseMb * 0.65 * 10) / 10), exact: false };
  }
  return { mb: baseMb, exact };
}

export function HomePage({
  me,
  jobs,
  lang,
  initialUrl = "",
  quotaStyle = "ring",
  quotaMode = "remaining",
  wheelStatus,
  onOpenWheel,
  onOpenShop,
  onOpenHealth,
  onOpenReferral,
  onOpenArchive,
  onRefreshJobs,
  onReloadMe,
  onNotify,
}: Props) {
  const t = createT(lang);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<"link" | "music">("link");
  const [url, setUrl] = useState(initialUrl);
  const [musicQuery, setMusicQuery] = useState("");
  const [searchKind, setSearchKind] = useState<"music" | "video" | "podcast" | "docs">("music");
  const [musicHits, setMusicHits] = useState<MusicSearchHit[]>([]);
  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [communityMixes, setCommunityMixes] = useState<CommunityMixItem[]>([]);
  const [searchingMusic, setSearchingMusic] = useState(false);

  useEffect(() => {
    api
      .get<{ ok: boolean; trending: TrendingItem[] }>("/api/user/trending")
      .then((res) => setTrending(res.trending || []))
      .catch(() => {});
    api
      .get<{ ok: boolean; mixes: CommunityMixItem[] }>("/api/user/collections/community")
      .then((res) => setCommunityMixes(res.mixes || []))
      .catch(() => {});
  }, []);

  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingUid, setCancellingUid] = useState<string | null>(null);
  const [downloadingHitId, setDownloadingHitId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AnalyzedMedia | null>(null);
  const [selectedQuality, setSelectedQuality] = useState("best");
  const [selectedFormat, setSelectedFormat] = useState("original");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryText, setSummaryText] = useState("");
  const [summaryError, setSummaryError] = useState("");

  const [showTools, setShowTools] = useState(false);
  const [trimStart, setTrimStart] = useState("");
  const [trimEnd, setTrimEnd] = useState("");
  const [compressMb, setCompressMb] = useState("");
  const [burnSubtitles, setBurnSubtitles] = useState(false);
  const [subtitleLangs, setSubtitleLangs] = useState("fa,en");
  const [audioFx, setAudioFx] = useState("");
  const [liveDurationSec, setLiveDurationSec] = useState("");
  const [privacyClean, setPrivacyClean] = useState(Boolean(me.user.presets?.privacy_clean));
  const [autoSplit, setAutoSplit] = useState(Boolean(me.user.presets?.auto_split));

  useEffect(() => {
    setPrivacyClean(Boolean(me.user.presets?.privacy_clean));
    setAutoSplit(Boolean(me.user.presets?.auto_split));
  }, [me.user.presets?.privacy_clean, me.user.presets?.auto_split]);
  const [gifCaption, setGifCaption] = useState("");
  const [packZip, setPackZip] = useState(false);
  const [useLogoOverlay, setUseLogoOverlay] = useState(false);
  const [useIntroOutro, setUseIntroOutro] = useState(false);

  const [selectedEntries, setSelectedEntries] = useState<Set<string>>(new Set());

  const hint = detectPlatformHint(url);
  const detectedUrls = Array.from(new Set(url.match(/https?:\/\/[^\s<>"]+/gi) || [])).slice(0, 15);
  const isIgHandle = /^@[A-Za-z0-9._]{2,30}$/.test(url.trim());
  const activeColor = preview?.accent_color || hint?.color || "var(--accent)";

  useEffect(() => {
    const root = document.documentElement;
    const tint = preview?.accent_color || hint?.color;
    if (tint && mode === "link") {
      root.style.setProperty("--ambient-tint", tint);
    } else {
      root.style.removeProperty("--ambient-tint");
    }
    return () => {
      root.style.removeProperty("--ambient-tint");
    };
  }, [preview?.accent_color, hint?.color, mode]);
  const activeJobs = jobs.filter(
    (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
  );
  const recentDoneJobs = jobs.filter((j) => j.status === "done");
  const degradedProviders = me.providers.filter((p) => p.is_enabled && p.health_status && p.health_status !== "healthy");
  const hasDownProvider = degradedProviders.some((p) => p.health_status === "down");
  const [lastAnalyzeError, setLastAnalyzeError] = useState<string | null>(null);
  const [lastAdminAnalyzeError, setLastAdminAnalyzeError] = useState<string | null>(null);
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [errorCopied, setErrorCopied] = useState(false);
  const [confirmErrorReport, setConfirmErrorReport] = useState(false);
  const [reportingError, setReportingError] = useState(false);
  const [errorReported, setErrorReported] = useState(false);
  const [claimingBday, setClaimingBday] = useState(false);
  const [trackingJob, setTrackingJob] = useState<{
    job_uid: string;
    platform: string;
    display_name: string;
    accent_color: string;
    title: string;
    thumbnail_url: string | null;
    source_url: string;
    batch_count?: number;
  } | null>(null);
  const [trackedJobFallback, setTrackedJobFallback] = useState<DownloadJobItem | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<"up" | "down" | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("mp_recent_music_searches");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, 6) : [];
    } catch {
      return [];
    }
  });
  const [slowNetHint, setSlowNetHint] = useState(false);

  const trackedJobFromList = trackingJob ? jobs.find((j) => j.job_uid === trackingJob.job_uid) : undefined;
  const trackedJob =
    trackedJobFromList ||
    (trackingJob && trackedJobFallback?.job_uid === trackingJob.job_uid ? trackedJobFallback : undefined);
  const trackedTerminal = trackedJob ? ["done", "failed", "cancelled"].includes(trackedJob.status) : false;

  useEffect(() => {
    if (!trackingJob) {
      setTrackedJobFallback(null);
      setFeedbackSent(null);
      return;
    }
    if (trackedTerminal) return;
    let stopped = false;
    const pollSingle = async () => {
      try {
        const res = await api.get<{ ok: boolean; job: DownloadJobItem }>(`/api/user/jobs/${trackingJob.job_uid}`);
        if (!stopped && res.job) {
          setTrackedJobFallback(res.job);
          if (["done", "failed", "cancelled"].includes(res.job.status)) {
            onRefreshJobs();
            onReloadMe?.();
          }
        }
      } catch {
        // fallback to list refresh
      }
      if (!stopped) onRefreshJobs();
    };
    pollSingle();
    const timer = window.setInterval(pollSingle, 1200);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [trackingJob?.job_uid, trackedTerminal]);

  async function handleClaimBirthday() {
    setClaimingBday(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string; coupon_code?: string | null }>("/api/user/birthday/claim");
      hapticNotify("success");
      onNotify(res.message);
      onReloadMe?.();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setClaimingBday(false);
    }
  }

  async function analyzeUrl(targetUrl = url) {
    const clean = targetUrl.trim();
    if (!clean || analyzing) return;
    setAnalyzing(true);
    setPreview(null);
    setLastAnalyzeError(null);
    setLastAdminAnalyzeError(null);
    setErrorModalOpen(false);
    setErrorCopied(false);
    setConfirmErrorReport(false);
    setErrorReported(false);
    setSelectedEntries(new Set());
    setPreviewExpanded(false);
    setSummaryText("");
    setSummaryError("");
    try {
      const res = await api.post<AnalyzedMedia>("/api/user/analyze", { url: clean });
      setPreview(res);
      const displayQualities = getDisplayQualities(res);
      const displayFormats = getDisplayFormats(res);
      const dataSaver = Boolean(me.user.presets?.data_saver);
      const navConn = (navigator as unknown as { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
      const isSlowConn = Boolean(navConn?.saveData || ["slow-2g", "2g", "3g"].includes(navConn?.effectiveType || ""));
      setSlowNetHint(isSlowConn);
      const allowedQualities = displayQualities.filter((q) => q.allowed);
      const saverQ = dataSaver || isSlowConn
        ? allowedQualities.find((q) => q.id === "480p" || q.id === "720p")
        : undefined;
      const firstAllowed = saverQ?.id || allowedQualities[0]?.id || res.qualities.find((q) => q.allowed)?.id || "best";
      setSelectedQuality(firstAllowed);
      const platformDefault = me.user.presets?.platform_defaults?.[res.platform];
      const normalizedDefault = platformDefault === "original" ? undefined : platformDefault;
      const chosenFormat = normalizedDefault && displayFormats.includes(normalizedDefault)
        ? normalizedDefault
        : dataSaver && displayFormats.includes("mp3") && !displayFormats.includes("mp4")
          ? "mp3"
          : (displayFormats[0] || res.formats[0] || "original");
      setSelectedFormat(chosenFormat);
      if (res.entries && res.entries.length > 0) {
        setSelectedEntries(new Set(res.entries.slice(0, 10).map((e) => e.id)));
      }
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      const msg = (err as Error).message;
      const adminErr = err instanceof ApiRequestError ? err.adminError || null : null;
      setLastAnalyzeError(msg);
      setLastAdminAnalyzeError(adminErr);
      setErrorModalOpen(true);
    } finally {
      setAnalyzing(false);
    }
  }

  async function runMusicSearch(overrideQuery?: string) {
    const q = (overrideQuery ?? musicQuery).trim();
    if (q.length < 2) return;
    if (overrideQuery !== undefined) setMusicQuery(q);
    setSearchingMusic(true);
    hapticImpact("light");
    try {
      const nextHist = [q, ...recentSearches.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      setRecentSearches(nextHist);
      try {
        localStorage.setItem("mp_recent_music_searches", JSON.stringify(nextHist));
      } catch {
        // ignore storage quota error
      }
      const res = await api.get<{ ok: boolean; hits: MusicSearchHit[] }>(
        `/api/user/music-search?q=${encodeURIComponent(q)}&kind=${searchKind}`,
      );
      setMusicHits(res.hits);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSearchingMusic(false);
    }
  }

  async function downloadMusicHit(hit: MusicSearchHit) {
    if (downloadingHitId) return;
    setDownloadingHitId(hit.id);
    hapticImpact("medium");
    try {
      await api.post("/api/user/download", {
        url: hit.url,
        quality: "audio",
        target_format: "mp3",
        media_id: hit.id,
        title: hit.title,
        thumbnail_url: hit.thumbnail_url,
      });
      hapticNotify("success");
      onNotify(t("music_started", { title: hit.title }));
      onRefreshJobs();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setDownloadingHitId(null);
    }
  }

  async function requestAiSummary() {
    if (!preview || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError("");
    hapticImpact("light");
    try {
      const res = await api.post<{ ok: boolean; summary: string }>("/api/user/ai/summarize", {
        title: preview.title,
        author: preview.author,
        platform: preview.platform,
        url: url.trim(),
        duration_sec: preview.duration_sec,
        lang,
      });
      setSummaryText(res.summary || "");
      hapticNotify("success");
    } catch (err) {
      setSummaryError((err as Error).message);
      hapticNotify("error");
    } finally {
      setSummaryLoading(false);
    }
  }

  function isSizeCapBlocked(p: AnalyzedMedia): boolean {
    const maxFileMb = me.entitlements.max_file_mb || 0;
    if (maxFileMb <= 0) return false;
    const est = estimateSelectedSize(p, selectedQuality, selectedFormat);
    if (est.mb === null || est.mb <= maxFileMb) return false;
    const hasValidCompress = compressMb.trim() !== "" && Number(compressMb) > 0 && Number(compressMb) <= maxFileMb;
    const hasTrim = trimStart.trim() !== "" || trimEnd.trim() !== "";
    const canAutoSplit = p.platform !== "adult_18" && Boolean(autoSplit);
    return !hasValidCompress && !hasTrim && !canAutoSplit;
  }

  async function startDownload(deferHappyHour = false) {
    if (!preview) return;
    if (isSizeCapBlocked(preview)) {
      const maxFileMb = me.entitlements.max_file_mb || 0;
      hapticNotify("warning");
      onNotify(
        lang === "en"
          ? `Estimated size exceeds your ${maxFileMb} MB limit. Choose MP3, lower quality, or compress below ${maxFileMb} MB.`
          : `حجم تخمینی از سقف ${maxFileMb} MB پلن شما بیشتر است. فرمت MP3، کیفیت پایین‌تر یا فشرده‌سازی زیر ${maxFileMb} MB را انتخاب کنید.`,
        true,
      );
      return;
    }
    setSubmitting(true);
    hapticImpact("medium");
    try {
      const submittedUrl = url.trim();
      const pred = estimateSelectedSize(preview, selectedQuality, selectedFormat);
      const dlRes = await api.post<{ ok: boolean; job_uid: string; deferred?: boolean; run_at?: string }>("/api/user/download", {
        url: submittedUrl,
        quality: selectedQuality,
        target_format: selectedFormat,
        media_id: preview.media_id,
        title: preview.title,
        thumbnail_url: preview.thumbnail_url,
        predicted_size_mb: pred.mb,
        defer_happy_hour: deferHappyHour,
        trim_start: trimStart.trim() ? Number(trimStart) : null,
        trim_end: trimEnd.trim() ? Number(trimEnd) : null,
        compress_mb: compressMb.trim() ? Number(compressMb) : null,
        burn_subtitles: burnSubtitles,
        subtitle_langs: subtitleLangs,
        audio_fx: audioFx || null,
        live_duration_sec: liveDurationSec.trim() ? Number(liveDurationSec) : null,
        privacy_clean: privacyClean,
        auto_split: autoSplit,
        gif_caption: gifCaption.trim() || null,
        use_logo_overlay: useLogoOverlay,
        use_intro_outro: useIntroOutro,
      });
      hapticNotify("success");
      if (dlRes.deferred) {
        onNotify(
          lang === "en"
            ? "Queued for the next free Happy Hour window!"
            : "دانلود برای شروع بازه رایگان رزرو شد!",
        );
      } else {
        setTrackingJob({
          job_uid: dlRes.job_uid,
          platform: preview.platform,
          display_name: cleanProviderName(preview.display_name),
          accent_color: preview.accent_color || "var(--accent)",
          title: preview.title,
          thumbnail_url: preview.thumbnail_url,
          source_url: submittedUrl,
        });
      }
      setPreview(null);
      setUrl("");
      setTrimStart("");
      setTrimEnd("");
      setCompressMb("");
      setBurnSubtitles(false);
      setAudioFx("");
      setLiveDurationSec("");
      setGifCaption("");
      setUseLogoOverlay(false);
      setUseIntroOutro(false);
      onRefreshJobs();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSubmitting(false);
    }
  }

  async function startBatchDownload() {
    if (!preview?.entries?.length || selectedEntries.size === 0) return;
    setSubmitting(true);
    hapticImpact("medium");
    try {
      const submittedUrl = url.trim();
      const maxBatch = packZip ? 15 : 25;
      const chosen = preview.entries.filter((e) => selectedEntries.has(e.id)).slice(0, maxBatch);
      const res = await api.post<{ count: number; job_uids?: string[] }>("/api/user/download-batch", {
        items: chosen,
        quality: selectedQuality,
        target_format: selectedFormat,
        pack_zip: packZip,
      });
      hapticNotify("success");
      if (res.job_uids && res.job_uids.length > 0) {
        setTrackingJob({
          job_uid: res.job_uids[0],
          platform: preview.platform,
          display_name: cleanProviderName(preview.display_name),
          accent_color: preview.accent_color || "var(--accent)",
          title: preview.title,
          thumbnail_url: preview.thumbnail_url,
          source_url: submittedUrl,
          batch_count: res.count,
        });
      } else {
        onNotify(t("batch_queued_toast", { count: res.count }));
      }
      setPreview(null);
      setUrl("");
      setSelectedEntries(new Set());
      setPackZip(false);
      setShowTools(false);
      setTrimStart("");
      setTrimEnd("");
      setCompressMb("");
      setBurnSubtitles(false);
      setAudioFx("");
      setLiveDurationSec("");
      setGifCaption("");
      setUseLogoOverlay(false);
      setUseIntroOutro(false);
      onRefreshJobs();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelQueuedJob(jobUid: string) {
    setCancellingUid(jobUid);
    hapticImpact("light");
    try {
      await api.post(`/api/user/jobs/${jobUid}/cancel`);
      hapticNotify("success");
      onNotify(t("queue_cancelled_toast"));
      onRefreshJobs();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setCancellingUid(null);
    }
  }

  function toggleEntry(id: string) {
    setSelectedEntries((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div class="space-y-4">
      {/* Quick Actions Cards (Wheel + Services with live pulsing LED) */}
      {(onOpenWheel || onOpenHealth) && (
        <div class="grid grid-cols-2 gap-2.5">
          {onOpenWheel && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenWheel();
              }}
              class="glass-card rounded-2xl px-2.5 py-3 min-h-[50px] flex items-center justify-between gap-1.5 min-w-0 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-extrabold min-w-0 whitespace-nowrap">
                <span class="w-5 h-5 rounded-md ios-tile-violet inline-flex items-center justify-center shrink-0">
                  <Sparkles size={11} />
                </span>
                <span class="truncate">{t("dash_wheel_card")}</span>
              </span>
              {wheelStatus?.can_spin ? (
                <span class="status-dot-pulse status-dot-ok shrink-0" />
              ) : (
                <span dir="ltr" class="shrink-0 px-1.5 py-0.5 rounded-full badge-warning text-[9.5px] font-mono font-bold tabular-nums">
                  {formatCountdown(wheelStatus?.next_spin_seconds || 0)}
                </span>
              )}
            </button>
          )}
          {onOpenHealth && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenHealth();
              }}
              class="glass-card rounded-2xl px-2.5 py-3 min-h-[50px] flex items-center justify-between gap-1.5 min-w-0 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-extrabold min-w-0 whitespace-nowrap">
                <span class="w-5 h-5 rounded-md ios-tile-blue inline-flex items-center justify-center shrink-0">
                  <Activity size={11} />
                </span>
                <span class="truncate">{t("dash_services_short")}</span>
              </span>
              <span
                class={`status-dot-pulse shrink-0 ${
                  hasDownProvider
                    ? "status-dot-down"
                    : degradedProviders.length > 0
                      ? "status-dot-warn"
                      : "status-dot-ok"
                }`}
              />
            </button>
          )}
        </div>
      )}

      <HappyHourBanner entitlements={me.entitlements} lang={lang} />

      {me.birthday?.is_today && me.birthday.reward_enabled && (
        <div class="bday-banner-card rounded-3xl p-3.5 space-y-2 anim-pop">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-9 h-9 rounded-2xl ios-tile-pink inline-flex items-center justify-center shrink-0">
                <Cake size={17} />
              </span>
              <div class="min-w-0">
                <div class="font-extrabold text-xs">{t("bday_banner_title")}</div>
                <div class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  {t("bday_banner_desc", {
                    dl: me.birthday.bonus_downloads,
                    pct: me.birthday.discount_percent,
                    toman: me.birthday.wallet_bonus_toman.toLocaleString("en-US"),
                  })}
                </div>
              </div>
            </div>
          </div>
          {!me.birthday.gift_claimed ? (
            <button
              type="button"
              disabled={claimingBday}
              onClick={handleClaimBirthday}
              class="btn-teal-action w-full py-2 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Gift size={14} />
              <span>{t("bday_claim_btn")}</span>
            </button>
          ) : (
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="font-bold text-status-success">{t("bday_claimed_badge")}</span>
              {me.birthday.today_coupon && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(me.birthday!.today_coupon!).catch(() => {});
                    hapticNotify("success");
                    onNotify(t("copied_toast"));
                  }}
                  class="px-2.5 py-1 rounded-full badge-accent font-mono font-bold inline-flex items-center gap-1"
                >
                  <span dir="ltr">{me.birthday.today_coupon}</span>
                  <Copy size={11} />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <DashboardQuotaCard me={me} lang={lang} quotaStyle={quotaStyle} quotaMode={quotaMode} onOpenShop={onOpenShop} />

      <DashboardOnboardingCard
        lang={lang}
        hasAnyJob={jobs.length > 0}
        hasDoneJob={jobs.some((j) => j.status === "done")}
        wheelSpun={Boolean(wheelStatus && !wheelStatus.can_spin)}
        invitedCount={me.referral?.invited_count || 0}
        onFocusUrl={() => {
          setMode("link");
          urlInputRef.current?.focus();
        }}
        onOpenWheel={onOpenWheel}
        onOpenReferral={onOpenReferral}
      />

      {/* Hero Card: Link Downloader + Direct Music Search */}
      <div class="relative overflow-hidden glass-card rounded-3xl p-4">
        {hint && mode === "link" && (
          <div
            class="ambient-orb pointer-events-none absolute -top-16 -left-16 h-40 w-40 rounded-full blur-3xl transition-colors duration-500"
            style={{ background: activeColor }}
          />
        )}

        <div class="relative space-y-3">
          <div class="ios-segment-track">
            <button
              type="button"
              onClick={() => setMode("link")}
              class={`ios-segment-btn flex items-center justify-center gap-1.5 ${
                mode === "link" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm" : ""
              }`}
            >
              <Zap size={13} />
              <span>{t("tab_direct_link")}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("music")}
              class={`ios-segment-btn flex items-center justify-center gap-1.5 ${
                mode === "music" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm" : ""
              }`}
            >
              <Music2 size={13} />
              <span>{t("tab_music_search")}</span>
            </button>
          </div>
          {hint && mode === "link" && (
            <div dir="ltr" class="flex items-center justify-start px-0.5">
              <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full inset-box text-[var(--text-primary)]">
                <span class="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hint.color }} />
                <span>{hint.label}</span>
              </span>
            </div>
          )}

          {mode === "link" ? (
            <>
              <div
                dir="ltr"
                class="flex items-center gap-1.5 input-shell rounded-2xl p-1.5 transition"
                style={hint ? { boxShadow: `0 0 0 1px ${hint.color}55, 0 8px 24px ${hint.color}18` } : undefined}
              >
                <input
                  ref={urlInputRef}
                  type="text"
                  dir={url ? "ltr" : lang === "en" ? "ltr" : "rtl"}
                  value={url}
                  onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
                  onPaste={(e) => {
                    if (analyzing) return;
                    const pasted = e.clipboardData?.getData("text")?.trim();
                    if (pasted && (/^https?:\/\//i.test(pasted) || /^@[A-Za-z0-9._]{2,30}$/.test(pasted))) {
                      window.setTimeout(() => {
                        setUrl(pasted);
                        analyzeUrl(pasted);
                      }, 10);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && url.trim() && !analyzing) {
                      e.preventDefault();
                      analyzeUrl();
                    }
                  }}
                  placeholder={
                    lang === "en"
                      ? "Paste link or username..."
                      : "لینک یا آیدی را وارد کنید..."
                  }
                  class="flex-1 bg-transparent px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none min-w-0"
                />
                {url.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl("");
                      setPreview(null);
                      setLastAnalyzeError(null);
                      setLastAdminAnalyzeError(null);
                      urlInputRef.current?.focus();
                    }}
                    aria-label="Clear URL"
                    class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {isIgHandle && (
                <button
                  type="button"
                  onClick={() => {
                    const storyUrl = `https://www.instagram.com/stories/${url.trim().slice(1)}/`;
                    setUrl(storyUrl);
                    analyzeUrl(storyUrl);
                  }}
                  class="w-full py-2 rounded-2xl badge-ig font-bold text-xs"
                >
                  {t("ig_story_btn")}
                </button>
              )}

              {detectedUrls.length >= 2 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      const res = await api.post<{ count: number }>("/api/user/download-batch", {
                        items: detectedUrls.map((u) => ({ url: u, title: u })),
                        quality: "best",
                        target_format: "original",
                        pack_zip: false,
                      });
                      hapticNotify("success");
                      onNotify(t("batch_queued_toast", { count: res.count }));
                      setUrl("");
                      onRefreshJobs();
                    } catch (err) {
                      hapticNotify("error");
                      onNotify((err as Error).message, true);
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  class="w-full py-2.5 rounded-2xl badge-accent font-bold text-xs"
                >
                  {t("batch_links_btn", { count: detectedUrls.length })}
                </button>
              )}

              <button
                type="button"
                disabled={analyzing || !url.trim()}
                onClick={() => analyzeUrl()}
                class={`w-full py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  !url.trim()
                    ? "inset-box text-[var(--text-secondary)] border border-[var(--border-subtle)] cursor-not-allowed"
                    : "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-lg ring-1 ring-[var(--accent)]"
                }`}
              >
                {analyzing ? (
                  <Loader2 size={18} class="animate-spin" />
                ) : (
                  <Zap size={17} class={!url.trim() ? "text-[var(--accent)] opacity-80" : ""} />
                )}
                <span>{analyzing ? t("analyzing_btn") : t("analyze_btn")}</span>
              </button>

              {!hint && !preview && (
                <div dir="ltr" class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 px-0.5 opacity-90">
                  {(() => {
                    const PRIORITY = [
                      "youtube",
                      "instagram",
                      "tiktok",
                      "twitter",
                      "spotify",
                      "soundcloud",
                      "telegram",
                      "facebook",
                      "pinterest",
                      "threads",
                      "reddit",
                      "twitch",
                      "apple_music",
                      "ytmusic",
                      "aparat",
                      "podcasts",
                      "radiojavan",
                      "clubhouse",
                    ];
                    const enabled = me.providers.filter((p) => p.is_enabled);
                    const sorted = [...enabled].sort((a, b) => {
                      const ia = PRIORITY.indexOf(a.platform_id);
                      const ib = PRIORITY.indexOf(b.platform_id);
                      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
                    });
                    return sorted.map((item) => (
                      <button
                        key={item.platform_id}
                        type="button"
                        title={cleanProviderName(item.display_name)}
                        onClick={() => {
                          hapticImpact("light");
                          urlInputRef.current?.focus();
                        }}
                        class="w-8 h-8 rounded-xl inset-box flex items-center justify-center shrink-0 transition active:scale-90 hover:opacity-100"
                      >
                        <PlatformBrandTile
                          platform={item.platform_id}
                          accentColor={item.accent_color || "var(--accent)"}
                          sizeClass="w-6 h-6"
                          radiusClass="rounded-lg"
                          iconSize={12}
                        />
                      </button>
                    ));
                  })()}
                </div>
              )}
            </>
          ) : (
            <div class="space-y-2.5">
              <div class="grid grid-cols-4 gap-1 inset-box p-1 rounded-full">
                {(
                  [
                    ["music", t("search_kind_music")],
                    ["video", t("search_kind_video")],
                    ["podcast", t("search_kind_podcast")],
                    ["docs", t("search_kind_docs")],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      if (searchKind !== k) {
                        setSearchKind(k);
                        setMusicHits([]);
                      }
                    }}
                    class={`py-1.5 px-1 rounded-full text-[11px] font-bold transition truncate ${
                      searchKind === k ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div class="flex items-center gap-1.5 input-shell rounded-2xl p-1.5">
                <input
                  type="text"
                  dir="auto"
                  value={musicQuery}
                  onInput={(e) => setMusicQuery((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !searchingMusic) {
                      e.preventDefault();
                      runMusicSearch();
                    }
                  }}
                  placeholder={t("music_placeholder")}
                  class="flex-1 bg-transparent px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none min-w-0"
                />
                {musicQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMusicQuery("");
                      setMusicHits([]);
                    }}
                    aria-label="Clear search"
                    class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={searchingMusic}
                  onClick={() => runMusicSearch()}
                  title={t("search_btn")}
                  aria-label={t("search_btn")}
                  class="w-8 h-8 rounded-xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center shrink-0 transition active:scale-[0.96] disabled:opacity-50"
                >
                  {searchingMusic ? <Loader2 size={15} class="animate-spin" /> : <Search size={15} />}
                </button>
              </div>

              {recentSearches.length > 0 && musicHits.length === 0 && (
                <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => runMusicSearch(term)}
                      class="shrink-0 px-2.5 py-1 rounded-full inset-box text-[10.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {term}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label={lang === "en" ? "Clear history" : "پاک‌سازی"}
                    onClick={() => {
                      setRecentSearches([]);
                      try {
                        localStorage.removeItem("mp_recent_music_searches");
                      } catch {
                        // ignore
                      }
                    }}
                    class="shrink-0 w-6 h-6 rounded-full badge-muted flex items-center justify-center"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}

              {musicHits.length > 0 && (
                <div dir="ltr" class="space-y-2 pt-1">
                  {musicHits.map((hit) => (
                    <div key={hit.id} class="inset-box rounded-2xl flex items-center justify-between gap-2.5 p-2.5 text-left">
                      <PlatformBrandTile
                        platform={hit.kind === "video" ? "youtube" : hit.kind === "podcast" ? "podcasts" : hit.kind === "docs" ? "documents" : "spotify"}
                        accentColor="var(--accent)"
                        sizeClass="w-8 h-8"
                        radiusClass="rounded-xl"
                        iconSize={15}
                      />
                      <div class="min-w-0 flex-1">
                        <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-xs font-bold truncate">
                          {cleanMediaTitle(hit.title)}
                        </div>
                        <div class="text-[11px] text-[var(--text-secondary)] truncate">
                          {hit.artist} {hit.duration_sec ? `• ${fmtDuration(hit.duration_sec)}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingHitId === hit.id}
                        onClick={() => {
                          if (hit.kind === "video") {
                            setMode("link");
                            setUrl(hit.url);
                            analyzeUrl(hit.url);
                          } else {
                            downloadMusicHit(hit);
                          }
                        }}
                        aria-label={t("download_start_btn")}
                        class="shrink-0 w-8 h-8 rounded-full badge-accent flex items-center justify-center disabled:opacity-50"
                      >
                        {downloadingHitId === hit.id ? <Loader2 size={14} class="animate-spin" /> : <Download size={14} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {trending.length > 0 && musicHits.length === 0 && (
                <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold flex items-center gap-1.5 text-status-warning">
                      <Flame size={13} />
                      <span>{t("trending_title")}</span>
                    </span>
                    <span dir="ltr" class="text-[10px] font-bold text-[var(--text-secondary)] tabular-nums">
                      ×{trending.slice(0, 6).length}
                    </span>
                  </div>
                  <div
                    dir="ltr"
                    class="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-1"
                  >
                    {trending.slice(0, 8).map((tr) => {
                      const trProv = me.providers.find((p) => p.platform_id === tr.platform);
                      const trColor = trProv?.accent_color || "var(--accent)";
                      return (
                        <button
                          key={tr.source_url}
                          type="button"
                          onClick={() => {
                            setMode("link");
                            setUrl(tr.source_url);
                            analyzeUrl(tr.source_url);
                          }}
                          class="snap-start shrink-0 w-[180px] inset-box rounded-2xl p-2.5 flex items-center gap-2.5 text-left transition active:scale-[0.98] min-w-0"
                        >
                          <PlatformBrandTile
                            platform={tr.platform}
                            accentColor={trColor}
                            sizeClass="w-8 h-8"
                            radiusClass="rounded-xl"
                            iconSize={15}
                          />
                          <div class="min-w-0 flex-1">
                            <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="text-[11.5px] font-bold truncate">
                              {cleanMediaTitle(tr.title)}
                            </div>
                            <div class="text-[10px] text-[var(--text-secondary)] uppercase tabular-nums flex items-center gap-1 mt-0.5">
                              <span class="truncate">{trProv ? cleanProviderName(trProv.display_name) : tr.platform}</span>
                              <span>-</span>
                              <span dir="ltr" class="text-[var(--accent)] font-bold">×{tr.count}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Link Analysis Error Modal */}
      <SheetModal
        open={errorModalOpen && Boolean(lastAnalyzeError)}
        onClose={() => {
          if (!reportingError) {
            setErrorModalOpen(false);
            setConfirmErrorReport(false);
          }
        }}
        title={t("analyze_err_modal_title")}
        icon={AlertTriangle}
        iconColor="pink"
        busy={reportingError}
        maxWidthClass="max-w-[420px]"
      >
        {lastAnalyzeError && (
          <div class="space-y-3">
            {/* Submitted URL & Platform Pill */}
            <div class="inset-box rounded-2xl p-3 space-y-1.5">
              <div class="flex items-center justify-between gap-2 text-[10.5px] font-bold text-[var(--text-secondary)]">
                <span>{t("analyze_err_source_label")}</span>
                {hint && (
                  <span
                    dir="ltr"
                    class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full badge-muted text-[10.5px] font-semibold text-[var(--text-primary)]"
                  >
                    <span class="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hint.color }} />
                    <span>{hint.label}</span>
                  </span>
                )}
              </div>
              <div dir="ltr" class="text-[11px] font-mono text-[var(--text-primary)] break-all line-clamp-2">
                {url.trim()}
              </div>
            </div>

            {/* Error Detail Box */}
            <div class="notice-danger-box p-3.5 space-y-2">
              <div class="flex items-center gap-1.5 text-[11px] font-bold text-status-danger">
                <AlertTriangle size={13} />
                <span>{t("analyze_err_detail_label")}</span>
              </div>
              <div dir="auto" class="flex items-center justify-start gap-1.5 text-xs font-bold text-status-danger">
                <AlertTriangle size={14} class="shrink-0" />
                <span>{lastAnalyzeError}</span>
              </div>
              {me.is_admin && lastAdminAnalyzeError && (
                <details class="inset-box rounded-xl p-2 text-[10.5px]">
                  <summary class="cursor-pointer font-bold text-[var(--text-secondary)]">
                    {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
                  </summary>
                  <div
                    dir="ltr"
                    class="mt-1.5 font-mono text-[var(--text-secondary)] break-words max-h-28 overflow-y-auto no-scrollbar select-all"
                  >
                    {lastAdminAnalyzeError}
                  </div>
                </details>
              )}
            </div>

            {hint?.id === "instagram" && (
              <div class="notice-warning-box px-3 py-2 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                💡 {t("analyze_err_tips_ig")}
              </div>
            )}

            {/* Inline Report Confirmation Strip */}
            {hint && confirmErrorReport && !errorReported && (
              <div class="inset-box rounded-2xl p-3 space-y-2 anim-pop">
                <p class="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                  {t("report_confirm_desc", { name: hint.label })}
                </p>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={reportingError}
                    onClick={() => setConfirmErrorReport(false)}
                    class="btn-secondary rounded-full text-xs"
                  >
                    {t("invoice_cancel")}
                  </button>
                  <button
                    type="button"
                    disabled={reportingError}
                    onClick={async () => {
                      setReportingError(true);
                      hapticImpact("medium");
                      try {
                        await api.post(`/api/user/providers/${hint.id}/report-outage`, {
                          note: lastAdminAnalyzeError || lastAnalyzeError,
                        });
                        hapticNotify("success");
                        setErrorReported(true);
                        setConfirmErrorReport(false);
                        onNotify(t("report_outage_sent"));
                      } catch (err) {
                        hapticNotify("error");
                        onNotify((err as Error).message, true);
                      } finally {
                        setReportingError(false);
                      }
                    }}
                    class="btn-gift-pink py-2 px-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {reportingError ? <Loader2 size={13} class="animate-spin" /> : <AlertTriangle size={13} />}
                    <span>{t("report_confirm_send")}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div class="space-y-2 pt-0.5">
              {(me.is_admin || hint) && (
                <div class={`grid gap-2 ${me.is_admin && hint ? "grid-cols-2" : "grid-cols-1"}`}>
                  {me.is_admin && (
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(lastAdminAnalyzeError || lastAnalyzeError).catch(() => {});
                        hapticNotify("success");
                        setErrorCopied(true);
                        onNotify(t("copied_toast"));
                      }}
                      class={`py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                        errorCopied ? "badge-success" : "inset-box text-[var(--text-primary)]"
                      }`}
                    >
                      {errorCopied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{errorCopied ? t("copied_toast") : t("copy_error_btn")}</span>
                    </button>
                  )}
                  {hint && (
                    <button
                      type="button"
                      disabled={errorReported || reportingError}
                      onClick={() => {
                        hapticImpact("light");
                        setConfirmErrorReport(true);
                      }}
                      class={`py-2.5 px-3 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                        errorReported ? "badge-success" : "badge-danger"
                      }`}
                    >
                      {errorReported ? <Check size={14} /> : <AlertTriangle size={14} />}
                      <span>{errorReported ? t("report_sent_short") : t("report_short_btn")}</span>
                    </button>
                  )}
                </div>
              )}

              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={analyzing || reportingError}
                  onClick={() => {
                    setErrorModalOpen(false);
                    analyzeUrl();
                  }}
                  class="btn-teal-action py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw size={13} />
                  <span>{t("analyze_err_retry_btn")}</span>
                </button>
                <button
                  type="button"
                  disabled={reportingError}
                  onClick={() => {
                    setErrorModalOpen(false);
                    setConfirmErrorReport(false);
                  }}
                  class="btn-secondary rounded-2xl text-xs"
                >
                  {t("analyze_err_close_btn")}
                </button>
              </div>
            </div>
          </div>
        )}
      </SheetModal>

      {/* Analyzed Media Preview Sheet Modal */}
      <SheetModal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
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
        maxWidthClass="max-w-[440px]"
      >
        {preview && (() => {
          const displayQualities = getDisplayQualities(preview);
          const displayFormats = getDisplayFormats(preview);
          const selectedSize = estimateSelectedSize(preview, selectedQuality, selectedFormat);
          const maxFileMb = me.entitlements.max_file_mb || 0;
          const blockedBySizeLimit = isSizeCapBlocked(preview);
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
              <div class="notice-success-box px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-bold text-status-success">
                <span class="truncate">
                  {lang === "en"
                    ? "Already in your archive — send free?"
                    : "این فایل قبلاً در آرشیو شما موجود است!"}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.post(`/api/user/jobs/${existingDuplicate.job_uid}/resend`);
                      hapticNotify("success");
                      onNotify(t("resend_ok"));
                      setPreview(null);
                    } catch (err) {
                      hapticNotify("error");
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="shrink-0 px-2.5 py-1 rounded-full badge-success text-[10px] font-extrabold"
                >
                  {lang === "en" ? "Send Free" : "ارسال آنی"}
                </button>
              </div>
            )}
            {slowNetHint && (
              <div class="inset-box px-3 py-1.5 rounded-2xl text-[10.5px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Zap size={12} class="text-status-warning shrink-0" />
                <span>
                  {lang === "en"
                    ? "Slow connection detected — lighter quality pre-selected."
                    : "اتصال ضعیف تشخیص داده شد - کیفیت سبک‌تر پیش‌انتخاب شد."}
                </span>
              </div>
            )}
            {previewDegraded && (
              <div class="notice-warning-box px-3 py-2 flex items-center gap-2 text-[11px] font-bold text-status-warning">
                <AlertTriangle size={13} class="shrink-0" />
                <span>
                  {lang === "en"
                    ? `${cleanProviderName(preview.display_name)} is experiencing temporary instability.`
                    : `سرویس ${cleanProviderName(preview.display_name)} در حال حاضر ممکن است با اختلال موقت مواجه باشد.`}
                </span>
              </div>
            )}
            <div dir="ltr" class="playlist-hero-blur inset-box p-3 rounded-2xl flex gap-3 items-start">
              {preview.thumbnail_url && (
                <div
                  class="playlist-hero-bg"
                  style={{ backgroundImage: `url(${preview.thumbnail_url})`, opacity: 0.30 }}
                  aria-hidden="true"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  if (preview.thumbnail_url) {
                    hapticImpact("light");
                    setPreviewExpanded((v) => !v);
                  }
                }}
                aria-label={lang === "en" ? "Toggle preview" : "پیش‌نمایش کاور"}
                class="relative shrink-0 rounded-2xl focus:outline-none"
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
                    class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center shadow-sm"
                    aria-hidden="true"
                  >
                    <Eye size={9} />
                  </span>
                )}
              </button>
              <div class="relative min-w-0 flex-1 text-left">
                <div class="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap">
                  <span
                    title={cleanProviderName(preview.display_name)}
                    aria-label={cleanProviderName(preview.display_name)}
                    class="inline-flex shrink-0"
                  >
                    <PlatformBrandTile
                      platform={preview.platform}
                      accentColor={preview.accent_color || "var(--accent)"}
                      sizeClass="w-4 h-4"
                      radiusClass="rounded-[5px]"
                      iconSize={10}
                    />
                  </span>
                  {preview.duration_sec && (
                    <span dir="ltr" class="tabular-nums">{fmtDuration(preview.duration_sec)}</span>
                  )}
                  {selectedSize.mb !== null && (
                    <span dir="ltr" class="tabular-nums font-semibold text-[var(--text-primary)]">
                      {preview.duration_sec ? "- " : ""}
                      {selectedSize.exact ? "" : "~"}
                      {fmtSizeMb(selectedSize.mb)}
                    </span>
                  )}
                </div>
                <h3 dir="auto" style={{ unicodeBidi: "plaintext" }} class="font-bold text-xs sm:text-[13px] leading-relaxed line-clamp-3 break-words mt-1 text-left">
                  {cleanMediaTitle(preview.title)}
                </h3>
              </div>
            </div>

            {previewExpanded && preview.thumbnail_url && (
              <div class="inset-box rounded-2xl overflow-hidden anim-pop">
                <img
                  src={preview.thumbnail_url}
                  alt={cleanMediaTitle(preview.title)}
                  class="w-full max-h-56 object-contain bg-[var(--bg-surface)]"
                />
              </div>
            )}

            {me.ai_summarize_enabled && (
              <div class="space-y-1.5">
                <button
                  type="button"
                  disabled={summaryLoading}
                  onClick={requestAiSummary}
                  class="w-full py-2 px-3 rounded-2xl inset-box text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-60"
                >
                  {summaryLoading ? <Loader2 size={13} class="animate-spin text-[var(--accent)]" /> : <Sparkles size={13} class="text-[var(--accent)]" />}
                  <span>{lang === "en" ? "AI 5-Line Summary" : "خلاصه هوشمند 5 خطی"}</span>
                </button>
                {summaryError && (
                  <div class="notice-warning-box px-3 py-2 text-[11px] text-status-warning leading-relaxed">
                    {summaryError}
                  </div>
                )}
                {summaryText && (
                  <div class="inset-box rounded-2xl p-3 text-[11.5px] leading-relaxed whitespace-pre-line text-[var(--text-primary)]">
                    {summaryText}
                  </div>
                )}
              </div>
            )}

          {/* Playlist Track Selector */}
          {preview.entries && preview.entries.length > 0 && (() => {
            const maxSelectable = packZip ? 15 : 25;
            const selectableSlice = preview.entries.slice(0, maxSelectable);
            const allMaxSelected = selectableSlice.length > 0 && selectableSlice.every((e) => selectedEntries.has(e.id));
            return (
            <div class="space-y-2 inset-box rounded-2xl p-3">
              <div class="flex items-center justify-between text-xs font-bold">
                <span class="flex items-center gap-1.5">
                  <ListMusic size={15} class="text-[var(--accent)]" />
                  <span>
                    {t("playlist_select")} ({selectedEntries.size}/{Math.min(preview.entries.length, maxSelectable)})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedEntries(
                      allMaxSelected
                        ? new Set()
                        : new Set(selectableSlice.map((e) => e.id)),
                    )
                  }
                  class="text-[11px] text-[var(--accent)]"
                >
                  {allMaxSelected ? t("deselect_all") : t("select_all")}
                </button>
              </div>
              <div class="max-h-44 overflow-y-auto space-y-1.5 pe-0.5">
                {preview.entries.map((entry) => {
                  const checked = selectedEntries.has(entry.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => toggleEntry(entry.id)}
                      class="w-full flex items-center gap-2 text-start px-2.5 py-2 rounded-2xl inset-box text-xs"
                    >
                      {checked ? (
                        <CheckSquare size={15} class="text-[var(--accent)] shrink-0" />
                      ) : (
                        <Square size={15} class="shrink-0 opacity-50" />
                      )}
                      <span class="truncate flex-1">{entry.title}</span>
                    </button>
                  );
                })}
              </div>
              <div class="pt-1.5 border-t border-[var(--border-subtle)]">
                <IosToggleRow
                  title={t("pack_zip_label")}
                  checked={packZip}
                  onToggle={() => setPackZip(!packZip)}
                />
              </div>
            </div>
            );
          })()}

          {/* Quality Selection: Single Row for <=3 Options */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_quality")}</div>
            <div class={`grid gap-1.5 ${displayQualities.length <= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              {displayQualities.map((q) => {
                const active = selectedQuality === q.id;
                const singleRow = displayQualities.length <= 3;
                const cleanLabel = formatQualityLabel(q.label);
                const maxQSize = Math.max(0, ...displayQualities.map((item) => item.filesize_mb || 0));
                const savePct =
                  maxQSize > 0 && q.filesize_mb && q.filesize_mb < maxQSize
                    ? Math.round(((maxQSize - q.filesize_mb) / maxQSize) * 100)
                    : 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={!q.allowed}
                    onClick={() => {
                      hapticImpact("light");
                      setSelectedQuality(q.id);
                    }}
                    class={`rounded-2xl font-bold flex items-center transition ${
                      singleRow ? "flex-col justify-center text-center px-1.5 py-2 text-[10.5px] gap-0.5 leading-tight" : "justify-between gap-1.5 px-3 py-2 text-xs"
                    } ${
                      active ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow" : "inset-box text-[var(--text-primary)]"
                    } ${!q.allowed ? "opacity-45 cursor-not-allowed" : ""}`}
                  >
                    <span dir="ltr" class={singleRow ? "line-clamp-1 w-full" : "truncate"}>{cleanLabel}</span>
                    {(!q.allowed || (q.allowed && maxFileMb > 0 && q.filesize_mb && q.filesize_mb > maxFileMb)) && (
                      <span dir="ltr" class="text-[10px] opacity-85 shrink-0 tabular-nums inline-flex items-center gap-0.5">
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
                      <span
                        dir="ltr"
                        class={`text-[8.5px] font-extrabold tabular-nums ${
                          active ? "opacity-90" : "text-status-success"
                        }`}
                      >
                        -{savePct}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {blockedBySizeLimit && (
              <div class="notice-warning-box px-3 py-2.5 space-y-2 text-[10.5px]">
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
                      setCompressMb(String(targetMb));
                      setShowTools(true);
                      hapticImpact("light");
                      onNotify(
                        lang === "en"
                          ? `Auto-compress set to ${targetMb} MB`
                          : `فشرده‌سازی خودکار روی ${targetMb} MB تنظیم شد.`,
                      );
                    }}
                    class="px-2.5 py-1 rounded-full badge-warning font-extrabold whitespace-nowrap"
                  >
                    {lang === "en" ? "Compress under limit" : "فشرده‌سازی زیر سقف"}
                  </button>
                  {canSwitchToMp3 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (displayQualities.some((q) => q.id === "audio" && q.allowed)) {
                          setSelectedQuality("audio");
                        }
                        if (displayFormats.includes("mp3")) {
                          setSelectedFormat("mp3");
                        }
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

          {/* Format Conversion: Crisp 4-Column Grid */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_format")}</div>
            <div class="grid grid-cols-4 gap-1.5">
              {displayFormats.map((f) => {
                const active = selectedFormat === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setSelectedFormat(f);
                    }}
                    title={FORMAT_LABELS[f] || f}
                    class={`px-1.5 py-2 rounded-2xl text-[10.5px] font-bold text-center truncate transition ${
                      active
                        ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                        : "inset-box text-[var(--text-secondary)]"
                    }`}
                  >
                    {COMPACT_FORMAT_LABELS[f] || FORMAT_LABELS[f] || f}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Trim & Smart Compress Accordion */}
          <DashboardMediaOptions
            lang={lang}
            showTools={showTools}
            onToggleShowTools={() => setShowTools(!showTools)}
            selectedFormat={selectedFormat}
            trimStart={trimStart}
            trimEnd={trimEnd}
            compressMb={compressMb}
            liveDurationSec={liveDurationSec}
            privacyClean={privacyClean}
            autoSplit={autoSplit}
            gifCaption={gifCaption}
            burnSubtitles={burnSubtitles}
            subtitleLangs={subtitleLangs}
            audioFx={audioFx}
            hasOverlayLogo={Boolean(me.user.presets?.overlay_logo_path)}
            hasIntroOutro={Boolean(me.user.presets?.intro_clip_path || me.user.presets?.outro_clip_path)}
            useLogoOverlay={useLogoOverlay}
            useIntroOutro={useIntroOutro}
            onTrimStart={setTrimStart}
            onTrimEnd={setTrimEnd}
            onCompressMb={setCompressMb}
            onLiveDurationSec={setLiveDurationSec}
            onTogglePrivacyClean={() => setPrivacyClean(!privacyClean)}
            onToggleAutoSplit={() => setAutoSplit(!autoSplit)}
            onGifCaption={setGifCaption}
            onToggleBurnSubtitles={() => setBurnSubtitles(!burnSubtitles)}
            onSubtitleLangs={setSubtitleLangs}
            onAudioFx={setAudioFx}
            onToggleLogoOverlay={() => setUseLogoOverlay(!useLogoOverlay)}
            onToggleIntroOutro={() => setUseIntroOutro(!useIntroOutro)}
          />

          {preview.entries && preview.entries.length > 0 ? (
            <button
              type="button"
              disabled={submitting || selectedEntries.size === 0}
              onClick={startBatchDownload}
              class="w-full py-3 rounded-2xl font-bold text-sm bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
            >
              {submitting ? <Loader2 size={18} class="animate-spin" /> : <Download size={18} />}
              <span>{t("download_batch_btn", { count: selectedEntries.size })}</span>
            </button>
          ) : (
            <div class="space-y-2">
              <button
                type="button"
                disabled={submitting || blockedBySizeLimit}
                onClick={() => startDownload(false)}
                class={`w-full py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  blockedBySizeLimit
                    ? "inset-box text-status-warning border border-[var(--status-warning)] opacity-80 cursor-not-allowed"
                    : "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-lg"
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
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => startDownload(true)}
                  class="w-full py-2.5 rounded-2xl inset-box text-xs font-bold flex items-center justify-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:scale-[0.98] disabled:opacity-50"
                >
                  <Clock size={14} class="text-[var(--accent)]" />
                  <span>{lang === "en" ? "Defer to Free Hours" : "موکول به ساعت رایگان"}</span>
                </button>
              )}
            </div>
          )}
          </div>
          );
        })()}
      </SheetModal>

      {/* Live Download Progress & Result Sheet Modal */}
      <SheetModal
        open={Boolean(trackingJob)}
        onClose={() => setTrackingJob(null)}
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
        maxWidthClass="max-w-[420px]"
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
              <div dir="ltr" class="playlist-hero-blur inset-box p-3 rounded-2xl flex items-start gap-3">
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
                  <div class="text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <span
                      title={trackingJob.display_name}
                      aria-label={trackingJob.display_name}
                      class="inline-flex shrink-0"
                    >
                      <PlatformBrandTile
                        platform={trackingJob.platform}
                        accentColor={trackingJob.accent_color}
                        sizeClass="w-4 h-4"
                        radiusClass="rounded-[5px]"
                        iconSize={10}
                      />
                    </span>
                    {trackingJob.batch_count && trackingJob.batch_count > 1 && (
                      <span dir="ltr" class="tabular-nums text-[var(--accent)]">{trackingJob.batch_count} items</span>
                    )}
                  </div>
                  <div dir="auto" style={{ unicodeBidi: "plaintext" }} class="font-bold text-xs leading-relaxed line-clamp-3 break-words mt-1 text-[var(--text-primary)] text-left">
                    {cleanMediaTitle(trackingJob.title)}
                  </div>
                </div>
              </div>

              {st === "failed" ? (
                <div class="notice-danger-box p-3.5 space-y-2">
                  <div dir="auto" class="flex items-center justify-start gap-1.5 text-xs font-bold text-status-danger">
                    <AlertTriangle size={14} class="shrink-0" />
                    <span>{trackedJob?.error_message || "Error"}</span>
                  </div>
                  {me.is_admin && trackedJob?.admin_error && (
                    <details class="inset-box rounded-xl p-2 text-[10.5px]">
                      <summary class="cursor-pointer font-bold text-[var(--text-secondary)]">
                        {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
                      </summary>
                      <div
                        dir="ltr"
                        class="mt-1.5 font-mono text-[var(--text-secondary)] break-words max-h-28 overflow-y-auto no-scrollbar select-all"
                      >
                        {trackedJob.admin_error}
                      </div>
                    </details>
                  )}
                </div>
              ) : st === "done" ? (
                <div class="inset-box p-3.5 rounded-2xl flex items-center gap-2.5 text-xs font-bold text-status-success">
                  <CheckCircle2 size={18} class="shrink-0" />
                  <span>
                    {lang === "fa"
                      ? "فایل با موفقیت به چت تلگرام شما ارسال شد."
                      : "File was sent to your Telegram chat."}
                  </span>
                </div>
              ) : (
                <div class="inset-box p-3.5 rounded-2xl space-y-2.5">
                  <div class="flex items-center justify-between gap-2 text-xs font-bold">
                    <span class="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                      {st !== "cancelled" && <Loader2 size={14} class="animate-spin text-[var(--accent)]" />}
                      <span>{stageLabel}</span>
                    </span>
                    <span dir="ltr" class="tabular-nums text-[var(--accent)]">
                      {pct}%
                    </span>
                  </div>
                  <div class="h-2.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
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

              <div class={`grid gap-2 ${st === "failed" || st === "done" ? "grid-cols-2" : "grid-cols-2"}`}>
                {!trackedTerminal ? (
                  <>
                    <button
                      type="button"
                      disabled={cancellingUid === trackingJob.job_uid}
                      onClick={async () => {
                        await cancelQueuedJob(trackingJob.job_uid);
                        setTrackingJob(null);
                      }}
                      class="badge-danger py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <X size={13} />
                      <span>{t("queue_cancel")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackingJob(null)}
                      class="btn-secondary rounded-2xl text-xs"
                    >
                      {t("analyze_err_close_btn")}
                    </button>
                  </>
                ) : st === "failed" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const retryUrl = trackingJob.source_url;
                        setTrackingJob(null);
                        setUrl(retryUrl);
                        analyzeUrl(retryUrl);
                      }}
                      class="btn-teal-action py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw size={13} />
                      <span>{t("analyze_err_retry_btn")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const retryUrl = trackingJob.source_url;
                        const titleSnap = trackingJob.title;
                        const thumbSnap = trackingJob.thumbnail_url;
                        setTrackingJob(null);
                        try {
                          await api.post("/api/user/download", {
                            url: retryUrl,
                            quality: "audio",
                            target_format: "mp3",
                            title: titleSnap,
                            thumbnail_url: thumbSnap,
                          });
                          hapticNotify("success");
                          onNotify(lang === "en" ? "Retrying as MP3 audio..." : "تلاش مجدد به‌صورت فقط صدا (MP3)...");
                          onRefreshJobs();
                        } catch (err) {
                          hapticNotify("error");
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="badge-music py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Music2 size={13} />
                      <span>{lang === "en" ? "Try MP3 only" : "تلاش با MP3"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackingJob(null)}
                      class="col-span-2 btn-secondary rounded-2xl text-xs"
                    >
                      {t("analyze_err_close_btn")}
                    </button>
                  </>
                ) : (
                  <>
                    <div class="col-span-2 flex items-center justify-between gap-2 inset-box rounded-2xl px-3 py-2 text-[11px]">
                      <span class="text-[var(--text-secondary)] font-semibold">
                        {lang === "en" ? "How was this download?" : "کیفیت و سرعت دانلود چطور بود؟"}
                      </span>
                      <div class="flex items-center gap-1.5 shrink-0">
                        {(["up", "down"] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            disabled={feedbackSent !== null}
                            onClick={async () => {
                              setFeedbackSent(r);
                              hapticImpact("light");
                              try {
                                await api.post(`/api/user/jobs/${trackingJob.job_uid}/feedback`, { rating: r });
                                hapticNotify("success");
                              } catch {
                                setFeedbackSent(null);
                              }
                            }}
                            class={`px-2.5 py-1 rounded-full text-xs font-bold transition disabled:opacity-70 ${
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
                        onClick={async () => {
                          const srcUrl = trackingJob.source_url;
                          const titleSnap = trackingJob.title;
                          const thumbSnap = trackingJob.thumbnail_url;
                          setTrackingJob(null);
                          try {
                            await api.post("/api/user/download", {
                              url: srcUrl,
                              quality: "audio",
                              target_format: "mp3",
                              title: titleSnap,
                              thumbnail_url: thumbSnap,
                            });
                            hapticNotify("success");
                            onNotify(lang === "en" ? "MP3 conversion queued!" : "تبدیل به MP3 در صف قرار گرفت!");
                            onRefreshJobs();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          }
                        }}
                        class="col-span-2 badge-music py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <Music2 size={13} />
                        <span>{lang === "en" ? "Also get MP3 audio" : "دریافت نسخه صوتی (MP3)"}</span>
                      </button>
                    )}
                    {onOpenArchive && (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackingJob(null);
                          onOpenArchive();
                        }}
                        class="btn-teal-action py-2.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <ListMusic size={13} />
                        <span>{t("nav_library")}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setTrackingJob(null)}
                      class={`btn-secondary rounded-2xl text-xs ${onOpenArchive ? "" : "col-span-2"}`}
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

      <DashboardQueueAndMixes
        lang={lang}
        communityMixes={communityMixes}
        onUpdateMixes={setCommunityMixes}
        activeJobs={activeJobs}
        recentJobs={recentDoneJobs}
        providers={me.providers}
        priorityQueue={me.entitlements.priority_queue}
        cancellingUid={cancellingUid}
        activeColor={activeColor}
        onCancelJob={cancelQueuedJob}
        onOpenArchive={onOpenArchive}
        onRedownloadUrl={(srcUrl) => {
          setMode("link");
          setUrl(srcUrl);
          analyzeUrl(srcUrl);
        }}
        onNotify={onNotify}
      />
    </div>
  );
}

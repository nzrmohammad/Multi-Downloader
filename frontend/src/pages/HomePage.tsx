import { useEffect, useRef, useState } from "preact/hooks";
import { StatusDot } from "../components/StatusDot";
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
import { StockAndPdfPanel } from "../components/home/StockAndPdfPanel";
import { DashboardQuotaCard } from "../components/home/DashboardQuotaCard";
import { HomeAnalyzeErrorModal } from "../components/home/HomeAnalyzeErrorModal";
import { HomeLiveJobModal, type TrackingJobSnapshot } from "../components/home/HomeLiveJobModal";
import { HomePreviewModal } from "../components/home/HomePreviewModal";
import { HappyHourBanner } from "../components/HappyHourBanner";
import { IosTile } from "../components/IosTile";
import { PlatformBrandTile, PlatformThumb } from "../components/PlatformThumb";
import { SheetModal } from "../components/SheetModal";
import { SuccessCheck } from "../components/SuccessCheck";
import { IosToggleRow, SegmentedBar } from "../components/settings/SettingControls";
import { api, ApiRequestError } from "../lib/api";
import { cleanMediaTitle, cleanProviderName, COMPACT_FORMAT_LABELS, detectPlatformHint, fmtDuration, fmtSizeMb, fmtToman, formatCountdown, FORMAT_LABELS } from "../lib/format";
import { readStorageJson, removeStorage, writeStorageJson } from "../lib/storage";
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
import { copyWithToast } from "../lib/clipboard";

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
    const params = new URLSearchParams(window.location.search);
    const shared = (params.get("share_url") || params.get("share_text") || "").trim();
    if (shared && !initialUrl) {
      const m = shared.match(/https?:\/\/\S+/i);
      setUrl(m ? m[0] : shared);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [initialUrl]);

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
  const [errorReported, setErrorReported] = useState(false);
  const [claimingBday, setClaimingBday] = useState(false);
  const [trackingJob, setTrackingJob] = useState<TrackingJobSnapshot | null>(null);
  const [trackedJobFallback, setTrackedJobFallback] = useState<DownloadJobItem | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<"up" | "down" | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    const parsed = readStorageJson<unknown>("mp_recent_music_searches");
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, 6) : [];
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
      if (document.visibilityState !== "visible") return;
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
    const onVisibility = () => {
      if (document.visibilityState === "visible") pollSingle();
    };
    pollSingle();
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(pollSingle, 1800);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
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
      writeStorageJson("mp_recent_music_searches", nextHist);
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

  async function startDownload(deferHappyHour = false, offPeak = false) {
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
        duration_sec: preview.duration_sec || null,
        defer_happy_hour: deferHappyHour,
        off_peak: offPeak,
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
          offPeak
            ? lang === "en"
              ? "Queued for the next off-peak night window!"
              : "دانلود برای صف زمان‌بندی شبانه رزرو شد!"
            : lang === "en"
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
              class="glass-card rounded-card px-2.5 py-3 min-h-[50px] flex items-center justify-between gap-1.5 min-w-0 transition active:scale-95"
            >
              <span class="flex items-center gap-1.5 text-meta font-extrabold min-w-0 whitespace-nowrap">
                <span class="w-5 h-5 rounded-md ios-tile-violet inline-flex items-center justify-center shrink-0">
                  <Sparkles size={11} />
                </span>
                <span class="truncate">{t("dash_wheel_card")}</span>
              </span>
              {wheelStatus?.can_spin ? (
                <span class="status-dot-pulse status-dot-ok shrink-0" />
              ) : (
                <span dir="ltr" class="shrink-0 badge-warning badge-pill font-mono tabular-nums">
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
              class="glass-card rounded-card px-2.5 py-3 min-h-[50px] flex items-center justify-between gap-1.5 min-w-0 transition active:scale-95"
            >
              <span class="flex items-center gap-1.5 text-meta font-extrabold min-w-0 whitespace-nowrap">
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
              <IosTile color="pink" icon={Cake} size={17} />
              <div class="min-w-0">
                <div class="font-extrabold text-body">{t("bday_banner_title")}</div>
                <div class="field-hint leading-relaxed">
                  {t("bday_banner_desc", {
                    dl: me.birthday.bonus_downloads,
                    pct: me.birthday.discount_percent,
                    toman: fmtToman(me.birthday.wallet_bonus_toman, lang),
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
              class="btn-teal-action w-full btn-md btn-pill"
            >
              <Gift size={14} />
              <span>{t("bday_claim_btn")}</span>
            </button>
          ) : (
            <div class="flex items-center justify-between gap-2 text-meta">
              <span class="font-bold text-status-success">{t("bday_claimed_badge")}</span>
              {me.birthday.today_coupon && (
                <button
                  type="button"
                  onClick={() => copyWithToast(me.birthday!.today_coupon!, onNotify, t("copied_toast"))}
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
        onTrySample={(sampleUrl) => {
          setMode("link");
          setUrl(sampleUrl);
          void analyzeUrl(sampleUrl);
        }}
        onOpenWheel={onOpenWheel}
        onOpenReferral={onOpenReferral}
      />

      {/* Hero Card: Link Downloader + Direct Music Search */}
      <div class="relative overflow-hidden glass-card rounded-card p-4">
        {hint && mode === "link" && (
          <div
            class="ambient-orb pointer-events-none absolute -top-16 -left-16 h-40 w-40 rounded-full blur-3xl transition-colors duration-500"
            style={{ background: activeColor }}
          />
        )}

        <div class="relative space-y-3">
          <SegmentedBar
            options={[
              { id: "link" as const, label: t("tab_direct_link"), icon: Zap },
              { id: "music" as const, label: t("tab_music_search"), icon: Music2 },
            ]}
            value={mode}
            onChange={setMode}
          />
          {hint && mode === "link" && (
            <div dir="ltr" class="flex items-center justify-start px-0.5">
              <span class="inline-flex items-center gap-1.5 text-meta font-semibold px-2.5 py-0.5 rounded-full inset-box text-primary">
                <StatusDot color={hint.color} />
                <span>{hint.label}</span>
              </span>
            </div>
          )}

          {mode === "link" ? (
            <>
              <div
                dir="ltr"
                class="flex items-center gap-1.5 input-shell rounded-card p-1.5 transition"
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
                  class="input-shell-field px-2.5 py-2"
                />
                {url.length === 0 ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const clip = (await navigator.clipboard.readText()).trim();
                        if (clip) {
                          setUrl(clip);
                          void analyzeUrl(clip);
                        }
                      } catch {
                        onNotify(
                          lang === "en" ? "Allow clipboard access to paste." : "دسترسی کلیپ‌بورد مجاز نیست.",
                          true,
                        );
                      }
                    }}
                    class="px-2.5 py-1.5 rounded-control badge-accent text-badge font-bold shrink-0"
                  >
                    {lang === "en" ? "Paste" : "چسباندن"}
                  </button>
                ) : (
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
                    class="btn-icon badge-muted"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2">
                {[
                  { label: "DOI", sample: "https://doi.org/10.1038/s41586-020-2649-2" },
                  { label: "Semantic Scholar", sample: "https://www.semanticscholar.org/paper/204e3073870fae3d05bcbc2f6a8e263d9b72e776" },
                  { label: "PubMed", sample: "https://pubmed.ncbi.nlm.nih.gov/32908283/" },
                  { label: "OpenLibrary", sample: "https://openlibrary.org/works/OL45883W" },
                  { label: "Zenodo", sample: "https://zenodo.org/records/1234567" },
                  { label: "F-Droid", sample: "https://f-droid.org/en/packages/org.videolan.vlc/" },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      setUrl(chip.sample);
                      void analyzeUrl(chip.sample);
                    }}
                    class="px-2 py-1 rounded-full badge-muted text-badge font-bold shrink-0 hover:opacity-85"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {isIgHandle && (
                <button
                  type="button"
                  onClick={() => {
                    const storyUrl = `https://www.instagram.com/stories/${url.trim().slice(1)}/`;
                    setUrl(storyUrl);
                    analyzeUrl(storyUrl);
                  }}
                  class="w-full py-2 rounded-card badge-ig font-bold text-body"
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
                  class="w-full py-2.5 rounded-card badge-accent font-bold text-body"
                >
                  {t("batch_links_btn", { count: detectedUrls.length })}
                </button>
              )}

              <button
                type="button"
                disabled={analyzing || !url.trim()}
                onClick={() => analyzeUrl()}
                class={`w-full py-3 rounded-card font-bold text-subhead flex items-center justify-center gap-2 transition active:scale-95 ${
                  !url.trim()
                    ? "inset-box text-secondary border border-subtle cursor-not-allowed"
                    : "bg-accent-solid text-on-accent shadow-lg ring-1 ring-accent"
                }`}
              >
                {analyzing ? (
                  <Loader2 size={18} class="animate-spin" />
                ) : (
                  <Zap size={17} class={!url.trim() ? "text-accent opacity-80" : ""} />
                )}
                <span>{analyzing ? t("analyzing_btn") : t("analyze_btn")}</span>
              </button>

              {!hint && !preview && (
                <div dir="ltr" class="flex items-center justify-between gap-1 py-1 px-0.5 opacity-95">
                  {(() => {
                    const FAMOUS_PRIORITY = [
                      "youtube",
                      "instagram",
                      "tiktok",
                      "twitter",
                      "spotify",
                      "soundcloud",
                      "telegram",
                      "facebook",
                    ];
                    const famous = FAMOUS_PRIORITY
                      .map((id) => me.providers.find((p) => p.is_enabled && p.platform_id === id))
                      .filter((p): p is NonNullable<typeof p> => Boolean(p));
                    return famous.map((item) => (
                      <button
                        key={item.platform_id}
                        type="button"
                        title={cleanProviderName(item.display_name)}
                        onClick={() => {
                          hapticImpact("light");
                          urlInputRef.current?.focus();
                        }}
                        class="w-8 h-8 inset-box flex items-center justify-center shrink-0 transition active:scale-90 hover:opacity-100"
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
              <SegmentedBar
                options={[
                  { id: "music" as const, label: t("search_kind_music") },
                  { id: "video" as const, label: t("search_kind_video") },
                  { id: "podcast" as const, label: t("search_kind_podcast") },
                  { id: "docs" as const, label: t("search_kind_docs") },
                ]}
                value={searchKind}
                onChange={(k) => {
                  if (searchKind !== k) {
                    setSearchKind(k);
                    setMusicHits([]);
                  }
                }}
                columns={4}
                compact
              />
              <div class="flex items-center gap-1.5 input-shell rounded-card p-1.5">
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
                  class="input-shell-field px-2.5 py-2"
                />
                {musicQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMusicQuery("");
                      setMusicHits([]);
                    }}
                    aria-label="Clear search"
                    class="btn-icon-sm badge-muted"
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
                  class="btn-icon bg-accent-solid text-on-accent disabled:opacity-50"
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
                      class="shrink-0 px-2.5 py-1 rounded-full inset-box text-meta font-semibold text-secondary hover:text-primary"
                    >
                      {term}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label={lang === "en" ? "Clear history" : "پاک‌سازی"}
                    onClick={() => {
                      setRecentSearches([]);
                      removeStorage("mp_recent_music_searches");
                    }}
                    class="btn-icon-xs badge-muted"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}

              {musicHits.length > 0 && (
                <div dir="ltr" class="space-y-2 pt-1">
                  {musicHits.map((hit) => (
                    <div key={hit.id} class="inset-box flex items-center justify-between gap-2.5 p-2.5 text-left">
                      <PlatformBrandTile
                        platform={hit.kind === "video" ? "youtube" : hit.kind === "podcast" ? "podcasts" : hit.kind === "docs" ? "documents" : "spotify"}
                        accentColor="var(--accent)"
                        sizeClass="w-8 h-8"
                        radiusClass="rounded-xl"
                        iconSize={15}
                      />
                      <div class="min-w-0 flex-1">
                        <div dir="auto" class="text-body font-bold truncate bidi-plain">
                          {cleanMediaTitle(hit.title)}
                        </div>
                        <div class="field-hint truncate">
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
                        class="btn-icon badge-accent disabled:opacity-50"
                      >
                        {downloadingHitId === hit.id ? <Loader2 size={14} class="animate-spin" /> : <Download size={14} />}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {trending.length > 0 && musicHits.length === 0 && (
                <div class="space-y-2 pt-2 border-t border-subtle">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-meta font-bold flex items-center gap-1.5 text-status-warning">
                      <Flame size={13} />
                      <span>{t("trending_title")}</span>
                    </span>
                    <span dir="ltr" class="text-badge font-bold text-secondary tabular-nums">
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
                          class="snap-start shrink-0 w-[180px] inset-box p-2.5 flex items-center gap-2.5 text-left transition active:scale-95 min-w-0"
                        >
                          <PlatformBrandTile
                            platform={tr.platform}
                            accentColor={trColor}
                            sizeClass="w-8 h-8"
                            radiusClass="rounded-xl"
                            iconSize={15}
                          />
                          <div class="min-w-0 flex-1">
                            <div dir="auto" class="text-meta font-bold truncate bidi-plain">
                              {cleanMediaTitle(tr.title)}
                            </div>
                            <div class="text-badge text-secondary uppercase tabular-nums flex items-center gap-1 mt-0.5">
                              <span class="truncate">{trProv ? cleanProviderName(trProv.display_name) : tr.platform}</span>
                              <span>-</span>
                              <span dir="ltr" class="text-accent font-bold">×{tr.count}</span>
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

      <HomeAnalyzeErrorModal
        open={errorModalOpen}
        lang={lang}
        url={url}
        isAdmin={Boolean(me.is_admin)}
        hint={hint || null}
        errorMessage={lastAnalyzeError}
        adminError={lastAdminAnalyzeError}
        analyzing={analyzing}
        errorReported={errorReported}
        onErrorReported={() => setErrorReported(true)}
        onRetry={() => analyzeUrl()}
        onClose={() => setErrorModalOpen(false)}
        onNotify={onNotify}
      />

      <HomePreviewModal
        preview={preview}
        me={me}
        jobs={jobs}
        url={url}
        lang={lang}
        submitting={submitting}
        slowNetHint={slowNetHint}
        previewExpanded={previewExpanded}
        onTogglePreviewExpanded={() => setPreviewExpanded((v) => !v)}
        summaryLoading={summaryLoading}
        summaryText={summaryText}
        summaryError={summaryError}
        onRequestAiSummary={requestAiSummary}
        selectedEntries={selectedEntries}
        onSelectedEntriesChange={setSelectedEntries}
        onToggleEntry={toggleEntry}
        packZip={packZip}
        onTogglePackZip={() => setPackZip(!packZip)}
        selectedQuality={selectedQuality}
        onSelectQuality={setSelectedQuality}
        selectedFormat={selectedFormat}
        onSelectFormat={setSelectedFormat}
        showTools={showTools}
        onToggleShowTools={() => setShowTools(!showTools)}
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
        formatQualityLabel={formatQualityLabel}
        getDisplayQualities={getDisplayQualities}
        getDisplayFormats={getDisplayFormats}
        estimateSelectedSize={estimateSelectedSize}
        isSizeCapBlocked={isSizeCapBlocked}
        onStartDownload={startDownload}
        onStartBatchDownload={startBatchDownload}
        onClose={() => setPreview(null)}
        onNotify={onNotify}
      />

      <HomeLiveJobModal
        trackingJob={trackingJob}
        trackedJob={trackedJob || null}
        trackedTerminal={trackedTerminal}
        isAdmin={Boolean(me.is_admin)}
        lang={lang}
        cancellingUid={cancellingUid}
        feedbackSent={feedbackSent}
        onFeedbackSent={setFeedbackSent}
        onClose={() => setTrackingJob(null)}
        onCancelJob={cancelQueuedJob}
        onRetryUrl={(retryUrl) => {
          setUrl(retryUrl);
          analyzeUrl(retryUrl);
        }}
        onRefreshJobs={onRefreshJobs}
        onOpenArchive={onOpenArchive}
        onNotify={onNotify}
      />

      <StockAndPdfPanel
        lang={lang}
        onSelectUrl={(selectedUrl) => {
          setUrl(selectedUrl);
          setMode("link");
          analyzeUrl(selectedUrl);
        }}
        onNotify={onNotify}
      />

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

import { useEffect, useRef, useState } from "preact/hooks";
import {
  Activity,
  AlertTriangle,
  Cake,
  Check,
  CheckSquare,
  ClipboardPaste,
  Copy,
  Download,
  Film,
  Flame,
  Gift,
  Instagram,
  Link2,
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
import { PlatformThumb } from "../components/PlatformThumb";
import { SheetModal } from "../components/SheetModal";
import { IosToggleRow } from "../components/settings/SettingControls";
import { api, ApiRequestError } from "../lib/api";
import { cleanMediaTitle, cleanProviderName, COMPACT_FORMAT_LABELS, detectPlatformHint, fmtDuration, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, readTelegramClipboardText } from "../lib/telegram";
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
  const [preview, setPreview] = useState<AnalyzedMedia | null>(null);
  const [selectedQuality, setSelectedQuality] = useState("best");
  const [selectedFormat, setSelectedFormat] = useState("original");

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
  const [gifCaption, setGifCaption] = useState("");
  const [packZip, setPackZip] = useState(false);
  const [useLogoOverlay, setUseLogoOverlay] = useState(false);
  const [useIntroOutro, setUseIntroOutro] = useState(false);

  const [selectedEntries, setSelectedEntries] = useState<Set<string>>(new Set());

  const hint = detectPlatformHint(url);
  const detectedUrls = Array.from(new Set(url.match(/https?:\/\/[^\s<>"]+/gi) || [])).slice(0, 15);
  const isIgHandle = /^@[A-Za-z0-9._]{2,30}$/.test(url.trim());
  const activeColor = preview?.accent_color || hint?.color || "var(--accent)";
  const activeJobs = jobs.filter(
    (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
  );
  const recentDoneJobs = jobs.filter((j) => j.status === "done" && j.has_file_id);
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

  async function handlePaste() {
    hapticImpact("light");
    const text = await readTelegramClipboardText();
    if (text) {
      setUrl(text);
      await analyzeUrl(text);
      return;
    }
    urlInputRef.current?.focus();
    onNotify(t("paste_hint"));
  }

  async function analyzeUrl(targetUrl = url) {
    const clean = targetUrl.trim();
    if (!clean) return;
    setAnalyzing(true);
    setPreview(null);
    setLastAnalyzeError(null);
    setLastAdminAnalyzeError(null);
    setErrorModalOpen(false);
    setErrorCopied(false);
    setConfirmErrorReport(false);
    setErrorReported(false);
    setSelectedEntries(new Set());
    try {
      const res = await api.post<AnalyzedMedia>("/api/user/analyze", { url: clean });
      setPreview(res);
      const firstAllowed = res.qualities.find((q) => q.allowed)?.id || "best";
      setSelectedQuality(firstAllowed);
      const platformDefault = me.user.presets?.platform_defaults?.[res.platform];
      const chosenFormat = platformDefault && res.formats.includes(platformDefault)
        ? platformDefault
        : (res.formats[0] || "original");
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

  async function runMusicSearch() {
    if (musicQuery.trim().length < 2) return;
    setSearchingMusic(true);
    hapticImpact("light");
    try {
      const res = await api.get<{ ok: boolean; hits: MusicSearchHit[] }>(
        `/api/user/music-search?q=${encodeURIComponent(musicQuery.trim())}&kind=${searchKind}`,
      );
      setMusicHits(res.hits);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSearchingMusic(false);
    }
  }

  async function downloadMusicHit(hit: MusicSearchHit) {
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
    }
  }

  async function startDownload() {
    if (!preview) return;
    setSubmitting(true);
    hapticImpact("medium");
    try {
      await api.post("/api/user/download", {
        url: url.trim(),
        quality: selectedQuality,
        target_format: selectedFormat,
        media_id: preview.media_id,
        title: preview.title,
        thumbnail_url: preview.thumbnail_url,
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
      onNotify(t("queued_toast"));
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
      const chosen = preview.entries.filter((e) => selectedEntries.has(e.id));
      const res = await api.post<{ count: number }>("/api/user/download-batch", {
        items: chosen,
        quality: selectedQuality,
        target_format: selectedFormat === "original" ? "mp3" : selectedFormat,
        pack_zip: packZip,
      });
      hapticNotify("success");
      onNotify(t("batch_queued_toast", { count: res.count }));
      setPreview(null);
      setUrl("");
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
    <div class="space-y-3.5">
      {/* Quick Actions Pills (Wheel + Services with live pulsing LED) */}
      {(onOpenWheel || onOpenHealth) && (
        <div class="grid grid-cols-2 gap-2">
          {onOpenWheel && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenWheel();
              }}
              class="glass-card rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1.5 min-w-0 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-bold min-w-0">
                <span class="w-5 h-5 rounded-lg ios-tile-violet inline-flex items-center justify-center text-[var(--text-on-accent)] shrink-0">
                  <Sparkles size={11} />
                </span>
                <span class="truncate">{t("dash_wheel_card")}</span>
              </span>
              {wheelStatus?.can_spin ? (
                <span class="status-dot-pulse status-dot-ok shrink-0" />
              ) : (
                <span dir="ltr" class="shrink-0 px-1.5 py-0.5 rounded-full badge-warning text-[9px] font-mono font-bold tabular-nums">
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
              class="glass-card rounded-2xl px-2.5 py-2 flex items-center justify-between gap-1.5 min-w-0 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-bold min-w-0">
                <span class="w-5 h-5 rounded-lg ios-tile-blue inline-flex items-center justify-center text-[var(--text-on-accent)] shrink-0">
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
              <div dir="ltr" class="flex items-center gap-1.5 input-shell rounded-2xl p-1.5">
                <Link2 size={15} class="text-[var(--text-secondary)] ms-2 shrink-0" />
                <input
                  ref={urlInputRef}
                  type="text"
                  dir="ltr"
                  value={url}
                  onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && url.trim() && !analyzing) {
                      e.preventDefault();
                      analyzeUrl();
                    }
                  }}
                  placeholder="Instagram · @username · YouTube · TikTok · X"
                  class="flex-1 bg-transparent px-1.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none min-w-0"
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
                    class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePaste}
                  title={t("paste_title")}
                  aria-label={t("paste_title")}
                  class="w-8 h-8 rounded-xl badge-accent flex items-center justify-center hover:opacity-85 transition shrink-0"
                >
                  <ClipboardPaste size={15} />
                </button>
              </div>

              {!hint && !preview && (
                <div dir="ltr" class="flex items-center justify-center gap-1.5 flex-wrap px-1">
                  {[
                    { name: "YouTube", dot: "var(--status-danger)" },
                    { name: "Instagram", dot: "var(--brand-ig)" },
                    { name: "Spotify", dot: "var(--brand-music)" },
                    { name: "TikTok", dot: "var(--accent)" },
                    { name: "X", dot: "var(--text-secondary)" },
                  ].map((item) => (
                    <span
                      key={item.name}
                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full badge-muted text-[10.5px] font-semibold"
                    >
                      <span class="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: item.dot }} />
                      <span>{item.name}</span>
                    </span>
                  ))}
                </div>
              )}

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
                    ? "badge-accent opacity-75 cursor-not-allowed"
                    : "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-lg"
                }`}
              >
                {analyzing ? (
                  <Loader2 size={18} class="animate-spin" />
                ) : (
                  <Zap size={17} class={!url.trim() ? "text-[var(--accent)]" : ""} />
                )}
                <span>{analyzing ? t("analyzing_btn") : t("analyze_btn")}</span>
              </button>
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
                    onClick={() => setSearchKind(k)}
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
                <button
                  type="button"
                  disabled={searchingMusic}
                  onClick={runMusicSearch}
                  title={t("search_btn")}
                  aria-label={t("search_btn")}
                  class="p-2.5 rounded-xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] shrink-0 transition active:scale-[0.96] disabled:opacity-50"
                >
                  {searchingMusic ? <Loader2 size={16} class="animate-spin" /> : <Search size={16} />}
                </button>
              </div>

              {musicHits.length > 0 && (
                <div class="space-y-2 pt-1">
                  {musicHits.map((hit) => (
                    <div key={hit.id} class="inset-box rounded-2xl flex items-center justify-between gap-2 p-2.5">
                      <div class="min-w-0 flex-1">
                        <div class="text-xs font-bold truncate">{cleanMediaTitle(hit.title)}</div>
                        <div class="text-[11px] text-[var(--text-secondary)] truncate">
                          {hit.artist} {hit.duration_sec ? `• ${fmtDuration(hit.duration_sec)}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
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
                        class="shrink-0 w-8 h-8 rounded-full badge-accent flex items-center justify-center"
                      >
                        <Download size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {trending.length > 0 && musicHits.length === 0 && (
                <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div class="text-[11px] font-bold flex items-center gap-1 text-status-warning">
                    <Flame size={13} />
                    <span>{t("trending_title")}</span>
                  </div>
                  <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {trending.slice(0, 6).map((tr) => (
                      <button
                        key={tr.source_url}
                        type="button"
                        onClick={() => {
                          setMode("link");
                          setUrl(tr.source_url);
                          analyzeUrl(tr.source_url);
                        }}
                        class="shrink-0 w-40 inset-box rounded-2xl p-2.5 text-start space-y-1"
                      >
                        <div dir="auto" class="text-[11px] font-bold truncate">
                          {cleanMediaTitle(tr.title)}
                        </div>
                        <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] uppercase tabular-nums flex items-center gap-1">
                          <span class="truncate">{tr.platform}</span>
                          <span>·</span>
                          <span>{tr.count}×</span>
                        </div>
                      </button>
                    ))}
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
        subtitle={hint?.label || t("analyze_err_modal_sub")}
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
              <div dir="auto" class="text-xs leading-relaxed break-words text-[var(--text-primary)]">
                {lastAnalyzeError}
              </div>
              {me.is_admin && lastAdminAnalyzeError && (
                <div
                  dir="ltr"
                  class="inset-box rounded-xl p-2 text-[10.5px] font-mono text-[var(--text-secondary)] break-words max-h-28 overflow-y-auto no-scrollbar select-all"
                >
                  {lastAdminAnalyzeError}
                </div>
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

      {/* Shimmer Skeleton Loader while analyzing */}
      {analyzing && (
        <div class="glass-card rounded-3xl p-4 space-y-3 anim-pop">
          <div class="flex gap-3 items-center">
            <div class="w-16 h-16 rounded-2xl anim-shimmer shrink-0" />
            <div class="flex-1 space-y-2">
              <div class="h-3 w-24 rounded-full anim-shimmer" />
              <div class="h-4 w-3/4 rounded-full anim-shimmer" />
            </div>
          </div>
          <div class="h-9 w-full rounded-2xl anim-shimmer" />
        </div>
      )}

      {/* Analyzed Media Preview Sheet Modal */}
      <SheetModal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={cleanProviderName(preview?.display_name) || ""}
        subtitle={preview?.author || undefined}
        badgeText={preview?.duration_sec ? fmtDuration(preview.duration_sec) : undefined}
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
        {preview && (
          <div class="space-y-3.5">
            <div dir="ltr" class="inset-box p-3 rounded-2xl flex gap-3 items-center">
              <PlatformThumb
                platform={preview.platform}
                thumbnailUrl={preview.thumbnail_url}
                title={cleanMediaTitle(preview.title)}
                accentColor={preview.accent_color || "var(--accent)"}
                sizeClass="w-12 h-12"
                iconSize={24}
              />
              <div class="min-w-0 flex-1 text-left">
                <div class="text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
                  <span dir="ltr" class="font-bold text-[var(--accent)]">{cleanProviderName(preview.display_name)}</span>
                  {preview.duration_sec && <span class="tabular-nums">• {fmtDuration(preview.duration_sec)}</span>}
                </div>
                <h3 dir="auto" class="font-bold text-xs sm:text-sm truncate mt-0.5 text-left">
                  {cleanMediaTitle(preview.title)}
                </h3>
              </div>
            </div>

          {/* Playlist Track Selector */}
          {preview.entries && preview.entries.length > 0 && (
            <div class="space-y-2 inset-box rounded-2xl p-3">
              <div class="flex items-center justify-between text-xs font-bold">
                <span class="flex items-center gap-1.5">
                  <ListMusic size={15} class="text-[var(--accent)]" />
                  <span>
                    {t("playlist_select")} ({selectedEntries.size}/{preview.entries.length})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedEntries(
                      selectedEntries.size === preview.entries!.length
                        ? new Set()
                        : new Set(preview.entries!.map((e) => e.id)),
                    )
                  }
                  class="text-[11px] text-[var(--accent)]"
                >
                  {selectedEntries.size === preview.entries.length ? t("deselect_all") : t("select_all")}
                </button>
              </div>
              <div class="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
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
          )}

          {/* Quality Selection: Single Row for <=3 Options */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_quality")}</div>
            <div class={`grid gap-1.5 ${preview.qualities.length <= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              {preview.qualities.map((q) => {
                const active = selectedQuality === q.id;
                const singleRow = preview.qualities.length <= 3;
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
                    <span class={singleRow ? "line-clamp-1 w-full" : "truncate"}>{q.label}</span>
                    {(q.filesize_mb || !q.allowed) && (
                      <span class="text-[10.5px] opacity-85 shrink-0 tabular-nums inline-flex items-center gap-0.5">
                        {!q.allowed && <Lock size={10} />}
                        {q.filesize_mb ? `${q.filesize_mb}MB` : !q.allowed ? "VIP" : ""}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format Conversion: Crisp 4-Column Grid */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_format")}</div>
            <div class="grid grid-cols-4 gap-1.5">
              {preview.formats.map((f) => {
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
            <button
              type="button"
              disabled={submitting}
              onClick={startDownload}
              class="w-full py-3 rounded-2xl font-bold text-sm bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
            >
              {submitting ? <Loader2 size={18} class="animate-spin" /> : <Download size={18} />}
              <span>{t("download_start_btn")}</span>
            </button>
          )}
          </div>
        )}
      </SheetModal>

      <DashboardQueueAndMixes
        lang={lang}
        communityMixes={communityMixes}
        onUpdateMixes={setCommunityMixes}
        activeJobs={activeJobs}
        recentJobs={recentDoneJobs}
        priorityQueue={me.entitlements.priority_queue}
        cancellingUid={cancellingUid}
        activeColor={activeColor}
        onCancelJob={cancelQueuedJob}
        onOpenArchive={onOpenArchive}
        onNotify={onNotify}
      />
    </div>
  );
}

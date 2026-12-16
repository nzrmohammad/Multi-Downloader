import { useEffect, useState } from "preact/hooks";
import {
  AlertTriangle,
  CheckSquare,
  ClipboardPaste,
  Download,
  Film,
  Flame,
  Image,
  ListMusic,
  Loader2,
  Lock,
  Mic,
  Music2,
  Scissors,
  Search,
  Sparkles,
  Square,
  Wand2,
  X,
  Zap,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { formatCountdown } from "../components/LuckyWheelModal";
import { api } from "../lib/api";
import { detectPlatformHint, fmtDuration, fmtJalaliDate, FORMAT_LABELS } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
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
  wheelStatus?: WheelStatusPayload | null;
  onOpenWheel?: () => void;
  onOpenAiTools?: () => void;
  onRefreshJobs: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STATUS_KEYS = {
  queued: "status_queued",
  downloading: "status_downloading",
  converting: "status_converting",
  uploading: "status_uploading",
} as const;

export function HomePage({
  me,
  jobs,
  lang,
  initialUrl = "",
  wheelStatus,
  onOpenWheel,
  onOpenAiTools,
  onRefreshJobs,
  onNotify,
}: Props) {
  const t = createT(lang);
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

  const [showStudio, setShowStudio] = useState(false);
  const [studioTab, setStudioTab] = useState<"podcast" | "cover" | null>(null);
  const [podcastInput, setPodcastInput] = useState("");
  const [coverTitle, setCoverTitle] = useState("");
  const [studioBusy, setStudioBusy] = useState(false);

  const hint = detectPlatformHint(url);
  const detectedUrls = Array.from(new Set(url.match(/https?:\/\/[^\s<>"]+/gi) || [])).slice(0, 15);
  const isIgHandle = /^@[A-Za-z0-9._]{2,30}$/.test(url.trim());
  const activeColor = preview?.accent_color || hint?.color || "var(--accent)";
  const activeJobs = jobs.filter(
    (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
  );
  const degradedProviders = me.providers.filter((p) => p.is_enabled && p.health_status && p.health_status !== "healthy");
  const [lastAnalyzeError, setLastAnalyzeError] = useState<string | null>(null);

  async function handlePaste() {
    hapticImpact("light");
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        await analyzeUrl(text.trim());
      }
    } catch {
      onNotify(t("paste_hint"));
    }
  }

  async function analyzeUrl(targetUrl = url) {
    const clean = targetUrl.trim();
    if (!clean) return;
    setAnalyzing(true);
    setPreview(null);
    setLastAnalyzeError(null);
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
      setLastAnalyzeError(msg);
      onNotify(msg, true);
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

  const remaining = me.entitlements.remaining_today;
  const quotaPct =
    remaining === null || me.entitlements.daily_quota <= 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((remaining / me.entitlements.daily_quota) * 100)));
  const ringCircumference = 2 * Math.PI * 36;
  const ringOffset = ringCircumference * (1 - quotaPct / 100);

  return (
    <div class="space-y-3.5">
      {/* Quick Actions Pills */}
      {(onOpenWheel || onOpenAiTools) && (
        <div class="grid grid-cols-2 gap-2">
          {onOpenWheel && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenWheel();
              }}
              class="glass-card rounded-full px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-bold min-w-0">
                <IosTile color="violet" icon={Sparkles} size={13} />
                <span class="truncate">{t("dash_wheel_card")}</span>
              </span>
              {wheelStatus?.can_spin ? (
                <span class="w-2.5 h-2.5 rounded-full bg-status-success shrink-0" />
              ) : (
                <span dir="ltr" class="shrink-0 px-1.5 py-0.5 rounded-full badge-warning text-[9.5px] font-mono font-bold">
                  {formatCountdown(wheelStatus?.next_spin_seconds || 0)}
                </span>
              )}
            </button>
          )}
          {onOpenAiTools && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenAiTools();
              }}
              class="glass-card rounded-full px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition active:scale-[0.98]"
            >
              <span class="flex items-center gap-1.5 text-[11px] font-bold min-w-0">
                <IosTile color="blue" icon={Wand2} size={13} />
                <span class="truncate">{t("dash_ai_card")}</span>
              </span>
              <span class={`w-2.5 h-2.5 rounded-full shrink-0 ${me.entitlements.allow_ai_tools ? "bg-status-info" : "bg-status-warning"}`} />
            </button>
          )}
        </div>
      )}

      {/* Clean Quota Ring Summary Card (Circle Centered, Small Usage/Quota Left of Circle) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between text-xs font-bold">
          <div class="flex items-center gap-2">
            <IosTile color="cyan" icon={Zap} size={14} />
            <span>{me.entitlements.plan_name}</span>
          </div>
          <div class="flex items-center gap-1.5">
            {me.streak && me.streak.days > 0 && (
              <span class="text-[10px] px-2 py-0.5 rounded-full badge-warning font-bold">
                {t("streak_badge", { days: me.streak.days })}
              </span>
            )}
            {me.entitlements.happy_hour_active && (
              <span class="text-[10px] px-2 py-0.5 rounded-full badge-success font-bold">
                {t("happy_hour_badge")}
              </span>
            )}
          </div>
        </div>

        <div dir="ltr" class="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
          {/* Left of Circle: Compact Usage & Today Quota */}
          <div class="space-y-1.5 text-center">
            <div class="inset-box px-2 py-1.5">
              <div class="text-[9.5px] text-[var(--text-secondary)]">{t("quota_used_today")}</div>
              <div class="font-extrabold text-[11px] text-[var(--accent)]">
                {me.entitlements.used_today}
              </div>
            </div>
            <div class="inset-box px-2 py-1.5">
              <div class="text-[9.5px] text-[var(--text-secondary)]">{t("today_quota")}</div>
              <div class="font-extrabold text-[11px]">
                {remaining === null ? t("unlimited") : `${remaining} / ${me.entitlements.daily_quota}`}
              </div>
            </div>
          </div>

          {/* Center: Circular Progress Ring */}
          <div class="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg class="w-full h-full -rotate-90" viewBox="0 0 88 88">
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="7"
              />
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span class="text-sm font-black">
                {remaining === null ? "♾" : `${quotaPct}%`}
              </span>
              <span class="text-[9px] text-[var(--text-secondary)]">{t("quota_ring_remaining")}</span>
            </div>
          </div>

          {/* Right of Circle: Plan & Extra / Expiry Info */}
          <div class="space-y-1.5 text-center">
            <div class="inset-box px-2 py-1.5">
              <div class="text-[9.5px] text-[var(--text-secondary)]">{t("active_plan")}</div>
              <div class="font-extrabold text-[11px] truncate">{me.entitlements.plan_name}</div>
            </div>
            <div class="inset-box px-2 py-1.5">
              <div class="text-[9.5px] text-[var(--text-secondary)]">
                {me.entitlements.expires_at ? t("plan_expires") : t("extra_suffix")}
              </div>
              <div class="font-extrabold text-[11px] truncate text-[var(--accent)]">
                {me.entitlements.expires_at
                  ? fmtJalaliDate(me.entitlements.expires_at, lang)
                  : `+${me.entitlements.extra_quota_balance || 0}`}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Hero Card: Link Downloader + Direct Music Search */}
      <div class="relative overflow-hidden glass-card rounded-3xl p-4 shadow-xl">
        <div
          class="ambient-orb pointer-events-none absolute -top-16 -left-16 h-44 w-44 rounded-full blur-3xl transition-colors duration-500"
          style={{ background: activeColor }}
        />

        <div class="relative space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex bg-[var(--bg-surface)]/80 p-1 rounded-2xl border border-[var(--border-subtle)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("link")}
                class={`px-3 py-1.5 rounded-xl transition ${mode === "link" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "text-[var(--text-secondary)]"}`}
              >
                {t("tab_direct_link")}
              </button>
              <button
                type="button"
                onClick={() => setMode("music")}
                class={`px-3 py-1.5 rounded-xl transition flex items-center gap-1 ${mode === "music" ? "bg-brand-music text-[var(--text-on-accent)]" : "text-[var(--text-secondary)]"}`}
              >
                <Music2 size={13} />
                <span>{t("tab_music_search")}</span>
              </button>
            </div>
            {hint && mode === "link" && (
              <span
                class="text-[11px] font-bold px-2.5 py-0.5 rounded-full text-[var(--text-on-accent)] shadow-sm"
                style={{ backgroundColor: hint.color }}
              >
                {hint.label}
              </span>
            )}
          </div>

          {mode === "link" ? (
            <>
              {/* Paste Button ALWAYS on the Right side of input box */}
              <div dir="ltr" class="flex items-center gap-2 bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] rounded-2xl p-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={url}
                  onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
                  placeholder="Instagram · @username · YouTube · TikTok · X"
                  class="flex-1 bg-transparent px-2.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePaste}
                  title={t("paste_title")}
                  class="p-2.5 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)] hover:opacity-85 transition shrink-0"
                >
                  <ClipboardPaste size={16} />
                </button>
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
                class="w-full py-3 rounded-2xl font-bold text-sm text-[var(--text-on-accent)] flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50 shadow-lg"
                style={{ backgroundColor: activeColor }}
              >
                {analyzing ? <Loader2 size={18} class="animate-spin" /> : <Zap size={18} />}
                <span>{analyzing ? t("analyzing_btn") : t("analyze_btn")}</span>
              </button>

              <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                {me.providers.map((p) => (
                  <span
                    key={p.platform_id}
                    class={`shrink-0 text-[11px] px-2.5 py-1 rounded-full border border-[var(--border-subtle)] ${
                      p.is_enabled ? "opacity-95" : "opacity-40 line-through"
                    }`}
                  >
                    <span
                      class="inline-block w-1.5 h-1.5 rounded-full mx-1.5"
                      style={{ backgroundColor: p.accent_color }}
                    />
                    {p.display_name}
                  </span>
                ))}
              </div>

              {/* Creative Studio Accordion (3 side-by-side buttons) */}
              <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <button
                  type="button"
                  onClick={() => setShowStudio(!showStudio)}
                  class="text-[11px] font-bold text-[var(--accent)] flex items-center gap-1.5"
                >
                  <Sparkles size={13} />
                  <span>{t("studio_title")}</span>
                </button>
                {showStudio && (
                  <div class="inset-box p-2.5 space-y-2.5 anim-pop">
                    <div class="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setStudioTab(studioTab === "podcast" ? null : "podcast");
                        }}
                        class={`rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
                          studioTab === "podcast" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-info"
                        }`}
                      >
                        <Mic size={15} />
                        <span class="truncate max-w-full">{t("studio_podcast_short")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setStudioTab(studioTab === "cover" ? null : "cover");
                        }}
                        class={`rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
                          studioTab === "cover" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-accent"
                        }`}
                      >
                        <Image size={15} />
                        <span class="truncate max-w-full">{t("studio_cover_short")}</span>
                      </button>

                      <label class="badge-music rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer">
                        <Film size={15} />
                        <span class="truncate max-w-full">{t("studio_reel_short")}</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          class="hidden"
                          onChange={async (e) => {
                            const files = (e.target as HTMLInputElement).files;
                            if (!files || !files.length) return;
                            setStudioBusy(true);
                            try {
                              const fd = new FormData();
                              Array.from(files)
                                .slice(0, 12)
                                .forEach((f) => fd.append("images", f));
                              await api.uploadBlob("/api/user/studio/reel", fd);
                              onNotify("🎬 ریلز اسلایدشو آماده و ارسال شد!");
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            } finally {
                              setStudioBusy(false);
                            }
                          }}
                        />
                      </label>
                    </div>

                    {studioTab === "podcast" && (
                      <div class="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={podcastInput}
                          onInput={(e) => setPodcastInput((e.target as HTMLInputElement).value)}
                          placeholder={t("studio_podcast_ph")}
                          class="input-base flex-1 py-1.5 text-[11px]"
                        />
                        <button
                          type="button"
                          disabled={studioBusy || !podcastInput.trim()}
                          onClick={async () => {
                            setStudioBusy(true);
                            try {
                              await api.post("/api/user/studio/article-podcast", { input: podcastInput.trim() });
                              setPodcastInput("");
                              hapticNotify("success");
                              onNotify("✅ پادکست در تلگرام برایتان ارسال شد!");
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            } finally {
                              setStudioBusy(false);
                            }
                          }}
                          class="btn-primary w-auto px-3 py-1.5 text-[11px] shrink-0"
                        >
                          {t("submit_btn")}
                        </button>
                      </div>
                    )}

                    {studioTab === "cover" && (
                      <div class="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={coverTitle}
                          onInput={(e) => setCoverTitle((e.target as HTMLInputElement).value)}
                          placeholder="تیتر کاور (اختیاری)"
                          class="input-base flex-1 py-1.5 text-[11px]"
                        />
                        <label class="btn-primary w-auto px-3 py-1.5 text-[11px] shrink-0 cursor-pointer flex items-center">
                          <span>{t("studio_cover_short")}</span>
                          <input
                            type="file"
                            accept="image/*"
                            class="hidden"
                            onChange={async (e) => {
                              const file = (e.target as HTMLInputElement).files?.[0];
                              if (!file) return;
                              setStudioBusy(true);
                              try {
                                const fd = new FormData();
                                fd.append("file", file);
                                fd.append("title", coverTitle.trim() || "MediaPulse Cover");
                                const blob = await api.uploadBlob("/api/user/studio/cover", fd);
                                const objUrl = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = objUrl;
                                a.download = "cover_card.jpg";
                                a.click();
                                URL.revokeObjectURL(objUrl);
                                onNotify("✅ کاور با موفقیت دانلود شد!");
                              } catch (err) {
                                onNotify((err as Error).message, true);
                              } finally {
                                setStudioBusy(false);
                              }
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div class="space-y-2.5">
              <div class="flex gap-1.5">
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
                    class={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition ${
                      searchKind === k ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div class="flex items-center gap-2 bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] rounded-2xl p-1.5">
                <input
                  type="text"
                  value={musicQuery}
                  onInput={(e) => setMusicQuery((e.target as HTMLInputElement).value)}
                  placeholder={t("music_placeholder")}
                  class="flex-1 bg-transparent px-2.5 py-2 text-xs focus:outline-none"
                />
                <button
                  type="button"
                  disabled={searchingMusic}
                  onClick={runMusicSearch}
                  class="px-3 py-2 rounded-xl bg-brand-music text-[var(--text-on-accent)] text-xs font-bold flex items-center gap-1"
                >
                  {searchingMusic ? <Loader2 size={14} class="animate-spin" /> : <Search size={14} />}
                  <span>{t("search_btn")}</span>
                </button>
              </div>

              {musicHits.length > 0 && (
                <div class="space-y-2 pt-1">
                  {musicHits.map((hit) => (
                    <div key={hit.id} class="inset-box flex items-center justify-between gap-2 p-2">
                      <div class="min-w-0 flex-1">
                        <div class="text-xs font-bold truncate">{hit.title}</div>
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
                        class="shrink-0 px-3 py-1.5 rounded-xl badge-music text-xs font-bold"
                      >
                        {hit.kind === "video" ? "⬇️" : "MP3 ⬇️"}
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
                        class="shrink-0 w-36 inset-box p-2 text-start space-y-1"
                      >
                        <div class="text-[11px] font-bold truncate">{tr.title}</div>
                        <div class="text-[10px] text-[var(--text-secondary)]">
                          {tr.platform} · {tr.count}×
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

      {/* Outage Alert Banner & User Broken-Link Report */}
      {degradedProviders.length > 0 && (
        <div class="glass-card rounded-2xl px-3.5 py-2.5 flex items-center gap-2 text-xs badge-warning">
          <AlertTriangle size={15} class="shrink-0" />
          <span class="truncate">
            {t("temp_outage")}
            {degradedProviders.map((d) => d.display_name).join(lang === "en" ? ", " : "، ")}
          </span>
        </div>
      )}

      {lastAnalyzeError && (
        <div class="glass-card rounded-2xl p-3 flex items-center justify-between gap-2 text-xs anim-pop">
          <span class="text-status-danger truncate">{lastAnalyzeError}</span>
          {hint && (
            <button
              type="button"
              onClick={async () => {
                await api.post(`/api/user/providers/${hint.id}/report-outage`, { note: lastAnalyzeError });
                setLastAnalyzeError(null);
                onNotify(t("report_outage_sent"));
              }}
              class="shrink-0 px-2.5 py-1 rounded-xl badge-danger font-bold"
            >
              {t("report_outage_btn")}
            </button>
          )}
        </div>
      )}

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

      {/* Analyzed Media Preview + Playlist Batch + Trim/Compress */}
      {preview && (
        <div class="glass-card rounded-3xl p-4 space-y-4 border border-[var(--border-subtle)] shadow-xl anim-pop">
          <div class="flex gap-3 items-center">
            {preview.thumbnail_url ? (
              <img
                src={preview.thumbnail_url}
                alt={preview.title}
                class="w-16 h-16 rounded-2xl object-cover shrink-0 bg-[var(--bg-inset)]"
              />
            ) : (
              <div
                class="w-16 h-16 rounded-2xl shrink-0 flex items-center justify-center text-[var(--text-on-accent)] font-bold"
                style={{ backgroundColor: preview.accent_color }}
              >
                {preview.display_name.slice(0, 2)}
              </div>
            )}
            <div class="min-w-0 flex-1">
              <div class="text-[11px] text-[var(--text-secondary)] flex items-center gap-2">
                <span>{preview.display_name}</span>
                {preview.duration_sec && <span>• {fmtDuration(preview.duration_sec)}</span>}
              </div>
              <h3 class="font-bold text-sm truncate mt-0.5">{preview.title}</h3>
              {preview.author && <p class="text-xs text-[var(--text-secondary)] truncate">{preview.author}</p>}
            </div>
          </div>

          {/* Playlist Track Selector */}
          {preview.entries && preview.entries.length > 0 && (
            <div class="space-y-2 bg-[var(--bg-surface)]/65 rounded-2xl p-3">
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
                      class="w-full flex items-center gap-2 text-start px-2 py-1.5 rounded-xl bg-[var(--bg-elevated)]/60 text-xs"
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
              <button
                type="button"
                onClick={() => setPackZip(!packZip)}
                class="w-full flex items-center gap-2 pt-1.5 text-xs font-bold border-t border-[var(--border-subtle)]"
              >
                {packZip ? (
                  <CheckSquare size={15} class="text-[var(--accent)]" />
                ) : (
                  <Square size={15} class="opacity-50" />
                )}
                <span>{t("pack_zip_label")}</span>
              </button>
            </div>
          )}

          {/* Quality Selection */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_quality")}</div>
            <div class="flex flex-wrap gap-2">
              {preview.qualities.map((q) => {
                const active = selectedQuality === q.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={!q.allowed}
                    onClick={() => {
                      hapticImpact("light");
                      setSelectedQuality(q.id);
                    }}
                    class={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                      active ? "text-[var(--text-on-accent)] shadow" : "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    } ${!q.allowed ? "opacity-45 cursor-not-allowed" : ""}`}
                    style={active ? { backgroundColor: preview.accent_color } : undefined}
                  >
                    {!q.allowed && <Lock size={12} />}
                    <span>{q.label}</span>
                    {q.filesize_mb ? (
                      <span class="text-[10px] opacity-80">· {q.filesize_mb} MB</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format Conversion */}
          <div class="space-y-1.5">
            <div class="text-xs font-semibold text-[var(--text-secondary)]">{t("select_format")}</div>
            <div class="flex flex-wrap gap-2">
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
                    class={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {FORMAT_LABELS[f] || f}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Trim & Smart Compress Accordion */}
          <div>
            <button
              type="button"
              onClick={() => setShowTools(!showTools)}
              class="text-xs font-bold text-[var(--accent)] flex items-center gap-1.5"
            >
              <Scissors size={14} />
              <span>{showTools ? t("close_tools") : t("open_tools")}</span>
            </button>

            {showTools && (
              <div class="mt-2 bg-[var(--bg-surface)]/70 p-2.5 rounded-2xl space-y-2.5">
                <div class="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    value={trimStart}
                    onInput={(e) => setTrimStart((e.target as HTMLInputElement).value)}
                    placeholder={t("trim_start_ph")}
                    class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={trimEnd}
                    onInput={(e) => setTrimEnd((e.target as HTMLInputElement).value)}
                    placeholder={t("trim_end_ph")}
                    class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={compressMb}
                    onInput={(e) => setCompressMb((e.target as HTMLInputElement).value)}
                    placeholder={t("compress_ph")}
                    class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={liveDurationSec}
                    onInput={(e) => setLiveDurationSec((e.target as HTMLInputElement).value)}
                    placeholder={t("live_dvr_ph")}
                    class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setPrivacyClean(!privacyClean)}
                  class="flex items-center gap-1.5 text-xs font-bold pt-1 border-t border-[var(--border-subtle)] w-full"
                >
                  {privacyClean ? (
                    <CheckSquare size={15} class="text-[var(--accent)]" />
                  ) : (
                    <Square size={15} class="opacity-50" />
                  )}
                  <span>{t("privacy_clean_label")}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoSplit(!autoSplit)}
                  class="flex items-center gap-1.5 text-xs font-bold pt-1 border-t border-[var(--border-subtle)] w-full"
                >
                  {autoSplit ? (
                    <CheckSquare size={15} class="text-[var(--accent)]" />
                  ) : (
                    <Square size={15} class="opacity-50" />
                  )}
                  <span>{t("auto_split_label")}</span>
                </button>

                {selectedFormat === "gif" && (
                  <input
                    type="text"
                    maxLength={60}
                    value={gifCaption}
                    onInput={(e) => setGifCaption((e.target as HTMLInputElement).value)}
                    placeholder={t("gif_caption_ph")}
                    class="input-base py-1.5"
                  />
                )}

                <div class="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setBurnSubtitles(!burnSubtitles);
                    }}
                    class="flex items-center gap-1.5 text-xs font-bold"
                  >
                    {burnSubtitles ? (
                      <CheckSquare size={15} class="text-[var(--accent)]" />
                    ) : (
                      <Square size={15} class="opacity-50" />
                    )}
                    <span>{t("burn_subs_label")}</span>
                  </button>
                  {burnSubtitles && (
                    <div class="flex gap-1">
                      {(
                        [
                          ["fa,en", t("sub_lang_dual")],
                          ["fa", t("sub_lang_fa")],
                          ["en", t("sub_lang_en")],
                        ] as const
                      ).map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setSubtitleLangs(code)}
                          class={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            subtitleLangs === code
                              ? "bg-[var(--accent)] text-[var(--text-on-accent)]"
                              : "badge-muted"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Audio FX (Vocal Remover / Nightcore / Slowed+Reverb / Bass) */}
                <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                  <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("audio_fx_label")}</div>
                  <div class="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["", t("fx_none")],
                        ["karaoke", t("fx_karaoke")],
                        ["vocal_extract", t("fx_vocal_extract")],
                        ["voice_enhance", t("fx_voice_enhance")],
                        ["nightcore", t("fx_nightcore")],
                        ["slowed_reverb", t("fx_slowed")],
                        ["bass_boost", t("fx_bass")],
                      ] as const
                    ).map(([fx, label]) => (
                      <button
                        key={fx || "none"}
                        type="button"
                        onClick={() => setAudioFx(fx)}
                        class={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                          audioFx === fx ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {(me.user.presets?.overlay_logo_path ||
                  me.user.presets?.intro_clip_path ||
                  me.user.presets?.outro_clip_path) && (
                  <div class="flex flex-wrap gap-3 pt-1 border-t border-[var(--border-subtle)] text-xs font-bold">
                    {me.user.presets?.overlay_logo_path && (
                      <button
                        type="button"
                        onClick={() => setUseLogoOverlay(!useLogoOverlay)}
                        class="flex items-center gap-1.5"
                      >
                        {useLogoOverlay ? (
                          <CheckSquare size={14} class="text-[var(--accent)]" />
                        ) : (
                          <Square size={14} class="opacity-50" />
                        )}
                        <span>{t("apply_logo_label")}</span>
                      </button>
                    )}
                    {(me.user.presets?.intro_clip_path || me.user.presets?.outro_clip_path) && (
                      <button
                        type="button"
                        onClick={() => setUseIntroOutro(!useIntroOutro)}
                        class="flex items-center gap-1.5"
                      >
                        {useIntroOutro ? (
                          <CheckSquare size={14} class="text-[var(--accent)]" />
                        ) : (
                          <Square size={14} class="opacity-50" />
                        )}
                        <span>{t("apply_stitch_label")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {preview.entries && preview.entries.length > 0 ? (
            <button
              type="button"
              disabled={submitting || selectedEntries.size === 0}
              onClick={startBatchDownload}
              class="w-full py-3 rounded-2xl font-bold text-sm text-[var(--text-on-accent)] flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
              style={{ backgroundColor: preview.accent_color }}
            >
              {submitting ? <Loader2 size={18} class="animate-spin" /> : <Download size={18} />}
              <span>{t("download_batch_btn", { count: selectedEntries.size })}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={startDownload}
              class="w-full py-3 rounded-2xl font-bold text-sm text-[var(--text-on-accent)] flex items-center justify-center gap-2 shadow-lg active:scale-[0.98]"
              style={{ backgroundColor: preview.accent_color }}
            >
              {submitting ? <Loader2 size={18} class="animate-spin" /> : <Download size={18} />}
              <span>{t("download_start_btn")}</span>
            </button>
          )}
        </div>
      )}

      {/* Community Public Playlists / Mixes */}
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
                    setCommunityMixes((prev) =>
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

      {/* Pro AI Tools Quick Guide */}
      <div class="glass-card rounded-3xl p-3.5 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs font-bold flex items-center gap-1.5">
            <Sparkles size={14} class="text-status-warning" />
            <span>{t("ai_tools_title")}</span>
          </div>
          <div class="text-[11px] text-[var(--text-secondary)] mt-0.5">
            <code dir="ltr">/shazam</code> · <code dir="ltr">/transcript</code> · <code dir="ltr">/summary</code> · <code dir="ltr">/watermark</code>
          </div>
        </div>
        <span class={`shrink-0 text-[10px] px-2 py-1 rounded-full font-bold ${me.entitlements.allow_ai_tools ? "badge-success" : "badge-warning"}`}>
          {me.entitlements.allow_ai_tools ? t("ai_active") : "VIP Pro"}
        </span>
      </div>

      {/* Live Queue with Queue Position, VIP Priority & Cancel */}
      {activeJobs.length > 0 && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between text-xs font-bold text-[var(--text-secondary)]">
            <span>
              {t("queue_title")} ({activeJobs.length})
            </span>
            {me.entitlements.priority_queue && (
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
                      onClick={() => cancelQueuedJob(job.job_uid)}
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
    </div>
  );
}

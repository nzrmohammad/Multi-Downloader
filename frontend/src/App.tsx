import { lazy, Suspense } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Crown, Headphones, Lock, Moon, RefreshCw, Sun, WifiOff, Wrench } from "lucide-preact";
import { BottomNav, type TabId } from "./components/BottomNav";
import { IosTile } from "./components/IosTile";
import { PlatformBrandTile } from "./components/PlatformThumb";
import { LanguageFlag } from "./components/LanguageFlag";
import { LuckyWheelModal } from "./components/LuckyWheelModal";
import { ProfileQuickModal } from "./components/ProfileQuickModal";
import { ProviderHealthModal } from "./components/ProviderHealthModal";
import { SupportModal } from "./components/SupportModal";
import { WebLoginCard } from "./components/WebLoginCard";
import { api } from "./lib/api";
import { cleanProviderName } from "./lib/format";
import { createT, type Lang } from "./lib/i18n";
import {
  getInitData,
  getStartParam,
  getTelegramTheme,
  getTelegramUserPhoto,
  getWebSessionToken,
  hapticImpact,
  initTelegramApp,
  setTelegramClosingConfirm,
  setWebSessionToken,
} from "./lib/telegram";
import {
  ACCENT_SWATCHES,
  applyDocumentTheme,
  resolveAccentTokens,
  THEME_SKINS,
  WALLET_CARD_COLORS,
  type BadgeSideId,
  type CardStyleId,
  type DensityId,
  type FontId,
  type GlassLevelId,
  type QuotaModeId,
  type QuotaStyleId,
  type SkinId,
  type TextScaleId,
  type WalletCardColorId,
} from "./lib/themePresets";
import { HomePage } from "./pages/HomePage";
import type { SettingsSection } from "./pages/SettingsPage";
import type { DownloadJobItem, MePayload, WheelStatusPayload } from "./types";

const LibraryPage = lazy(() => import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage })));
const ShopPage = lazy(() => import("./pages/ShopPage").then((m) => ({ default: m.ShopPage })));
const WalletPage = lazy(() => import("./pages/WalletPage").then((m) => ({ default: m.WalletPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));

const CACHE_ME_KEY = "mp_cache_me_v1";
const CACHE_JOBS_KEY = "mp_cache_jobs_v1";
const BOOT_KEY = "mp_ui_boot";

function readCachedJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCachedJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore quota errors
  }
}

export function App() {
  const [tab, setTab] = useState<TabId>("home");
  const [accountSection, setAccountSection] = useState<SettingsSection>("account");
  const [me, setMe] = useState<MePayload | null>(() => readCachedJson<MePayload>(CACHE_ME_KEY));
  const [jobs, setJobs] = useState<DownloadJobItem[]>(() => readCachedJson<DownloadJobItem[]>(CACHE_JOBS_KEY) || []);
  const [wheelStatus, setWheelStatus] = useState<WheelStatusPayload | null>(null);
  const [wheelModalOpen, setWheelModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [profileQuickOpen, setProfileQuickOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [webCodeInput, setWebCodeInput] = useState("");
  const [webSigningIn, setWebSigningIn] = useState(false);
  const [loginLang, setLoginLang] = useState<Lang>("fa");

  const initialPrefs = me?.user.ui_preferences;
  const [theme, setTheme] = useState<"dark" | "light">(initialPrefs?.theme || getTelegramTheme());
  const [accent, setAccent] = useState<string>(initialPrefs?.accent || "#0284c7");
  const [font, setFont] = useState<FontId>(initialPrefs?.font === "handwriting" ? "handwriting" : "vazirmatn");
  const [density, setDensity] = useState<DensityId>(initialPrefs?.density === "compact" ? "compact" : "normal");
  const [skin, setSkin] = useState<SkinId>(initialPrefs?.skin || "default");
  const [cardStyle, setCardStyle] = useState<CardStyleId>(
    initialPrefs?.card_style === "solid" ? "solid" : "glass",
  );
  const [glassLevel, setGlassLevel] = useState<GlassLevelId>(initialPrefs?.glass_level || "balanced");
  const [textScale, setTextScale] = useState<TextScaleId>(initialPrefs?.text_scale || "md");
  const [reduceMotion, setReduceMotion] = useState<boolean>(Boolean(initialPrefs?.reduce_motion));
  const [walletCard3d, setWalletCard3d] = useState<boolean>(initialPrefs?.wallet_card_3d ?? true);
  const [walletCardColor, setWalletCardColor] = useState<WalletCardColorId>(
    (initialPrefs?.wallet_card_color as WalletCardColorId) || "indigo",
  );
  const [quotaStyle, setQuotaStyle] = useState<QuotaStyleId>(
    initialPrefs?.quota_style === "compact" ? "compact" : "ring",
  );
  const [quotaMode, setQuotaMode] = useState<QuotaModeId>(
    initialPrefs?.quota_mode === "used" ? "used" : "remaining",
  );
  const [badgeSide, setBadgeSide] = useState<BadgeSideId>(
    initialPrefs?.badge_side === "left" || initialPrefs?.badge_side === "right" ? initialPrefs.badge_side : "auto",
  );

  const [initialUrl] = useState<string>(() => {
    const raw = getStartParam();
    if (!raw) return "";
    if (raw.startsWith("dl_")) {
      try {
        const b64 = raw.slice(3).replace(/-/g, "+").replace(/_/g, "/");
        return atob(b64);
      } catch {
        return "";
      }
    }
    return raw.startsWith("http") ? raw : "";
  });

  const hasActiveJobsRef = useRef(false);
  const hasActiveJobs = jobs.some(
    (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
  );
  hasActiveJobsRef.current = hasActiveJobs;

  useEffect(() => {
    setTelegramClosingConfirm(hasActiveJobs);
  }, [hasActiveJobs]);

  // Pre-warm lazy tab chunks during browser idle time for instant 0ms tab switches
  useEffect(() => {
    if (!me) return;
    const warm = () => {
      void import("./pages/LibraryPage");
      void import("./pages/ShopPage");
      void import("./pages/WalletPage");
      void import("./pages/SettingsPage");
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
      .requestIdleCallback;
    if (ric) {
      const id = ric(warm, { timeout: 2500 });
      return () => {
        const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        cic?.(id);
      };
    }
    const timer = window.setTimeout(warm, 1400);
    return () => window.clearTimeout(timer);
  }, [Boolean(me)]);

  function selectTab(next: TabId) {
    setTab(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const toastTimerRef = useRef<number | null>(null);
  const pullStartYRef = useRef<number | null>(null);
  const [pullDist, setPullDist] = useState(0);
  const [refreshingPull, setRefreshingPull] = useState(false);
  const lang: Lang = me ? (me.user.language === "en" ? "en" : "fa") : loginLang;
  const t = createT(lang);

  function notify(msg: string, isError = false) {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ msg, isError });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 3500);
  }

  async function loadMe() {
    try {
      const res = await api.get<MePayload>("/api/user/me");
      setMe(res);
      writeCachedJson(CACHE_ME_KEY, res);
      setError(null);
      const prefs = res.user.ui_preferences || {};
      if (prefs.theme === "light" || prefs.theme === "dark") setTheme(prefs.theme);
      if (prefs.accent) setAccent(prefs.accent);
      if (prefs.font === "handwriting" || prefs.font === "vazirmatn") {
        setFont(prefs.font);
      } else if (prefs.font) {
        setFont("vazirmatn");
      }
      if (prefs.density === "compact" || prefs.density === "normal") {
        setDensity(prefs.density);
      } else if (prefs.density) {
        setDensity("normal");
      }
      if (prefs.skin && THEME_SKINS.some((s) => s.id === prefs.skin)) {
        setSkin(prefs.skin);
      }
      if (prefs.card_style === "glass" || prefs.card_style === "solid") {
        setCardStyle(prefs.card_style);
      } else if (prefs.card_style) {
        setCardStyle("glass");
      }
      if (prefs.glass_level === "clear" || prefs.glass_level === "balanced" || prefs.glass_level === "frosted") {
        setGlassLevel(prefs.glass_level);
      }
      if (prefs.text_scale === "sm" || prefs.text_scale === "md" || prefs.text_scale === "lg") {
        setTextScale(prefs.text_scale);
      }
      if (typeof prefs.reduce_motion === "boolean") setReduceMotion(prefs.reduce_motion);
      if (typeof prefs.wallet_card_3d === "boolean") setWalletCard3d(prefs.wallet_card_3d);
      if (prefs.wallet_card_color && WALLET_CARD_COLORS.some((c) => c.id === prefs.wallet_card_color)) {
        setWalletCardColor(prefs.wallet_card_color as WalletCardColorId);
      }
      if (prefs.quota_style === "compact" || prefs.quota_style === "ring") {
        setQuotaStyle(prefs.quota_style);
      }
      if (prefs.quota_mode === "used" || prefs.quota_mode === "remaining") {
        setQuotaMode(prefs.quota_mode);
      }
      if (prefs.badge_side === "auto" || prefs.badge_side === "left" || prefs.badge_side === "right") {
        setBadgeSide(prefs.badge_side);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function loadJobs() {
    try {
      const res = await api.get<{ ok: boolean; jobs: DownloadJobItem[] }>("/api/user/jobs");
      setJobs((prev) => {
        const liveMap = new Map(prev.map((j) => [j.job_uid, j]));
        return res.jobs.map((job) => {
          const live = liveMap.get(job.job_uid);
          const isTerminal = job.status === "done" || job.status === "failed" || job.status === "cancelled";
          if (!isTerminal && live && live.status === job.status && live.progress > job.progress) {
            return { ...job, progress: live.progress, status: live.status };
          }
          return job;
        });
      });
      writeCachedJson(CACHE_JOBS_KEY, res.jobs);
    } catch {
      // ignore transient polling failure
    }
  }

  async function loadWheelStatus() {
    try {
      const res = await api.get<{ ok: boolean } & WheelStatusPayload>("/api/user/wheel");
      setWheelStatus({
        can_spin: res.can_spin,
        next_spin_seconds: res.next_spin_seconds || 0,
        prizes: res.prizes || [],
        today_win: res.today_win || null,
        weekly_quests: res.weekly_quests || [],
      });
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    initTelegramApp();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onUnhandled = (ev: PromiseRejectionEvent) => {
      const msg = (ev.reason as Error)?.message;
      if (msg) {
        notify(msg, true);
        ev.preventDefault();
      }
    };
    window.addEventListener("unhandledrejection", onUnhandled);
    const onOnline = () => {
      setIsOffline(false);
      loadMe();
      loadJobs();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    loadMe();
    loadJobs();
    loadWheelStatus();
    return () => {
      window.removeEventListener("unhandledrejection", onUnhandled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    applyDocumentTheme({ theme, accent, font, density, skin, cardStyle, glassLevel, textScale, reduceMotion, lang });
    const resolvedAccent = resolveAccentTokens(accent, theme);
    writeCachedJson(BOOT_KEY, {
      theme,
      accent: resolvedAccent.hex,
      accentSoft: resolvedAccent.soft,
      accentBorder: resolvedAccent.border,
      accentSolid: resolvedAccent.solid,
      font,
      density,
      skin,
      cardStyle,
      glassLevel,
      textScale,
      reduceMotion,
      lang,
    });
  }, [theme, accent, font, density, skin, cardStyle, glassLevel, textScale, reduceMotion, lang]);

  useEffect(() => {
    const initData = getInitData();
    const webToken = getWebSessionToken();
    if (!initData && !webToken) return;
    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connectSse = () => {
      if (closed) return;
      const authQ = initData ? `initData=${encodeURIComponent(initData)}` : `webToken=${encodeURIComponent(webToken)}`;
      es = new EventSource(`/api/user/progress?${authQ}`);
      es.onmessage = (ev) => {
        try {
          const update = JSON.parse(ev.data) as { job_uid: string; progress: number; status: string };
          const isTerminal = update.status === "done" || update.status === "failed" || update.status === "cancelled";
          let matchedExisting = false;
          setJobs((prev) =>
            prev.map((j) => {
              if (j.job_uid !== update.job_uid) return j;
              matchedExisting = true;
              return {
                ...j,
                progress: isTerminal || update.status !== j.status ? update.progress : Math.max(j.progress, update.progress),
                status: update.status,
              };
            }),
          );
          if (isTerminal || !matchedExisting) {
            loadJobs();
            if (isTerminal) loadMe();
          }
        } catch {
          // ignore heartbeat
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        if (!closed && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connectSse();
          }, 5000);
        }
      };
    };

    connectSse();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && hasActiveJobsRef.current) {
        loadJobs();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && hasActiveJobsRef.current) {
        loadJobs();
      }
    }, 6000);
    return () => {
      closed = true;
      es?.close();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(timer);
    };
  }, [Boolean(me)]);

  function updateUiPref(patch: Record<string, string | boolean>) {
    setMe((prev) => {
      if (!prev) return prev;
      const nextMe: MePayload = {
        ...prev,
        user: {
          ...prev.user,
          ui_preferences: { ...(prev.user.ui_preferences || {}), ...patch },
        },
      };
      writeCachedJson(CACHE_ME_KEY, nextMe);
      return nextMe;
    });
    api.post("/api/user/settings", { ui_preferences: patch }).catch((err) => {
      notify((err as Error).message, true);
    });
  }

  function resetAllAppearance() {
    const defaultAccent = ACCENT_SWATCHES[0].hex;
    setTheme("dark");
    setAccent(defaultAccent);
    setFont("vazirmatn");
    setDensity("normal");
    setSkin("default");
    setCardStyle("glass");
    setGlassLevel("balanced");
    setTextScale("md");
    setReduceMotion(false);
    setQuotaStyle("ring");
    setQuotaMode("remaining");
    setBadgeSide("auto");
    updateUiPref({
      theme: "dark",
      accent: defaultAccent,
      font: "vazirmatn",
      density: "normal",
      skin: "default",
      card_style: "glass",
      glass_level: "balanced",
      text_scale: "md",
      reduce_motion: false,
      quota_style: "ring",
      quota_mode: "remaining",
      badge_side: "auto",
    });
  }

  function changeLanguage(next: Lang) {
    if (!me || next === lang) return;
    hapticImpact("light");
    const updatedMe = { ...me, user: { ...me.user, language: next } };
    setMe(updatedMe);
    writeCachedJson(CACHE_ME_KEY, updatedMe);
    api.post("/api/user/settings", { language: next }).catch((err) => {
      notify((err as Error).message, true);
    });
  }

  function toggleQuickLanguage() {
    changeLanguage(lang === "fa" ? "en" : "fa");
  }

  async function submitWebCode() {
    if (!webCodeInput.trim()) return;
    setWebSigningIn(true);
    try {
      const res = await api.post<{ token: string }>("/api/auth/webcode", { code: webCodeInput.trim() });
      setWebSessionToken(res.token);
      setError(null);
      await loadMe();
      await loadJobs();
      await loadWheelStatus();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWebSigningIn(false);
    }
  }

  if (error && !me) {
    return (
      <WebLoginCard
        lang={loginLang}
        code={webCodeInput}
        signingIn={webSigningIn}
        error={error}
        onToggleLang={() => setLoginLang((l) => (l === "fa" ? "en" : "fa"))}
        onCodeChange={setWebCodeInput}
        onSubmit={submitWebCode}
      />
    );
  }

  if (!me) {
    return (
      <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-3 space-y-3.5">
        <div class="flex items-center justify-between gap-2">
          <div class="h-10 w-36 rounded-full anim-shimmer" />
          <div class="h-10 w-28 rounded-full anim-shimmer" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="h-10 rounded-full anim-shimmer" />
          <div class="h-10 rounded-full anim-shimmer" />
        </div>
        <div class="h-40 rounded-3xl anim-shimmer flex items-center justify-center">
          <div class="w-24 h-24 rounded-full border-4 border-[var(--border-subtle)]" />
        </div>
        <div class="h-48 rounded-3xl anim-shimmer" />
      </div>
    );
  }

  const pageSkeleton = (
    <div class="space-y-3 pt-2">
      <div class="h-10 rounded-full anim-shimmer" />
      <div class="h-24 rounded-3xl anim-shimmer" />
      <div class="h-24 rounded-3xl anim-shimmer" />
    </div>
  );

  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const photoUrl = getTelegramUserPhoto();

  return (
    <div class="min-h-screen max-w-lg md:max-w-2xl mx-auto px-3.5 pt-2.5 pb-24">
      {/* Header: Sticky Liquid Glass floating capsules vs Classic docked bar */}
      <header dir="ltr" class="app-header app-header-sticky flex items-center justify-between mb-1.5 px-0.5 gap-2">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setProfileQuickOpen(true);
          }}
          class="app-header-profile glass-card h-9 rounded-xl ps-1 pe-2 flex items-center gap-2 min-w-0 transition active:scale-[0.98]"
        >
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              class="w-7 h-7 rounded-lg object-cover shrink-0 ring-1 ring-[var(--accent-soft)]"
            />
          ) : (
            <div class="w-7 h-7 rounded-lg bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center text-xs font-bold shrink-0">
              {displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div class="min-w-0 flex items-center gap-1">
            <span dir="auto" class="font-extrabold text-[12px] leading-none truncate max-w-[135px]">
              {displayName}
            </span>
            <ChevronDown size={12} class="text-[var(--text-secondary)] shrink-0" />
          </div>
        </button>

        <div class="app-header-actions flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSupportModalOpen(true);
            }}
            title={t("support_title")}
            class="glass-card w-9 h-9 rounded-xl inline-flex items-center justify-center hover:opacity-85 transition text-[var(--accent)]"
          >
            <Headphones size={15} />
          </button>
          <button
            type="button"
            aria-label={theme === "dark" ? t("theme_light") : t("theme_dark")}
            title={theme === "dark" ? t("theme_light") : t("theme_dark")}
            onClick={() => {
              hapticImpact("light");
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              updateUiPref({ theme: next });
            }}
            class="glass-card w-9 h-9 rounded-xl inline-flex items-center justify-center hover:opacity-85 transition text-[var(--text-secondary)]"
          >
            {theme === "dark" ? <Sun size={15} class="text-status-warning" /> : <Moon size={15} class="text-[var(--accent)]" />}
          </button>
          <button
            type="button"
            onClick={toggleQuickLanguage}
            title={lang === "fa" ? "فارسی / English" : "English / فارسی"}
            aria-label={lang === "fa" ? "Change language" : "تغییر زبان"}
            class="glass-card h-9 px-2.5 rounded-xl inline-flex items-center justify-center hover:opacity-85 transition"
          >
            <LanguageFlag lang={lang} />
          </button>
        </div>
      </header>

      {isOffline && (
        <div class="mb-3 glass-card rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs badge-warning">
          <span class="flex items-center gap-1.5 font-bold truncate">
            <WifiOff size={14} class="shrink-0" />
            <span class="truncate">{t("offline_banner_msg")}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              loadMe();
              loadJobs();
            }}
            title={t("offline_retry_btn")}
            aria-label={t("offline_retry_btn")}
            class="w-7 h-7 rounded-full badge-info flex items-center justify-center shrink-0 transition active:scale-95"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          class={`anim-pop fixed top-3 inset-x-4 z-50 max-w-md mx-auto toast-island px-3.5 py-2.5 rounded-full text-xs font-bold flex items-center gap-2 ${
            toast.isError ? "text-status-danger" : "text-status-success"
          }`}
        >
          {toast.isError ? <AlertTriangle size={15} class="shrink-0" /> : <CheckCircle2 size={15} class="shrink-0 check-draw" />}
          <span class="truncate flex-1 text-[var(--text-primary)]">{toast.msg}</span>
        </div>
      )}

      {me.system_status &&
        (me.system_status.maintenance_mode ||
          me.system_status.drain_mode ||
          me.system_status.vip_only_mode ||
          me.system_status.platform_maintenance_enabled ||
          (me.system_status.invite_only && !me.system_status.invite_authorized)) && (
          <div class="mb-3 glass-card rounded-2xl px-3.5 py-2.5 text-xs space-y-2">
            {me.system_status.maintenance_mode && (
              <div class="flex items-center gap-2.5 font-bold text-status-warning">
                <IosTile color="amber" icon={Wrench} size={13} compact solid />
                <span class="min-w-0 leading-snug">
                  {me.system_status.maintenance_message || t("sys_maintenance_fallback")}
                  {me.system_status.maintenance_eta ? ` (${me.system_status.maintenance_eta})` : ""}
                </span>
              </div>
            )}
            {me.system_status.platform_maintenance_enabled && (() => {
              const targets = me.system_status.platform_maintenance_targets || [];
              const firstTarget = targets[0];
              const targetLabels = targets.map((tid) => {
                const found = me.providers.find((p) => p.platform_id === tid);
                return found ? cleanProviderName(found.display_name) : tid;
              });
              return (
                <div class="flex items-center gap-2.5 font-bold text-status-warning">
                  {firstTarget ? (
                    <span class="flex items-center shrink-0">
                      {targets.slice(0, 3).map((tid, idx) => {
                        const found = me.providers.find((p) => p.platform_id === tid);
                        return (
                          <span key={tid} class={idx > 0 ? "-ms-1.5 ring-1 ring-[var(--bg-card)] rounded-lg inline-flex" : "inline-flex"}>
                            <PlatformBrandTile
                              platform={tid}
                              accentColor={found?.accent_color}
                              sizeClass="w-6 h-6"
                              radiusClass="rounded-lg"
                              iconSize={13}
                            />
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <IosTile color="amber" icon={AlertTriangle} size={13} compact solid />
                  )}
                  <span class="min-w-0 leading-snug">
                    {me.system_status.platform_maintenance_message || t("sys_maintenance_fallback")}
                    {targetLabels.length > 0 && (
                      <span dir="ltr" class="ms-1 text-[11px] opacity-90">
                        ({targetLabels.join("، ")})
                      </span>
                    )}
                  </span>
                </div>
              );
            })()}
            {me.system_status.drain_mode && (
              <div class="flex items-center gap-2 font-bold text-status-warning">
                <IosTile color="amber" icon={Clock} size={13} />
                <span class="min-w-0">{t("sys_drain_msg")}</span>
              </div>
            )}
            {me.system_status.vip_only_mode && !me.entitlements.is_paid && (
              <div class="flex items-center gap-2 font-bold text-status-info">
                <IosTile color="cyan" icon={Crown} size={13} />
                <span class="min-w-0">{t("sys_vip_only_msg")}</span>
              </div>
            )}
            {me.system_status.invite_only && !me.system_status.invite_authorized && (
              <div class="flex items-center gap-2 font-bold text-status-danger">
                <IosTile color="pink" icon={Lock} size={13} />
                <span class="min-w-0">{t("sys_invite_only_msg")}</span>
              </div>
            )}
          </div>
        )}

      <main
        key={tab}
        class="anim-fade-up"
        onTouchStart={(e) => {
          if (window.scrollY <= 2 && (tab === "home" || tab === "library") && !refreshingPull) {
            pullStartYRef.current = e.touches[0].clientY;
          }
        }}
        onTouchMove={(e) => {
          if (pullStartYRef.current === null) return;
          const dy = e.touches[0].clientY - pullStartYRef.current;
          if (dy > 0 && window.scrollY <= 2) {
            setPullDist(Math.min(72, Math.round(dy * 0.45)));
          } else {
            setPullDist(0);
          }
        }}
        onTouchEnd={async () => {
          const dist = pullDist;
          pullStartYRef.current = null;
          setPullDist(0);
          if (dist >= 46 && !refreshingPull) {
            setRefreshingPull(true);
            hapticImpact("light");
            await Promise.allSettled([loadMe(), loadJobs()]);
            setRefreshingPull(false);
          }
        }}
      >
        {(pullDist > 12 || refreshingPull) && (
          <div class="flex justify-center pb-2">
            <span class="ios-glass-pill px-3 py-1 text-[10.5px] font-bold text-[var(--accent)] inline-flex items-center gap-1.5">
              <RefreshCw size={12} class={refreshingPull ? "animate-spin" : ""} />
              <span>
                {refreshingPull
                  ? (lang === "en" ? "Refreshing..." : "در حال بروزرسانی...")
                  : pullDist >= 46
                    ? (lang === "en" ? "Release to refresh" : "رها کنید")
                    : (lang === "en" ? "Pull to refresh" : "بکشید برای بروزرسانی")}
              </span>
            </span>
          </div>
        )}
        <div key={tab} class="tab-panel-enter space-y-3.5">
        {tab === "home" && (
          <HomePage
            me={me}
            jobs={jobs}
            lang={lang}
            initialUrl={initialUrl}
            quotaStyle={quotaStyle}
            quotaMode={quotaMode}
            wheelStatus={wheelStatus}
            onOpenWheel={() => setWheelModalOpen(true)}
            onOpenShop={() => selectTab("shop")}
            onOpenHealth={() => setHealthModalOpen(true)}
            onOpenReferral={() => {
              setAccountSection("account");
              selectTab("account");
            }}
            onOpenArchive={() => selectTab("library")}
            onRefreshJobs={loadJobs}
            onReloadMe={loadMe}
            onNotify={notify}
          />
        )}
        {tab === "library" && (
          <Suspense fallback={pageSkeleton}>
            <LibraryPage
              me={me}
              jobs={jobs}
              providers={me.providers}
              lang={lang}
              badgeSide={badgeSide}
              wheelStatus={wheelStatus}
              onRefresh={loadJobs}
              onNotify={notify}
            />
          </Suspense>
        )}
        {tab === "shop" && (
          <Suspense fallback={pageSkeleton}>
            <ShopPage me={me} lang={lang} badgeSide={badgeSide} onReloadMe={loadMe} onNotify={notify} />
          </Suspense>
        )}
        {tab === "wallet" && (
          <Suspense fallback={pageSkeleton}>
            <WalletPage
              me={me}
              lang={lang}
              walletCard3d={walletCard3d}
              walletCardColor={walletCardColor}
              onReloadMe={loadMe}
              onNotify={notify}
            />
          </Suspense>
        )}
        {tab === "account" && (
          <Suspense fallback={pageSkeleton}>
            <SettingsPage
              me={me}
              lang={lang}
              initialSection={accountSection}
              theme={theme}
              accent={accent}
              font={font}
              density={density}
              skin={skin}
              cardStyle={cardStyle}
              glassLevel={glassLevel}
              textScale={textScale}
              reduceMotion={reduceMotion}
              walletCard3d={walletCard3d}
              walletCardColor={walletCardColor}
              quotaStyle={quotaStyle}
              quotaMode={quotaMode}
              badgeSide={badgeSide}
              onChangeLanguage={changeLanguage}
              onToggleTheme={() => {
                const next = theme === "dark" ? "light" : "dark";
                setTheme(next);
                updateUiPref({ theme: next });
              }}
              onChangeAccent={(hex) => {
                setAccent(hex);
                updateUiPref({ accent: hex });
              }}
              onChangeFont={(f) => {
                setFont(f);
                updateUiPref({ font: f });
              }}
              onChangeDensity={(d) => {
                setDensity(d);
                updateUiPref({ density: d });
              }}
              onChangeSkin={(s) => {
                setSkin(s);
                updateUiPref({ skin: s });
              }}
              onChangeCardStyle={(c) => {
                setCardStyle(c);
                updateUiPref({ card_style: c });
              }}
              onChangeGlassLevel={(g) => {
                setGlassLevel(g);
                updateUiPref({ glass_level: g });
              }}
              onChangeTextScale={(ts) => {
                setTextScale(ts);
                updateUiPref({ text_scale: ts });
              }}
              onToggleReduceMotion={() => {
                const next = !reduceMotion;
                setReduceMotion(next);
                updateUiPref({ reduce_motion: next });
              }}
              onToggleWalletCard3d={() => {
                const next = !walletCard3d;
                setWalletCard3d(next);
                updateUiPref({ wallet_card_3d: next });
              }}
              onChangeWalletCardColor={(color) => {
                setWalletCardColor(color);
                updateUiPref({ wallet_card_color: color });
              }}
              onChangeQuotaStyle={(qs) => {
                setQuotaStyle(qs);
                updateUiPref({ quota_style: qs });
              }}
              onChangeQuotaMode={(qm) => {
                setQuotaMode(qm);
                updateUiPref({ quota_mode: qm });
              }}
              onChangeBadgeSide={(bs) => {
                setBadgeSide(bs);
                updateUiPref({ badge_side: bs });
              }}
              onResetAppearance={resetAllAppearance}
              onReloadMe={loadMe}
              onOpenShop={() => selectTab("shop")}
              onNotify={notify}
            />
          </Suspense>
        )}
        </div>
      </main>

      <div class="app-bottom-fade" aria-hidden="true" />
      {(() => {
        const activeJobs = jobs.filter(
          (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
        );
        const leadJob = activeJobs[0];
        return (
          <>
            {leadJob && tab !== "home" && (
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  selectTab("home");
                }}
                class="live-activity-pill fixed inset-x-4 z-[39] max-w-sm mx-auto ios-glass-pill px-3.5 py-2 flex flex-col gap-1.5 overflow-hidden text-start anim-pop active:scale-[0.98]"
              >
                <div class="flex items-center justify-between gap-2 w-full min-w-0">
                  <span class="flex items-center gap-2 min-w-0">
                    <span class="status-dot-pulse status-dot-ok shrink-0" />
                    <span dir="auto" class="text-[11px] font-bold truncate text-[var(--text-primary)]">
                      {leadJob.title || leadJob.source_url}
                    </span>
                  </span>
                  <span class="flex items-center gap-1.5 shrink-0">
                    {activeJobs.length > 1 && (
                      <span dir="ltr" class="badge-accent px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums">
                        +{activeJobs.length - 1}
                      </span>
                    )}
                    <span dir="ltr" class="text-[10.5px] font-extrabold text-[var(--accent)] tabular-nums">
                      {Math.max(0, Math.min(100, Math.round(leadJob.progress || 0)))}%
                    </span>
                  </span>
                </div>
                <div class="h-1 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
                  <div
                    class="h-full rounded-full progress-shimmer transition-all duration-300"
                    style={{
                      width: `${Math.max(6, Math.min(100, Math.round(leadJob.progress || 0)))}%`,
                      background: "linear-gradient(90deg, var(--accent-solid), var(--accent))",
                    }}
                  />
                </div>
              </button>
            )}
            <BottomNav
              active={tab}
              lang={lang}
              activeJobsCount={activeJobs.length}
              onSelect={selectTab}
            />
          </>
        );
      })()}

      <ProfileQuickModal
        open={profileQuickOpen}
        me={me}
        lang={lang}
        onClose={() => setProfileQuickOpen(false)}
        onSync={() => {
          loadMe();
          loadJobs();
          notify(lang === "fa" ? "اطلاعات بروزرسانی شد." : "Synced.");
        }}
        onOpenWallet={() => selectTab("wallet")}
        onOpenHealth={() => setHealthModalOpen(true)}
        onNotify={notify}
        onOpenSettings={() => {
          setAccountSection("account");
          selectTab("account");
        }}
      />

      <ProviderHealthModal
        open={healthModalOpen}
        providers={me.providers}
        lang={lang}
        onClose={() => setHealthModalOpen(false)}
        onRefresh={loadMe}
        onNotify={notify}
      />

      <LuckyWheelModal
        open={wheelModalOpen}
        lang={lang}
        streakDays={me.streak?.days || 0}
        wheelStatus={wheelStatus}
        onClose={() => setWheelModalOpen(false)}
        onSpun={() => {
          loadWheelStatus();
          loadMe();
        }}
        onNotify={notify}
      />

      <SupportModal
        open={supportModalOpen}
        lang={lang}
        supportContact={me.support_contact}
        supportDirectEnabled={me.support_direct_enabled}
        onClose={() => setSupportModalOpen(false)}
        onNotify={notify}
      />
    </div>
  );
}

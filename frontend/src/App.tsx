import { lazy, Suspense } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { ChevronDown, Globe, Headphones, Moon, Sun } from "lucide-preact";
import { BottomNav, type TabId } from "./components/BottomNav";
import { LuckyWheelModal } from "./components/LuckyWheelModal";
import { SupportModal } from "./components/SupportModal";
import { api } from "./lib/api";
import { createT, type Lang } from "./lib/i18n";
import {
  getInitData,
  getStartParam,
  getTelegramTheme,
  getTelegramUserPhoto,
  getWebSessionToken,
  hapticImpact,
  initTelegramApp,
  setWebSessionToken,
} from "./lib/telegram";
import { ACCENT_SWATCHES } from "./lib/themePresets";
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

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [webCodeInput, setWebCodeInput] = useState("");
  const [webSigningIn, setWebSigningIn] = useState(false);

  const initialPrefs = me?.user.ui_preferences;
  const [theme, setTheme] = useState<"dark" | "light">(initialPrefs?.theme || getTelegramTheme());
  const [accent, setAccent] = useState<string>(initialPrefs?.accent || "#0284c7");
  const [font, setFont] = useState<"vazirmatn" | "handwriting" | "display">(initialPrefs?.font || "vazirmatn");
  const [density, setDensity] = useState<"normal" | "compact">(initialPrefs?.density || "normal");
  const [skin, setSkin] = useState<"default" | "aurora" | "amoled" | "sunset">(initialPrefs?.skin || "default");
  const [cardStyle, setCardStyle] = useState<"glass" | "solid" | "outline">(initialPrefs?.card_style || "glass");
  const [textScale, setTextScale] = useState<"sm" | "md" | "lg">(initialPrefs?.text_scale || "md");
  const [reduceMotion, setReduceMotion] = useState<boolean>(Boolean(initialPrefs?.reduce_motion));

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
  hasActiveJobsRef.current = jobs.some(
    (j) => j.status !== "done" && j.status !== "failed" && j.status !== "cancelled",
  );

  const lang: Lang = me?.user.language === "en" ? "en" : "fa";
  const t = createT(lang);

  function notify(msg: string, isError = false) {
    setToast({ msg, isError });
    window.setTimeout(() => setToast(null), 3500);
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
      if (prefs.font === "display" || prefs.font === "handwriting" || prefs.font === "vazirmatn") {
        setFont(prefs.font);
      }
      if (prefs.density === "compact" || prefs.density === "normal") setDensity(prefs.density);
      if (prefs.skin === "aurora" || prefs.skin === "amoled" || prefs.skin === "sunset" || prefs.skin === "default") {
        setSkin(prefs.skin);
      }
      if (prefs.card_style === "glass" || prefs.card_style === "solid" || prefs.card_style === "outline") {
        setCardStyle(prefs.card_style);
      }
      if (prefs.text_scale === "sm" || prefs.text_scale === "md" || prefs.text_scale === "lg") {
        setTextScale(prefs.text_scale);
      }
      if (typeof prefs.reduce_motion === "boolean") setReduceMotion(prefs.reduce_motion);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function loadJobs() {
    try {
      const res = await api.get<{ ok: boolean; jobs: DownloadJobItem[] }>("/api/user/jobs");
      setJobs(res.jobs);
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
    loadMe();
    loadJobs();
    loadWheelStatus();
    return () => window.removeEventListener("unhandledrejection", onUnhandled);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dir = lang === "en" ? "ltr" : "rtl";
    root.lang = lang;
    root.classList.remove(
      "dark",
      "light",
      "font-display",
      "font-handwriting",
      "compact",
      "skin-aurora",
      "skin-amoled",
      "skin-sunset",
      "card-solid",
      "card-outline",
      "scale-sm",
      "scale-lg",
      "reduce-motion",
    );
    root.classList.add(theme);
    if (font === "display") root.classList.add("font-display");
    if (font === "handwriting") root.classList.add("font-handwriting");
    if (density === "compact") root.classList.add("compact");
    if (skin !== "default") root.classList.add(`skin-${skin}`);
    if (cardStyle !== "glass") root.classList.add(`card-${cardStyle}`);
    if (textScale !== "md") root.classList.add(`scale-${textScale}`);
    if (reduceMotion) root.classList.add("reduce-motion");
    const swatch = ACCENT_SWATCHES.find((s) => s.hex === accent) || ACCENT_SWATCHES[0];
    root.style.setProperty("--accent", swatch.hex);
    root.style.setProperty("--accent-soft", swatch.soft);

    writeCachedJson(BOOT_KEY, { theme, accent, font, density, skin, cardStyle, textScale, reduceMotion, lang });
  }, [theme, accent, font, density, skin, cardStyle, textScale, reduceMotion, lang]);

  useEffect(() => {
    const initData = getInitData();
    const webToken = getWebSessionToken();
    if (!initData && !webToken) return;
    const authQ = initData ? `initData=${encodeURIComponent(initData)}` : `webToken=${encodeURIComponent(webToken)}`;
    const es = new EventSource(`/api/user/progress?${authQ}`);
    es.onmessage = (ev) => {
      try {
        const update = JSON.parse(ev.data) as { job_uid: string; progress: number; status: string };
        setJobs((prev) =>
          prev.map((j) => (j.job_uid === update.job_uid ? { ...j, progress: update.progress, status: update.status } : j)),
        );
        if (update.status === "done" || update.status === "failed" || update.status === "cancelled") {
          loadJobs();
          loadMe();
        }
      } catch {
        // ignore heartbeat
      }
    };
    const timer = setInterval(() => {
      if (hasActiveJobsRef.current) {
        loadJobs();
      }
    }, 6000);
    return () => {
      es.close();
      clearInterval(timer);
    };
  }, []);

  function updateUiPref(patch: Record<string, string | boolean>) {
    api.post("/api/user/settings", { ui_preferences: patch }).catch(() => {});
  }

  async function toggleQuickLanguage() {
    if (!me) return;
    hapticImpact("light");
    const next: Lang = lang === "fa" ? "en" : "fa";
    try {
      await api.post("/api/user/settings", { language: next });
      await loadMe();
    } catch {
      // ignore
    }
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
      <div class="min-h-screen flex items-center justify-center p-6 text-center">
        <div class="glass-card rounded-3xl p-6 max-w-sm w-full space-y-3">
          <div class="font-extrabold text-base">{t("webcode_title")}</div>
          <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{t("webcode_desc")}</p>
          <input
            type="text"
            dir="ltr"
            value={webCodeInput}
            onInput={(e) => setWebCodeInput((e.target as HTMLInputElement).value)}
            placeholder={t("webcode_ph")}
            class="input-base text-center font-mono tracking-widest"
          />
          <button type="button" disabled={webSigningIn} onClick={submitWebCode} class="btn-primary">
            {webSigningIn ? "..." : t("webcode_btn")}
          </button>
          <div class="text-[11px] text-status-danger">{error}</div>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-4 space-y-4">
        <div class="h-11 rounded-full anim-shimmer" />
        <div class="h-44 rounded-3xl anim-shimmer" />
        <div class="h-20 rounded-3xl anim-shimmer" />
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
    <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-3 pb-24">
      {/* Fixed-position Header: Profile ALWAYS Left, Actions ALWAYS Right (both FA & EN) */}
      <header dir="ltr" class="flex items-center justify-between mb-3.5 px-0.5 gap-2">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setAccountSection("account");
            setTab("account");
          }}
          class="ios-glass-pill px-2 py-1 flex items-center gap-2 min-w-0 transition active:scale-[0.98]"
        >
          {photoUrl ? (
            <img src={photoUrl} alt={displayName} class="w-7 h-7 rounded-full object-cover shrink-0" />
          ) : (
            <div class="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--text-on-accent)] flex items-center justify-center text-xs font-extrabold shrink-0">
              {displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <span dir="auto" class="font-bold text-xs truncate max-w-[115px]">{displayName}</span>
          {me.loyalty && (
            <span class="px-1.5 py-0.5 rounded-md badge-warning text-[10px] font-extrabold shrink-0">
              {me.loyalty.points}
            </span>
          )}
          <ChevronDown size={13} class="text-[var(--text-secondary)] shrink-0" />
        </button>

        <div class="ios-glass-pill px-1.5 py-1 flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSupportModalOpen(true);
            }}
            title={t("support_title")}
            class="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] transition text-[var(--text-secondary)]"
          >
            <Headphones size={15} />
          </button>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              updateUiPref({ theme: next });
            }}
            class="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] transition text-[var(--text-secondary)]"
          >
            {theme === "dark" ? <Sun size={15} class="text-status-warning" /> : <Moon size={15} class="text-[var(--accent)]" />}
          </button>
          <button
            type="button"
            onClick={toggleQuickLanguage}
            class="px-2 py-1 rounded-full hover:bg-[var(--bg-elevated)] transition text-[11px] font-bold flex items-center gap-1 text-[var(--text-primary)]"
          >
            <Globe size={13} class="text-[var(--accent)]" />
            <span class="uppercase">{lang}</span>
          </button>
        </div>
      </header>

      {toast && (
        <div
          class={`anim-pop fixed top-3 inset-x-4 z-50 max-w-md mx-auto px-4 py-2.5 rounded-2xl text-xs font-bold shadow-2xl ${
            toast.isError ? "bg-status-danger text-[var(--text-on-accent)]" : "bg-status-success text-[var(--text-on-warning)]"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {me.system_status &&
        (me.system_status.maintenance_mode ||
          me.system_status.drain_mode ||
          me.system_status.vip_only_mode ||
          (me.system_status.invite_only && !me.system_status.invite_authorized)) && (
          <div class="mb-3 glass-card rounded-2xl px-3.5 py-2.5 text-xs border border-[var(--border-subtle)] space-y-1">
            {me.system_status.maintenance_mode && (
              <div class="font-bold text-status-warning">
                🛠 {me.system_status.maintenance_message || "حالت تعمیرات فعال است."}
                {me.system_status.maintenance_eta ? ` (${me.system_status.maintenance_eta})` : ""}
              </div>
            )}
            {me.system_status.drain_mode && (
              <div class="font-bold text-status-warning">
                ⏳ سرور در حال تکمیل صف و بروزرسانی است؛ لینک جدید موقتاً متوقف است.
              </div>
            )}
            {me.system_status.vip_only_mode && !me.entitlements.is_paid && (
              <div class="font-bold text-status-info">
                💎 سرویس در حال حاضر فقط برای کاربران اشتراکی (VIP) باز است.
              </div>
            )}
            {me.system_status.invite_only && !me.system_status.invite_authorized && (
              <div class="font-bold text-status-danger">
                🔐 ربات در حالت Invite-Only است؛ از بخش تنظیمات کد دعوت ثبت کنید یا منتظر تایید بمانید.
              </div>
            )}
          </div>
        )}

      <main key={tab} class="anim-fade-up">
        {tab === "home" && (
          <HomePage
            me={me}
            jobs={jobs}
            lang={lang}
            initialUrl={initialUrl}
            wheelStatus={wheelStatus}
            onOpenWheel={() => setWheelModalOpen(true)}
            onOpenAiTools={() => {
              setAccountSection("security");
              setTab("account");
            }}
            onRefreshJobs={loadJobs}
            onNotify={notify}
          />
        )}
        {tab === "library" && (
          <Suspense fallback={pageSkeleton}>
            <LibraryPage
              jobs={jobs}
              providers={me.providers}
              lang={lang}
              onRefresh={loadJobs}
              onNotify={notify}
            />
          </Suspense>
        )}
        {tab === "shop" && (
          <Suspense fallback={pageSkeleton}>
            <ShopPage me={me} lang={lang} onReloadMe={loadMe} onNotify={notify} />
          </Suspense>
        )}
        {tab === "wallet" && (
          <Suspense fallback={pageSkeleton}>
            <WalletPage me={me} lang={lang} onReloadMe={loadMe} onNotify={notify} />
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
              textScale={textScale}
              reduceMotion={reduceMotion}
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
              onChangeTextScale={(ts) => {
                setTextScale(ts);
                updateUiPref({ text_scale: ts });
              }}
              onToggleReduceMotion={() => {
                const next = !reduceMotion;
                setReduceMotion(next);
                updateUiPref({ reduce_motion: next });
              }}
              onOpenSupport={() => setSupportModalOpen(true)}
              onReloadMe={loadMe}
              onNotify={notify}
            />
          </Suspense>
        )}
      </main>

      <BottomNav
        active={tab}
        lang={lang}
        wheelReady={Boolean(wheelStatus?.can_spin)}
        onSelect={setTab}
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
        onClose={() => setSupportModalOpen(false)}
        onNotify={notify}
      />
    </div>
  );
}

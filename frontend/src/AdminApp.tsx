import { useEffect, useState } from "preact/hooks";
import { AlertTriangle, CheckCircle2, Moon, ShieldCheck, Sun } from "lucide-preact";
import { AdminBottomNav, type AdminSubTab } from "./components/AdminBottomNav";
import { IosTile } from "./components/IosTile";
import { LanguageFlag } from "./components/LanguageFlag";
import { ScrollTopButton } from "./components/ScrollTopButton";
import { WebLoginCard } from "./components/WebLoginCard";
import { api } from "./lib/api";
import { createT, type Lang } from "./lib/i18n";
import { getTelegramTheme, hapticImpact, initTelegramApp, setWebSessionToken } from "./lib/telegram";
import { applyDocumentTheme } from "./lib/themePresets";
import { AdminPage } from "./pages/admin/AdminPage";
import type { MePayload } from "./types";

const BOOT_KEY = "mp_ui_boot";

export function AdminApp() {
  const [adminTab, setAdminTab] = useState<AdminSubTab>("overview");
  const [pendingTopups, setPendingTopups] = useState(0);
  const [me, setMe] = useState<MePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [webCodeInput, setWebCodeInput] = useState("");
  const [webSigningIn, setWebSigningIn] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(getTelegramTheme());
  const [loginLang, setLoginLang] = useState<Lang>("fa");

  const lang: Lang = me ? (me.user.language === "en" ? "en" : "fa") : loginLang;
  const t = createT(lang);

  function notify(msg: string, isError = false) {
    setToast({ msg, isError });
    window.setTimeout(() => setToast(null), 3500);
  }

  async function loadMe() {
    try {
      const res = await api.get<MePayload>("/api/user/me");
      setMe(res);
      setError(null);
      const prefTheme = res.user.ui_preferences?.theme;
      if (prefTheme === "light" || prefTheme === "dark") setTheme(prefTheme);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    initTelegramApp();
    loadMe();
  }, []);

  useEffect(() => {
    const prefs = me?.user.ui_preferences;
    applyDocumentTheme({
      theme,
      accent: prefs?.accent,
      font: prefs?.font,
      density: prefs?.density,
      skin: prefs?.skin,
      cardStyle: prefs?.card_style,
      glassLevel: prefs?.glass_level,
      textScale: prefs?.text_scale,
      reduceMotion: prefs?.reduce_motion,
      lang,
    });
    try {
      const prev = JSON.parse(localStorage.getItem(BOOT_KEY) || "{}");
      localStorage.setItem(BOOT_KEY, JSON.stringify({ ...prev, theme, lang }));
    } catch {
      // ignore storage errors
    }
  }, [theme, lang, me]);

  function toggleLang() {
    if (!me) return;
    hapticImpact("light");
    const next: Lang = lang === "fa" ? "en" : "fa";
    setMe((prev) => (prev ? { ...prev, user: { ...prev.user, language: next } } : prev));
    api.post("/api/user/settings", { language: next }).catch(() => {});
  }

  async function submitWebCode() {
    if (!webCodeInput.trim()) return;
    setWebSigningIn(true);
    try {
      const res = await api.post<{ token: string }>("/api/auth/webcode", { code: webCodeInput.trim() });
      setWebSessionToken(res.token);
      setError(null);
      await loadMe();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWebSigningIn(false);
    }
  }

  if (error && !me) {
    return (
      <WebLoginCard
        lang={lang}
        code={webCodeInput}
        signingIn={webSigningIn}
        error={error}
        isAdminShell
        onToggleLang={() => setLoginLang((l) => (l === "fa" ? "en" : "fa"))}
        onCodeChange={setWebCodeInput}
        onSubmit={submitWebCode}
      />
    );
  }

  if (!me) {
    return (
      <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-4 space-y-4">
        <div class="h-11 rounded-full anim-shimmer" />
        <div class="h-44 rounded-3xl anim-shimmer" />
        <div class="h-24 rounded-3xl anim-shimmer" />
      </div>
    );
  }

  return (
    <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-3 pb-24">
      <header dir="ltr" class="app-header app-header-sticky flex items-center justify-between mb-3.5 px-0.5 gap-2">
        <div class="app-header-profile ios-glass-pill px-2 py-1 flex items-center gap-2 min-w-0">
          <IosTile color="amber" icon={ShieldCheck} size={14} />
          <div dir="auto" class="flex items-center gap-1.5 min-w-0">
            <h1 class="font-extrabold text-xs tracking-tight truncate">{t("admin_title")}</h1>
            <span class="px-1.5 py-0.5 rounded-md badge-warning text-[9.5px] font-bold truncate max-w-[85px] shrink-0">
              {me.app_name}
            </span>
          </div>
        </div>

        <div class="app-header-actions ios-glass-pill px-1.5 py-1 flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              api.post("/api/user/settings", { ui_preferences: { theme: next } }).catch(() => {});
            }}
            class="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] transition text-[var(--text-secondary)]"
          >
            {theme === "dark" ? <Sun size={15} class="text-status-warning" /> : <Moon size={15} class="text-[var(--accent)]" />}
          </button>
          <button
            type="button"
            onClick={toggleLang}
            title={lang === "fa" ? "فارسی / English" : "English / فارسی"}
            aria-label={lang === "fa" ? "Change language" : "تغییر زبان"}
            class="px-2 py-1 rounded-full hover:bg-[var(--bg-elevated)] transition flex items-center justify-center"
          >
            <LanguageFlag lang={lang} />
          </button>
        </div>
      </header>

      {toast && (
        <div
          class={`anim-pop fixed top-3 inset-x-4 z-50 max-w-md mx-auto toast-island px-3.5 py-2.5 rounded-full text-xs font-extrabold flex items-center gap-2 ${
            toast.isError ? "text-status-danger" : "text-status-success"
          }`}
        >
          {toast.isError ? <AlertTriangle size={15} class="shrink-0" /> : <CheckCircle2 size={15} class="shrink-0" />}
          <span class="truncate flex-1 text-[var(--text-primary)]">{toast.msg}</span>
        </div>
      )}

      {!me.is_admin ? (
        <div class="glass-card rounded-3xl p-6 text-center space-y-3 mt-10">
          <div class="w-12 h-12 rounded-2xl badge-danger mx-auto flex items-center justify-center">
            <ShieldCheck size={24} />
          </div>
          <div class="font-extrabold text-base">{t("admin_unauthorized_title")}</div>
          <p class="text-xs text-[var(--text-secondary)]">{t("admin_unauthorized_desc")}</p>
        </div>
      ) : (
        <>
          <main key={adminTab} class="anim-fade-up">
            <AdminPage
              lang={lang}
              subTab={adminTab}
              onPendingCountChange={setPendingTopups}
              onNotify={notify}
            />
          </main>
          <AdminBottomNav
            active={adminTab}
            lang={lang}
            pendingTopupsCount={pendingTopups}
            onSelect={(next) => {
              setAdminTab(next);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
          <ScrollTopButton />
        </>
      )}
    </div>
  );
}

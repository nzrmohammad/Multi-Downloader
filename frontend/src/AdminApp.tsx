import { useEffect, useState } from "preact/hooks";
import { ClipboardList, ShieldCheck } from "lucide-preact";
import { AdminBottomNav, allowedAdminTabs, type AdminSubTab } from "./components/AdminBottomNav";
import { LanguageToggleButton, ThemeToggleButton, ToastIsland, UI_BOOT_KEY } from "./components/AppChrome";
import { IosTile } from "./components/IosTile";
import { SheetModal } from "./components/SheetModal";
import { WebLoginCard } from "./components/WebLoginCard";
import { useToast } from "./hooks/useToast";
import { useWebCodeLogin } from "./hooks/useWebCodeLogin";
import { api } from "./lib/api";
import { fmtJalaliShortDate } from "./lib/format";
import { createT, type Lang } from "./lib/i18n";
import { readStorageJson, writeStorageJson } from "./lib/storage";
import { getTelegramTheme, hapticImpact, initTelegramApp } from "./lib/telegram";
import { applyDocumentTheme } from "./lib/themePresets";
import { AdminPage } from "./pages/admin/AdminPage";
import type { AdminAuditLogItem, MePayload } from "./types";

export function AdminApp() {
  const [adminTab, setAdminTab] = useState<AdminSubTab>("overview");
  const [pendingTopups, setPendingTopups] = useState(0);
  const [me, setMe] = useState<MePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toast, notify } = useToast();
  const { webCodeInput, setWebCodeInput, webSigningIn, submitWebCode } = useWebCodeLogin({
    onSuccess: async () => {
      setError(null);
      await loadMe();
    },
    onError: setError,
  });
  const [theme, setTheme] = useState<"dark" | "light">(getTelegramTheme());
  const [loginLang, setLoginLang] = useState<Lang>("fa");
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  async function openAuditLogsModal() {
    hapticImpact("light");
    setAuditModalOpen(true);
    setAuditLoading(true);
    try {
      const res = await api.get<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs");
      setAuditLogs(res.logs || []);
    } catch (err) {
      setAuditLogs([]);
      notify((err as Error).message, true);
    } finally {
      setAuditLoading(false);
    }
  }

  const lang: Lang = me ? (me.user.language === "en" ? "en" : "fa") : loginLang;
  const t = createT(lang);
  const effectiveAdminRole = me?.admin_role ?? null;
  const visibleTabs = allowedAdminTabs(effectiveAdminRole);
  const activeAdminTab: AdminSubTab = visibleTabs.includes(adminTab) ? adminTab : "overview";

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
    const prev = readStorageJson<Record<string, unknown>>(UI_BOOT_KEY) || {};
    writeStorageJson(UI_BOOT_KEY, { ...prev, theme, lang });
  }, [theme, lang, me]);

  function toggleLang() {
    if (!me) return;
    hapticImpact("light");
    const next: Lang = lang === "fa" ? "en" : "fa";
    setMe((prev) => (prev ? { ...prev, user: { ...prev.user, language: next } } : prev));
    api.post("/api/user/settings", { language: next }).catch(() => {});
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
      <header
        dir="ltr"
        class="app-header app-header-sticky flex items-center justify-between mb-1.5 px-0.5 gap-2"
      >
        <div class="app-header-profile glass-card h-9 rounded-xl px-2 flex items-center gap-2 min-w-0">
          <IosTile color="amber" icon={ShieldCheck} size={13} compact solid />
          <h1 class="font-bold text-body tracking-tight truncate">{t("admin_title")}</h1>
          {effectiveAdminRole && (
            <span class="pill-meta badge-warning">
              {effectiveAdminRole === "superadmin"
                ? (lang === "en" ? "Super" : "مدیرکل")
                : effectiveAdminRole === "finance"
                  ? (lang === "en" ? "Finance" : "مالی")
                  : (lang === "en" ? "Support" : "پشتیبانی")}
            </span>
          )}
        </div>

        <div class="app-header-actions flex items-center gap-1.5 shrink-0">
          {me?.is_admin && (!effectiveAdminRole || effectiveAdminRole === "superadmin") && (
            <button
              type="button"
              onClick={openAuditLogsModal}
              title={lang === "en" ? "Admin Audit Logs" : "لاگ ممیزی عملیات ادمین"}
              aria-label={lang === "en" ? "Admin Audit Logs" : "لاگ ممیزی عملیات ادمین"}
              class="glass-card btn-icon-lg hover:opacity-85 transition text-accent"
            >
              <ClipboardList size={15} />
            </button>
          )}
          <ThemeToggleButton
            theme={theme}
            lightLabel={lang === "en" ? "Light mode" : "حالت روشن"}
            darkLabel={lang === "en" ? "Dark mode" : "حالت تاریک"}
            onToggle={() => {
              const next = theme === "dark" ? "light" : "dark";
              setTheme(next);
              api.post("/api/user/settings", { ui_preferences: { theme: next } }).catch((err) => {
                notify((err as Error).message, true);
              });
            }}
          />
          <LanguageToggleButton lang={lang} onToggle={toggleLang} />
        </div>
      </header>

      <ToastIsland toast={toast} />

      {!me.is_admin ? (
        <div class="glass-card rounded-card p-6 text-center space-y-3 mt-10">
          <div class="w-12 h-12 rounded-2xl badge-danger mx-auto flex items-center justify-center">
            <ShieldCheck size={24} />
          </div>
          <div class="font-extrabold text-heading">{t("admin_unauthorized_title")}</div>
          <p class="text-body text-secondary">{t("admin_unauthorized_desc")}</p>
        </div>
      ) : (
        <>
          <main class="anim-fade-up">
            <AdminPage
              lang={lang}
              subTab={activeAdminTab}
              adminRole={effectiveAdminRole}
              onPendingCountChange={setPendingTopups}
              onNotify={notify}
            />
          </main>
          <AdminBottomNav
            active={activeAdminTab}
            lang={lang}
            adminRole={effectiveAdminRole}
            pendingTopupsCount={pendingTopups}
            onSelect={(next) => {
              setAdminTab(next);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
          {(!effectiveAdminRole || effectiveAdminRole === "superadmin") && (
            <SheetModal
              open={auditModalOpen}
              onClose={() => setAuditModalOpen(false)}
              title={lang === "en" ? "Admin Audit Logs" : "لاگ ممیزی عملیات ادمین"}
              icon={ClipboardList}
              iconColor="pink"
            >
              <div class="max-h-80 overflow-y-auto no-scrollbar text-body">
                {auditLoading ? (
                  <div class="py-6 text-center text-secondary">
                    {lang === "en" ? "Loading..." : "در حال بارگذاری..."}
                  </div>
                ) : auditLogs.length === 0 ? (
                  <div class="empty-state-dashed p-5 text-center text-secondary">
                    {lang === "en" ? "No audit logs recorded yet." : "هنوز لاگی ثبت نشده است."}
                  </div>
                ) : (
                  <div class="divide-y divide-subtle">
                    {auditLogs.slice(0, 30).map((log) => (
                      <div key={log.id} class="py-2.5 flex items-center justify-between gap-2.5 text-meta">
                        <div class="flex items-center gap-2 min-w-0">
                          <IosTile color="pink" icon={ClipboardList} size={11} compact solid />
                          <div class="min-w-0">
                            <div class="font-bold truncate">
                              {log.action} {log.target ? `· ${log.target}` : ""}
                            </div>
                            <div dir="ltr" class="text-badge text-secondary text-start tabular-nums mt-0.5">
                              {fmtJalaliShortDate(log.created_at, lang)}
                            </div>
                          </div>
                        </div>
                        <span dir="ltr" class="px-2 py-0.5 rounded-full badge-muted text-badge font-mono font-bold shrink-0 tabular-nums">
                          #{log.admin_telegram_id}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </SheetModal>
          )}
        </>
      )}
    </div>
  );
}

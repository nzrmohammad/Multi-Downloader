import { useEffect, useState } from "preact/hooks";
import { ClipboardList, ShieldCheck } from "lucide-preact";
import { AdminBottomNav, allowedAdminTabs, type AdminSubTab } from "./components/AdminBottomNav";
import { ThemeToggleButton, ToastIsland, UI_BOOT_KEY } from "./components/AppChrome";
import { IosTile } from "./components/IosTile";
import { SheetModal } from "./components/SheetModal";
import { SkeletonCard } from "./components/SkeletonCard";
import { EmptyState } from "./components/EmptyState";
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
        <SkeletonCard count={2} />
      </div>
    );
  }

  return (
    <div class="min-h-screen max-w-lg mx-auto px-3.5 pt-3 pb-24">
      <header
        dir="ltr"
        class="app-header app-header-sticky flex items-center justify-between mb-1.5 px-0.5 gap-2"
      >
        <div class="app-header-profile glass-card h-9 rounded-control px-2 flex items-center gap-2 min-w-0">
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
        </div>
      </header>

      <ToastIsland toast={toast} />

      {!me.is_admin ? (
        <div class="glass-card rounded-card p-6 text-center space-y-3 mt-10">
          <div class="w-12 h-12 rounded-card badge-danger mx-auto flex items-center justify-center">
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
                  <EmptyState size="md">
                    {lang === "en" ? "No audit logs recorded yet." : "هنوز لاگی ثبت نشده است."}
                  </EmptyState>
                ) : (
                  <div class="divide-y divide-subtle">
                    {auditLogs.slice(0, 30).map((log) => {
                      const actionLow = (log.action || "").toLowerCase();
                      const tileColor =
                        actionLow.includes("delete") || actionLow.includes("ban")
                          ? "pink"
                          : actionLow.includes("provider") || actionLow.includes("toggle")
                            ? "violet"
                            : actionLow.includes("quota") || actionLow.includes("plan") || actionLow.includes("wallet")
                              ? "green"
                              : actionLow.includes("proxy") || actionLow.includes("tunnel")
                                ? "cyan"
                                : "blue";
                      return (
                        <div key={log.id} dir="ltr" class="py-2.5 flex items-center justify-between gap-2.5 text-meta">
                          <div class="flex items-center gap-2.5 min-w-0 flex-1">
                            <IosTile color={tileColor} icon={ClipboardList} size={12} compact solid />
                            <div class="min-w-0 text-left">
                              <div class="flex items-center gap-1.5 min-w-0">
                                <span class="font-mono font-bold text-primary truncate">{log.action}</span>
                                {log.target && (
                                  <span class="font-mono text-accent font-semibold truncate">
                                    · {log.target}
                                  </span>
                                )}
                              </div>
                              <div class="text-badge text-secondary tabular-nums mt-0.5">
                                {fmtJalaliShortDate(log.created_at, lang)}
                              </div>
                            </div>
                          </div>
                          <span class="badge-muted px-2 py-0.5 rounded-md text-badge font-mono font-bold shrink-0 tabular-nums">
                            #{log.admin_telegram_id}
                          </span>
                        </div>
                      );
                    })}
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

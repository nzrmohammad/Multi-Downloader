import { AlertTriangle, CheckCircle2, Moon, Sun } from "lucide-preact";
import type { ToastState } from "../hooks/useToast";
import { api } from "../lib/api";
import type { Lang } from "../lib/i18n";
import { hapticImpact, setWebSessionToken } from "../lib/telegram";
import { LanguageFlag } from "./LanguageFlag";

export const UI_BOOT_KEY = "mp_ui_boot";

export async function loginWithWebCode(code: string): Promise<void> {
  const res = await api.post<{ token: string }>("/api/auth/webcode", { code: code.trim() });
  setWebSessionToken(res.token);
}

export function ToastIsland({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      class={`anim-pop fixed top-3 inset-x-4 z-50 max-w-md mx-auto toast-island px-3.5 py-2.5 rounded-full text-body font-bold flex items-center gap-2 ${
        toast.isError ? "text-status-danger" : "text-status-success"
      }`}
    >
      {toast.isError ? (
        <AlertTriangle size={15} class="shrink-0" />
      ) : (
        <CheckCircle2 size={15} class="shrink-0 check-draw" />
      )}
      <span class="truncate flex-1 text-primary">{toast.msg}</span>
    </div>
  );
}

interface ThemeToggleProps {
  theme: "dark" | "light";
  lightLabel: string;
  darkLabel: string;
  onToggle: () => void;
}

export function ThemeToggleButton({ theme, lightLabel, darkLabel, onToggle }: ThemeToggleProps) {
  const label = theme === "dark" ? lightLabel : darkLabel;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        hapticImpact("light");
        onToggle();
      }}
      class="glass-card btn-icon-lg hover:opacity-85 transition text-secondary"
    >
      {theme === "dark" ? (
        <Sun size={15} class="text-status-warning" />
      ) : (
        <Moon size={15} class="text-accent" />
      )}
    </button>
  );
}

export function LanguageToggleButton({ lang, onToggle }: { lang: Lang; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={lang === "fa" ? "فارسی / English" : "English / فارسی"}
      aria-label={lang === "fa" ? "Change language" : "تغییر زبان"}
      class="glass-card h-9 px-2.5 rounded-control inline-flex items-center justify-center hover:opacity-85 transition"
    >
      <LanguageFlag lang={lang} />
    </button>
  );
}

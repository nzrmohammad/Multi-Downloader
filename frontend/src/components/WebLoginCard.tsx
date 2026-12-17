import { KeyRound, ShieldCheck } from "lucide-preact";
import { createT, type Lang } from "../lib/i18n";
import { IosTile } from "./IosTile";
import { LanguageFlag } from "./LanguageFlag";

interface Props {
  lang: Lang;
  code: string;
  signingIn: boolean;
  error: string | null;
  isAdminShell?: boolean;
  onToggleLang?: () => void;
  onCodeChange: (v: string) => void;
  onSubmit: () => void;
}

export function WebLoginCard({
  lang,
  code,
  signingIn,
  error,
  isAdminShell = false,
  onToggleLang,
  onCodeChange,
  onSubmit,
}: Props) {
  const t = createT(lang);

  return (
    <div class="min-h-screen flex items-center justify-center p-5">
      <div class="glass-card rounded-3xl p-5 sm:p-6 max-w-sm w-full space-y-4">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <IosTile color={isAdminShell ? "amber" : "blue"} icon={isAdminShell ? ShieldCheck : KeyRound} size={18} />
            <div class="min-w-0">
              <div class="font-bold text-sm truncate">
                {isAdminShell ? t("admin_title") : t("webcode_title")}
              </div>
              <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("webcode_desc")}</div>
            </div>
          </div>
          {onToggleLang && (
            <button
              type="button"
              onClick={onToggleLang}
              aria-label="Language"
              class="w-8 h-8 rounded-full inset-box flex items-center justify-center shrink-0"
            >
              <LanguageFlag lang={lang} />
            </button>
          )}
        </div>

        <div class="inset-box p-3 rounded-2xl space-y-1 text-[11px] text-[var(--text-secondary)]">
          <div>{t("webcode_step1")}</div>
          <div>{t("webcode_step2")}</div>
          <div>{t("webcode_step3")}</div>
        </div>

        <input
          type="text"
          dir="ltr"
          inputMode="numeric"
          maxLength={6}
          value={code}
          onInput={(e) => {
            const digits = (e.target as HTMLInputElement).value.replace(/\D/g, "").slice(0, 6);
            onCodeChange(digits);
            if (digits.length === 6 && !signingIn) {
              setTimeout(onSubmit, 60);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && code.trim().length >= 4 && !signingIn) onSubmit();
          }}
          placeholder="● ● ● ● ● ●"
          class="input-base rounded-2xl text-center font-mono text-lg font-bold tracking-[0.35em] py-3 tabular-nums"
        />

        <button
          type="button"
          disabled={signingIn || code.trim().length < 4}
          onClick={onSubmit}
          class="btn-primary rounded-full py-3 font-bold text-xs disabled:opacity-50"
        >
          {signingIn ? "..." : t("webcode_btn")}
        </button>

        {error && <div class="text-[11px] text-status-danger text-center font-bold">{error}</div>}
      </div>
    </div>
  );
}

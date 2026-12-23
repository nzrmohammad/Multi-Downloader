import { AlertTriangle } from "lucide-preact";
import type { Lang } from "../lib/i18n";

interface Props {
  label?: string;
  message: string;
  adminError?: string | null;
  isAdmin?: boolean;
  lang: Lang;
  messageClass?: string;
}

export function ErrorDetailBox({
  label,
  message,
  adminError,
  isAdmin = false,
  lang,
  messageClass = "",
}: Props) {
  return (
    <div class="notice-danger-box p-3.5 space-y-2">
      {label && (
        <div class="flex items-center gap-1.5 text-meta font-bold text-status-danger">
          <AlertTriangle size={13} class="shrink-0" />
          <span>{label}</span>
        </div>
      )}
      <div
        dir="auto"
        class={`flex items-start justify-start gap-1.5 text-body font-bold text-status-danger ${messageClass}`}
      >
        {!label && <AlertTriangle size={14} class="shrink-0 mt-0.5" />}
        <span>{message}</span>
      </div>
      {isAdmin && adminError && (
        <details class="inset-box p-2 text-meta">
          <summary class="cursor-pointer font-bold text-secondary">
            {lang === "fa" ? "جزئیات فنی (ادمین)" : "Admin Details"}
          </summary>
          <div
            dir="ltr"
            class="mt-1.5 font-mono text-secondary break-words max-h-28 overflow-y-auto no-scrollbar select-all"
          >
            {adminError}
          </div>
        </details>
      )}
    </div>
  );
}

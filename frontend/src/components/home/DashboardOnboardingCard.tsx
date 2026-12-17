import { useState } from "preact/hooks";
import { CheckCircle2, Circle, Sparkles, X } from "lucide-preact";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import { IosTile } from "../IosTile";

const DISMISS_KEY = "mp_onboard_dismissed";

interface Props {
  lang: Lang;
  hasAnyJob: boolean;
  hasDoneJob: boolean;
  wheelSpun: boolean;
  invitedCount: number;
  onFocusUrl: () => void;
  onOpenWheel?: () => void;
  onOpenReferral?: () => void;
}

export function DashboardOnboardingCard({
  lang,
  hasAnyJob,
  hasDoneJob,
  wheelSpun,
  invitedCount,
  onFocusUrl,
  onOpenWheel,
  onOpenReferral,
}: Props) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed || hasDoneJob) return null;
  const t = createT(lang);

  const steps = [
    { key: "link", done: hasAnyJob, label: t("onboard_step1"), onClick: onFocusUrl },
    { key: "wheel", done: wheelSpun, label: t("onboard_step2"), onClick: onOpenWheel },
    { key: "ref", done: invitedCount > 0, label: t("onboard_step3"), onClick: onOpenReferral },
  ];

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div class="glass-card rounded-3xl p-4 space-y-2.5 anim-fade-up">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs font-extrabold">
          <IosTile color="violet" icon={Sparkles} size={13} />
          <span>{t("onboard_title")}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span dir="ltr" class="px-2 py-0.5 rounded-full badge-accent text-[10px] font-extrabold tabular-nums">
            {doneCount}/{steps.length}
          </span>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setDismissed(true);
              try {
                localStorage.setItem(DISMISS_KEY, "1");
              } catch {
                // ignore storage errors
              }
            }}
            class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0"
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div class="divide-y divide-[var(--border-subtle)]">
        {steps.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              hapticImpact("light");
              s.onClick?.();
            }}
            class="w-full py-2.5 first:pt-1 last:pb-0.5 flex items-center gap-2.5 text-start text-[11px] font-bold transition hover:opacity-85"
          >
            {s.done ? (
              <CheckCircle2 size={15} class="text-status-success shrink-0" />
            ) : (
              <Circle size={15} class="text-[var(--text-secondary)] shrink-0 opacity-60" />
            )}
            <span class={`truncate ${s.done ? "line-through opacity-60" : ""}`}>{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

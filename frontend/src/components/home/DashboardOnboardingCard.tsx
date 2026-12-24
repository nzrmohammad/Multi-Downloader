import { useState } from "preact/hooks";
import { CheckCircle2, Circle, Sparkles, X } from "lucide-preact";
import { createT, type Lang } from "../../lib/i18n";
import { readStorage, writeStorage } from "../../lib/storage";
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
  onTrySample?: (sampleUrl: string) => void;
  onOpenWheel?: () => void;
  onOpenReferral?: () => void;
}

const SAMPLE_LINK = "https://arxiv.org/abs/1706.03762";

export function DashboardOnboardingCard({
  lang,
  hasAnyJob,
  hasDoneJob,
  wheelSpun,
  invitedCount,
  onFocusUrl,
  onTrySample,
  onOpenWheel,
  onOpenReferral,
}: Props) {
  const [dismissed, setDismissed] = useState<boolean>(() => readStorage(DISMISS_KEY) === "1");

  if (dismissed || hasDoneJob) return null;
  const t = createT(lang);

  const steps = [
    { key: "link", done: hasAnyJob, label: t("onboard_step1"), onClick: onFocusUrl },
    { key: "wheel", done: wheelSpun, label: t("onboard_step2"), onClick: onOpenWheel },
    { key: "ref", done: invitedCount > 0, label: t("onboard_step3"), onClick: onOpenReferral },
  ];

  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div class="glass-card rounded-card p-4 space-y-2.5 anim-fade-up">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-body font-bold">
          <IosTile color="violet" icon={Sparkles} size={13} />
          <span>{t("onboard_title")}</span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span dir="ltr" class="badge-accent badge-pill-md tabular-nums">
            {doneCount}/{steps.length}
          </span>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setDismissed(true);
              writeStorage(DISMISS_KEY, "1");
            }}
            class="btn-icon-sm badge-muted"
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div class="divide-y divide-subtle">
        {steps.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => {
              hapticImpact("light");
              s.onClick?.();
            }}
            class="w-full py-2.5 first:pt-1 last:pb-0.5 flex items-center gap-2.5 text-start text-meta font-bold transition hover:opacity-85"
          >
            {s.done ? (
              <CheckCircle2 size={15} class="text-status-success shrink-0" />
            ) : (
              <Circle size={15} class="text-secondary shrink-0 opacity-60" />
            )}
            <span class={`truncate ${s.done ? "line-through opacity-60" : ""}`}>{s.label}</span>
          </button>
        ))}
      </div>
      {!hasAnyJob && onTrySample && (
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onTrySample(SAMPLE_LINK);
          }}
          class="btn-secondary btn-sm w-full"
        >
          {lang === "en" ? "Try Sample Link (1-tap)" : "تست سریع با لینک نمونه (۱ کلیک)"}
        </button>
      )}
    </div>
  );
}

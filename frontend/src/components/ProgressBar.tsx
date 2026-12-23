export type ProgressBarSize = "xs" | "sm" | "md" | "lg";
export type ProgressBarTone = "accent" | "accent-solid" | "success" | "warning" | "danger" | "info";

const TRACK_SIZE_CLASS: Record<ProgressBarSize, string> = {
  xs: "h-1",
  sm: "h-1.5",
  md: "h-2",
  lg: "h-2.5",
};

const FILL_TONE_CLASS: Record<ProgressBarTone, string> = {
  accent: "bg-accent",
  "accent-solid": "bg-accent-solid",
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
  info: "bg-status-info",
};

interface Props {
  value: number;
  size?: ProgressBarSize;
  tone?: ProgressBarTone;
  fillColor?: string;
  trackClass?: string;
  barClass?: string;
  class?: string;
  shimmer?: boolean;
  durationClass?: string;
}

export function ProgressBar({
  value,
  size = "sm",
  tone = "accent-solid",
  fillColor,
  trackClass = "bg-gauge-track",
  barClass = "",
  class: extraClass = "",
  shimmer = false,
  durationClass = "",
}: Props) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div
      class={`${TRACK_SIZE_CLASS[size]} w-full rounded-full ${trackClass} overflow-hidden ${extraClass}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        class={`h-full rounded-full transition-all ${durationClass} ${
          fillColor ? "" : FILL_TONE_CLASS[tone]
        } ${shimmer ? "progress-shimmer" : ""} ${barClass}`}
        style={fillColor ? { width: `${clamped}%`, backgroundColor: fillColor } : { width: `${clamped}%` }}
      />
    </div>
  );
}

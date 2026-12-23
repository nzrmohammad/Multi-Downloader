export type StatusDotSize = "sm" | "md" | "lg";
export type StatusDotTone = "success" | "warning" | "danger" | "info" | "accent" | "muted";

const SIZE_CLASS: Record<StatusDotSize, string> = {
  sm: "w-1.5 h-1.5",
  md: "w-2 h-2",
  lg: "w-2.5 h-2.5",
};

const TONE_CLASS: Record<StatusDotTone, string> = {
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
  info: "bg-status-info",
  accent: "bg-accent",
  muted: "bg-muted-dot",
};

interface Props {
  size?: StatusDotSize;
  tone?: StatusDotTone;
  color?: string;
  pulse?: boolean;
  class?: string;
}

export function StatusDot({
  size = "md",
  tone = "muted",
  color,
  pulse = false,
  class: extraClass = "",
}: Props) {
  return (
    <span
      class={`${SIZE_CLASS[size]} rounded-full shrink-0 ${color ? "" : TONE_CLASS[tone]} ${
        pulse ? "animate-pulse" : ""
      } ${extraClass}`}
      style={color ? { backgroundColor: color } : undefined}
      aria-hidden="true"
    />
  );
}

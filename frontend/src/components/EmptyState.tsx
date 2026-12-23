import type { ComponentChildren } from "preact";

export type EmptyStateSize = "sm" | "md" | "lg";

const SIZE_CLASS: Record<EmptyStateSize, string> = {
  sm: "p-4",
  md: "p-5",
  lg: "p-6",
};

interface Props {
  size?: EmptyStateSize;
  class?: string;
  children: ComponentChildren;
}

export function EmptyState({ size = "lg", class: extraClass = "", children }: Props) {
  return (
    <div class={`empty-state-dashed ${SIZE_CLASS[size]} text-center text-body text-secondary ${extraClass}`}>
      {children}
    </div>
  );
}

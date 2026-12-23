import { Check, Copy } from "lucide-preact";
import { useCopyState } from "../hooks/useCopyState";
import { hapticNotify } from "../lib/telegram";

interface Props {
  value: string;
  label?: string;
  copiedLabel?: string;
  iconSize?: number;
  class?: string;
  ariaLabel?: string;
  title?: string;
  dir?: "ltr" | "rtl";
  copiedClass?: string;
  stopPropagation?: boolean;
  onCopied?: (ok: boolean) => void;
}

export function CopyButton({
  value,
  label,
  copiedLabel,
  iconSize = 13,
  class: extraClass = "btn-icon-sm badge-muted text-secondary hover:text-accent",
  ariaLabel = "Copy",
  title,
  dir,
  copiedClass,
  stopPropagation = false,
  onCopied,
}: Props) {
  const { copied, copy } = useCopyState();

  return (
    <button
      type="button"
      dir={dir}
      aria-label={ariaLabel}
      title={title || ariaLabel}
      onMouseDown={(e) => e.preventDefault()}
      onClick={async (e) => {
        if (stopPropagation) e.stopPropagation();
        const ok = await copy(value);
        if (ok) hapticNotify("success");
        onCopied?.(ok);
      }}
      class={`${copied && copiedClass ? copiedClass : extraClass} select-none touch-manipulation`}
    >
      {copied ? <Check size={iconSize} class="text-status-success" /> : <Copy size={iconSize} />}
      {label && <span>{copied && copiedLabel ? copiedLabel : label}</span>}
    </button>
  );
}

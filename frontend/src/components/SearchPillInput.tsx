import { Search, X } from "lucide-preact";

interface Props {
  value: string;
  onInput: (value: string) => void;
  placeholder: string;
  count?: number;
  countLabel?: string;
  autoFocus?: boolean;
  surface?: "glass" | "inset";
  clearAriaLabel?: string;
}

export function SearchPillInput({
  value,
  onInput,
  placeholder,
  count,
  countLabel,
  autoFocus = false,
  surface = "inset",
  clearAriaLabel = "Clear",
}: Props) {
  const wrapCls = surface === "glass" ? "glass-card rounded-2xl px-3 py-1.5" : "input-shell rounded-2xl px-3 py-1.5";
  return (
    <div class={`flex items-center gap-2 ${wrapCls}`}>
      <Search size={14} class="text-[var(--text-secondary)] shrink-0" />
      <input
        type="search"
        autoFocus={autoFocus}
        value={value}
        onInput={(e) => onInput((e.target as HTMLInputElement).value)}
        placeholder={placeholder}
        class="w-full bg-transparent text-xs py-1 focus:outline-none"
      />
      {(countLabel || typeof count === "number") && (
        <span class="shrink-0 px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold tabular-nums">
          {countLabel ?? count}
        </span>
      )}
      {value && (
        <button
          type="button"
          onClick={() => onInput("")}
          aria-label={clearAriaLabel}
          class="w-6 h-6 rounded-full badge-muted flex items-center justify-center shrink-0"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

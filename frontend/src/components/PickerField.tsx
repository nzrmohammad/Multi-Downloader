import { useState } from "preact/hooks";
import { ChevronDown, type LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";
import type { IosTileColor } from "./IosTile";
import { OptionPickerModal, type PickerOption } from "./OptionPickerModal";

interface Props<T extends string> {
  value: T;
  options: readonly PickerOption<T>[];
  onChange: (next: T) => void;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconColor?: IosTileColor;
  ltr?: boolean;
  compact?: boolean;
  placeholder?: string;
  class?: string;
}

export function PickerField<T extends string>({
  value,
  options,
  onChange,
  title,
  subtitle,
  icon,
  iconColor = "cyan",
  ltr = false,
  compact = false,
  placeholder = "انتخاب...",
  class: extraClass = "",
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          setOpen(true);
        }}
        class={`input-base flex items-center justify-between gap-2 text-start transition active:scale-[0.985] ${
          compact ? "py-1.5 px-2.5 text-[11px]" : "py-2 px-3 text-xs"
        } ${extraClass}`}
      >
        <span
          dir={ltr || selected?.ltr ? "ltr" : "auto"}
          class={`truncate font-bold ${ltr || selected?.ltr ? "font-mono tabular-nums" : ""} ${
            selected ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={compact ? 13 : 14} class="text-[var(--text-secondary)] shrink-0" />
      </button>
      <OptionPickerModal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        subtitle={subtitle}
        icon={icon}
        iconColor={iconColor}
        options={options}
        value={value}
        onSelect={onChange}
      />
    </>
  );
}

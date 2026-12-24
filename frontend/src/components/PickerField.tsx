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
  placeholder,
  class: extraClass = "",
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const resolvedPlaceholder = placeholder ?? (document.documentElement.lang === "en" ? "Select..." : "انتخاب...");

  return (
    <>
      <button
        type="button"
        dir={ltr ? "ltr" : undefined}
        onClick={() => {
          hapticImpact("light");
          setOpen(true);
        }}
        class={`input-base flex items-center justify-between gap-2 text-start transition active:scale-95 ${
          compact ? "py-1.5 px-2.5 text-meta" : "py-2 px-3 text-body"
        } ${extraClass}`}
      >
        <span
          dir={ltr || selected?.ltr ? "ltr" : "auto"}
          class={`truncate font-bold ${ltr || selected?.ltr ? "font-mono tabular-nums" : ""} ${
            selected ? "text-primary" : "text-secondary"
          }`}
        >
          {selected ? selected.label : resolvedPlaceholder}
        </span>
        <ChevronDown size={compact ? 13 : 14} class="text-secondary shrink-0" />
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
        ltr={ltr}
      />
    </>
  );
}

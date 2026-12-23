import { Check, type LucideIcon } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";
import { IosTile, type IosTileColor } from "./IosTile";
import { SheetModal } from "./SheetModal";

export type PickerBadgeTone = "muted" | "accent" | "success" | "warning" | "info" | "danger";

export interface PickerOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  badge?: string;
  badgeTone?: PickerBadgeTone;
  icon?: LucideIcon;
  color?: IosTileColor;
  ltr?: boolean;
}

const BADGE_TONE_CLASS: Record<PickerBadgeTone, string> = {
  muted: "badge-muted",
  accent: "badge-accent",
  success: "badge-success",
  warning: "badge-warning",
  info: "badge-info",
  danger: "badge-danger",
};

interface Props<T extends string> {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconColor?: IosTileColor;
  options: readonly PickerOption<T>[];
  value: T;
  onSelect: (next: T) => void;
  ltr?: boolean;
}

export function OptionPickerModal<T extends string>({
  open,
  onClose,
  title,
  subtitle,
  icon,
  iconColor = "cyan",
  options,
  value,
  onSelect,
  ltr = false,
}: Props<T>) {
  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
    >
      <div class="space-y-2" role="radiogroup" aria-label={title}>
        {options.map((opt) => {
          const selected = opt.value === value;
          const badgeClass = BADGE_TONE_CLASS[opt.badgeTone || "muted"];
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              dir={ltr || opt.ltr ? "ltr" : undefined}
              onClick={() => {
                hapticImpact("light");
                onSelect(opt.value);
                onClose();
              }}
              class={`w-full rounded-card p-3 flex items-center justify-between gap-3 text-start border transition active:scale-95 ${
                selected
                  ? "bg-accent-soft border-accent"
                  : "inset-box border-glass-inset hover:border-accent-border"
              }`}
            >
              <div class="flex items-center gap-2.5 min-w-0 flex-1">
                {opt.icon && (
                  <IosTile
                    color={opt.color || (selected ? "cyan" : "indigo")}
                    icon={opt.icon}
                    size={14}
                    compact
                    solid={selected}
                  />
                )}
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span
                      dir={opt.ltr ? "ltr" : "auto"}
                      class={`font-bold text-title leading-snug ${
                        opt.ltr ? "font-mono tabular-nums" : ""
                      } ${selected ? "text-accent" : "text-primary"}`}
                    >
                      {opt.label}
                    </span>
                    {opt.badge && (
                      <span
                        dir={opt.ltr ? "ltr" : undefined}
                        class={`px-2 py-0.5 rounded-full text-badge font-bold ${badgeClass}`}
                      >
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  {opt.description && (
                    <div class="field-hint mt-0.5 leading-relaxed">
                      {opt.description}
                    </div>
                  )}
                </div>
              </div>
              <span
                class={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition ${
                  selected
                    ? "bg-accent-solid text-on-accent"
                    : "border border-subtle bg-inset"
                }`}
              >
                {selected && <Check size={11} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </SheetModal>
  );
}

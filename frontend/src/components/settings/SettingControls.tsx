import type { ComponentChildren } from "preact";
import { Check, Copy, Pencil, type LucideIcon } from "lucide-preact";
import { IosTile, type IosTileColor } from "../IosTile";
import { hapticImpact } from "../../lib/telegram";

interface ToggleRowProps {
  title: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
  icon?: LucideIcon;
  color?: IosTileColor;
  badge?: string;
  flat?: boolean;
}

export function IosToggleRow({ title, subtitle, checked, onToggle, icon, color = "blue", badge, flat = false }: ToggleRowProps) {
  return (
    <div class={`${flat ? "px-0" : "inset-box px-3"} ${subtitle ? "py-2.5 min-h-[44px]" : "py-1.5 min-h-[38px]"} flex items-center justify-between gap-2.5`}>
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        {icon && <IosTile color={color} icon={icon} size={15} />}
        <div class="min-w-0 flex-1">
          <div class="font-bold text-body leading-snug truncate">{title}</div>
          {subtitle && <div class="field-hint leading-tight mt-0.5 truncate">{subtitle}</div>}
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        {badge && (
          <span class="px-2 py-0.5 rounded-full badge-muted text-badge font-bold">
            {badge}
          </span>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          dir="ltr"
          onClick={() => {
            hapticImpact("light");
            onToggle();
          }}
          class={`ios-switch ${checked ? "ios-switch-checked" : ""}`}
        >
          <span class="ios-switch-thumb" />
        </button>
      </div>
    </div>
  );
}

interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: LucideIcon;
  iconClass?: string;
  activeClass?: string;
}

interface SegmentedBarProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  compact?: boolean;
  columns?: 2 | 3 | 4 | 5;
  dir?: "ltr" | "rtl";
}

const SEG_GRID_CLASS: Record<2 | 3 | 4 | 5, string> = {
  2: "ios-segment-grid-2",
  3: "ios-segment-track p-0.5 grid grid-cols-3 gap-0.5",
  4: "ios-segment-track p-0.5 grid grid-cols-4 gap-0.5",
  5: "ios-segment-track p-0.5 grid grid-cols-5 gap-0.5",
};

export function SegmentedBar<T extends string>({
  options,
  value,
  onChange,
  compact,
  columns,
  dir,
}: SegmentedBarProps<T>) {
  return (
    <div dir={dir} class={columns ? SEG_GRID_CLASS[columns] : "ios-segment-track"}>
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              onChange(opt.id);
            }}
            class={`ios-segment-btn ${Icon ? "flex items-center justify-center gap-1.5" : ""} ${
              compact ? "py-1 px-2 text-meta" : "text-meta"
            } ${active ? opt.activeClass || "ios-segment-active" : ""}`}
          >
            {Icon && <Icon size={13} class={opt.iconClass} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface InfoRowProps {
  label: string;
  value: string;
  icon: LucideIcon;
  color: IosTileColor;
  ltr?: boolean;
  accentValue?: boolean;
  mutedValue?: boolean;
  verified?: boolean;
  badge?: ComponentChildren;
  onCopy?: () => void;
  onEdit?: () => void;
}

export function InfoValueRow({
  label,
  value,
  icon,
  color,
  ltr = true,
  accentValue = false,
  mutedValue = false,
  verified = false,
  badge,
  onCopy,
  onEdit,
}: InfoRowProps) {
  return (
    <div class="px-0 py-2.5 min-h-[42px] flex items-center justify-between gap-2.5 text-title">
      <div class="flex items-center gap-2.5 min-w-0">
        <IosTile color={color} icon={icon} size={14} />
        <span class="font-medium text-secondary truncate">{label}</span>
      </div>
      <div dir="ltr" class="flex items-center gap-1.5 shrink-0 min-w-0">
        <span
          dir={ltr ? "ltr" : "auto"}
          class={`font-semibold text-title truncate max-w-[185px] tabular-nums ${
            accentValue
              ? "text-status-warning"
              : mutedValue
                ? "text-secondary font-normal text-body"
                : "text-primary"
          }`}
        >
          {value}
        </span>
        {badge}
        {verified && (
          <span class="mini-badge-square ios-tile-green">
            <Check size={12} strokeWidth={2.8} />
          </span>
        )}
        {onEdit && (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onEdit();
            }}
            aria-label="Edit"
            class="mini-badge-square ios-tile-violet transition active:scale-90"
          >
            <Pencil size={11} strokeWidth={2.4} />
          </button>
        )}
        {onCopy && (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onCopy();
            }}
            aria-label="Copy"
            class="w-7 h-7 rounded-lg hover:bg-elevated text-secondary flex items-center justify-center transition active:scale-90"
          >
            <Copy size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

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
          <div class="font-bold text-xs leading-snug truncate">{title}</div>
          {subtitle && <div class="text-[10.5px] text-[var(--text-secondary)] leading-tight mt-0.5 truncate">{subtitle}</div>}
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        {badge && (
          <span class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold">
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
}

interface SegmentedBarProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  compact?: boolean;
  columns?: 2;
}

export function SegmentedBar<T extends string>({ options, value, onChange, compact, columns }: SegmentedBarProps<T>) {
  return (
    <div class={columns === 2 ? "ios-segment-grid-2" : "ios-segment-track"}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => {
            hapticImpact("light");
            onChange(opt.id);
          }}
          class={`ios-segment-btn ${compact ? "py-1 px-2 text-[11px]" : "text-[11px]"} ${
            value === opt.id ? "ios-segment-active" : ""
          }`}
        >
          {opt.label}
        </button>
      ))}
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
    <div class="px-0 py-2.5 min-h-[42px] flex items-center justify-between gap-2.5 text-[12.5px]">
      <div class="flex items-center gap-2.5 min-w-0">
        <IosTile color={color} icon={icon} size={14} />
        <span class="font-medium text-[var(--text-secondary)] truncate">{label}</span>
      </div>
      <div dir="ltr" class="flex items-center gap-1.5 shrink-0 min-w-0">
        <span
          dir={ltr ? "ltr" : "auto"}
          class={`font-semibold text-[12.5px] truncate max-w-[185px] tabular-nums ${
            accentValue
              ? "text-status-warning"
              : mutedValue
                ? "text-[var(--text-secondary)] font-normal text-xs"
                : "text-[var(--text-primary)]"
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
            class="w-7 h-7 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center transition active:scale-90"
          >
            <Copy size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

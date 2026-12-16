import { CheckCircle2, Copy, type LucideIcon } from "lucide-preact";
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
}

export function IosToggleRow({ title, subtitle, checked, onToggle, icon, color = "blue", badge }: ToggleRowProps) {
  return (
    <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2.5">
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        {icon && <IosTile color={color} icon={icon} size={15} />}
        <div class="min-w-0 flex-1">
          <div class="font-bold text-xs leading-snug truncate">{title}</div>
          {subtitle && <div class="text-[10.5px] text-[var(--text-secondary)] leading-tight mt-0.5">{subtitle}</div>}
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        {badge && (
          <span class="px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-bold text-[var(--text-secondary)]">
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
  verified?: boolean;
  onCopy?: () => void;
}

export function InfoValueRow({
  label,
  value,
  icon,
  color,
  ltr = true,
  accentValue = false,
  verified = false,
  onCopy,
}: InfoRowProps) {
  return (
    <div class="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
      <div class="flex items-center gap-2.5 min-w-0">
        <IosTile color={color} icon={icon} size={14} />
        <span class="font-bold truncate">{label}</span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <span
          dir={ltr ? "ltr" : undefined}
          class={`font-bold truncate max-w-[165px] ${accentValue ? "text-[var(--accent)]" : "text-[var(--text-primary)]"}`}
        >
          {value}
        </span>
        {verified && <CheckCircle2 size={14} class="text-status-success shrink-0" />}
        {onCopy && (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onCopy();
            }}
            class="p-1 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          >
            <Copy size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

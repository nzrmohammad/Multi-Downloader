import { hapticImpact } from "../lib/telegram";

interface Props {
  presets: readonly number[];
  value: number;
  onSelect: (amount: number) => void;
  formatLabel: (amount: number) => string;
  columns?: 2 | 3 | 4;
  size?: "sm" | "md";
  class?: string;
}

const GRID_CLASS: Record<2 | 3 | 4, string> = {
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
};

export function AmountPresetGrid({
  presets,
  value,
  onSelect,
  formatLabel,
  columns = 2,
  size = "sm",
  class: extraClass = "",
}: Props) {
  return (
    <div class={`grid ${GRID_CLASS[columns]} gap-2 ${extraClass}`}>
      {presets.map((v) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            onClick={() => {
              hapticImpact("light");
              onSelect(v);
            }}
            class={`rounded-full font-bold transition ${
              size === "md" ? "py-2 px-3 text-body" : "py-1.5 px-2 text-meta"
            } ${active ? "bg-accent-solid text-on-accent" : "inset-box text-primary"}`}
          >
            {formatLabel(v)}
          </button>
        );
      })}
    </div>
  );
}

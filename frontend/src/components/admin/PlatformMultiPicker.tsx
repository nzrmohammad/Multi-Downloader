import { useMemo, useState } from "preact/hooks";
import { Check, ChevronLeft, Layers } from "lucide-preact";
import { PLATFORM_CATALOG, type PlatformCategory, type PlatformMeta } from "../../lib/platforms";
import { hapticImpact } from "../../lib/telegram";
import { IosTile, type IosTileColor } from "../IosTile";
import { SheetModal } from "../SheetModal";

const CATEGORY_META: readonly {
  id: PlatformCategory;
  label: string;
  color: IosTileColor;
  dotVar: string;
}[] = [
  { id: "basic", label: "پایه و پرکاربرد", color: "blue", dotVar: "var(--tile-blue)" },
  { id: "social", label: "شبکه‌های اجتماعی", color: "cyan", dotVar: "var(--tile-cyan)" },
  { id: "audio", label: "موزیک و صدا", color: "violet", dotVar: "var(--tile-violet)" },
  { id: "special", label: "ابزارها و ویژه", color: "amber", dotVar: "var(--tile-amber)" },
];

const BASIC_PRESET_IDS = PLATFORM_CATALOG.filter((p) => p.category === "basic").map((p) => p.id);

interface Props {
  title: string;
  value: string[];
  onChange: (next: string[]) => void;
  availableIds?: string[];
  includeAdult?: boolean;
  iconColor?: IosTileColor;
}

export function PlatformMultiPicker({
  title,
  value,
  onChange,
  availableIds,
  includeAdult = true,
  iconColor = "indigo",
}: Props) {
  const [open, setOpen] = useState(false);

  const items = useMemo(() => {
    const allowedSet = availableIds && availableIds.length > 0 ? new Set(availableIds) : null;
    const base: PlatformMeta[] = PLATFORM_CATALOG.filter((p) => {
      if (!includeAdult && p.id === "adult_18") return false;
      return !allowedSet || allowedSet.has(p.id);
    });
    // Include any dynamically registered backend provider not yet in static catalog
    if (allowedSet) {
      const known = new Set(base.map((p) => p.id));
      for (const id of allowedSet) {
        if (!known.has(id) && (includeAdult || id !== "adult_18")) {
          base.push({ id, label: id, category: "special", color: "var(--tile-amber)" });
        }
      }
    }
    return base;
  }, [availableIds, includeAdult]);

  const selectedSet = useMemo(() => new Set(value), [value]);
  const isAll = value.length === 0;
  const countLabel = isAll ? "همه سرویس‌ها" : `${value.length} از ${items.length}`;

  const previewText = useMemo(() => {
    if (isAll) return "دسترسی به همه سرویس‌های فعال";
    const labels = items.filter((p) => selectedSet.has(p.id)).map((p) => p.label);
    if (labels.length <= 3) return labels.join("، ");
    return `${labels.slice(0, 3).join("، ")} و ${labels.length - 3} مورد دیگر`;
  }, [isAll, items, selectedSet]);

  function toggleId(id: string) {
    hapticImpact("light");
    onChange(selectedSet.has(id) ? value.filter((x) => x !== id) : [...value, id]);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          setOpen(true);
        }}
        class="w-full flex items-center justify-between gap-2.5 py-2 text-start transition active:scale-[0.99]"
      >
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <IosTile color={iconColor} icon={Layers} size={14} compact />
          <div class="min-w-0 flex-1">
            <div class="text-[12px] font-bold text-[var(--text-primary)] leading-snug truncate">{title}</div>
            <div class="field-hint truncate">{previewText}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span
            class={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
              isAll ? "badge-muted" : "badge-accent"
            }`}
          >
            {countLabel}
          </span>
          <ChevronLeft size={14} class="text-[var(--text-secondary)]" />
        </div>
      </button>

      <SheetModal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        icon={Layers}
        iconColor={iconColor}
        tall
        footer={
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setOpen(false);
            }}
            class="btn-teal-action w-full py-2.5"
          >
            تأیید انتخاب ({isAll ? "همه آزاد" : `${value.length} سرویس`})
          </button>
        }
      >
        <div class="space-y-3 text-xs">
          {/* Quick presets */}
          <div class="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onChange([]);
              }}
              class={`px-2.5 py-1 rounded-full text-[10.5px] font-bold transition ${
                isAll ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-muted"
              }`}
            >
              همه آزاد
            </button>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onChange(BASIC_PRESET_IDS.filter((id) => items.some((p) => p.id === id)));
              }}
              class="px-2.5 py-1 rounded-full text-[10.5px] font-bold badge-muted transition hover:text-[var(--accent)]"
            >
              فقط پایه ({BASIC_PRESET_IDS.length})
            </button>
            {!isAll && (
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onChange([]);
                }}
                class="px-2.5 py-1 rounded-full text-[10.5px] font-bold badge-danger ms-auto transition"
              >
                حذف محدودیت
              </button>
            )}
          </div>

          {CATEGORY_META.map((cat) => {
            const catItems = items.filter((p) => p.category === cat.id);
            if (catItems.length === 0) return null;
            const catSelected = catItems.filter((p) => selectedSet.has(p.id)).length;
            const allCatSelected = catItems.length > 0 && catSelected === catItems.length;
            return (
              <div key={cat.id} class="space-y-1.5">
                <div class="flex items-center justify-between gap-2 px-0.5">
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
                    <span
                      class="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: cat.dotVar }}
                    />
                    {cat.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      const catIds = catItems.map((x) => x.id);
                      if (allCatSelected) {
                        onChange(value.filter((x) => !catIds.includes(x)));
                      } else {
                        onChange(Array.from(new Set([...value, ...catIds])));
                      }
                    }}
                    class="text-[10px] font-bold text-[var(--accent)]"
                  >
                    {allCatSelected ? "لغو دسته" : "انتخاب دسته"}
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-1.5">
                  {catItems.map((item) => {
                    const active = selectedSet.has(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleId(item.id)}
                        class={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-start transition active:scale-[0.98] ${
                          active
                            ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]"
                            : "border-[var(--border-subtle)] text-[var(--text-primary)]"
                        }`}
                      >
                        <span dir="auto" class="text-[11px] font-bold truncate min-w-0">
                          {item.label}
                        </span>
                        <span
                          class={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition ${
                            active
                              ? "bg-[var(--accent-solid)] border-[var(--accent-solid)] text-[var(--text-on-accent)]"
                              : "border-[var(--border-subtle)]"
                          }`}
                        >
                          {active && <Check size={10} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </SheetModal>
    </>
  );
}

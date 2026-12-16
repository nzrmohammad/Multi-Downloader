import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { X, type LucideIcon } from "lucide-preact";
import { IosTile, type IosTileColor } from "./IosTile";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badgeText?: string;
  icon?: LucideIcon;
  iconColor?: IosTileColor;
  busy?: boolean;
  maxWidthClass?: string;
  children: ComponentChildren;
}

export function SheetModal({
  open,
  onClose,
  title,
  subtitle,
  badgeText,
  icon,
  iconColor = "blue",
  busy = false,
  maxWidthClass = "max-w-[420px]",
  children,
}: Props) {
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-50 modal-backdrop-blur flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto anim-pop transition-opacity duration-150"
      style={dragY > 0 ? { opacity: Math.max(0.35, 1 - dragY / 300) } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        class={`w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto no-scrollbar remna-sheet p-4 sm:p-5 my-auto space-y-3.5 transition-transform duration-150`}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      >
        <div
          class="py-1 -my-1 touch-none cursor-grab"
          onTouchStart={(e) => {
            if (!busy && e.touches.length === 1) startYRef.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) => {
            if (startYRef.current === null) return;
            const delta = Math.max(0, e.touches[0].clientY - startYRef.current);
            setDragY(delta);
          }}
          onTouchEnd={() => {
            if (dragY > 75 && !busy) onClose();
            startYRef.current = null;
            setDragY(0);
          }}
        >
          <div class="remna-sheet-handle" />
        </div>
        <div class="flex items-start justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            {icon && <IosTile color={iconColor} icon={icon} size={17} />}
            <div class="min-w-0">
              {badgeText && (
                <div class="text-[11px] font-bold text-[var(--accent)] mb-0.5 truncate">{badgeText}</div>
              )}
              <div dir="auto" class="font-extrabold text-sm leading-snug truncate">{title}</div>
              {subtitle && (
                <div dir="auto" class="text-[11px] text-[var(--text-secondary)] truncate">{subtitle}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0"
          >
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

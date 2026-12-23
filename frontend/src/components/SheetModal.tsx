import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { X, type LucideIcon } from "lucide-preact";
import { useDragToClose } from "../hooks/useDragToClose";
import { useModalLifecycle } from "../hooks/useModalLifecycle";
import { IosTile, type IosTileColor } from "./IosTile";
import { ModalPortal } from "./ModalPortal";

export type SheetModalSize = "sm" | "md" | "lg";

const SHEET_SIZE_CLASSES: Record<SheetModalSize, string> = {
  sm: "max-w-[380px]",
  md: "max-w-[400px]",
  lg: "max-w-[420px]",
};

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badgeText?: string;
  icon?: LucideIcon;
  iconColor?: IosTileColor;
  busy?: boolean;
  tall?: boolean;
  size?: SheetModalSize;
  maxWidthClass?: string;
  zIndexClass?: string;
  headerLtr?: boolean;
  headerActions?: ComponentChildren;
  overlay?: ComponentChildren;
  footer?: ComponentChildren;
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
  tall = false,
  size = "lg",
  maxWidthClass,
  zIndexClass = "z-50",
  headerLtr = false,
  headerActions,
  overlay,
  footer,
  children,
}: Props) {
  const resolvedMaxWidth = maxWidthClass || SHEET_SIZE_CLASSES[size];
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const { dragY, dragging, resetDrag, handleHandlers } = useDragToClose(onClose, busy || closing);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setRendered(true);
      setClosing(false);
      resetDrag();
      return;
    }
    if (rendered) {
      setClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
        resetDrag();
        closeTimerRef.current = null;
      }, 165);
    }
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, rendered]);

  useModalLifecycle(open, onClose, busy);

  if (!rendered) return null;

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      class={`fixed inset-0 ${zIndexClass} modal-backdrop-blur flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-hidden ${
        closing ? "mp-backdrop-out" : "mp-backdrop-in"
      }`}
      style={dragY > 0 ? { opacity: Math.max(0.35, 1 - dragY / 300) } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !closing) onClose();
      }}
    >
      <div
        class={`relative w-full ${resolvedMaxWidth} ${tall ? "min-h-[68vh] max-h-[88vh]" : "max-h-[86vh]"} flex flex-col remna-sheet p-3.5 sm:p-4 my-auto overflow-hidden ${
          dragging ? "" : closing ? "mp-sheet-out" : "mp-sheet-in"
        }`}
        style={
          dragY > 0
            ? { transform: `translate3d(0, ${dragY}px, 0)`, willChange: "transform" }
            : dragging
              ? { willChange: "transform" }
              : undefined
        }
      >
        {overlay}
        <div
          class="shrink-0 space-y-2 pb-2.5 touch-none select-none cursor-grab"
          {...handleHandlers}
        >
          <div class="pt-0.5">
            <div class="remna-sheet-handle" />
          </div>
          <div
            dir={headerLtr ? "ltr" : undefined}
            class={`flex justify-between gap-2 ${badgeText ? "items-start" : "items-center"}`}
          >
            <div class={`flex items-center gap-2.5 min-w-0 flex-1 ${headerLtr ? "text-left" : "text-start"}`}>
              {icon && <IosTile color={iconColor} icon={icon} size={15} />}
              <div class="min-w-0 flex-1 space-y-0.5">
                {badgeText && (
                  <span class="badge-accent badge-pill font-semibold truncate max-w-full">
                    {badgeText}
                  </span>
                )}
                <div dir="auto" class="font-bold text-title leading-snug truncate">{title}</div>
                {subtitle && (
                  <div dir="auto" class="text-meta text-secondary leading-snug truncate">
                    {subtitle}
                  </div>
                )}
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              {headerActions}
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label="Close"
                class="btn-icon badge-muted"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
        <div
          class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar space-y-2.5 select-text"
          style={{ overflowAnchor: "none" }}
        >
          {children}
        </div>
        {footer && <div class="shrink-0 pt-2.5">{footer}</div>}
      </div>
    </div>
  );

  return <ModalPortal>{modal}</ModalPortal>;
}

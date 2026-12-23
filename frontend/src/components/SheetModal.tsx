import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { X, type LucideIcon } from "lucide-preact";
import { acquireBodyScrollLock, bindTelegramBackButton } from "../lib/telegram";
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
  tall?: boolean;
  maxWidthClass?: string;
  headerLtr?: boolean;
  headerActions?: ComponentChildren;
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
  maxWidthClass = "max-w-[420px]",
  headerLtr = false,
  headerActions,
  footer,
  children,
}: Props) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const startYRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (open) {
      setRendered(true);
      setClosing(false);
      setDragY(0);
      setDragging(false);
      return;
    }
    if (rendered) {
      setClosing(true);
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
        setDragY(0);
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

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    const releaseScroll = acquireBodyScrollLock();
    const unbindBack = bindTelegramBackButton(() => {
      if (!busy) onClose();
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseScroll();
      unbindBack();
    };
  }, [open, busy, onClose]);

  if (!rendered) return null;

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      class={`fixed inset-0 z-50 modal-backdrop-blur flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-hidden ${
        closing ? "mp-backdrop-out" : "mp-backdrop-in"
      }`}
      style={dragY > 0 ? { opacity: Math.max(0.35, 1 - dragY / 300) } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !closing) onClose();
      }}
    >
      <div
        class={`w-full ${maxWidthClass} ${tall ? "min-h-[68vh] max-h-[92vh]" : "max-h-[90vh]"} flex flex-col remna-sheet p-4 sm:p-5 my-auto ${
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
        <div
          class="shrink-0 space-y-3 pb-3 touch-none select-none cursor-grab"
          onTouchStart={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("button") || busy || closing || e.touches.length !== 1) return;
            startYRef.current = e.touches[0].clientY;
            setDragging(true);
          }}
          onTouchMove={(e) => {
            if (startYRef.current === null) return;
            const delta = Math.max(0, e.touches[0].clientY - startYRef.current);
            setDragY(delta);
          }}
          onTouchEnd={() => {
            const shouldClose = dragY > 75 && !busy && !closing;
            startYRef.current = null;
            setDragging(false);
            setDragY(0);
            if (shouldClose) onClose();
          }}
        >
          <div class="pt-0.5">
            <div class="remna-sheet-handle" />
          </div>
          <div
            dir={headerLtr ? "ltr" : undefined}
            class={`flex justify-between gap-2 ${subtitle || badgeText ? "items-start" : "items-center"}`}
          >
            <div class={`flex items-center gap-2.5 min-w-0 flex-1 ${headerLtr ? "text-left" : "text-start"}`}>
              {icon && <IosTile color={iconColor} icon={icon} size={15} />}
              <div class="min-w-0 flex-1 space-y-0.5">
                {badgeText && (
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full badge-accent text-[10px] font-semibold truncate max-w-full">
                    {badgeText}
                  </span>
                )}
                <div dir="auto" class="font-bold text-[13px] leading-snug truncate">{title}</div>
                {subtitle && (
                  <div class={`text-[11px] text-[var(--text-secondary)] truncate ${headerLtr ? "text-left" : "text-start"}`}>
                    <bdi>{subtitle}</bdi>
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
                class="w-9 h-9 rounded-full badge-muted flex items-center justify-center shrink-0"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
        <div
          class="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar space-y-3.5 select-text"
          style={{ overflowAnchor: "none" }}
        >
          {children}
        </div>
        {footer && <div class="shrink-0 pt-3">{footer}</div>}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

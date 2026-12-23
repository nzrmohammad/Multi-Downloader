import { useEffect, useRef } from "preact/hooks";
import { acquireBodyScrollLock, bindTelegramBackButton } from "../lib/telegram";

/** Shared modal accessibility & Telegram lifecycle (Escape, scroll lock, BackButton). */
export function useModalLifecycle(open: boolean, onClose: () => void, busy = false) {
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  onCloseRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !busyRef.current) onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const releaseScroll = acquireBodyScrollLock();
    const unbindBack = bindTelegramBackButton(() => {
      if (!busyRef.current) onCloseRef.current();
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseScroll();
      unbindBack();
    };
  }, [open]);
}

import { useRef, useState } from "preact/hooks";

export interface ToastState {
  msg: string;
  isError?: boolean;
}

export function useToast(durationMs = 3500) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);

  function notify(msg: string, isError = false) {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setToast({ msg, isError });
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setToast(null);
    }, durationMs);
  }

  return { toast, notify };
}

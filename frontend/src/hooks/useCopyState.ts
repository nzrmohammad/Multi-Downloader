import { useEffect, useRef, useState } from "preact/hooks";
import { copyToClipboard } from "../lib/clipboard";

/** Manages transient "copied" feedback state with automatic timer cleanup. */
export function useCopyState<T extends string | number = string>(resetMs = 1600) {
  const [copiedKey, setCopiedKey] = useState<T | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copy(text: string, key: T = "default" as T): Promise<boolean> {
    const ok = await copyToClipboard(text);
    setCopiedKey(key);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, resetMs);
    return ok;
  }

  return {
    copiedKey,
    copied: copiedKey !== null,
    isCopied: (key: T = "default" as T) => copiedKey === key,
    copy,
  };
}

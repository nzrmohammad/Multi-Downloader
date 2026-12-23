import { useEffect, useRef, useState } from "preact/hooks";
import { fmtToman } from "../lib/format";

interface Props {
  value: number;
  durationMs?: number;
  format?: (n: number) => string;
}

export function AnimatedNumber({ value, durationMs = 420, format }: Props) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const start = prevRef.current;
    const end = value;
    prevRef.current = end;
    if (start === end) {
      setDisplay(end);
      return;
    }
    const reduced =
      typeof document !== "undefined" && document.documentElement.classList.contains("reduce-motion");
    if (reduced || durationMs <= 0) {
      setDisplay(end);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      const eased = 1 - (1 - p) ** 3;
      setDisplay(start + (end - start) * eased);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(end);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  const rounded = Math.round(display);
  return <>{format ? format(rounded) : fmtToman(rounded, "en")}</>;
}

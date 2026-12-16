import { useEffect, useState } from "preact/hooks";
import { ArrowUp } from "lucide-preact";
import { hapticImpact } from "../lib/telegram";

export function ScrollTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 360);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => {
        hapticImpact("light");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
      aria-label="Back to top"
      class="fixed scroll-fab-pos end-4 z-20 ios-glass-pill w-10 h-10 flex items-center justify-center text-[var(--accent)] anim-pop transition active:scale-95"
    >
      <ArrowUp size={17} strokeWidth={2.4} />
    </button>
  );
}

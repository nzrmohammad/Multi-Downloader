import type { Lang } from "../lib/i18n";

interface Props {
  lang: Lang;
  class?: string;
}

/** Crisp SVG country flags so Desktop Telegram renders IR/US cleanly without emoji-font fallback letters. */
export function LanguageFlag({ lang, class: extraClass = "" }: Props) {
  if (lang === "fa") {
    return (
      <svg
        viewBox="0 0 24 16"
        aria-hidden="true"
        class={`w-5 h-3.5 rounded-[3px] shrink-0 ring-1 ring-[var(--border-subtle)] ${extraClass}`}
      >
        <rect width="24" height="5.33" y="0" fill="#239F40" />
        <rect width="24" height="5.34" y="5.33" fill="#FFFFFF" />
        <rect width="24" height="5.33" y="10.67" fill="#DA0000" />
        <circle cx="12" cy="8" r="1.55" fill="none" stroke="#DA0000" strokeWidth="0.9" />
        <path d="M12 6.2v3.6M10.7 7.1c.2 1.2.7 1.7 1.3 1.7s1.1-.5 1.3-1.7" fill="none" stroke="#DA0000" strokeWidth="0.7" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 16"
      aria-hidden="true"
      class={`w-5 h-3.5 rounded-[3px] shrink-0 ring-1 ring-[var(--border-subtle)] ${extraClass}`}
    >
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect width="24" height="2.3" y="0" fill="#B22234" />
      <rect width="24" height="2.3" y="4.6" fill="#B22234" />
      <rect width="24" height="2.3" y="9.2" fill="#B22234" />
      <rect width="24" height="2.2" y="13.8" fill="#B22234" />
      <rect width="10.5" height="9.2" x="0" y="0" fill="#3C3B6E" />
      <circle cx="2.5" cy="2.3" r="0.65" fill="#FFFFFF" />
      <circle cx="5.2" cy="2.3" r="0.65" fill="#FFFFFF" />
      <circle cx="7.9" cy="2.3" r="0.65" fill="#FFFFFF" />
      <circle cx="3.8" cy="4.6" r="0.65" fill="#FFFFFF" />
      <circle cx="6.6" cy="4.6" r="0.65" fill="#FFFFFF" />
      <circle cx="2.5" cy="6.9" r="0.65" fill="#FFFFFF" />
      <circle cx="5.2" cy="6.9" r="0.65" fill="#FFFFFF" />
      <circle cx="7.9" cy="6.9" r="0.65" fill="#FFFFFF" />
    </svg>
  );
}

interface Props {
  title: string;
  subtitle?: string;
}

export function EmptyStateIllustration({ title, subtitle }: Props) {
  return (
    <div class="glass-card rounded-3xl py-8 px-5 flex flex-col items-center justify-center text-center gap-2.5">
      <svg viewBox="0 0 96 72" class="w-24 h-18 opacity-90" aria-hidden="true">
        <rect x="14" y="14" width="68" height="44" rx="12" fill="var(--accent-soft)" stroke="var(--accent-border)" stroke-width="1.5" />
        <rect x="24" y="26" width="22" height="20" rx="6" fill="var(--gauge-track)" />
        <rect x="52" y="28" width="20" height="5" rx="2.5" fill="var(--accent)" opacity="0.55" />
        <rect x="52" y="38" width="14" height="4" rx="2" fill="var(--text-secondary)" opacity="0.35" />
        <circle cx="78" cy="16" r="6" fill="var(--status-info-soft)" stroke="var(--accent)" stroke-width="1.2" />
      </svg>
      <div class="text-xs font-bold text-[var(--text-primary)]">{title}</div>
      {subtitle && <div class="text-[11px] text-[var(--text-secondary)] max-w-[240px] leading-relaxed">{subtitle}</div>}
    </div>
  );
}

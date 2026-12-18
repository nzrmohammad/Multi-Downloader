interface Props {
  size?: number;
  withConfetti?: boolean;
}

const CONFETTI_OFFSETS = [
  { dx: "-26px", dy: "-18px", color: "var(--accent)" },
  { dx: "26px", dy: "-16px", color: "var(--status-success)" },
  { dx: "-20px", dy: "16px", color: "var(--status-warning)" },
  { dx: "22px", dy: "14px", color: "var(--tile-violet)" },
  { dx: "0px", dy: "-26px", color: "var(--brand-ig)" },
  { dx: "-30px", dy: "0px", color: "var(--status-info)" },
];

export function SuccessCheck({ size = 40, withConfetti = true }: Props) {
  return (
    <div class="relative inline-flex items-center justify-center" style={{ width: size, height: size }} aria-hidden="true">
      {withConfetti &&
        CONFETTI_OFFSETS.map((dot, idx) => (
          <span
            key={idx}
            class="confetti-dot"
            style={{
              backgroundColor: dot.color,
              "--dx": dot.dx,
              "--dy": dot.dy,
              animationDelay: `${idx * 35}ms`,
            }}
          />
        ))}
      <svg viewBox="0 0 40 40" width={size} height={size}>
        <circle cx="20" cy="20" r="17" fill="var(--status-success-soft)" stroke="var(--status-success)" stroke-width="2" />
        <path
          d="M12.5 20.5l5 5 10-11"
          fill="none"
          stroke="var(--status-success)"
          stroke-width="2.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="check-draw-path"
        />
      </svg>
    </div>
  );
}

import type { ComponentChildren } from "preact";
import type { LucideIcon } from "lucide-preact";
import { IosTile, type IosTileColor } from "../IosTile";

export { PlatformLogoBarChart, type LogoBarItem } from "../library/LibraryReportsSection";

export const DASHBOARD_PALETTE = [
  "var(--accent)",
  "var(--tile-violet)",
  "var(--status-success)",
  "var(--status-warning)",
  "var(--brand-ig)",
  "var(--status-info)",
  "var(--status-danger)",
] as const;

interface CardProps {
  title: string;
  icon: LucideIcon;
  color: IosTileColor;
  rightSlot?: ComponentChildren;
  children: ComponentChildren;
}

export function DashboardChartCard({ title, icon, color, rightSlot, children }: CardProps) {
  return (
    <div class="glass-card rounded-3xl p-3.5 space-y-2.5">
      <div class="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div class="flex items-center gap-2 min-w-0">
          <IosTile color={color} icon={icon} size={14} compact />
          <h3 class="font-bold text-xs truncate">{title}</h3>
        </div>
        {rightSlot && <div class="shrink-0">{rightSlot}</div>}
      </div>
      {children}
    </div>
  );
}

interface EmptyOverlayProps {
  icon: LucideIcon;
  color: IosTileColor;
  message: string;
}

export function ChartEmptyState({ icon, color, message }: EmptyOverlayProps) {
  return (
    <div class="py-7 flex flex-col items-center justify-center gap-2 text-center">
      <IosTile color={color} icon={icon} size={16} />
      <p class="text-[11px] text-[var(--text-secondary)]">{message}</p>
    </div>
  );
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

interface AreaTrendProps {
  points: { label: string; value: number }[];
  strokeColor?: string;
  formatTick?: (v: number) => string;
  emptyIcon: LucideIcon;
  emptyColor: IosTileColor;
  emptyText: string;
  gradId: string;
  maxLabels?: number;
}

export function AreaTrendChart({
  points,
  strokeColor = "var(--accent)",
  formatTick = (v) => String(Math.round(v)),
  emptyIcon,
  emptyColor,
  emptyText,
  gradId,
  maxLabels = 7,
}: AreaTrendProps) {
  const hasData = points.some((p) => p.value > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const w = 320;
  const h = 148;
  const padL = 44;
  const padR = 16;
  const padT = 12;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const niceMax = maxVal * 1.12;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
    const y = padT + plotH - (p.value / niceMax) * plotH;
    return { x, y, ...p };
  });

  const lineD = buildSmoothPath(coords);
  const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = Math.max(1, Math.ceil(points.length / maxLabels));

  return (
    <div dir="ltr" class="w-full overflow-hidden">
      <svg viewBox={`0 0 ${w} ${h}`} class="w-full h-auto block select-none">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color={strokeColor} stop-opacity="0.34" />
            <stop offset="100%" stop-color={strokeColor} stop-opacity="0.02" />
          </linearGradient>
        </defs>

        {gridTicks.map((t) => {
          const gy = padT + plotH - t * plotH;
          const val = t * niceMax;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={gy}
                x2={w - padR}
                y2={gy}
                stroke="var(--gauge-track)"
                stroke-width="0.7"
                stroke-dasharray={t === 0 ? undefined : "2.5 2.5"}
              />
              <text
                x={padL - 5}
                y={gy + 3}
                text-anchor="end"
                fill="var(--text-secondary)"
                font-size="8.5"
              >
                {formatTick(val)}
              </text>
            </g>
          );
        })}

        <path d={areaD} fill={`url(#${gradId})`} />
        <path d={lineD} fill="none" stroke={strokeColor} stroke-width="2.2" stroke-linecap="round" />

        {coords.length <= 12 &&
          coords.map((pt) => (
            <circle
              key={pt.label}
              cx={pt.x}
              cy={pt.y}
              r="3"
              fill={strokeColor}
              stroke="var(--bg-surface)"
              stroke-width="1.2"
            >
              <title>{`${pt.label}: ${formatTick(pt.value)}`}</title>
            </circle>
          ))}

        {coords.map((pt, idx) => {
          const isLast = idx === coords.length - 1;
          const minGap = Math.max(2, Math.ceil(labelStep / 2));
          const show = isLast || (idx % labelStep === 0 && coords.length - 1 - idx >= minGap);
          if (!show) return null;
          return (
            <text
              key={`lbl-${pt.label}`}
              x={pt.x}
              y={h - 6}
              text-anchor={isLast && coords.length > 1 ? "end" : "middle"}
              fill="var(--text-secondary)"
              font-size="8.5"
            >
              {pt.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

interface DonutProps {
  items: { label: string; value: number; hint?: string }[];
  emptyIcon: LucideIcon;
  emptyColor: IosTileColor;
  emptyText: string;
}

export function DonutShareChart({ items, emptyIcon, emptyColor, emptyText }: DonutProps) {
  const positive = items.filter((i) => i.value > 0);
  const total = positive.reduce((s, i) => s + i.value, 0);
  if (total <= 0) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const r = 40;
  const circ = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div class="space-y-3 py-1">
      <div class="flex justify-center">
        <svg viewBox="0 0 120 120" class="w-32 h-32 -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--gauge-track)" stroke-width="16" />
          {positive.map((item, idx) => {
            const frac = item.value / total;
            const dash = frac * circ;
            const dashOffset = -offsetAcc;
            offsetAcc += dash;
            const color = DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length];
            return (
              <circle
                key={`${item.label}-${idx}`}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={color}
                stroke-width="16"
                stroke-dasharray={`${dash.toFixed(2)} ${(circ - dash).toFixed(2)}`}
                stroke-dashoffset={dashOffset.toFixed(2)}
              >
                <title>{`${item.label}: ${Math.round(frac * 100)}%`}</title>
              </circle>
            );
          })}
        </svg>
      </div>

      <div class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[10.5px]">
        {positive.map((item, idx) => {
          const pct = Math.round((item.value / total) * 100);
          const color = DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length];
          return (
            <div key={`${item.label}-lg-${idx}`} class="inline-flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
              <span class="font-semibold">{item.label}</span>
              <span class="text-[var(--text-secondary)] tabular-nums">({pct}%)</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface BarChartProps {
  bars: { label: string; value: number; highlight?: boolean }[];
  barColor?: string;
  highlightColor?: string;
  formatTick?: (v: number) => string;
  emptyIcon: LucideIcon;
  emptyColor: IosTileColor;
  emptyText: string;
  labelStep?: number;
  rotateLabels?: boolean;
}

export function VerticalBarChart({
  bars,
  barColor = "var(--accent)",
  highlightColor = "var(--status-warning)",
  formatTick = (v) => String(Math.round(v)),
  emptyIcon,
  emptyColor,
  emptyText,
  labelStep = 1,
  rotateLabels = false,
}: BarChartProps) {
  const hasData = bars.some((b) => b.value > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const w = 320;
  const h = rotateLabels ? 174 : 148;
  const padL = 44;
  const padR = 10;
  const padT = 10;
  const padB = rotateLabels ? 46 : 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(1, ...bars.map((b) => b.value));
  const niceMax = maxVal * 1.12;
  const slotW = plotW / Math.max(1, bars.length);
  const barW = Math.max(4, Math.min(22, slotW * 0.68));
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div dir="ltr" class="w-full overflow-hidden">
      <svg viewBox={`0 0 ${w} ${h}`} class="w-full h-auto block select-none">
        {gridTicks.map((t) => {
          const gy = padT + plotH - t * plotH;
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={gy}
                x2={w - padR}
                y2={gy}
                stroke="var(--gauge-track)"
                stroke-width="0.65"
                stroke-dasharray={t === 0 ? undefined : "2.5 2.5"}
              />
              <text
                x={padL - 5}
                y={gy + 3}
                text-anchor="end"
                fill="var(--text-secondary)"
                font-size="8"
              >
                {formatTick(t * niceMax)}
              </text>
            </g>
          );
        })}

        {bars.map((b, idx) => {
          const bh = Math.max(b.value > 0 ? 3 : 0, (b.value / niceMax) * plotH);
          const bx = padL + idx * slotW + (slotW - barW) / 2;
          const by = padT + plotH - bh;
          const showLabel = idx % labelStep === 0;
          const cx = bx + barW / 2;
          const ly = padT + plotH + 12;
          return (
            <g key={`${b.label}-${idx}`}>
              {bh > 0 && (
                <rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={bh}
                  rx="3"
                  fill={b.highlight ? highlightColor : barColor}
                >
                  <title>{`${b.label}: ${formatTick(b.value)}`}</title>
                </rect>
              )}
              {showLabel && (
                <text
                  x={cx}
                  y={ly}
                  text-anchor={rotateLabels ? "end" : "middle"}
                  transform={rotateLabels ? `rotate(-34 ${cx} ${ly})` : undefined}
                  fill="var(--text-secondary)"
                  font-size="8"
                >
                  {b.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface DualSeriesProps {
  points: { label: string; a: number; b: number }[];
  labelA: string;
  labelB: string;
  emptyIcon: LucideIcon;
  emptyColor: IosTileColor;
  emptyText: string;
}

export function DualTrendChart({ points, labelA, labelB, emptyIcon, emptyColor, emptyText }: DualSeriesProps) {
  const hasData = points.some((p) => p.a > 0 || p.b > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.a, p.b)));

  return (
    <div dir="ltr" class="pt-2 space-y-1.5">
      <div class="flex items-end gap-2 h-28 px-1 border-b border-[var(--border-subtle)] pb-1">
        {points.map((pt) => {
          const hA = pt.a > 0 ? Math.max(8, Math.round((pt.a / maxVal) * 100)) : 2;
          const hB = pt.b > 0 ? Math.max(8, Math.round((pt.b / maxVal) * 100)) : 2;
          return (
            <div key={pt.label} class="flex-1 flex flex-col items-center gap-1 h-full justify-end">
              <div class="w-full flex items-end justify-center gap-1 h-full">
                <div
                  class="w-2.5 rounded-t-md transition-all"
                  style={{ height: `${hA}%`, backgroundColor: "var(--status-success)", opacity: pt.a > 0 ? 1 : 0.2 }}
                  title={`${pt.label} · ${labelA}: ${pt.a}`}
                />
                <div
                  class="w-2.5 rounded-t-md transition-all"
                  style={{ height: `${hB}%`, backgroundColor: "var(--status-info)", opacity: pt.b > 0 ? 1 : 0.2 }}
                  title={`${pt.label} · ${labelB}: ${pt.b}`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div class="flex items-center justify-between px-1">
        {points.map((pt) => (
          <span key={`dl-${pt.label}`} class="flex-1 text-center text-[9px] text-[var(--text-secondary)] tabular-nums">
            {pt.label}
          </span>
        ))}
      </div>
    </div>
  );
}

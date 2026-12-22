import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { LucideIcon } from "lucide-preact";
import { IosTile, type IosTileColor } from "../IosTile";
import { hapticImpact } from "../../lib/telegram";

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
    <div class="glass-card rounded-3xl p-4 space-y-3">
      <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
        <div class="flex items-center gap-2 min-w-0">
          <IosTile color={color} icon={icon} size={13} compact solid />
          <h3 class="font-extrabold text-[12.5px] truncate">{title}</h3>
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
      <IosTile color={color} icon={icon} size={16} solid />
      <p class="text-[11px] text-[var(--text-secondary)] font-semibold">{message}</p>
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
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const hasData = points.some((p) => p.value > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const w = 320;
  const h = 152;
  const padL = 44;
  const padR = 14;
  const padT = 14;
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
  const activePt = selectedIdx !== null && coords[selectedIdx] ? coords[selectedIdx] : null;
  const tooltipOnRight = selectedIdx !== null && selectedIdx < coords.length / 2;

  return (
    <div
      dir="ltr"
      class="relative w-full overflow-hidden"
      onClick={() => {
        if (selectedIdx !== null) setSelectedIdx(null);
      }}
    >
      {activePt && (
        <div
          dir="rtl"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedIdx(null);
          }}
          class={`absolute top-1 z-20 rounded-2xl glass-card px-2.5 py-1.5 text-[10.5px] shadow-lg anim-pop pointer-events-auto ${
            tooltipOnRight ? "right-2" : "left-12"
          }`}
          style={{ background: "var(--bg-modal)" }}
        >
          <div class="flex items-center gap-2 tabular-nums whitespace-nowrap">
            <span dir="ltr" class="font-bold text-[var(--text-secondary)]">{activePt.label}</span>
            <span dir="ltr" class="font-extrabold" style={{ color: strokeColor }}>
              {formatTick(activePt.value)}
            </span>
          </div>
        </div>
      )}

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

        {activePt && (
          <line
            x1={activePt.x}
            y1={padT}
            x2={activePt.x}
            y2={padT + plotH}
            stroke={strokeColor}
            stroke-width="1"
            stroke-dasharray="3 3"
            opacity="0.6"
          />
        )}

        <path d={areaD} fill={`url(#${gradId})`} />
        <path d={lineD} fill="none" stroke={strokeColor} stroke-width="2.4" stroke-linecap="round" />

        {coords.map((pt, idx) => {
          const isActive = selectedIdx === idx;
          const hitW = coords.length === 1 ? plotW : Math.max(10, plotW / coords.length);
          return (
            <g key={`${pt.label}-${idx}`}>
              {(coords.length <= 12 || isActive) && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 3}
                  fill={strokeColor}
                  stroke="var(--bg-card)"
                  stroke-width={isActive ? 2 : 1.2}
                />
              )}
              <rect
                x={pt.x - hitW / 2}
                y={padT}
                width={hitW}
                height={plotH}
                fill="transparent"
                class={pt.value > 0 ? "cursor-pointer" : "cursor-default"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (pt.value <= 0) {
                    setSelectedIdx(null);
                    return;
                  }
                  hapticImpact("light");
                  setSelectedIdx(isActive ? null : idx);
                }}
              />
            </g>
          );
        })}

        {coords.map((pt, idx) => {
          const isLast = idx === coords.length - 1;
          const minGap = Math.max(2, Math.ceil(labelStep / 2));
          const show = isLast || (idx % labelStep === 0 && coords.length - 1 - idx >= minGap);
          if (!show) return null;
          return (
            <text
              key={`lbl-${pt.label}-${idx}`}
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
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const positive = items.filter((i) => i.value > 0);
  const total = positive.reduce((s, i) => s + i.value, 0);
  if (total <= 0) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const r = 42;
  const circ = 2 * Math.PI * r;
  let offsetAcc = 0;
  const focused = activeIdx !== null && positive[activeIdx] ? positive[activeIdx] : null;
  const focusedPct = focused ? Math.round((focused.value / total) * 100) : 100;

  return (
    <div class="space-y-3 py-1">
      <div class="relative flex justify-center items-center">
        <svg viewBox="0 0 120 120" class="w-36 h-36 -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--gauge-track)" stroke-width="15" />
          {positive.map((item, idx) => {
            const frac = item.value / total;
            const dash = frac * circ;
            const dashOffset = -offsetAcc;
            offsetAcc += dash;
            const color = DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length];
            const isSel = activeIdx === idx;
            return (
              <circle
                key={`${item.label}-${idx}`}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={color}
                stroke-width={isSel ? "18" : "15"}
                stroke-dasharray={`${dash.toFixed(2)} ${(circ - dash).toFixed(2)}`}
                stroke-dashoffset={dashOffset.toFixed(2)}
                opacity={activeIdx !== null && !isSel ? 0.35 : 1}
                class="transition-all cursor-pointer"
                onClick={() => {
                  hapticImpact("light");
                  setActiveIdx(isSel ? null : idx);
                }}
              />
            );
          })}
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-8 text-center">
          <span class="text-base font-black tabular-nums leading-none">
            {focused ? `${focusedPct}%` : positive.length}
          </span>
          <span class="text-[9.5px] font-bold text-[var(--text-secondary)] truncate max-w-full mt-1">
            {focused ? focused.label : "دسته فعال"}
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-center gap-1.5 text-[10.5px]">
        {positive.map((item, idx) => {
          const pct = Math.round((item.value / total) * 100);
          const color = DASHBOARD_PALETTE[idx % DASHBOARD_PALETTE.length];
          const isSel = activeIdx === idx;
          return (
            <button
              key={`${item.label}-lg-${idx}`}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setActiveIdx(isSel ? null : idx);
              }}
              class={`px-2 py-0.5 rounded-full inline-flex items-center gap-1.5 transition ${
                isSel ? "badge-accent shadow-sm" : "badge-muted opacity-90 hover:opacity-100"
              }`}
            >
              <span class="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
              <span class="font-bold truncate max-w-[110px]">{item.label}</span>
              <span class="opacity-75 tabular-nums">{pct}%</span>
            </button>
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
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const hasData = bars.some((b) => b.value > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const w = 320;
  const h = rotateLabels ? 174 : 150;
  const padL = 44;
  const padR = 10;
  const padT = 14;
  const padB = rotateLabels ? 46 : 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(1, ...bars.map((b) => b.value));
  const niceMax = maxVal * 1.12;
  const slotW = plotW / Math.max(1, bars.length);
  const barW = Math.max(4, Math.min(22, slotW * 0.68));
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const activeBar = selectedIdx !== null && bars[selectedIdx] && bars[selectedIdx].value > 0 ? bars[selectedIdx] : null;
  const tooltipOnRight = selectedIdx !== null && selectedIdx < bars.length / 2;

  return (
    <div
      dir="ltr"
      class="relative w-full overflow-hidden"
      onClick={() => {
        if (selectedIdx !== null) setSelectedIdx(null);
      }}
    >
      {activeBar && (
        <div
          dir="rtl"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedIdx(null);
          }}
          class={`absolute top-1 z-20 rounded-2xl glass-card px-2.5 py-1.5 text-[10.5px] shadow-lg anim-pop ${
            tooltipOnRight ? "right-2" : "left-12"
          }`}
          style={{ background: "var(--bg-modal)" }}
        >
          <div class="flex items-center gap-2 tabular-nums whitespace-nowrap">
            <span dir="ltr" class="font-bold text-[var(--text-secondary)]">{activeBar.label}</span>
            <span
              dir="ltr"
              class="font-extrabold"
              style={{ color: activeBar.highlight ? highlightColor : barColor }}
            >
              {formatTick(activeBar.value)}
            </span>
          </div>
        </div>
      )}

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
          const bh = Math.max(b.value > 0 ? 4 : 0, (b.value / niceMax) * plotH);
          const bx = padL + idx * slotW + (slotW - barW) / 2;
          const by = padT + plotH - bh;
          const showLabel = idx % labelStep === 0;
          const cx = bx + barW / 2;
          const ly = padT + plotH + 12;
          const isActive = selectedIdx === idx && b.value > 0;
          return (
            <g key={`${b.label}-${idx}`}>
              <rect
                x={padL + idx * slotW}
                y={padT}
                width={slotW}
                height={plotH}
                fill="transparent"
                class={b.value > 0 ? "cursor-pointer" : "cursor-default"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (b.value <= 0) {
                    setSelectedIdx(null);
                    return;
                  }
                  hapticImpact("light");
                  setSelectedIdx(isActive ? null : idx);
                }}
              />
              {bh > 0 && (
                <rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={bh}
                  rx="4"
                  fill={b.highlight ? highlightColor : barColor}
                  opacity={selectedIdx !== null && !isActive ? 0.45 : 1}
                  stroke={isActive ? "var(--text-primary)" : undefined}
                  stroke-width={isActive ? "1.2" : undefined}
                  class="pointer-events-none transition-opacity"
                />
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
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const hasData = points.some((p) => p.a > 0 || p.b > 0);
  if (!hasData) {
    return <ChartEmptyState icon={emptyIcon} color={emptyColor} message={emptyText} />;
  }

  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.a, p.b)));
  const activePt = selectedIdx !== null && points[selectedIdx] ? points[selectedIdx] : null;
  const tooltipOnRight = selectedIdx !== null && selectedIdx < points.length / 2;

  return (
    <div
      dir="ltr"
      class="relative pt-2 space-y-1.5"
      onClick={() => {
        if (selectedIdx !== null) setSelectedIdx(null);
      }}
    >
      {activePt && (
        <div
          dir="rtl"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedIdx(null);
          }}
          class={`absolute top-0 z-20 rounded-2xl glass-card px-2.5 py-1.5 text-[10px] shadow-lg anim-pop space-y-0.5 ${
            tooltipOnRight ? "right-1" : "left-1"
          }`}
          style={{ background: "var(--bg-modal)" }}
        >
          <div dir="ltr" class="font-bold text-[var(--text-secondary)]">{activePt.label}</div>
          <div class="flex items-center justify-between gap-2 tabular-nums">
            <span class="text-status-success font-bold">{labelA}: {activePt.a}</span>
            <span class="text-status-info font-bold">{labelB}: {activePt.b}</span>
          </div>
        </div>
      )}

      <div class="flex items-end gap-2 h-32 px-1 border-b border-[var(--border-subtle)] pb-1">
        {points.map((pt, idx) => {
          const hasAny = pt.a > 0 || pt.b > 0;
          const hA = pt.a > 0 ? Math.max(8, Math.round((pt.a / maxVal) * 100)) : 2;
          const hB = pt.b > 0 ? Math.max(8, Math.round((pt.b / maxVal) * 100)) : 2;
          const isSel = selectedIdx === idx;
          return (
            <button
              key={pt.label}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (!hasAny) {
                  setSelectedIdx(null);
                  return;
                }
                hapticImpact("light");
                setSelectedIdx(isSel ? null : idx);
              }}
              class={`flex-1 flex flex-col items-center gap-1 h-full justify-end transition ${
                selectedIdx !== null && !isSel ? "opacity-45" : "opacity-100"
              } ${hasAny ? "cursor-pointer" : "cursor-default"}`}
            >
              <div class="w-full flex items-end justify-center gap-1 h-full">
                <div
                  class="w-3 rounded-t-md transition-all"
                  style={{ height: `${hA}%`, backgroundColor: "var(--status-success)", opacity: pt.a > 0 ? 1 : 0.2 }}
                />
                <div
                  class="w-3 rounded-t-md transition-all"
                  style={{ height: `${hB}%`, backgroundColor: "var(--status-info)", opacity: pt.b > 0 ? 1 : 0.2 }}
                />
              </div>
            </button>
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

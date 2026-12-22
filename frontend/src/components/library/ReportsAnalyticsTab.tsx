import { useState } from "preact/hooks";
import {
  Activity,
  Award,
  BarChart3,
  Flame,
  Gift,
  Moon,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Trophy,
  Zap,
} from "lucide-preact";
import { BadgeCard } from "../BadgeCard";
import { IosTile } from "../IosTile";
import { fmtBytes } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type {
  MePayload,
  ReportsHubPeakBucket,
  ReportsHubTimeOfDayItem,
  UserReportPayload,
  UserReportsHubPayload,
  WheelQuestItem,
} from "../../types";

type PeakRange = "today" | "yesterday" | "combined";
type LeaderPeriod = "daily" | "yesterday" | "7d" | "30d" | "monthly";

interface Props {
  hub: UserReportsHubPayload;
  userReport: UserReportPayload | null;
  me: MePayload | null;
  weeklyQuests?: WheelQuestItem[];
  lang: Lang;
}

const TOD_META = {
  night: { labelFa: "بامداد", labelEn: "Night", range: "00-06", icon: Moon, color: "indigo" as const },
  morning: { labelFa: "صبح", labelEn: "Morning", range: "06-12", icon: Sunrise, color: "amber" as const },
  afternoon: { labelFa: "عصر", labelEn: "Afternoon", range: "12-18", icon: Sun, color: "amber" as const },
  evening: { labelFa: "شب", labelEn: "Evening", range: "18-24", icon: Sunset, color: "pink" as const },
};

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function PeakAreaChart({ bucket, lang }: { bucket: ReportsHubPeakBucket; lang: Lang }) {
  const hasData = bucket.series.some((p) => p.count > 0 || p.bytes > 0);
  if (!hasData) {
    return (
      <div class="inset-box rounded-2xl py-8 px-4 text-center space-y-2">
        <div class="flex justify-center">
          <IosTile color="blue" icon={BarChart3} size={18} />
        </div>
        <div class="text-xs font-bold text-[var(--text-primary)]">
          {lang === "en" ? "No peak activity recorded yet" : "داده‌ای برای ساعات اوج مصرف ثبت نشده است"}
        </div>
        <div class="text-[10.5px] text-[var(--text-secondary)]">
          {lang === "en"
            ? "Activity appears automatically after your downloads."
            : "با انجام دانلود، نمودار ساعتی به‌صورت خودکار پر می‌شود."}
        </div>
      </div>
    );
  }

  const useBytes = bucket.series.some((p) => p.bytes > 0);
  const vals = bucket.series.map((p) => (useBytes ? p.bytes : p.count));
  const maxVal = Math.max(1, ...vals);
  const w = 320;
  const h = 132;
  const padL = 6;
  const padR = 6;
  const padT = 14;
  const padB = 8;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const pts = vals.map((v, i) => ({
    x: padL + (i / 23) * innerW,
    y: padT + innerH - (v / maxVal) * innerH,
  }));
  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${h - padB} L ${pts[0].x} ${h - padB} Z`;
  const tickLabels = [0, 4, 8, 12, 16, 20, 22];

  return (
    <div dir="ltr" class="space-y-1.5">
      <div class="flex items-stretch gap-2">
        <div class="flex flex-col justify-between text-[9px] text-[var(--text-secondary)] tabular-nums pb-1 pt-2 shrink-0 w-10 text-right">
          <span>{useBytes ? fmtBytes(maxVal) : maxVal}</span>
          <span>{useBytes ? fmtBytes(Math.round(maxVal / 2)) : Math.round(maxVal / 2)}</span>
          <span>{useBytes ? "0 B" : "0"}</span>
        </div>
        <div class="flex-1 min-w-0">
          <svg viewBox={`0 0 ${w} ${h}`} class="w-full h-32 overflow-visible" role="img" aria-label="Peak hours chart">
            <defs>
              <linearGradient id="mpPeakGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.4" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1={padL} y1={padT} x2={w - padR} y2={padT} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <line x1={padL} y1={padT + innerH / 2} x2={w - padR} y2={padT + innerH / 2} stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="var(--border-subtle)" />
            <path d={areaPath} fill="url(#mpPeakGrad)" />
            <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            {pts.map((pt, idx) =>
              vals[idx] > 0 ? (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={bucket.series[idx].label === bucket.peak_label ? 3.5 : 2}
                  fill={bucket.series[idx].label === bucket.peak_label ? "var(--status-warning)" : "var(--bg-card)"}
                  stroke={bucket.series[idx].label === bucket.peak_label ? "var(--status-warning)" : "var(--accent)"}
                  strokeWidth="1.6"
                />
              ) : null,
            )}
          </svg>
          <div class="flex items-center justify-between text-[9px] text-[var(--text-secondary)] tabular-nums px-0.5 mt-0.5">
            {tickLabels.map((hr) => (
              <span key={hr}>{`${String(hr).padStart(2, "0")}:00`}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReportsAnalyticsTab({ hub, userReport, me, weeklyQuests = [], lang }: Props) {
  const [peakRange, setPeakRange] = useState<PeakRange>("yesterday");
  const [leaderPeriod, setLeaderPeriod] = useState<LeaderPeriod>("7d");

  const { analytics } = hub;
  const activePeak = analytics.peak_hours[peakRange];
  const activeTod: ReportsHubTimeOfDayItem[] = analytics.time_of_day[peakRange];
  const activeLb = analytics.leaderboard[leaderPeriod];
  const maxLbBytes = Math.max(1, ...activeLb.entries.map((e) => e.bytes || e.count));
  const useLbBytes = activeLb.entries.some((e) => e.bytes > 0);
  const f = analytics.forecast;

  return (
    <div class="space-y-3 anim-fade-up">
      {/* My Gifts & Streaks Card (Remna Hub Image 3 style) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="pink" icon={Gift} size={14} />
            <span class="font-extrabold text-xs truncate">
              {lang === "en" ? "My Rewards & Activity" : "هدایا و دستاوردهای من"}
            </span>
          </div>
          <span class="badge-success px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0">
            {f.success_rate_pct}% {lang === "en" ? "success" : "موفق"}
          </span>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="inset-box rounded-2xl p-2.5 text-center space-y-0.5">
            <div class="text-[9.5px] text-[var(--text-secondary)]">
              {lang === "en" ? "Bonus DL" : "دانلود اضافه"}
            </div>
            <div dir="ltr" class="text-xs font-extrabold text-[var(--accent)] tabular-nums">
              {f.extra_quota_balance}
            </div>
          </div>
          <div class="inset-box rounded-2xl p-2.5 text-center space-y-0.5">
            <div class="text-[9.5px] text-[var(--text-secondary)]">
              {lang === "en" ? "Total Volume" : "حجم کل"}
            </div>
            <div dir="ltr" class="text-xs font-extrabold text-status-success tabular-nums">
              {f.all_time_bytes > 0 ? fmtBytes(f.all_time_bytes) : "—"}
            </div>
          </div>
          <div class="inset-box rounded-2xl p-2.5 text-center space-y-0.5">
            <div class="text-[9.5px] text-[var(--text-secondary)]">
              {lang === "en" ? "All Jobs" : "کل دانلودها"}
            </div>
            <div dir="ltr" class="text-xs font-extrabold text-status-warning tabular-nums">
              {f.all_time_count}
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 text-[11px]">
          <div class="inset-box rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 font-bold text-[var(--text-secondary)]">
              <Flame size={13} class="text-status-warning shrink-0" />
              <span>{lang === "en" ? "Streak" : "تداوم روزانه"}</span>
            </span>
            <span class="font-extrabold tabular-nums">
              {f.streak_days} {lang === "en" ? "d" : "روز"}
            </span>
          </div>
          <div class="inset-box rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 font-bold text-[var(--text-secondary)]">
              <Trophy size={13} class="text-status-info shrink-0" />
              <span>{lang === "en" ? "Best" : "بهترین رکورد"}</span>
            </span>
            <span class="font-extrabold tabular-nums">
              {f.streak_best} {lang === "en" ? "d" : "روز"}
            </span>
          </div>
        </div>

        {analytics.cache_savings && (
          <div class="inset-box rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span class="inline-flex items-center gap-1.5 font-bold text-status-success min-w-0">
              <Zap size={13} class="shrink-0" />
              <span class="truncate">
                {lang === "en" ? "Instant Cache Savings" : "صرفه‌جویی از کش آنی"}
              </span>
            </span>
            <span dir="ltr" class="font-extrabold tabular-nums text-status-success shrink-0">
              {analytics.cache_savings.cached_count}× ({fmtBytes(analytics.cache_savings.saved_bytes)})
            </span>
          </div>
        )}

        {weeklyQuests.length > 0 && (
          <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <div class="flex items-center justify-between text-[11px] font-bold">
              <span class="flex items-center gap-1.5">
                <Sparkles size={12} class="text-[var(--accent)]" />
                <span>{lang === "en" ? "Weekly Quests" : "مأموریت‌های هفتگی"}</span>
              </span>
              <span dir="ltr" class="badge-muted px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums">
                {weeklyQuests.filter((q) => q.done).length} / {weeklyQuests.length}
              </span>
            </div>
            {weeklyQuests.map((q) => {
              const pct = q.target > 0 ? Math.min(100, Math.round((q.progress / q.target) * 100)) : 0;
              return (
                <div key={q.id} class="inset-box rounded-2xl p-2.5 space-y-1.5">
                  <div class="flex items-center justify-between gap-2 text-[10.5px]">
                    <span class="font-bold truncate">{lang === "en" ? q.title_en : q.title_fa}</span>
                    <span
                      dir="ltr"
                      class={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                        q.done ? "badge-success" : "badge-muted"
                      }`}
                    >
                      {q.progress}/{q.target}
                    </span>
                  </div>
                  <div class="h-1.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: q.done ? "var(--status-success)" : "var(--status-warning)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Smart Usage Forecast Card (Remna Hub Image 4 style) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="cyan" icon={Activity} size={14} />
            <span class="font-extrabold text-xs truncate">
              {lang === "en" ? "Smart Usage Forecast" : "پیش‌بینی هوشمند مصرف"}
            </span>
          </div>
          <span dir="ltr" class="text-[11px] font-extrabold text-[var(--accent)] tabular-nums">
            {f.avg_3d_bytes > 0 ? fmtBytes(f.avg_3d_bytes) : `${f.avg_3d_count}×`}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="inset-box rounded-2xl p-3 space-y-1">
            <div class="text-[10px] text-[var(--text-secondary)]">
              {lang === "en" ? "3-day daily avg" : "میانگین 3 روز اخیر"}
            </div>
            <div dir="ltr" class="font-extrabold text-sm text-[var(--accent)] tabular-nums text-start">
              {f.avg_3d_bytes > 0 ? fmtBytes(f.avg_3d_bytes) : "—"}
            </div>
            <div class="text-[10px] text-[var(--text-secondary)] tabular-nums">
              {f.avg_3d_count} {lang === "en" ? "downloads/day" : "دانلود در روز"}
            </div>
          </div>
          <div class="inset-box rounded-2xl p-3 space-y-1">
            <div class="text-[10px] text-[var(--text-secondary)]">
              {lang === "en" ? "Today quota left" : "سهمیه باقی‌مانده امروز"}
            </div>
            <div class="font-extrabold text-sm text-status-success tabular-nums">
              {f.remaining_today === null
                ? (lang === "en" ? "Unlimited" : "نامحدود")
                : `${f.remaining_today} ${lang === "en" ? "DL" : "دانلود"}`}
            </div>
            <div class="text-[10px] text-[var(--text-secondary)] tabular-nums">
              {lang === "en"
                ? `Used today: ${f.used_today}`
                : `مصرف امروز: ${f.used_today}${f.daily_quota > 0 ? ` از ${f.daily_quota}` : ""}`}
            </div>
          </div>
        </div>

        <div class="inset-box rounded-2xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)]">
            <Sparkles size={12} />
            <span>{lang === "en" ? "Personalized Insight" : "پیشنهاد متناسب با مصرف شما"}</span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {f.daily_quota === 0
              ? (lang === "en"
                ? `You're on an unlimited plan (${me?.entitlements.plan_name || "VIP"}) averaging ${f.avg_3d_count} downloads/day.`
                : `پلن فعال شما (${me?.entitlements.plan_name || "نامحدود"}) بدون محدودیت روزانه است؛ میانگین 3 روز اخیر شما ${f.avg_3d_count} دانلود در روز بوده است.`)
              : f.avg_3d_count > f.daily_quota
                ? (lang === "en"
                  ? `Your recent avg (${f.avg_3d_count}/day) exceeds your daily limit (${f.daily_quota}). Upgrading or adding a quota pack saves time.`
                  : `میانگین مصرف اخیر شما (${f.avg_3d_count} دانلود/روز) بالاتر از سقف فعلی (${f.daily_quota}) است؛ ارتقای پلن یا بسته اضافه برایتان به‌صرفه‌تر است.`)
                : (lang === "en"
                  ? `Your usage (${f.avg_3d_count}/day) fits comfortably inside your ${f.daily_quota}/day quota.`
                  : `بر اساس میانگین ${f.avg_3d_count} دانلود در روز، سقف فعلی (${f.daily_quota} دانلود) کاملاً متناسب با مصرف شماست.`)}
          </p>
        </div>
      </div>

      {/* Top Users Leaderboard (Remna Hub Images 1 & 4 style) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="amber" icon={Trophy} size={14} />
            <span class="font-extrabold text-xs truncate">
              {lang === "en" ? "Top Consumers" : "برترین مصرف‌کنندگان دوره"}
            </span>
          </div>
          {activeLb.total_participants > 0 && (
            <span dir="ltr" class="badge-muted px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums">
              {activeLb.total_participants}
            </span>
          )}
        </div>

        <div class="grid grid-cols-5 gap-1 inset-box p-1 rounded-full">
          {(
            [
              ["daily", lang === "en" ? "Today" : "روزانه"],
              ["yesterday", lang === "en" ? "Night" : "شبانه"],
              ["7d", lang === "en" ? "7d" : "7 روز"],
              ["30d", lang === "en" ? "30d" : "30 روز"],
              ["monthly", lang === "en" ? "Month" : "ماهانه"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setLeaderPeriod(id);
              }}
              class={`py-1.5 rounded-full text-[10px] font-bold transition truncate ${
                leaderPeriod === id
                  ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {activeLb.rank !== null && (
          <div class="notice-success-box rounded-2xl px-3 py-2.5 flex items-center gap-2 text-[11px] font-bold">
            <Trophy size={14} class="text-status-warning shrink-0" />
            <span class="leading-relaxed">
              {lang === "en"
                ? `You're ranked #${activeLb.rank} of ${activeLb.total_participants} with ${fmtBytes(activeLb.my_bytes)} (${activeLb.my_count} DL).`
                : `تبریک! شما با مصرف ${fmtBytes(activeLb.my_bytes)} در رتبه ${activeLb.rank} از ${activeLb.total_participants} کاربر برتر قرار دارید.`}
            </span>
          </div>
        )}

        {activeLb.entries.length === 0 ? (
          <div class="inset-box rounded-2xl py-6 text-center text-xs text-[var(--text-secondary)]">
            {lang === "en" ? "No downloads recorded in this period." : "در این بازه هنوز دانلودی ثبت نشده است."}
          </div>
        ) : (
          <div dir="ltr" class="pt-2 space-y-2">
            <div class="flex items-end gap-1.5 h-32 px-1">
              {activeLb.entries.slice(0, 14).map((entry, idx) => {
                const rawVal = useLbBytes ? entry.bytes : entry.count;
                const hPct = rawVal > 0 ? Math.max(16, Math.round((rawVal / maxLbBytes) * 100)) : 8;
                const barColor = idx === 0
                  ? "var(--status-warning)"
                  : entry.is_me
                    ? "var(--status-success)"
                    : "var(--accent)";
                return (
                  <div key={`${entry.masked_name}-${idx}`} class="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1">
                    <div
                      title={`${entry.masked_name} · ${useLbBytes ? fmtBytes(entry.bytes) : `${entry.count}×`}`}
                      class="w-full max-w-[16px] rounded-full transition-all"
                      style={{ height: `${hPct}%`, backgroundColor: barColor }}
                    />
                  </div>
                );
              })}
            </div>
            <div class="flex items-start gap-1.5 px-1">
              {activeLb.entries.slice(0, 14).map((entry, idx) => (
                <div
                  key={`lbl-${idx}`}
                  class={`flex-1 min-w-0 text-center text-[8px] font-bold truncate ${
                    entry.is_me ? "text-status-success" : "text-[var(--text-secondary)]"
                  }`}
                >
                  {entry.is_me ? (lang === "en" ? "You" : "شما") : entry.masked_name}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Peak Hours Smooth Area Chart + 4 Time-of-Day Quadrants (Remna Hub Image 2 style) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="blue" icon={Zap} size={14} />
            <span class="font-extrabold text-xs truncate">
              {lang === "en" ? "Peak Activity Hours" : "منحنی ساعات اوج مصرف"}
            </span>
          </div>
          <span
            dir="ltr"
            class={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
              activePeak.peak_label ? "badge-info" : "badge-muted"
            }`}
          >
            {activePeak.peak_label
              ? `Peak: ${activePeak.peak_label}`
              : (lang === "en" ? "No data" : "بدون داده")}
          </span>
        </div>

        <div class="grid grid-cols-3 gap-1 inset-box p-1 rounded-full">
          {(
            [
              ["today", lang === "en" ? "Today" : "امروز"],
              ["yesterday", lang === "en" ? "Yesterday" : "دیروز"],
              ["combined", lang === "en" ? "Both Days" : "دیروز تا امروز"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setPeakRange(id);
              }}
              class={`py-1.5 rounded-full text-[10.5px] font-bold transition truncate ${
                peakRange === id
                  ? "bg-[var(--status-warning)] text-[var(--text-on-accent)] shadow-sm"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <PeakAreaChart bucket={activePeak} lang={lang} />

        <div class="grid grid-cols-2 gap-2 pt-1">
          {activeTod.map((item) => {
            const meta = TOD_META[item.id];
            const TodIcon = meta.icon;
            return (
              <div key={item.id} class="inset-box rounded-2xl p-3 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="flex items-center gap-1.5 text-[11px] font-bold min-w-0">
                    <IosTile color={meta.color} icon={TodIcon} size={11} compact />
                    <span class="truncate">{lang === "en" ? meta.labelEn : meta.labelFa}</span>
                  </span>
                  <span dir="ltr" class="text-[11px] font-extrabold text-[var(--accent)] tabular-nums">
                    {item.pct}%
                  </span>
                </div>
                <div dir="ltr" class="flex items-center justify-between text-[10.5px] tabular-nums">
                  <span class="text-[var(--text-secondary)]">({meta.range})</span>
                  <span class="font-extrabold text-[var(--text-primary)]">
                    {item.bytes > 0 ? fmtBytes(item.bytes) : `${item.count}×`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Earned Badges Grid */}
      {userReport && userReport.badges?.length > 0 && (
        <div class="space-y-2">
          <div class="flex items-center justify-between px-1 text-xs font-bold">
            <span class="flex items-center gap-1.5">
              <Award size={14} class="text-status-warning" />
              <span>{lang === "en" ? "Badges" : "نشان‌ها و افتخارات"}</span>
            </span>
            <span dir="ltr" class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-extrabold tabular-nums">
              {userReport.badges.filter((b) => b.earned).length}/{userReport.badges.length}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            {userReport.badges.map((b) => (
              <BadgeCard key={b.id} badge={b} lang={lang} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

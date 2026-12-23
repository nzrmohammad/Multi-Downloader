import { useEffect, useRef, useState } from "preact/hooks";
import { CheckCircle2, Clock, Flame, Lock, Sparkles } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { api } from "../lib/api";
import { formatCountdown } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { WheelPrizeItem, WheelStatusPayload } from "../types";

interface Props {
  open: boolean;
  lang: Lang;
  streakDays: number;
  wheelStatus: WheelStatusPayload | null;
  onClose: () => void;
  onSpun: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const SLICE_GRADIENTS: readonly [string, string][] = [
  ["var(--wheel-slice-1a)", "var(--wheel-slice-1b)"],
  ["var(--wheel-slice-2a)", "var(--wheel-slice-2b)"],
  ["var(--wheel-slice-3a)", "var(--wheel-slice-3b)"],
  ["var(--wheel-slice-4a)", "var(--wheel-slice-4b)"],
  ["var(--wheel-slice-5a)", "var(--wheel-slice-5b)"],
  ["var(--wheel-slice-6a)", "var(--wheel-slice-6b)"],
];

const CONFETTI_TOKEN_VARS = [
  "--wheel-pointer",
  "--status-info",
  "--status-success",
  "--gift-accent",
  "--tile-violet",
  "--accent",
] as const;

const DEFAULT_PRIZES: WheelPrizeItem[] = [
  { index: 0, id: "dl_2", icon: "🎁", reward_type: "bonus_downloads", reward_value: 2, short_fa: "+2 دانلود", short_en: "+2 DL", label_fa: "🎁 +2 دانلود رایگان امروز", label_en: "🎁 +2 Free Downloads Today" },
  { index: 1, id: "dl_5", icon: "🚀", reward_type: "bonus_downloads", reward_value: 5, short_fa: "+5 دانلود", short_en: "+5 DL", label_fa: "🚀 +5 دانلود رایگان امروز", label_en: "🚀 +5 Free Downloads Today" },
  { index: 2, id: "wallet_5k", icon: "💰", reward_type: "wallet_toman", reward_value: 5000, short_fa: "5 هزار ت", short_en: "5K T", label_fa: "💰 5,000 تومان شارژ کیف پول", label_en: "💰 5,000 Toman Wallet Credit" },
  { index: 3, id: "wallet_15k", icon: "💎", reward_type: "wallet_toman", reward_value: 15000, short_fa: "15 هزار ت", short_en: "15K T", label_fa: "💎 15,000 تومان شارژ کیف پول", label_en: "💎 15,000 Toman Wallet Credit" },
  { index: 4, id: "wallet_30k", icon: "👑", reward_type: "wallet_toman", reward_value: 30000, short_fa: "30 هزار ت", short_en: "30K T", label_fa: "👑 30,000 تومان جایزه ویژه", label_en: "👑 30,000 Toman Grand Prize" },
  { index: 5, id: "dl_1", icon: "✨", reward_type: "bonus_downloads", reward_value: 1, short_fa: "+1 دانلود", short_en: "+1 DL", label_fa: "✨ +1 دانلود هدیه", label_en: "✨ +1 Bonus Download" },
];

const PERIMETER_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

function fixPlusLtr(text: string): string {
  return text.replace(/\+\s*([\d۰-۹,]+)/g, "\u2066+$1\u2069");
}

function splitWheelShortText(text: string): { plusPart: string; rest: string } | null {
  const m = text.match(/^(\+\s*[\d۰-۹,]+)\s*(.*)$/);
  if (!m) return null;
  return { plusPart: m[1].replace(/\s+/g, ""), rest: m[2] };
}

export function LuckyWheelModal({
  open,
  lang,
  streakDays,
  wheelStatus,
  onClose,
  onSpun,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [wonResult, setWonResult] = useState<{ index: number; label: string } | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [showQuests, setShowQuests] = useState(false);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const tickTimersRef = useRef<number[]>([]);

  const prizes = wheelStatus?.prizes?.length ? wheelStatus.prizes : DEFAULT_PRIZES;
  const canSpin = Boolean(wheelStatus?.can_spin) && !wonResult && cooldownSec <= 0;

  useEffect(() => {
    if (!wheelStatus) return;
    setCooldownSec(wheelStatus.can_spin ? 0 : wheelStatus.next_spin_seconds || 0);
    if (!wheelStatus.can_spin && wheelStatus.today_win) {
      setWonResult({
        index: wheelStatus.today_win.prize_index,
        label: fixPlusLtr(wheelStatus.today_win.label),
      });
    } else if (wheelStatus.can_spin) {
      setWonResult(null);
    }
  }, [wheelStatus]);

  useEffect(() => {
    if (!open || cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, cooldownSec > 0]);

  useEffect(() => {
    if (!open) {
      if (spinTimerRef.current) {
        window.clearTimeout(spinTimerRef.current);
        spinTimerRef.current = null;
      }
      tickTimersRef.current.forEach((id) => window.clearTimeout(id));
      tickTimersRef.current = [];
    }
    return () => {
      if (spinTimerRef.current) {
        window.clearTimeout(spinTimerRef.current);
        spinTimerRef.current = null;
      }
      tickTimersRef.current.forEach((id) => window.clearTimeout(id));
      tickTimersRef.current = [];
    };
  }, [open]);

  if (!open) return null;

  function launchConfetti() {
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = canvas.offsetWidth || 360;
    canvas.height = canvas.offsetHeight || 480;
    const styles = getComputedStyle(document.documentElement);
    const palette = CONFETTI_TOKEN_VARS.map((v) => styles.getPropertyValue(v).trim()).filter(Boolean);
    if (palette.length === 0) return;
    const particles = Array.from({ length: 44 }, () => ({
      x: canvas.width / 2,
      y: canvas.height * 0.36,
      vx: (Math.random() - 0.5) * 9,
      vy: (Math.random() - 0.78) * 10,
      size: Math.random() * 5 + 3,
      color: palette[Math.floor(Math.random() * palette.length)],
      alpha: 1,
      rot: Math.random() * 360,
    }));

    let frame = 0;
    const step = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.alpha -= 0.016;
        p.rot += 6;
        if (p.alpha > 0) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rot * Math.PI) / 180);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.4);
          ctx.restore();
        }
      });
      frame += 1;
      if (frame < 65) requestAnimationFrame(step);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    requestAnimationFrame(step);
  }

  async function handleSpin() {
    if (spinning || !canSpin) return;
    setSpinning(true);
    hapticImpact("heavy");
    try {
      const res = await api.post<{
        ok: boolean;
        prize_index: number;
        label: string;
        next_spin_seconds?: number;
      }>("/api/user/wheel/spin");

      const targetIndex = Number.isInteger(res.prize_index) ? res.prize_index : 0;
      const targetDegree = (360 - targetIndex * 60) % 360;
      const prevMod = rotation % 360;
      const diff = (targetDegree - prevMod + 360) % 360;
      const nextRot = rotation + 5 * 360 + diff;
      setRotation(nextRot);

      tickTimersRef.current.forEach((id) => window.clearTimeout(id));
      tickTimersRef.current = [120, 260, 440, 680, 1000, 1420, 1950, 2580, 3250].map((delay) =>
        window.setTimeout(() => hapticImpact("light"), delay),
      );

      spinTimerRef.current = window.setTimeout(() => {
        const formattedLabel = fixPlusLtr(res.label);
        setSpinning(false);
        setWonResult({ index: targetIndex, label: formattedLabel });
        setCooldownSec(res.next_spin_seconds || 86400);
        hapticNotify("success");
        launchConfetti();
        onNotify(t("wheel_won", { label: formattedLabel }));
        onSpun();
      }, 3650);
    } catch (err) {
      setSpinning(false);
      hapticNotify("error");
      onNotify((err as Error).message, true);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("wheel_title")}
      subtitle={t("wheel_desc")}
      icon={Sparkles}
      iconColor="amber"
      busy={spinning}
      size="md"
      zIndexClass="z-modal-top"
      overlay={<canvas ref={confettiCanvasRef} class="pointer-events-none absolute inset-0 w-full h-full z-40" />}
    >
      {/* 3 Independent Ordered Status Chips */}
        <div class="flex flex-wrap items-center justify-center gap-1.5 text-meta font-bold">
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full inset-box text-status-warning tabular-nums">
            <Flame size={12} />
            <span>{t("streak_badge", { days: streakDays })}</span>
          </span>
          <span
            dir="ltr"
            class={`px-2.5 py-1 rounded-full inset-box tabular-nums ${
              canSpin ? "text-status-success" : "text-secondary"
            }`}
          >
            {canSpin ? t("wheel_ready_badge") : formatCountdown(cooldownSec)}
          </span>
          {wheelStatus?.weekly_quests && wheelStatus.weekly_quests.length > 0 && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setShowQuests((v) => !v);
              }}
              class="px-2.5 py-1 rounded-full badge-accent inline-flex items-center gap-1"
            >
              <Sparkles size={11} />
              <span>{t("wheel_quests_btn")}</span>
            </button>
          )}
        </div>

        {showQuests && wheelStatus?.weekly_quests && (
          <div class="inset-box p-2.5 text-start space-y-1.5 anim-pop">
            {wheelStatus.weekly_quests.map((q) => (
              <div key={q.id} class="flex items-center justify-between gap-2 text-meta">
                <span class="font-bold flex items-center gap-1.5 truncate">
                  <CheckCircle2 size={12} class={q.done ? "text-status-success" : "text-secondary opacity-45"} />
                  <span class="truncate">{lang === "en" ? q.title_en : q.title_fa}</span>
                </span>
                <span class={`px-2 py-0.5 rounded-full text-badge font-bold shrink-0 ${q.done ? "badge-success" : "badge-muted"}`}>
                  {q.progress}/{q.target}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* SVG Wheel + 12 o'clock Pointer */}
        <div class="relative w-[264px] h-[264px] sm:w-[286px] sm:h-[286px] mx-auto flex items-center justify-center select-none">
          {/* Pointer Needle */}
          <div class="absolute -top-2.5 z-30 pointer-events-none drop-shadow-md">
            <svg width="24" height="26" viewBox="0 0 24 26" fill="none">
              <path
                d="M12 24 L3.5 4.5 C2.8 3.2 3.7 2 5.1 2 L18.9 2 C20.3 2 21.2 3.2 20.5 4.5 Z"
                fill="var(--wheel-pointer)"
                stroke="var(--wheel-ink)"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="6.5" r="2.6" fill="var(--wheel-ink)" />
            </svg>
          </div>

          {/* Rotating Wheel */}
          <div
            class="w-full h-full wheel-rotor flex items-center justify-center"
            style={{ transform: `rotate(${rotation}deg)` }}
          >
            <svg class="w-full h-full drop-shadow-2xl" viewBox="0 0 200 200">
              <defs>
                <radialGradient id="mpGoldRim" cx="50%" cy="50%" r="50%">
                  <stop offset="85%" stopColor="var(--wheel-rim-mid)" />
                  <stop offset="93%" stopColor="var(--wheel-rim-bright)" />
                  <stop offset="98%" stopColor="var(--wheel-rim-gold)" />
                  <stop offset="100%" stopColor="var(--wheel-rim-dark)" />
                </radialGradient>
                {SLICE_GRADIENTS.map(([c1, c2], idx) => (
                  <linearGradient key={idx} id={`mpWheelGrad${idx}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c1} />
                    <stop offset="100%" stopColor={c2} />
                  </linearGradient>
                ))}
              </defs>

              <circle cx="100" cy="100" r="99" fill="var(--wheel-bg-outer)" stroke="url(#mpGoldRim)" strokeWidth="3" />
              <circle cx="100" cy="100" r="95.5" fill="var(--wheel-bg-inner)" stroke="var(--wheel-stroke-soft)" strokeWidth="1" />

              {prizes.slice(0, 6).map((prize, idx) => {
                const angle = idx * 60;
                const shortText = fixPlusLtr(lang === "en" ? prize.short_en : prize.short_fa);
                const split = splitWheelShortText(lang === "en" ? prize.short_en : prize.short_fa);
                const isBottom = idx === 3;
                return (
                  <g key={prize.id} transform={`rotate(${angle}, 100, 100)`}>
                    <path
                      d="M 100 100 L 53 18.6 A 94 94 0 0 1 147 18.6 Z"
                      fill={`url(#mpWheelGrad${idx})`}
                      stroke="var(--wheel-stroke-slice)"
                      strokeWidth="1"
                    />
                    <text
                      x="100"
                      y="36"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="14"
                      transform={isBottom ? "rotate(180, 100, 36)" : undefined}
                    >
                      {prize.icon}
                    </text>
                    <text
                      x="100"
                      y="55"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="var(--wheel-ink)"
                      fontSize="8.8"
                      fontWeight="900"
                      transform={isBottom ? "rotate(180, 100, 55)" : undefined}
                    >
                      {split ? (
                        <>
                          <tspan style={{ direction: "ltr", unicodeBidi: "isolate" }}>{split.plusPart}</tspan>
                          {split.rest ? ` ${split.rest}` : ""}
                        </>
                      ) : (
                        shortText
                      )}
                    </text>
                  </g>
                );
              })}

              <circle
                cx="100"
                cy="100"
                r="42"
                fill="none"
                stroke="var(--wheel-stroke-dash)"
                strokeWidth="1.5"
                strokeDasharray="3,3"
              />

              {PERIMETER_ANGLES.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const cx = 100 + 95.5 * Math.sin(rad);
                const cy = 100 - 95.5 * Math.cos(rad);
                return (
                  <circle
                    key={deg}
                    cx={cx}
                    cy={cy}
                    r="2.2"
                    fill="var(--wheel-rim-bright)"
                    stroke="var(--wheel-rim-mid)"
                    strokeWidth="0.7"
                  />
                );
              })}
            </svg>
          </div>

          {/* Center Spin Hub */}
          <button
            type="button"
            disabled={spinning || !canSpin}
            onClick={handleSpin}
            class="wheel-center-btn absolute z-20 text-meta font-bold"
          >
            {spinning ? (
              <span>...</span>
            ) : canSpin ? (
              <span>{t("wheel_spin")}</span>
            ) : (
              <>
                <Lock size={14} class="mb-0.5" />
                <span class="text-meta">{t("wheel_used")}</span>
              </>
            )}
          </button>
        </div>

        {/* Status / Result / Countdown Footer */}
        {wonResult ? (
          <div class="inset-box p-3 border border-accent-border text-center space-y-2 anim-pop">
            <div class="text-body font-bold text-status-success">{t("wheel_congrats_title")}</div>
            <div class="text-body font-bold">
              {t("wheel_today_won")} <span class="text-accent">{wonResult.label}</span>
            </div>
            {cooldownSec > 0 && (
              <div class="field-hint flex items-center justify-center gap-1.5">
                <Clock size={12} class="text-status-warning" />
                <span>{t("wheel_next_in")}</span>
                <b dir="ltr" class="font-mono tabular-nums text-status-warning">
                  {formatCountdown(cooldownSec)}
                </b>
              </div>
            )}
            <button type="button" onClick={onClose} class="btn-accent btn-pill py-2">
              {t("wheel_understood")}
            </button>
          </div>
        ) : (
          <div class="inset-box px-3 py-2.5 text-center field-hint">
            {spinning ? t("wheel_spinning_hint") : t("wheel_init_hint")}
          </div>
        )}
    </SheetModal>
  );
}

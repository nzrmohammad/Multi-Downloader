import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { CheckCircle2, Clock, Flame, Lock, Sparkles, X } from "lucide-preact";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { acquireBodyScrollLock, bindTelegramBackButton, hapticImpact, hapticNotify } from "../lib/telegram";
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
  ["#0284c7", "#1e3a8a"],
  ["#8b5cf6", "#4c1d95"],
  ["#f59e0b", "#9a3412"],
  ["#06b6d4", "#155e75"],
  ["#10b981", "#064e3b"],
  ["#f43f5e", "#881337"],
];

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

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return [h, m, r].map((v) => String(v).padStart(2, "0")).join(":");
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
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const tickTimersRef = useRef<number[]>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !spinning) onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const releaseScroll = acquireBodyScrollLock();
    const unbindBack = bindTelegramBackButton(() => {
      if (!spinning) onCloseRef.current();
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseScroll();
      unbindBack();
    };
  }, [open, spinning]);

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
    const palette = ["#f59e0b", "#3b82f6", "#10b981", "#ec4899", "#8b5cf6", "#06b6d4"];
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

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-[70] modal-backdrop-blur flex items-center justify-center p-3 overflow-y-auto anim-pop transition-opacity duration-150"
      style={dragY > 0 ? { opacity: Math.max(0.35, 1 - dragY / 300) } : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget && !spinning) onClose();
      }}
    >
      <div
        class="relative w-full max-w-[400px] remna-sheet p-4 sm:p-5 my-auto space-y-3.5 overflow-hidden transition-transform duration-150"
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
      >
        <div
          class="py-1 -my-1 touch-none cursor-grab"
          onTouchStart={(e) => {
            if (!spinning && e.touches.length === 1) startYRef.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) => {
            if (startYRef.current === null) return;
            const delta = Math.max(0, e.touches[0].clientY - startYRef.current);
            setDragY(delta);
          }}
          onTouchEnd={() => {
            if (dragY > 75 && !spinning) onClose();
            startYRef.current = null;
            setDragY(0);
          }}
        >
          <div class="remna-sheet-handle" />
        </div>
        <canvas ref={confettiCanvasRef} class="pointer-events-none absolute inset-0 w-full h-full z-40" />

        {/* Standard Top Header Row (no overlapping close button) */}
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0 space-y-1">
            <span class="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full badge-warning text-[11px] font-bold">
              <Sparkles size={12} />
              <span>{t("wheel_title")}</span>
            </span>
            <p class="text-[11px] text-[var(--text-secondary)]">{t("wheel_desc")}</p>
          </div>
          <button
            type="button"
            disabled={spinning}
            onClick={onClose}
            class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0 hover:opacity-80 disabled:opacity-40"
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        {/* 3 Independent Ordered Status Chips */}
        <div class="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-bold">
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full inset-box text-status-warning tabular-nums">
            <Flame size={12} />
            <span>{t("streak_badge", { days: streakDays })}</span>
          </span>
          <span
            dir="ltr"
            class={`px-2.5 py-1 rounded-full inset-box tabular-nums ${
              canSpin ? "text-status-success" : "text-[var(--text-secondary)]"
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
          <div class="inset-box p-2.5 rounded-2xl text-start space-y-1.5 anim-pop">
            {wheelStatus.weekly_quests.map((q) => (
              <div key={q.id} class="flex items-center justify-between gap-2 text-[11px]">
                <span class="font-bold flex items-center gap-1.5 truncate">
                  <CheckCircle2 size={12} class={q.done ? "text-status-success" : "text-[var(--text-secondary)] opacity-45"} />
                  <span class="truncate">{lang === "en" ? q.title_en : q.title_fa}</span>
                </span>
                <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${q.done ? "badge-success" : "badge-muted"}`}>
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
                fill="#f59e0b"
                stroke="#ffffff"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="6.5" r="2.6" fill="#ffffff" />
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
                  <stop offset="85%" stopColor="#ca8a04" />
                  <stop offset="93%" stopColor="#fef08a" />
                  <stop offset="98%" stopColor="#eab308" />
                  <stop offset="100%" stopColor="#713f12" />
                </radialGradient>
                {SLICE_GRADIENTS.map(([c1, c2], idx) => (
                  <linearGradient key={idx} id={`mpWheelGrad${idx}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c1} />
                    <stop offset="100%" stopColor={c2} />
                  </linearGradient>
                ))}
              </defs>

              <circle cx="100" cy="100" r="99" fill="#0b1329" stroke="url(#mpGoldRim)" strokeWidth="3" />
              <circle cx="100" cy="100" r="95.5" fill="#0f172a" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />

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
                      stroke="rgba(255,255,255,0.28)"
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
                      fill="#ffffff"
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
                stroke="rgba(255,255,255,0.2)"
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
                    fill="#fef08a"
                    stroke="#ca8a04"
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
            class="wheel-center-btn absolute z-20 text-[11px] font-bold"
          >
            {spinning ? (
              <span>...</span>
            ) : canSpin ? (
              <span>{t("wheel_spin")}</span>
            ) : (
              <>
                <Lock size={14} class="mb-0.5" />
                <span class="text-[10.5px]">{t("wheel_used")}</span>
              </>
            )}
          </button>
        </div>

        {/* Status / Result / Countdown Footer */}
        {wonResult ? (
          <div class="inset-box rounded-2xl p-3 border border-[var(--accent-border)] text-center space-y-2 anim-pop">
            <div class="text-xs font-bold text-status-success">{t("wheel_congrats_title")}</div>
            <div class="text-xs font-bold">
              {t("wheel_today_won")} <span class="text-[var(--accent)]">{wonResult.label}</span>
            </div>
            {cooldownSec > 0 && (
              <div class="text-[11px] text-[var(--text-secondary)] flex items-center justify-center gap-1.5">
                <Clock size={12} class="text-status-warning" />
                <span>{t("wheel_next_in")}</span>
                <b dir="ltr" class="font-mono tabular-nums text-status-warning">
                  {formatCountdown(cooldownSec)}
                </b>
              </div>
            )}
            <button type="button" onClick={onClose} class="btn-primary rounded-full py-2 text-xs">
              {t("wheel_understood")}
            </button>
          </div>
        ) : (
          <div class="inset-box rounded-2xl px-3 py-2.5 text-center text-[11px] text-[var(--text-secondary)]">
            {spinning ? t("wheel_spinning_hint") : t("wheel_init_hint")}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

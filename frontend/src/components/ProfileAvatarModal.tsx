import { createPortal } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { Award, Cake, Check, Copy, Crown, Download, Flame, HardDrive, Sparkles, Users, X, Zap } from "lucide-preact";
import { loyaltyRingClass } from "./BadgeCard";
import { IosTile } from "./IosTile";
import { api } from "../lib/api";
import { daysSinceIso, fmtBytes } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { acquireBodyScrollLock, bindTelegramBackButton, hapticImpact, hapticNotify } from "../lib/telegram";
import type { MePayload, UserReportPayload } from "../types";

interface Props {
  open: boolean;
  me: MePayload;
  lang: Lang;
  photoUrl: string | null;
  onClose: () => void;
}

export function ProfileAvatarModal({ open, me, lang, photoUrl, onClose }: Props) {
  const t = createT(lang);
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const ringCls = loyaltyRingClass(me.loyalty?.points || 0);
  const [report, setReport] = useState<UserReportPayload | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .get<{ ok: boolean } & UserReportPayload>("/api/user/reports?days=365")
      .then((res) => setReport(res))
      .catch(() => {});
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const releaseScroll = acquireBodyScrollLock();
    const unbindBack = bindTelegramBackButton(onClose);
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseScroll();
      unbindBack();
    };
  }, [open, onClose]);

  if (!open) return null;

  const memberDays = daysSinceIso(me.user.created_at) ?? 0;
  const totalDownloads = report?.completed_downloads ?? null;
  const totalBytes = report?.total_bytes ?? null;
  const loyaltyLabel = me.loyalty ? (lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa) : "—";
  const invitedCount = me.referral?.invited_count ?? 0;

  function copyPassportId() {
    hapticNotify("success");
    navigator.clipboard.writeText(String(me.user.telegram_id)).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1600);
  }

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-[70] avatar-lightbox-backdrop flex items-center justify-center p-4 overflow-y-auto mp-backdrop-in"
      onClick={onClose}
    >
      <div
        class="avatar-card-sheen avatar-lightbox-card relative w-full max-w-[368px] max-h-[90dvh] overflow-y-auto rounded-[2rem] p-5 text-center space-y-3.5 select-text my-auto mp-sheet-in"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
          }}
          aria-label="Close"
          class="absolute top-3.5 end-3.5 w-8 h-8 rounded-full badge-muted flex items-center justify-center z-10"
        >
          <X size={15} />
        </button>

        {/* Ambient Lightbox Aura & Orbital Ring */}
        <div class="relative mx-auto w-40 h-40 flex items-center justify-center avatar-lightbox-float">
          <div class="avatar-lightbox-halo" />
          <div class="avatar-orbit-ring" />
          <div class={`avatar-lightbox-ring relative w-36 h-36 rounded-full p-1 shadow-2xl ${ringCls}`}>
            <div class="w-full h-full rounded-full overflow-hidden bg-[var(--bg-surface)] flex items-center justify-center">
              {photoUrl ? (
                <img src={photoUrl} alt={displayName} class="w-full h-full object-cover" />
              ) : (
                <div class="w-full h-full bg-[var(--accent-soft)] flex items-center justify-center text-4xl font-bold text-[var(--accent)]">
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            {me.user.phone_verified && (
              <span class="avatar-check-pulse absolute bottom-1.5 end-1.5 w-7 h-7 rounded-full bg-status-success text-[var(--text-on-accent)] border-2 border-[var(--bg-surface)] flex items-center justify-center shadow-lg">
                <Check size={14} strokeWidth={3} />
              </span>
            )}
          </div>
        </div>

        {/* Identity */}
        <div class="space-y-1">
          <div dir="ltr" class="font-bold text-base flex items-center justify-center gap-1.5 flex-wrap">
            <span>{displayName}</span>
            {me.user.username && (
              <>
                <span class="text-[var(--text-secondary)]">-</span>
                <span class="text-sm font-bold text-[var(--accent)]">@{me.user.username}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={copyPassportId}
            dir="ltr"
            class="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--accent)] transition"
          >
            <span>ID #{me.user.telegram_id}</span>
            {copiedId ? <Check size={11} class="text-status-success check-draw" /> : <Copy size={11} />}
          </button>
        </div>

        {/* Single-row Status Chips (Plan + Birthday + Streak) */}
        <div class="flex flex-wrap items-center justify-center gap-1.5 text-[10.5px] font-bold">
          <span class="px-2.5 py-1 rounded-full badge-accent inline-flex items-center gap-1 whitespace-nowrap">
            {me.entitlements.is_paid ? <Crown size={11} /> : <Zap size={11} />}
            <span>{me.entitlements.plan_name}</span>
          </span>
          {me.birthday?.birth_date && (
            <span class="px-2.5 py-1 rounded-full badge-ig inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
              <Cake size={11} />
              <span>{me.birthday.is_today ? t("bday_today_badge") : `${me.birthday.birth_date}`}</span>
            </span>
          )}
          {me.streak && me.streak.days > 0 && (
            <span class="px-2.5 py-1 rounded-full badge-success inline-flex items-center gap-1 tabular-nums whitespace-nowrap">
              <Flame size={11} />
              <span>
                {me.streak.days} {lang === "fa" ? "روز زنجیره" : "d streak"}
              </span>
            </span>
          )}
        </div>

        {/* Companion Passport Card (کارنامه همراهی با ما) */}
        <div class="inset-box rounded-2xl p-3 space-y-2.5 text-start">
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <span class="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <Sparkles size={13} class="text-[var(--accent)]" />
              <span>{lang === "fa" ? "کارنامه همراهی با ما" : "Companion Record"}</span>
            </span>
            <span class="px-2 py-0.5 rounded-full badge-info text-[10.5px] font-bold tabular-nums">
              {memberDays} {lang === "fa" ? "روز همراهی" : "days"}
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="glass-card rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center">
              <div class="flex items-center gap-1.5 min-w-0">
                <IosTile color="blue" icon={Download} size={12} compact />
                <span class="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">
                  {lang === "fa" ? "دانلود موفق" : "Downloads"}
                </span>
              </div>
              <span class="font-extrabold text-sm tabular-nums">
                {totalDownloads !== null ? totalDownloads : "—"}
              </span>
            </div>

            <div class="glass-card rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center">
              <div class="flex items-center gap-1.5 min-w-0">
                <IosTile color="green" icon={HardDrive} size={12} compact />
                <span class="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">
                  {lang === "fa" ? "ترافیک کل" : "Traffic"}
                </span>
              </div>
              <span dir="ltr" class="font-extrabold text-sm text-status-success tabular-nums">
                {totalBytes !== null ? fmtBytes(totalBytes) : "—"}
              </span>
            </div>

            <div class="glass-card rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center">
              <div class="flex items-center gap-1.5 min-w-0">
                <IosTile color="amber" icon={Award} size={12} compact />
                <span class="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">{loyaltyLabel}</span>
              </div>
              <span class="font-extrabold text-sm text-status-warning tabular-nums">
                {me.loyalty?.points ?? 0}
              </span>
            </div>

            <div class="glass-card rounded-xl px-2.5 py-2.5 flex flex-col items-center justify-center gap-1 text-center">
              <div class="flex items-center gap-1.5 min-w-0">
                <IosTile color="violet" icon={Users} size={12} compact />
                <span class="text-[10.5px] font-medium text-[var(--text-secondary)] truncate">
                  {lang === "fa" ? "دعوت‌ها" : "Invites"}
                </span>
              </div>
              <span class="font-extrabold text-sm tabular-nums">{invitedCount}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}

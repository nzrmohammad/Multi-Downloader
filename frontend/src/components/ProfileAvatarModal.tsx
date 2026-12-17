import { useEffect } from "preact/hooks";
import { Cake, Check, Crown, Flame, X, Zap } from "lucide-preact";
import { loyaltyRingClass } from "./BadgeCard";
import { createT, type Lang } from "../lib/i18n";
import { acquireBodyScrollLock, bindTelegramBackButton, hapticImpact } from "../lib/telegram";
import type { MePayload } from "../types";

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

  useEffect(() => {
    if (!open) return;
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

  return (
    <div
      class="fixed inset-0 z-50 avatar-lightbox-backdrop flex items-center justify-center p-5 anim-pop"
      onClick={onClose}
    >
      <div
        class="avatar-card-sheen avatar-lightbox-card relative w-full max-w-[348px] rounded-[2rem] p-6 text-center space-y-4 overflow-hidden select-text"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
          }}
          aria-label="Close"
          class="absolute top-3.5 right-3.5 w-8 h-8 rounded-full badge-muted flex items-center justify-center z-10"
        >
          <X size={15} />
        </button>

        {/* Ambient Lightbox Aura & Orbital Ring */}
        <div class="relative mx-auto w-48 h-48 flex items-center justify-center avatar-lightbox-float">
          <div class="avatar-lightbox-halo" />
          <div class="avatar-orbit-ring" />
          <div class={`avatar-lightbox-ring relative w-44 h-44 rounded-full p-1 shadow-2xl ${ringCls}`}>
            <div class="w-full h-full rounded-full overflow-hidden bg-[var(--bg-surface)] flex items-center justify-center">
              {photoUrl ? (
                <img src={photoUrl} alt={displayName} class="w-full h-full object-cover" />
              ) : (
                <div class="w-full h-full bg-[var(--accent-soft)] flex items-center justify-center text-5xl font-bold text-[var(--accent)]">
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            {me.user.phone_verified && (
              <span class="avatar-check-pulse absolute bottom-2 right-2 w-8 h-8 rounded-full bg-status-success text-[var(--text-on-accent)] border-2 border-[var(--bg-surface)] flex items-center justify-center shadow-lg">
                <Check size={15} strokeWidth={3} />
              </span>
            )}
          </div>
        </div>

        {/* Identity */}
        <div class="space-y-1.5">
          <div dir="ltr" class="font-bold text-base flex items-center justify-center gap-1.5 flex-wrap">
            <span>{displayName}</span>
            {me.user.username && (
              <>
                <span class="text-[var(--text-secondary)]">-</span>
                <span class="text-sm font-bold text-[var(--accent)]">@{me.user.username}</span>
              </>
            )}
          </div>
          <div dir="ltr" class="text-[11px] font-mono text-[var(--text-secondary)]">
            ID #{me.user.telegram_id}
          </div>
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
              <span>
                {me.birthday.is_today
                  ? t("bday_today_badge")
                  : `${me.birthday.birth_date}`}
              </span>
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
      </div>
    </div>
  );
}

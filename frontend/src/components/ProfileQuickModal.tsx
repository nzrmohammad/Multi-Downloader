import { useState } from "preact/hooks";
import { Activity, RefreshCw, Settings2, User, Wallet, Zap } from "lucide-preact";
import { loyaltyRingClass } from "./BadgeCard";
import { ProfileAvatarModal } from "./ProfileAvatarModal";
import { SheetModal } from "./SheetModal";
import { fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getTelegramUserPhoto, hapticImpact } from "../lib/telegram";
import type { MePayload } from "../types";

interface Props {
  open: boolean;
  me: MePayload;
  lang: Lang;
  onClose: () => void;
  onSync: () => void;
  onOpenWallet: () => void;
  onOpenHealth: () => void;
  onOpenSettings: () => void;
}

export function ProfileQuickModal({
  open,
  me,
  lang,
  onClose,
  onSync,
  onOpenWallet,
  onOpenHealth,
  onOpenSettings,
}: Props) {
  const t = createT(lang);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const ringCls = loyaltyRingClass(me.loyalty?.points || 0);

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("profile_quick_title")}
      icon={User}
      iconColor="blue"
      maxWidthClass="max-w-[390px]"
    >
      <div class="inset-box p-3.5 rounded-2xl space-y-3">
        <div dir="ltr" class="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setAvatarOpen(true);
            }}
            aria-label="Zoom avatar"
            class={`w-12 h-12 rounded-full p-0.5 shrink-0 shadow-sm transition active:scale-95 ${ringCls}`}
          >
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
            ) : (
              <div class="w-full h-full rounded-full bg-[var(--accent-soft)] flex items-center justify-center font-black text-base text-[var(--accent)]">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </button>
          <div class="min-w-0 flex-1 space-y-1.5 text-left">
            <div class="font-extrabold text-sm truncate">
              <span>{displayName}</span>
              {me.user.username ? (
                <>
                  <span class="text-[var(--text-secondary)]"> - </span>
                  <span class="text-xs font-bold text-[var(--accent)]">@{me.user.username}</span>
                </>
              ) : (
                <span class="text-xs font-mono font-bold text-[var(--text-secondary)]"> · #{me.user.telegram_id}</span>
              )}
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2 py-0.5 rounded-full badge-accent text-[10px] font-extrabold inline-flex items-center gap-1">
                <Zap size={10} class="shrink-0" />
                <span>{me.entitlements.plan_name}</span>
              </span>
              {me.loyalty && (
                <span class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-bold tabular-nums">
                  {me.loyalty.tier} · {me.loyalty.points}
                </span>
              )}
            </div>
          </div>
        </div>

        <div class="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs tabular-nums">
          <span class="text-[var(--text-secondary)] font-bold">{t("shop_balance_label")}</span>
          <span class="font-black text-sm text-status-success">
            {fmtToman(me.wallet.balance, lang)} {t("toman")}
          </span>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2 text-xs font-bold">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
            onOpenWallet();
          }}
          class="btn-emerald-instant py-2.5 rounded-2xl flex items-center justify-center gap-1.5"
        >
          <Wallet size={14} />
          <span>{t("profile_quick_topup")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
            onOpenHealth();
          }}
          class="btn-secondary py-2.5 rounded-2xl flex items-center justify-center gap-1.5"
        >
          <Activity size={14} class="text-[var(--accent)]" />
          <span>{t("profile_quick_servers")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onSync();
            onClose();
          }}
          class="inset-box py-2.5 rounded-2xl flex items-center justify-center gap-1.5"
        >
          <RefreshCw size={13} class="text-[var(--accent)]" />
          <span>{t("profile_quick_refresh")}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
            onOpenSettings();
          }}
          class="btn-teal-action py-2.5 rounded-2xl flex items-center justify-center gap-1.5"
        >
          <Settings2 size={14} />
          <span>{t("profile_quick_full")}</span>
        </button>
      </div>
      <ProfileAvatarModal
        open={avatarOpen}
        me={me}
        lang={lang}
        photoUrl={photoUrl}
        onClose={() => setAvatarOpen(false)}
      />
    </SheetModal>
  );
}

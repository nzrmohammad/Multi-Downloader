import { useState } from "preact/hooks";
import { Activity, Check, Copy, RefreshCw, Settings2, User, Wallet } from "lucide-preact";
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
  onNotify?: (msg: string) => void;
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
  onNotify,
}: Props) {
  const t = createT(lang);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const ringCls = loyaltyRingClass(me.loyalty?.points || 0);
  const planBadge = me.entitlements.is_paid
    ? me.entitlements.plan_name
    : lang === "fa"
      ? "حساب رایگان"
      : "Free Account";
  const quotaLabel =
    me.entitlements.daily_quota === 0
      ? t("unlimited")
      : `${me.entitlements.remaining_today ?? me.entitlements.daily_quota} / ${me.entitlements.daily_quota}`;

  function copyAccountSummary() {
    hapticImpact("light");
    const lines = [
      `${displayName}${me.user.username ? ` (@${me.user.username})` : ""}`,
      `ID: ${me.user.telegram_id}`,
      `${t("wallet_balance")}: ${fmtToman(me.wallet.balance, lang)} ${t("toman")}`,
      `${t("today_quota")}: ${quotaLabel}`,
      `${t("profile_account_type")}: ${planBadge}`,
    ].join("\n");
    navigator.clipboard
      .writeText(lines)
      .then(() => {
        setCopied(true);
        onNotify?.(t("copied_toast"));
        window.setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  }

  return (
    <>
      <SheetModal
        open={open}
        onClose={() => {
          if (!avatarOpen) onClose();
        }}
        title={t("profile_quick_title")}
        icon={User}
        iconColor="blue"
        maxWidthClass="max-w-[400px]"
      >
        <div class="inset-box p-4 rounded-2xl space-y-3.5 select-text">
          <div dir="ltr" class="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAvatarOpen(true);
              }}
              aria-label="Zoom avatar"
              class={`w-[52px] h-[52px] rounded-full p-0.5 shrink-0 shadow-sm transition active:scale-95 ${ringCls}`}
            >
              {photoUrl ? (
                <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
              ) : (
                <div class="w-full h-full rounded-full bg-[var(--accent-soft)] flex items-center justify-center font-bold text-base text-[var(--accent)]">
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </button>
            <div class="min-w-0 flex-1 text-left select-text">
              <div class="font-bold text-sm truncate text-[var(--text-primary)]">
                <span dir="auto">{displayName}</span>
                {me.user.username ? (
                <>
                  <span class="text-[var(--text-secondary)]"> - </span>
                  <span class="text-xs font-semibold text-[var(--accent)]">@{me.user.username}</span>
                </>
              ) : (
                <span class="text-xs font-mono font-semibold text-[var(--text-secondary)]"> · #{me.user.telegram_id}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={copyAccountSummary}
            aria-label={t("copy_btn")}
            title={t("copy_btn")}
            class={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 transition active:scale-95 ${
              copied ? "badge-success" : "badge-accent"
            }`}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>

        <div class="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 text-xs tabular-nums select-text">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[var(--text-secondary)] font-medium">{t("wallet_balance")}</span>
            <span class="font-bold text-[13px] text-status-success">
              {fmtToman(me.wallet.balance, lang)} {t("toman")}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[var(--text-secondary)] font-medium">{t("today_quota")}</span>
            <span class="font-bold text-[12.5px] text-[var(--text-primary)]">{quotaLabel}</span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[var(--text-secondary)] font-medium">{t("profile_account_type")}</span>
            <span
              class={`font-bold text-[12.5px] ${
                me.entitlements.is_paid ? "text-[var(--accent)]" : "text-[var(--text-primary)]"
              }`}
            >
              {planBadge}
            </span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2.5 text-xs font-bold pb-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onClose();
            onOpenWallet();
          }}
          class="btn-emerald-instant py-3 rounded-2xl flex items-center justify-center gap-1.5"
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
          class="btn-secondary py-3 rounded-2xl flex items-center justify-center gap-1.5"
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
          class="inset-box py-3 rounded-2xl flex items-center justify-center gap-1.5"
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
          class="btn-teal-action py-3 rounded-2xl flex items-center justify-center gap-1.5"
        >
          <Settings2 size={14} />
          <span>{t("profile_quick_full")}</span>
        </button>
      </div>
    </SheetModal>
    <ProfileAvatarModal
      open={avatarOpen}
      me={me}
      lang={lang}
      photoUrl={photoUrl}
      onClose={() => setAvatarOpen(false)}
    />
    </>
  );
}

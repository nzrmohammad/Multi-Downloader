import { useState } from "preact/hooks";
import { CheckCircle2, Copy, CreditCard, Eye, EyeOff, PhoneCall, RotateCw, Wallet as WalletIcon } from "lucide-preact";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import { WALLET_CARD_COLORS, type WalletCardColorId } from "../../lib/themePresets";
import type { MePayload } from "../../types";

interface Props {
  me: MePayload;
  lang: Lang;
  cardColor?: WalletCardColorId;
  hideBalance?: boolean;
  onTogglePrivacy?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WalletCard3d({
  me,
  lang,
  cardColor = "indigo",
  hideBalance = false,
  onTogglePrivacy,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [flipped, setFlipped] = useState(false);

  const tint = WALLET_CARD_COLORS.find((c) => c.id === cardColor) || WALLET_CARD_COLORS[0];
  const displayName = (me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`).toUpperCase();

  const totalDeposits = me.wallet.ledger
    .filter((item) => item.delta > 0)
    .reduce((acc, item) => acc + item.delta, 0);
  const totalSpent = me.wallet.ledger
    .filter((item) => item.delta < 0)
    .reduce((acc, item) => acc + Math.abs(item.delta), 0);

  return (
    <div class="wallet-card-scene">
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          hapticImpact("light");
          setFlipped((f) => !f);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            hapticImpact("light");
            setFlipped((f) => !f);
          }
        }}
        class={`wallet-card-3d-inner ${flipped ? "is-flipped" : ""}`}
      >
        {/* Front Face */}
        <div class={`wallet-card-face ${tint.className}`}>
          <div class="wallet-card-sheen" />
          <div class="relative z-10 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <div class="wallet-card-chip" />
              <span class="text-[11px] font-extrabold tracking-wide opacity-90">{t("wallet_card_title")}</span>
            </div>
            <div class="flex items-center gap-2 text-[10px] font-bold opacity-90">
              {onTogglePrivacy && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    hapticImpact("light");
                    onTogglePrivacy();
                  }}
                  aria-label={t("wallet_privacy_toggle")}
                  class="p-1.5 rounded-full bg-[var(--overlay-chip)]"
                >
                  {hideBalance ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
              )}
              <span class="flex items-center gap-1">
                <RotateCw size={11} />
                <span>{t("wallet_card_flip_hint")}</span>
              </span>
            </div>
          </div>

          <div class="relative z-10 py-1 text-center">
            <div class="text-2xl sm:text-3xl font-black tracking-tight tabular-nums">
              {hideBalance ? "•••••" : fmtToman(me.wallet.balance, lang)}{" "}
              <span class="text-sm font-extrabold opacity-90">{t("toman")}</span>
            </div>
            <div class="text-[10px] opacity-80 mt-0.5">{t("wallet_card_subtitle")}</div>
          </div>

          <div class="relative z-10 flex items-end justify-between gap-2 text-[10px]">
            <div class="min-w-0">
              <div class="opacity-70 text-[9px] font-bold uppercase">{t("wallet_card_member_id")}</div>
              <div dir="ltr" class="font-mono font-bold truncate">
                #{me.user.telegram_id} · {displayName}
              </div>
            </div>
            <span class="px-2 py-0.5 rounded-full bg-[var(--overlay-chip)] text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
              {me.user.phone_verified ? <CheckCircle2 size={11} /> : <PhoneCall size={11} />}
              <span>{me.entitlements.plan_name}</span>
            </span>
          </div>
        </div>

        {/* Back Face */}
        <div class={`wallet-card-face wallet-card-face-back ${tint.className}`}>
          <div class="wallet-card-sheen" />
          <div class="relative z-10 flex items-center justify-between text-[10px] font-bold opacity-85">
            <span class="flex items-center gap-1.5">
              <CreditCard size={12} />
              <span>MediaPulse Card</span>
            </span>
            <span class="flex items-center gap-1">
              <RotateCw size={11} />
              <span>{t("wallet_card_flip_hint")}</span>
            </span>
          </div>

          <div class="wallet-card-magstripe relative z-10" />

          <div class="relative z-10 grid grid-cols-2 gap-2 text-center">
            <div class="rounded-xl bg-[var(--overlay-chip)] px-2.5 py-2">
              <div class="text-[9px] opacity-80">{t("wallet_card_total_deposits")}</div>
              <div class="text-xs font-extrabold mt-0.5 tabular-nums">
                {hideBalance ? "•••••" : fmtToman(totalDeposits, lang)}
              </div>
            </div>
            <div class="rounded-xl bg-[var(--overlay-chip)] px-2.5 py-2">
              <div class="text-[9px] opacity-80">{t("wallet_card_total_spent")}</div>
              <div class="text-xs font-extrabold mt-0.5 tabular-nums">
                {hideBalance ? "•••••" : fmtToman(totalSpent, lang)}
              </div>
            </div>
          </div>

          <div class="relative z-10 flex items-center justify-between gap-2 text-[10px]">
            <span class="flex items-center gap-1 opacity-85">
              <WalletIcon size={11} />
              <span>{t("wallet_card_plan_label")}: {me.entitlements.plan_name}</span>
            </span>
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                await navigator.clipboard.writeText(String(me.user.telegram_id)).catch(() => {});
                hapticImpact("light");
                onNotify(t("copied_toast"));
              }}
              dir="ltr"
              class="px-2.5 py-0.5 rounded-full bg-[var(--overlay-chip)] font-mono font-bold inline-flex items-center gap-1"
            >
              <Copy size={10} />
              <span>#{me.user.telegram_id}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

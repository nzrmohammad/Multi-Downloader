import { useState } from "preact/hooks";
import { Eye, EyeOff, Gem, RotateCw } from "lucide-preact";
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
  onNotify?: (msg: string, isError?: boolean) => void;
}

export function WalletCard3d({
  me,
  lang,
  cardColor = "ocean",
  hideBalance = false,
  onTogglePrivacy,
}: Props) {
  const t = createT(lang);
  const [flipped, setFlipped] = useState(false);

  const tint = WALLET_CARD_COLORS.find((c) => c.id === cardColor) || WALLET_CARD_COLORS[0];
  const displayName = (me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`).toUpperCase();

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
        {/* Front Face (Minimal Metallic Remna-Style Card) */}
        <div class={`wallet-card-face ${tint.className}`}>
          <div class="wallet-card-sheen" />
          <div class="wallet-card-sparkles" />

          <div dir="ltr" class="relative z-10 flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-8 h-8 rounded-xl bg-[var(--overlay-chip)] inline-flex items-center justify-center shrink-0">
                <Gem size={16} />
              </span>
              <span dir={lang === "en" ? "ltr" : "rtl"} class="text-xl sm:text-2xl font-black tracking-tight tabular-nums truncate">
                {hideBalance ? "•••••" : fmtToman(me.wallet.balance, lang)}{" "}
                <span class="text-sm font-bold opacity-95">{t("toman")}</span>
              </span>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              {onTogglePrivacy && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    hapticImpact("light");
                    onTogglePrivacy();
                  }}
                  aria-label={t("wallet_privacy_toggle")}
                  class="w-7 h-7 rounded-full bg-[var(--overlay-chip)] flex items-center justify-center"
                >
                  {hideBalance ? <EyeOff size={12} /> : <Eye size={12} />}
                </button>
              )}
              <span class="w-7 h-7 rounded-full bg-[var(--overlay-chip)] flex items-center justify-center opacity-90">
                <RotateCw size={12} />
              </span>
            </div>
          </div>

          <div dir="ltr" class="relative z-10 flex items-center justify-end py-1">
            <div class="wallet-card-chip-silver" />
          </div>

          <div dir="ltr" class="relative z-10 flex items-center justify-between gap-2 text-xs font-extrabold tracking-wider">
            <span class="truncate opacity-95">{displayName}</span>
            <span class="font-mono tabular-nums opacity-95 shrink-0">{me.user.telegram_id}</span>
          </div>
        </div>

        {/* Back Face (Minimal Magnetic Stripe + "Media but lovely") */}
        <div class={`wallet-card-face wallet-card-face-back ${tint.className}`}>
          <div class="wallet-card-sheen" />
          <div class="wallet-card-sparkles" />

          <div class="wallet-card-magstripe relative z-10 mt-1" />

          <div class="relative z-10 flex-1 flex items-center justify-center py-6">
            <span class="text-sm sm:text-base font-extrabold tracking-wide opacity-95">
              Media but lovely
            </span>
          </div>

          <div class="relative z-10 h-4" />
        </div>
      </div>
    </div>
  );
}

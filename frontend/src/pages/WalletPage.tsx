import { useState } from "preact/hooks";
import {
  CheckCircle2,
  Gift,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  Ticket,
  Wallet as WalletIcon,
  Zap,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { GiftModal } from "../components/wallet/GiftModal";
import { TopupModal } from "../components/wallet/TopupModal";
import { TransferModal } from "../components/wallet/TransferModal";
import { api } from "../lib/api";
import { fmtJalaliDate, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { MePayload } from "../types";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WalletPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [topupOpen, setTopupOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const [giftCode, setGiftCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function redeemGift() {
    if (!giftCode.trim()) return;
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/gifts/redeem", { code: giftCode.trim() });
      setGiftCode("");
      hapticNotify("success");
      onNotify(res.message);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="space-y-3.5">
      {/* Centered Glass Wallet Balance Card */}
      <div class="glass-card rounded-3xl p-4 sm:p-5 space-y-3 text-center">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs font-extrabold">
            <IosTile color="green" icon={WalletIcon} size={14} />
            <span>{t("wallet_card_title")}</span>
          </div>
          <span class="px-2.5 py-1 rounded-full inset-box text-[11px] font-bold flex items-center gap-1 text-[var(--accent)]">
            <RefreshCw size={11} />
            <span>{t("toman")}</span>
          </span>
        </div>

        <div class="py-1">
          <div class="text-2xl sm:text-3xl font-black text-status-success tracking-tight">
            {fmtToman(me.wallet.balance, lang)} <span class="text-base font-extrabold">{t("toman")}</span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] mt-1">{t("wallet_card_subtitle")}</p>
        </div>

        <div class="flex items-center justify-center gap-2 text-[11px]">
          <span class={`px-2.5 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${me.user.phone_verified ? "badge-success" : "badge-warning"}`}>
            {me.user.phone_verified ? <CheckCircle2 size={12} /> : <PhoneCall size={12} />}
            <span>{me.user.phone_verified ? t("phone_verified") : t("phone_needed")}</span>
          </span>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(String(me.user.telegram_id)).catch(() => {});
              hapticImpact("light");
              onNotify(t("copied_toast"));
            }}
            dir="ltr"
            class="px-2.5 py-0.5 rounded-full inset-box font-mono font-bold text-[var(--text-secondary)]"
          >
            #{me.user.telegram_id}
          </button>
        </div>
      </div>

      {/* 3 Remnabot Quick Action Tiles */}
      <div class="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setTopupOpen(true);
          }}
          class="glass-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 transition active:scale-[0.98]"
        >
          <IosTile color="blue" icon={Plus} size={17} />
          <span class="text-[11px] font-bold">{t("wallet_act_topup")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setGiftOpen(true);
          }}
          class="glass-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 transition active:scale-[0.98]"
        >
          <IosTile color="pink" icon={Gift} size={17} />
          <span class="text-[11px] font-bold">{t("wallet_act_gift")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setTransferOpen(true);
          }}
          class="glass-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 transition active:scale-[0.98]"
        >
          <IosTile color="green" icon={Send} size={17} />
          <span class="text-[11px] font-bold">{t("wallet_act_transfer")}</span>
        </button>
      </div>

      {/* Gift Code / Gift Link Redemption Pill Box */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-2">
          <IosTile color="amber" icon={Ticket} size={14} />
          <span>{t("wallet_gift_card_title")}</span>
        </div>
        <div class="flex gap-2">
          <input
            id="mp-gift-input"
            type="text"
            dir="ltr"
            value={giftCode}
            onInput={(e) => setGiftCode((e.target as HTMLInputElement).value)}
            placeholder={t("gift_ph")}
            class="input-base rounded-full flex-1 px-4"
          />
          <button
            type="button"
            disabled={busy || !giftCode.trim()}
            onClick={redeemGift}
            class="btn-primary rounded-full w-auto px-4 shrink-0 flex items-center gap-1"
          >
            <Zap size={13} />
            <span>{t("wallet_apply_btn")}</span>
          </button>
        </div>
      </div>

      {/* Wallet Transactions Ledger */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="flex items-center justify-between">
          <div class="font-bold text-xs flex items-center gap-2">
            <IosTile color="cyan" icon={WalletIcon} size={14} />
            <span>{t("wallet_ledger_title")}</span>
          </div>
          <button type="button" onClick={onReloadMe} class="text-[11px] font-bold text-[var(--accent)] flex items-center gap-1">
            <RefreshCw size={12} />
          </button>
        </div>
        {me.wallet.ledger.length === 0 ? (
          <div class="text-xs text-[var(--text-secondary)] text-center py-3">{t("wallet_ledger_empty")}</div>
        ) : (
          <div class="space-y-1.5">
            {me.wallet.ledger.map((item) => (
              <div key={item.id} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <div class="font-bold truncate">{item.note || item.kind}</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{fmtJalaliDate(item.created_at, lang)}</div>
                </div>
                <span
                  dir="ltr"
                  class={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                    item.delta >= 0 ? "badge-success" : "badge-danger"
                  }`}
                >
                  {item.delta >= 0 ? `+${fmtToman(item.delta, lang)}` : fmtToman(item.delta, lang)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <TopupModal
        open={topupOpen}
        me={me}
        lang={lang}
        onClose={() => setTopupOpen(false)}
        onReloadMe={onReloadMe}
        onNotify={onNotify}
      />
      <GiftModal
        open={giftOpen}
        me={me}
        lang={lang}
        onClose={() => setGiftOpen(false)}
        onSuccess={onReloadMe}
        onNotify={onNotify}
      />
      <TransferModal
        open={transferOpen}
        balance={me.wallet.balance}
        lang={lang}
        onClose={() => setTransferOpen(false)}
        onSuccess={onReloadMe}
        onNotify={onNotify}
      />
    </div>
  );
}

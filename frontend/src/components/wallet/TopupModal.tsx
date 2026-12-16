import { useState } from "preact/hooks";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  CreditCard,
  Star,
  Wallet as WalletIcon,
  X,
  Zap,
} from "lucide-preact";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramInvoice, openVerifyPhoneInBot } from "../../lib/telegram";
import type { MePayload } from "../../types";

type TopupMethod = "card" | "stars" | "crypto";

interface Props {
  open: boolean;
  me: MePayload;
  lang: Lang;
  onClose: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CARD_PRESETS = [100_000, 200_000, 500_000, 1_000_000];

export function TopupModal({ open, me, lang, onClose, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const hasStars = Boolean(me.wallet.stars_enabled);
  const hasCrypto = Boolean(me.wallet.crypto_coins && me.wallet.crypto_coins.length > 0);

  const [method, setMethod] = useState<TopupMethod>("card");
  const [amount, setAmount] = useState(100_000);
  const [showWarningDetails, setShowWarningDetails] = useState(false);
  const [cardStep, setCardStep] = useState<"amount" | "invoice">("amount");
  const [trackingCode, setTrackingCode] = useState("");
  const [busy, setBusy] = useState(false);

  const [cryptoInvoice, setCryptoInvoice] = useState<{
    code: string;
    coin: string;
    amount_toman: number;
    expected_coin_amount: string;
    wallet_address: string;
    memo: string | null;
  } | null>(null);

  if (!open) return null;

  async function copyCard() {
    if (!me.wallet.card_number) return;
    await navigator.clipboard.writeText(me.wallet.card_number);
    hapticNotify("success");
    onNotify(t("card_copied"));
  }

  async function submitTopup() {
    setBusy(true);
    hapticImpact("medium");
    try {
      await api.post("/api/user/wallet/topup", {
        amount,
        tracking_code: trackingCode.trim(),
      });
      hapticNotify("success");
      setTrackingCode("");
      setCardStep("amount");
      onClose();
      onNotify(t("topup_ok"));
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function payWithStars(stars: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ invoice_url: string }>("/api/user/wallet/stars-invoice", { stars });
      openTelegramInvoice(res.invoice_url, (status) => {
        if (status === "paid") {
          hapticNotify("success");
          onNotify(t("stars_ok"));
          onClose();
          onReloadMe();
        }
      });
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function createCrypto(coin: string) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{
        code: string;
        coin: string;
        amount_toman: number;
        expected_coin_amount: string;
        wallet_address: string;
        memo: string | null;
      }>("/api/user/wallet/crypto-invoice", { coin, amount_toman: amount });
      setCryptoInvoice(res);
      hapticNotify("success");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-50 modal-backdrop-blur flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto anim-pop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div class="w-full max-w-[420px] max-h-[90vh] overflow-y-auto no-scrollbar remna-sheet p-4 sm:p-5 my-auto space-y-3.5">
        <div class="remna-sheet-handle" />

        {/* Header */}
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent)] mb-0.5">
              <WalletIcon size={13} class="text-status-success" />
              <span>{t("topup_modal_badge")}</span>
            </div>
            <div class="font-extrabold text-sm sm:text-base">{t("topup_modal_title_full")}</div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Warning Notice Banner */}
        <div class="notice-warning-box px-3 py-2.5 space-y-1.5">
          <button
            type="button"
            onClick={() => setShowWarningDetails((v) => !v)}
            class="w-full flex items-center justify-between gap-2 text-xs font-extrabold text-status-warning"
          >
            <span class="flex items-center gap-1.5">
              <AlertTriangle size={14} />
              <span>{t("topup_warning_title")}</span>
            </span>
            <span class="px-2.5 py-0.5 rounded-full inset-box text-[10.5px] font-bold inline-flex items-center gap-1">
              <span>{t("topup_details_btn")}</span>
              {showWarningDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </span>
          </button>
          {showWarningDetails && (
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("topup_warning_body")}</p>
          )}
        </div>

        {/* Payment Method Switcher */}
        <div class="ios-segment-track">
          <button
            type="button"
            onClick={() => setMethod("card")}
            class={`ios-segment-btn flex items-center justify-center gap-1 ${method === "card" ? "ios-segment-active" : ""}`}
          >
            <CreditCard size={13} class="text-status-success" />
            <span>{t("topup_method_card")}</span>
          </button>
          {hasCrypto && (
            <button
              type="button"
              onClick={() => setMethod("crypto")}
              class={`ios-segment-btn flex items-center justify-center gap-1 ${method === "crypto" ? "ios-segment-active" : ""}`}
            >
              <Coins size={13} class="text-status-info" />
              <span>{t("topup_method_crypto")}</span>
            </button>
          )}
          {hasStars && (
            <button
              type="button"
              onClick={() => setMethod("stars")}
              class={`ios-segment-btn flex items-center justify-center gap-1 ${method === "stars" ? "ios-segment-active" : ""}`}
            >
              <Star size={13} class="text-status-warning" />
              <span>{t("topup_method_stars")}</span>
            </button>
          )}
        </div>

        {/* Preset 2x2 Grid + Custom Input (Card & Crypto) */}
        {method !== "stars" && (
          <div class="space-y-2">
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("topup_desired_amount")}</div>
            <div class="grid grid-cols-2 gap-2">
              {CARD_PRESETS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setAmount(v);
                  }}
                  class={`py-2 px-3 rounded-full text-xs font-bold transition ${
                    amount === v ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-primary)]"
                  }`}
                >
                  {fmtToman(v, lang)} {t("toman")}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={me.wallet.min_topup || 10000}
              step={5000}
              dir="ltr"
              value={amount || ""}
              onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value) || 0)}
              placeholder={t("topup_custom_ph")}
              class="input-base rounded-2xl px-3.5 py-2.5 font-mono font-bold text-left"
            />
          </div>
        )}

        {/* Card Flow */}
        {method === "card" && (
          !me.user.phone_verified ? (
            <div class="inset-box p-3.5 border border-status-warning/40 space-y-2.5">
              <div class="font-bold text-xs text-status-warning">{t("phone_gate_title")}</div>
              <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("phone_gate_desc")}</p>
              <button
                type="button"
                onClick={() => openVerifyPhoneInBot(me.bot_username)}
                class="w-full py-2.5 rounded-full bg-status-warning text-[var(--text-on-warning)] font-bold text-xs"
              >
                {t("phone_gate_btn")}
              </button>
            </div>
          ) : cardStep === "amount" ? (
            <div class="space-y-2.5">
              <div class="inset-box p-3 rounded-2xl space-y-1 border border-status-success/25">
                <div class="flex items-center justify-between">
                  <span class="font-extrabold text-xs flex items-center gap-1.5">
                    <Zap size={13} class="text-status-warning" />
                    <span>{t("topup_card_instant_title")}</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full badge-success text-[10px] font-bold">{t("topup_auto_badge")}</span>
                </div>
                <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("topup_card_instant_desc")}</p>
              </div>
              <button
                type="button"
                disabled={!me.wallet.card_number || amount < (me.wallet.min_topup || 1000)}
                onClick={() => {
                  hapticImpact("light");
                  setCardStep("invoice");
                }}
                class="w-full py-3 rounded-full btn-emerald-instant font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Zap size={15} />
                <span>{t("topup_create_invoice_btn")}</span>
              </button>
            </div>
          ) : me.wallet.card_number ? (
            <div class="space-y-2.5 anim-pop">
              <div
                onClick={copyCard}
                class="inset-box p-3 rounded-2xl flex items-center justify-between cursor-pointer active:scale-[0.99]"
              >
                <div>
                  <div dir="ltr" class="font-mono font-bold text-sm tracking-wider">{me.wallet.card_number}</div>
                  <div class="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {me.wallet.card_holder} {me.wallet.bank_name ? `· ${me.wallet.bank_name}` : ""}
                  </div>
                </div>
                <Copy size={16} class="text-[var(--accent)]" />
              </div>

              <input
                type="text"
                value={trackingCode}
                onInput={(e) => setTrackingCode((e.target as HTMLInputElement).value)}
                placeholder={t("tracking_ph")}
                class="input-base rounded-2xl px-3.5 py-2.5"
              />

              <div class="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCardStep("amount")}
                  class="btn-secondary rounded-full text-xs"
                >
                  {lang === "fa" ? "بازگشت" : "Back"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitTopup}
                  class="col-span-2 py-2.5 rounded-full btn-emerald-instant font-extrabold text-xs flex items-center justify-center gap-1.5"
                >
                  <CreditCard size={14} />
                  <span>{t("submit_topup", { amount: fmtToman(amount, lang) })}</span>
                </button>
              </div>
            </div>
          ) : (
            <div class="inset-box p-3 text-xs text-center text-[var(--text-secondary)]">—</div>
          )
        )}

        {/* Stars Flow */}
        {method === "stars" && hasStars && (
          <div class="space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5 text-status-warning">
              <Star size={14} />
              <span>{t("stars_title")}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              {[50, 100, 250, 500].map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => payWithStars(s)}
                  class="py-2.5 rounded-2xl badge-warning text-xs font-extrabold"
                >
                  ⭐ {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Crypto Flow */}
        {method === "crypto" && hasCrypto && (
          <div class="space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5 text-status-info">
              <Coins size={14} />
              <span>{t("crypto_title", { amount: fmtToman(amount, lang) })}</span>
            </div>
            <div class="flex gap-2">
              {me.wallet.crypto_coins!.map((c) => (
                <button
                  key={c.coin}
                  type="button"
                  disabled={busy}
                  onClick={() => createCrypto(c.coin)}
                  class="flex-1 py-2.5 rounded-2xl badge-info text-xs font-bold"
                >
                  {t("pay_coin", { coin: c.coin })}
                </button>
              ))}
            </div>
            {cryptoInvoice && (
              <div class="inset-box p-3 text-xs space-y-1.5 rounded-2xl">
                <div class="font-bold text-status-info">
                  {t("exact_amount")} <code dir="ltr">{cryptoInvoice.expected_coin_amount} {cryptoInvoice.coin}</code>
                </div>
                <div class="text-[11px] break-all text-[var(--text-secondary)]">
                  {t("wallet_addr")} {cryptoInvoice.wallet_address}
                </div>
                {cryptoInvoice.memo && (
                  <div class="text-[11px] text-status-warning">
                    {t("memo_required")} <code dir="ltr">{cryptoInvoice.memo}</code>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

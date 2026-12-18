import { useEffect, useState } from "preact/hooks";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  CreditCard,
  Star,
  Wallet as WalletIcon,
  Zap,
} from "lucide-preact";
import { SheetModal } from "../SheetModal";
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
  initialAmount?: number;
  onClose: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CARD_PRESETS = [100_000, 200_000, 500_000, 1_000_000];

export function TopupModal({ open, me, lang, initialAmount, onClose, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const hasCard = me.wallet.card_enabled !== false && me.wallet.card_manual_receipt_enabled !== false;
  const hasStars = Boolean(me.wallet.stars_enabled);
  const hasCrypto = Boolean(me.wallet.crypto_coins && me.wallet.crypto_coins.length > 0);
  const needsPhoneGate = me.wallet.card_require_phone_verification !== false && !me.user.phone_verified;

  const [method, setMethod] = useState<TopupMethod>(hasCard ? "card" : hasCrypto ? "crypto" : "stars");
  const [amount, setAmount] = useState(initialAmount || 100_000);
  const [showWarningDetails, setShowWarningDetails] = useState(false);
  const [cardStep, setCardStep] = useState<"amount" | "invoice">("amount");
  const [trackingCode, setTrackingCode] = useState("");
  const [busy, setBusy] = useState(false);
  const minTopup = Math.max(1000, me.wallet.min_topup || 10_000);
  const hasMaxCap = typeof me.wallet.max_topup === "number" && me.wallet.max_topup > 0;
  const maxTopup = hasMaxCap ? me.wallet.max_topup! : Number.MAX_SAFE_INTEGER;
  const visiblePresets = CARD_PRESETS.filter((v) => v >= minTopup && v <= maxTopup);
  const amountValid = amount >= minTopup && amount <= maxTopup;

  const [cryptoInvoice, setCryptoInvoice] = useState<{
    code: string;
    coin: string;
    amount_toman: number;
    expected_coin_amount: string;
    wallet_address: string;
    memo: string | null;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setMethod(hasCard ? "card" : hasCrypto ? "crypto" : "stars");
      setCardStep("amount");
      setCryptoInvoice(null);
      setTrackingCode("");
      setShowWarningDetails(false);
      if (initialAmount) {
        setAmount(Math.max(minTopup, Math.min(maxTopup, initialAmount)));
      }
    }
  }, [open, initialAmount]);

  if (!open) return null;

  async function copyCard() {
    if (!me.wallet.card_number) return;
    await navigator.clipboard.writeText(me.wallet.card_number).catch(() => {});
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
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("topup_modal_title_full")}
      badgeText={t("topup_modal_badge")}
      icon={WalletIcon}
      iconColor="green"
      busy={busy}
    >

        {/* Payment Method Switcher */}
        {me.wallet_bonus?.active && me.wallet_bonus.percent > 0 && (
          <div class="badge-success rounded-2xl px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span class="font-bold">
              {lang === "en"
                ? `🎁 Top-up Bonus: +${me.wallet_bonus.percent}% automatic bonus credit`
                : `🎁 ساعت طلایی شارژ کیف پول: ${me.wallet_bonus.percent}% شارژ هدیه خودکار`}
            </span>
            {me.wallet_bonus.min_amount > 0 && (
              <span class="text-[10.5px] opacity-90 shrink-0 tabular-nums">
                {lang === "en" ? `Min ${fmtToman(me.wallet_bonus.min_amount, lang)}` : `حداقل ${fmtToman(me.wallet_bonus.min_amount, lang)}`}
              </span>
            )}
          </div>
        )}

        <div class="ios-segment-track">
          {hasCard && (
            <button
              type="button"
              onClick={() => setMethod("card")}
              class={`ios-segment-btn flex items-center justify-center gap-1 ${method === "card" ? "ios-segment-active" : ""}`}
            >
              <CreditCard size={13} class="text-status-success" />
              <span>{t("topup_method_card")}</span>
            </button>
          )}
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

        {/* Warning Notice Banner (shown only for Card-to-Card) */}
        {method === "card" && (
          <div class="notice-warning-box px-3 py-2 space-y-1">
            <button
              type="button"
              onClick={() => setShowWarningDetails((v) => !v)}
              class="w-full flex items-center justify-between gap-2 text-[11.5px] font-bold text-status-warning"
            >
              <span class="flex items-center gap-1.5">
                <AlertTriangle size={13} />
                <span>{t("topup_warning_title")}</span>
              </span>
              <span class="px-2 py-0.5 rounded-full inset-box text-[10.5px] font-bold inline-flex items-center gap-1">
                <span>{t("topup_details_btn")}</span>
                {showWarningDetails ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              </span>
            </button>
            {showWarningDetails && (
              <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("topup_warning_body")}</p>
            )}
          </div>
        )}

        {/* Preset 2x2 Grid + Custom Input (Card & Crypto) */}
        {method !== "stars" && (
          <div class="space-y-2">
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("topup_desired_amount")}</div>
            {visiblePresets.length > 0 && (
              <div class="grid grid-cols-2 gap-2">
                {visiblePresets.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setAmount(v);
                    }}
                    class={`py-2 px-3 rounded-full text-xs font-bold transition ${
                      amount === v ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-primary)]"
                    }`}
                  >
                    {fmtToman(v, lang)} {t("toman")}
                  </button>
                ))}
              </div>
            )}
            <input
              type="number"
              min={minTopup}
              max={hasMaxCap ? maxTopup : undefined}
              step={5000}
              dir="ltr"
              value={amount || ""}
              onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value) || 0)}
              placeholder={t("topup_custom_ph")}
              class="input-base rounded-2xl px-3.5 py-2.5 font-mono font-bold text-left"
            />
            {amount > 0 && !amountValid && (
              <div class="text-[11px] font-bold text-status-danger">
                {hasMaxCap
                  ? lang === "en"
                    ? `Allowed range: ${fmtToman(minTopup, lang)} – ${fmtToman(maxTopup, lang)} Toman`
                    : `بازه مجاز شارژ: ${fmtToman(minTopup, lang)} تا ${fmtToman(maxTopup, lang)} تومان`
                  : lang === "en"
                    ? `Minimum top-up: ${fmtToman(minTopup, lang)} Toman`
                    : `حداقل مبلغ شارژ: ${fmtToman(minTopup, lang)} تومان`}
              </div>
            )}
          </div>
        )}

        {/* Card Flow */}
        {method === "card" && (
          needsPhoneGate ? (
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
                  <span class="font-bold text-xs flex items-center gap-1.5">
                    <Zap size={13} class="text-status-warning" />
                    <span>{t("topup_card_instant_title")}</span>
                  </span>
                  <span class="px-2 py-0.5 rounded-full badge-success text-[10.5px] font-bold">{t("topup_auto_badge")}</span>
                </div>
                <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{t("topup_card_instant_desc")}</p>
              </div>
              <button
                type="button"
                disabled={!me.wallet.card_number || !amountValid}
                onClick={() => {
                  hapticImpact("light");
                  setCardStep("invoice");
                }}
                class="w-full py-3 rounded-full btn-emerald-instant font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Zap size={15} />
                <span>{t("topup_create_invoice_btn")}</span>
              </button>
            </div>
          ) : me.wallet.card_number ? (
            <form
              class="space-y-2.5 anim-pop"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy) submitTopup();
              }}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={copyCard}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    copyCard();
                  }
                }}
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
                  {t("common_back")}
                </button>
                <button
                  type="submit"
                  disabled={busy || !trackingCode.trim()}
                  class="col-span-2 py-2.5 rounded-full btn-emerald-instant font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CreditCard size={14} />
                  <span>{t("submit_topup", { amount: fmtToman(amount, lang) })}</span>
                </button>
              </div>
            </form>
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
              {[50, 100, 250, 500].map((s) => {
                const eqToman = (me.wallet.stars_rate_toman || 0) * s;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => payWithStars(s)}
                    class="py-2.5 rounded-2xl badge-warning text-xs font-bold flex flex-col items-center justify-center gap-0.5"
                  >
                    <span>⭐ {s}</span>
                    {eqToman > 0 && (
                      <span class="text-[9.5px] opacity-85 tabular-nums">
                        {fmtToman(eqToman, lang)} {t("toman")}
                      </span>
                    )}
                  </button>
                );
              })}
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
                  disabled={busy || !amountValid}
                  onClick={() => createCrypto(c.coin)}
                  class="flex-1 py-2.5 rounded-2xl badge-info text-xs font-bold disabled:opacity-50"
                >
                  {t("pay_coin", { coin: c.coin })}
                </button>
              ))}
            </div>
            {cryptoInvoice && (
              <div class="inset-box p-3 text-xs space-y-2 rounded-2xl">
                <div class="flex items-center justify-between gap-2">
                  <div class="font-bold text-status-info">
                    {t("exact_amount")} <code dir="ltr">{cryptoInvoice.expected_coin_amount} {cryptoInvoice.coin}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        .writeText(cryptoInvoice.expected_coin_amount)
                        .then(() => onNotify(t("copied_toast")))
                        .catch(() => {});
                    }}
                    class="badge-info px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy size={11} />
                    <span>{t("copy_btn")}</span>
                  </button>
                </div>
                <div class="flex items-start justify-between gap-2">
                  <div class="text-[11px] break-all text-[var(--text-secondary)]">
                    {t("wallet_addr")} <code dir="ltr">{cryptoInvoice.wallet_address}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        .writeText(cryptoInvoice.wallet_address)
                        .then(() => onNotify(t("copied_toast")))
                        .catch(() => {});
                    }}
                    class="badge-muted px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                  >
                    <Copy size={11} />
                    <span>{t("copy_btn")}</span>
                  </button>
                </div>
                {cryptoInvoice.memo && (
                  <div class="flex items-center justify-between gap-2">
                    <div class="text-[11px] text-status-warning">
                      {t("memo_required")} <code dir="ltr">{cryptoInvoice.memo}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          .writeText(cryptoInvoice.memo || "")
                          .then(() => onNotify(t("copied_toast")))
                          .catch(() => {});
                      }}
                      class="badge-warning px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Copy size={11} />
                      <span>{t("copy_btn")}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
    </SheetModal>
  );
}

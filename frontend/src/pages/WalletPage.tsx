import { useEffect, useState } from "preact/hooks";
import {
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Gift,
  PhoneCall,
  Plus,
  RefreshCw,
  Share2,
  Star,
  Ticket,
  Wallet as WalletIcon,
  Zap,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { api } from "../lib/api";
import { fmtJalaliDate, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramInvoice, openVerifyPhoneInBot } from "../lib/telegram";
import type { GiftDropItem, MePayload } from "../types";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WalletPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [activePanel, setActivePanel] = useState<"topup" | "drop" | null>("topup");
  const [amount, setAmount] = useState(100_000);
  const [trackingCode, setTrackingCode] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [busy, setBusy] = useState(false);

  const [giftDrops, setGiftDrops] = useState<GiftDropItem[]>([]);
  const [dropDownloads, setDropDownloads] = useState("5");
  const [dropClaims, setDropClaims] = useState("3");

  const [cryptoInvoice, setCryptoInvoice] = useState<{
    code: string;
    coin: string;
    amount_toman: number;
    expected_coin_amount: string;
    wallet_address: string;
    memo: string | null;
  } | null>(null);

  async function loadDrops() {
    try {
      const res = await api.get<{ ok: boolean; drops: GiftDropItem[] }>("/api/user/gift-drops");
      setGiftDrops(res.drops || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadDrops();
  }, []);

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
    <div class="space-y-3.5">
      {/* Clean Centered Glass Wallet Balance Card (Screenshot 5 style) */}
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

      {/* 3 Quick Action Tiles (Screenshot 5 style) */}
      <div class="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setActivePanel(activePanel === "topup" ? null : "topup");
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
            document.getElementById("mp-gift-input")?.focus();
          }}
          class="glass-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 transition active:scale-[0.98]"
        >
          <IosTile color="amber" icon={Ticket} size={17} />
          <span class="text-[11px] font-bold">{t("wallet_act_gift")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setActivePanel(activePanel === "drop" ? null : "drop");
          }}
          class="glass-card rounded-2xl py-3 px-2 flex flex-col items-center gap-1.5 transition active:scale-[0.98]"
        >
          <IosTile color="pink" icon={Gift} size={17} />
          <span class="text-[11px] font-bold">{t("wallet_act_drop")}</span>
        </button>
      </div>

      {/* Gift Code / Card Redemption Pill Box */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-2">
          <IosTile color="pink" icon={Ticket} size={14} />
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

      {/* Viral Gift Drop Creator Panel */}
      {activePanel === "drop" && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5 anim-pop">
          <div class="font-bold text-xs flex items-center gap-2">
            <IosTile color="pink" icon={Share2} size={14} />
            <span>{t("gift_drop_title")}</span>
          </div>
          <div class="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={1}
              max={100}
              value={dropDownloads}
              onInput={(e) => setDropDownloads((e.target as HTMLInputElement).value)}
              placeholder="تعداد دانلود"
              class="input-base py-1.5"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={dropClaims}
              onInput={(e) => setDropClaims((e.target as HTMLInputElement).value)}
              placeholder="ظرفیت نفر"
              class="input-base py-1.5"
            />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const res = await api.post<{ drop: GiftDropItem }>("/api/user/gift-drops", {
                    downloads_per_claim: Number(dropDownloads || 5),
                    max_claims: Number(dropClaims || 1),
                  });
                  await navigator.clipboard.writeText(res.drop.share_url).catch(() => {});
                  hapticNotify("success");
                  onNotify("🎁 لینک هدیه ساخته و کپی شد!");
                  loadDrops();
                  onReloadMe();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setBusy(false);
                }
              }}
              class="btn-primary py-1.5"
            >
              {t("gift_drop_btn")}
            </button>
          </div>
          {giftDrops.slice(0, 3).map((d) => (
            <div key={d.id} class="inset-box px-3 py-1.5 flex items-center justify-between text-[11px]">
              <span class="truncate">
                <code>{d.code}</code> · +{d.downloads_per_claim} DL ({d.claimed_count}/{d.max_claims})
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(d.share_url).catch(() => {});
                  onNotify(t("copied_toast"));
                }}
                class="badge-accent px-2 py-0.5 rounded-lg font-bold"
              >
                Copy
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Top-Up Methods Panel (Card-to-Card / Stars / Crypto) */}
      {activePanel === "topup" && (
        <div class="space-y-3 anim-pop">
          {!me.user.phone_verified ? (
            <div class="glass-card rounded-3xl p-4 border border-status-warning/40 space-y-3">
              <div class="font-bold text-sm text-status-warning">{t("phone_gate_title")}</div>
              <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{t("phone_gate_desc")}</p>
              <button
                type="button"
                onClick={() => openVerifyPhoneInBot(me.bot_username)}
                class="w-full py-2.5 rounded-full bg-status-warning text-[var(--text-on-warning)] font-bold text-xs"
              >
                {t("phone_gate_btn")}
              </button>
            </div>
          ) : me.wallet.card_number ? (
            <div class="glass-card rounded-3xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div class="font-bold text-sm flex items-center gap-2">
                  <IosTile color="blue" icon={CreditCard} size={15} />
                  <span>{t("card_topup_title")}</span>
                </div>
                {me.wallet.bank_name && (
                  <span class="text-[11px] px-2 py-0.5 rounded-full badge-muted">{me.wallet.bank_name}</span>
                )}
              </div>

              <div
                onClick={copyCard}
                class="inset-box p-3 flex items-center justify-between cursor-pointer active:scale-[0.99]"
              >
                <div>
                  <div dir="ltr" class="font-mono font-bold text-sm tracking-wider">{me.wallet.card_number}</div>
                  <div class="text-xs text-[var(--text-secondary)] mt-0.5">{me.wallet.card_holder}</div>
                </div>
                <Copy size={16} class="text-[var(--accent)]" />
              </div>

              <div class="flex flex-wrap gap-2">
                {[50_000, 100_000, 200_000, 500_000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(v)}
                    class={`px-3 py-1.5 rounded-full text-xs font-bold ${
                      amount === v ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                    }`}
                  >
                    {fmtToman(v, lang)} {t("toman_short")}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={trackingCode}
                onInput={(e) => setTrackingCode((e.target as HTMLInputElement).value)}
                placeholder={t("tracking_ph")}
                class="input-base"
              />

              <button type="button" disabled={busy} onClick={submitTopup} class="btn-primary rounded-full">
                {t("submit_topup", { amount: fmtToman(amount, lang) })}
              </button>
            </div>
          ) : null}

          {(me.wallet.stars_enabled || (me.wallet.crypto_coins && me.wallet.crypto_coins.length > 0)) && (
            <div class="glass-card rounded-3xl p-4 space-y-3">
              {me.wallet.stars_enabled && (
                <div class="space-y-2">
                  <div class="font-bold text-xs flex items-center gap-1.5 text-status-warning">
                    <Star size={15} />
                    <span>{t("stars_title")}</span>
                  </div>
                  <div class="grid grid-cols-4 gap-1.5">
                    {[50, 100, 250, 500].map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={busy}
                        onClick={() => payWithStars(s)}
                        class="py-2 rounded-xl badge-warning text-xs font-bold"
                      >
                        ⭐ {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {me.wallet.crypto_coins && me.wallet.crypto_coins.length > 0 && (
                <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div class="font-bold text-xs flex items-center gap-1.5 text-status-info">
                    <Coins size={15} />
                    <span>{t("crypto_title", { amount: fmtToman(amount, lang) })}</span>
                  </div>
                  <div class="flex gap-2">
                    {me.wallet.crypto_coins.map((c) => (
                      <button
                        key={c.coin}
                        type="button"
                        disabled={busy}
                        onClick={() => createCrypto(c.coin)}
                        class="flex-1 py-2 rounded-xl badge-info text-xs font-bold"
                      >
                        {t("pay_coin", { coin: c.coin })}
                      </button>
                    ))}
                  </div>
                  {cryptoInvoice && (
                    <div class="inset-box p-3 text-xs space-y-1.5">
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
          )}
        </div>
      )}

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
    </div>
  );
}

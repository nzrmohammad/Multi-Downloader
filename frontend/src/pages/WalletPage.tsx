import { useState } from "preact/hooks";
import {
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Crown,
  Gift,
  PhoneCall,
  Share2,
  Sparkles,
  Star,
  Users,
  Wallet as WalletIcon,
} from "lucide-preact";
import { api } from "../lib/api";
import { fmtJalaliDate, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramInvoice, openVerifyPhoneInBot } from "../lib/telegram";
import type { MePayload } from "../types";

type WalletSection = "plans" | "topup";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WalletPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<WalletSection>("plans");
  const [amount, setAmount] = useState(100_000);
  const [trackingCode, setTrackingCode] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [busy, setBusy] = useState(false);

  const [cryptoInvoice, setCryptoInvoice] = useState<{
    code: string;
    coin: string;
    amount_toman: number;
    expected_coin_amount: string;
    wallet_address: string;
    memo: string | null;
  } | null>(null);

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

  async function addTeamMember() {
    if (!teamMemberId.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/team", { member_telegram_id: teamMemberId.trim() });
      setTeamMemberId("");
      hapticNotify("success");
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function removeTeamMember(memberId: number) {
    try {
      await api.del(`/api/user/team/${memberId}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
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

  async function buyPlan(planId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/plans/buy", {
        plan_id: planId,
        coupon_code: couponCode.trim() || null,
      });
      hapticNotify("success");
      onNotify(`🎉 ${res.message}`);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function buyAddon(packId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/addons/buy", { pack_id: packId });
      hapticNotify("success");
      onNotify(`⚡ ${res.message}`);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function sharePaylink(planId: number) {
    hapticImpact("light");
    try {
      const res = await api.post<{ share_url: string }>("/api/user/paylinks", { plan_id: planId });
      await navigator.clipboard.writeText(res.share_url);
      hapticNotify("success");
      onNotify(t("paylink_copied"));
    } catch (err) {
      onNotify((err as Error).message, true);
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
      {/* Holographic Wallet Card */}
      <div class="wallet-holo-card rounded-3xl p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <WalletIcon size={13} class="text-[var(--accent)]" />
              <span>{t("wallet_balance")}</span>
            </div>
            <div class="text-2xl font-extrabold mt-0.5 tracking-tight">
              {fmtToman(me.wallet.balance, lang)} <span class="text-xs font-semibold text-[var(--text-secondary)]">{t("toman")}</span>
            </div>
          </div>
          <span class={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${me.user.phone_verified ? "badge-success" : "badge-warning"}`}>
            {me.user.phone_verified ? <CheckCircle2 size={13} /> : <PhoneCall size={13} />}
            <span>{me.user.phone_verified ? t("phone_verified") : t("phone_needed")}</span>
          </span>
        </div>

        <div class="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
          <div>
            <span>{me.entitlements.plan_name}</span>
            {me.entitlements.expires_at && (
              <span> · {t("plan_expires")} {fmtJalaliDate(me.entitlements.expires_at, lang)}</span>
            )}
            {me.entitlements.is_team_member && (
              <span class="mx-1.5 px-2 py-0.5 rounded-full badge-info text-[10px] font-bold">{t("team_inherited")}</span>
            )}
          </div>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(String(me.user.telegram_id)).catch(() => {});
              hapticImpact("light");
              onNotify(t("copied_toast"));
            }}
            dir="ltr"
            class="font-mono font-bold text-[var(--accent)] hover:underline"
          >
            #{me.user.telegram_id}
          </button>
        </div>
      </div>

      {/* 2-Tab Segmented Switcher */}
      <div class="ios-segment-track">
        {(
          [
            ["plans", t("wallet_tab_plans")],
            ["topup", t("wallet_tab_topup")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSection(id);
            }}
            class={`ios-segment-btn ${section === id ? "ios-segment-active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "plans" && (
        <div class="space-y-3.5">
          {/* Subscription Plans */}
          <div class="space-y-2.5">
            <div class="flex items-center justify-between">
              <h3 class="font-extrabold text-sm flex items-center gap-1.5">
                <Crown size={16} class="text-status-warning" />
                <span>{t("plans_title")}</span>
              </h3>
              <input
                type="text"
                dir="ltr"
                value={couponCode}
                onInput={(e) => setCouponCode((e.target as HTMLInputElement).value)}
                placeholder={t("coupon_ph")}
                class="input-base w-28 py-1"
              />
            </div>

            {me.plans.map((p) => (
              <div key={p.id} class="glass-card rounded-3xl p-4 space-y-2.5">
                <div class="flex items-center justify-between">
                  <div class="font-extrabold text-sm flex items-center gap-1.5">
                    <Sparkles size={15} class="text-[var(--accent)]" />
                    <span>{lang === "en" ? p.name_en || p.name_fa : p.name_fa}</span>
                  </div>
                  <div class="font-extrabold text-sm text-[var(--accent)]">
                    {fmtToman(p.price_toman, lang)} {t("toman")}
                  </div>
                </div>
                <p class="text-xs text-[var(--text-secondary)]">
                  {lang === "en" ? p.description_en || p.description_fa : p.description_fa}
                </p>
                <div class="flex flex-wrap gap-1.5 text-[11px] text-[var(--text-secondary)]">
                  <span class="px-2 py-0.5 rounded-lg badge-muted">
                    {p.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: p.daily_quota })}
                  </span>
                  <span class="px-2 py-0.5 rounded-lg badge-muted">{t("max_quality_badge", { q: p.max_quality })}</span>
                  <span class="px-2 py-0.5 rounded-lg badge-muted">{t("max_file_badge", { mb: p.max_file_mb })}</span>
                  {p.allow_private_ig && <span class="px-2 py-0.5 rounded-lg badge-ig">IG Private</span>}
                  {p.priority_queue && <span class="px-2 py-0.5 rounded-lg badge-warning">VIP Queue</span>}
                </div>
                <div class="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => buyPlan(p.id)} class="btn-primary flex-1">
                    {t("activate_wallet_btn", { days: p.duration_days })}
                  </button>
                  <button
                    type="button"
                    onClick={() => sharePaylink(p.id)}
                    title={t("pay_for_me_btn")}
                    class="btn-secondary flex items-center gap-1"
                  >
                    <Share2 size={14} />
                    <span>{t("pay_for_me_btn")}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Add-on Extra Download Packs */}
          {me.addon_packs && me.addon_packs.length > 0 && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="font-bold text-sm">{t("addons_title")}</div>
                <span class="text-[11px] px-2 py-0.5 rounded-full badge-accent font-bold">
                  {t("addons_remaining", { count: me.entitlements.extra_quota_balance || 0 })}
                </span>
              </div>
              <div class="grid grid-cols-2 gap-2">
                {me.addon_packs.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    disabled={busy}
                    onClick={() => buyAddon(pack.id)}
                    class="inset-box p-3 text-start space-y-1 hover:border-[var(--accent)] transition"
                  >
                    <div class="font-bold text-xs">{lang === "en" ? pack.name_en || pack.name_fa : pack.name_fa}</div>
                    <div class="text-[11px] text-[var(--accent)] font-extrabold">
                      {fmtToman(pack.price_toman, lang)} {t("toman")}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Shared Team Plan */}
          {me.entitlements.is_paid && !me.entitlements.is_team_member && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="font-bold text-xs flex items-center gap-1.5">
                <Users size={15} class="text-[var(--accent)]" />
                <span>{t("team_title")}</span>
              </div>
              <p class="text-[11px] text-[var(--text-secondary)]">{t("team_desc")}</p>
              <div class="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={teamMemberId}
                  onInput={(e) => setTeamMemberId((e.target as HTMLInputElement).value)}
                  placeholder={t("team_add_ph")}
                  class="input-base flex-1"
                />
                <button type="button" disabled={busy || !teamMemberId.trim()} onClick={addTeamMember} class="btn-secondary shrink-0">
                  {t("team_add_btn")}
                </button>
              </div>
              {me.team_members && me.team_members.length > 0 && (
                <div class="space-y-1.5">
                  {me.team_members.map((tm) => (
                    <div key={tm.id} class="inset-box px-3 py-1.5 flex items-center justify-between text-xs">
                      <span>{tm.name} ({tm.telegram_id})</span>
                      <button type="button" onClick={() => removeTeamMember(tm.telegram_id)} class="text-status-danger font-bold">
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {section === "topup" && (
        <div class="space-y-3.5">
          {/* Card-to-Card / Phone Verification Gate */}
          {!me.user.phone_verified ? (
            <div class="glass-card rounded-3xl p-4 border border-status-warning/40 space-y-3">
              <div class="font-bold text-sm text-status-warning">{t("phone_gate_title")}</div>
              <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{t("phone_gate_desc")}</p>
              <button
                type="button"
                onClick={() => openVerifyPhoneInBot(me.bot_username)}
                class="w-full py-2.5 rounded-2xl bg-status-warning text-[var(--text-on-warning)] font-bold text-xs"
              >
                {t("phone_gate_btn")}
              </button>
            </div>
          ) : me.wallet.card_number ? (
            <div class="glass-card rounded-3xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div class="font-bold text-sm flex items-center gap-2">
                  <CreditCard size={17} class="text-[var(--accent)]" />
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
                    class={`px-3 py-1.5 rounded-xl text-xs font-bold ${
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

              <button type="button" disabled={busy} onClick={submitTopup} class="btn-primary">
                {t("submit_topup", { amount: fmtToman(amount, lang) })}
              </button>
            </div>
          ) : null}

          {/* Telegram Stars & Crypto */}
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

          {/* Gift Code Redemption */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <Gift size={15} class="text-[var(--accent)]" />
              <span>{t("gift_title")}</span>
            </div>
            <div class="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={giftCode}
                onInput={(e) => setGiftCode((e.target as HTMLInputElement).value)}
                placeholder={t("gift_ph")}
                class="input-base flex-1"
              />
              <button type="button" disabled={busy || !giftCode.trim()} onClick={redeemGift} class="btn-secondary shrink-0">
                {t("gift_apply")}
              </button>
            </div>
          </div>

          {/* Wallet Ledger History */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-1.5">
              <WalletIcon size={14} class="text-[var(--accent)]" />
              <span>{t("wallet_ledger_title")}</span>
            </div>
            {me.wallet.ledger.length === 0 ? (
              <div class="text-xs text-[var(--text-secondary)] text-center py-2">{t("wallet_ledger_empty")}</div>
            ) : (
              <div class="space-y-1.5">
                {me.wallet.ledger.map((item) => (
                  <div key={item.id} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <div class="font-bold truncate">{item.note || item.kind}</div>
                      <div class="text-[10px] text-[var(--text-secondary)]">{fmtJalaliDate(item.created_at, lang)}</div>
                    </div>
                    <span class={`shrink-0 font-extrabold ${item.delta >= 0 ? "text-status-success" : "text-status-danger"}`} dir="ltr">
                      {item.delta >= 0 ? `+${fmtToman(item.delta, lang)}` : fmtToman(item.delta, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

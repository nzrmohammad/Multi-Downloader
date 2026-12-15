import { useEffect, useState } from "preact/hooks";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Crown,
  Download,
  Flame,
  Gift,
  LifeBuoy,
  PhoneCall,
  Share2,
  Sparkles,
  Star,
  Trophy,
  Users,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { api } from "../lib/api";
import { fmtBytes, fmtJalaliDate, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramInvoice, openTelegramUrl, openVerifyPhoneInBot } from "../lib/telegram";
import type {
  GiftDropItem,
  MePayload,
  ReferralLeaderboardItem,
  ReferralSummary,
  SupportTicketItem,
  UserReportPayload,
} from "../types";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WalletPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [amount, setAmount] = useState(100_000);
  const [trackingCode, setTrackingCode] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [busy, setBusy] = useState(false);

  const [canSpin, setCanSpin] = useState(false);
  const [spinning, setSpinning] = useState(false);

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [tkSubject, setTkSubject] = useState("");
  const [tkMessage, setTkMessage] = useState("");

  const [referral, setReferral] = useState<ReferralSummary | null>(me.referral || null);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderboardItem[]>([]);
  const [giftCode, setGiftCode] = useState("");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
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

  async function loadExtras() {
    try {
      const [wRes, tRes, rRes, repRes, dropRes] = await Promise.all([
        api.get<{ ok: boolean; can_spin: boolean }>("/api/user/wheel"),
        api.get<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/user/tickets"),
        api.get<{ ok: boolean; leaderboard: ReferralLeaderboardItem[] } & ReferralSummary>("/api/user/referral"),
        api.get<{ ok: boolean } & UserReportPayload>("/api/user/reports"),
        api.get<{ ok: boolean; drops: GiftDropItem[] }>("/api/user/gift-drops"),
      ]);
      setCanSpin(wRes.can_spin);
      setTickets(tRes.tickets);
      setReferral(rRes);
      setLeaderboard(rRes.leaderboard || []);
      setUserReport(repRes);
      setGiftDrops(dropRes.drops || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadExtras();
  }, []);

  async function spinWheel() {
    setSpinning(true);
    hapticImpact("heavy");
    try {
      const res = await api.post<{ label: string }>("/api/user/wheel/spin");
      hapticNotify("success");
      setCanSpin(false);
      onNotify(t("wheel_won", { label: res.label }));
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSpinning(false);
    }
  }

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

  async function copyReferralLink() {
    const link = referral?.invite_link || `ref_${me.user.telegram_id}`;
    await navigator.clipboard.writeText(link);
    hapticNotify("success");
    onNotify(t("referral_copied"));
  }

  function shareReferralLink() {
    const link = referral?.invite_link || `https://t.me/?start=ref_${me.user.telegram_id}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t("referral_share_text"))}`;
    openTelegramUrl(shareUrl);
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

  async function submitTicket() {
    if (!tkSubject.trim() || !tkMessage.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/tickets", { subject: tkSubject.trim(), message: tkMessage.trim() });
      setTkSubject("");
      setTkMessage("");
      hapticNotify("success");
      onNotify(t("ticket_ok"));
      loadExtras();
    } catch (err) {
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
    <div class="space-y-4">
      {/* Wallet Balance */}
      <div class="glass-card rounded-3xl p-4 flex items-center justify-between">
        <div>
          <div class="text-xs text-[var(--text-secondary)]">{t("wallet_balance")}</div>
          <div class="text-xl font-extrabold mt-0.5">
            {fmtToman(me.wallet.balance, lang)} <span class="text-xs font-medium">{t("toman")}</span>
          </div>
          {me.entitlements.expires_at && (
            <div class="text-[11px] text-[var(--text-secondary)] mt-0.5">
              {t("plan_expires")} {fmtJalaliDate(me.entitlements.expires_at, lang)}
            </div>
          )}
        </div>
        <div class="px-3 py-1.5 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold flex items-center gap-1.5">
          {me.user.phone_verified ? <CheckCircle2 size={15} /> : <PhoneCall size={15} />}
          <span>{me.user.phone_verified ? t("phone_verified") : t("phone_needed")}</span>
        </div>
      </div>

      {/* Loyalty Club & Team Plan Status */}
      {me.loyalty && (
        <div class="glass-card rounded-3xl p-4 space-y-2">
          <div class="flex items-center justify-between text-xs font-bold">
            <span>
              {t("loyalty_title")} {lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa}
            </span>
            <span class="px-2 py-0.5 rounded-full badge-accent">
              {t("loyalty_points", { pts: me.loyalty.points })}
            </span>
          </div>
          {me.loyalty.discount_percent > 0 && (
            <div class="text-[11px] text-status-success font-bold">
              {t("loyalty_discount", { pct: me.loyalty.discount_percent })}
            </div>
          )}
          {me.entitlements.is_team_member && (
            <div class="text-[11px] badge-info px-2.5 py-1 rounded-xl inline-block font-bold">
              {t("team_inherited")}
            </div>
          )}
        </div>
      )}

      {me.streak && (
        <div class="glass-card rounded-3xl p-4 space-y-2.5">
          <div class="flex items-center justify-between">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="amber" icon={Flame} size={15} />
              <span>{t("streak_title")}</span>
            </div>
            <span class="badge-warning px-2.5 py-0.5 rounded-full text-[11px] font-bold">
              {t("streak_badge", { days: me.streak.days })}
            </span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)]">{t("streak_desc")}</p>
          <div class="grid grid-cols-3 gap-2">
            {me.streak.milestones.map((m) => (
              <div
                key={m.days}
                class={`inset-box p-2 text-center ${m.reached ? "border border-[var(--accent)]" : ""}`}
              >
                <div class="text-[11px] font-bold">{m.days}d</div>
                <div class={`text-[10px] font-bold ${m.reached ? "text-status-success" : "text-[var(--text-secondary)]"}`}>
                  +{m.downloads} {m.coupon_percent > 0 ? `+ ${m.coupon_percent}%` : ""}
                </div>
              </div>
            ))}
          </div>
          <div class="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            <span>{t("streak_best", { best: me.streak.best })}</span>
            <span>{t("streak_next", { days: me.streak.next_milestone, dl: me.streak.next_reward_downloads })}</span>
          </div>
          {me.streak.latest_coupon && (
            <div class="inset-box px-3 py-2 flex items-center justify-between text-xs">
              <span class="text-[var(--text-secondary)]">{t("streak_coupon_label")}</span>
              <code class="font-bold text-status-success">{me.streak.latest_coupon}</code>
            </div>
          )}
        </div>
      )}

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

      {/* Telegram-ID Referral Hub & Leaderboard */}
      {referral && (
        <div class="glass-card rounded-3xl p-4 space-y-3 border border-[var(--accent)]/25">
          <div class="flex items-center justify-between">
            <div class="font-bold text-sm flex items-center gap-2">
              <Users size={16} class="text-[var(--accent)]" />
              <span>{t("referral_title")}</span>
            </div>
            <span class="text-[11px] px-2 py-0.5 rounded-full badge-accent font-bold">
              ref_{referral.telegram_id}
            </span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {t("referral_desc", {
              bonus: referral.bonus_downloads_per_invite,
              pct: referral.commission_percent,
            })}
          </p>

          <div class="grid grid-cols-2 gap-2">
            <div class="inset-box p-2.5 text-center">
              <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_invited")}</div>
              <div class="font-extrabold text-sm mt-0.5">{fmtToman(referral.invited_count, lang)}</div>
            </div>
            <div class="inset-box p-2.5 text-center">
              <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_earned")}</div>
              <div class="font-extrabold text-sm mt-0.5 text-status-success">
                {fmtToman(referral.commission_earned_toman, lang)} {t("toman_short")}
              </div>
            </div>
          </div>

          <div class="inset-box px-3 py-2 flex items-center justify-between gap-2">
            <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)]">
              {referral.invite_link}
            </code>
            <button
              type="button"
              onClick={copyReferralLink}
              class="shrink-0 p-1.5 rounded-lg badge-accent"
              title={t("referral_copy")}
            >
              <Copy size={13} />
            </button>
          </div>

          <div class="flex gap-2">
            <button type="button" onClick={copyReferralLink} class="btn-secondary flex-1 flex items-center justify-center gap-1.5">
              <Copy size={14} />
              <span>{t("referral_copy")}</span>
            </button>
            <button type="button" onClick={shareReferralLink} class="btn-primary flex-1 flex items-center justify-center gap-1.5">
              <Share2 size={14} />
              <span>{t("referral_share")}</span>
            </button>
          </div>

            {leaderboard.length > 0 && (
              <div class="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <div class="text-[11px] font-bold flex items-center gap-1.5 text-status-warning">
                  <Trophy size={13} />
                  <span>{t("referral_leaderboard")}</span>
                </div>
                {leaderboard.slice(0, 3).map((item, idx) => (
                  <div key={item.telegram_id} class="flex items-center justify-between text-[11px]">
                    <span class="truncate">
                      #{idx + 1} {item.name}
                    </span>
                    <span class="badge-muted px-2 py-0.5 rounded-full font-bold">
                      {t("referral_invites_count", { count: item.invited_count })}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {referral.milestones && referral.milestones.length > 0 && (
              <div class="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                <div class="text-[11px] font-bold text-[var(--accent)]">{t("milestones_title")}</div>
                <div class="flex flex-wrap gap-1.5">
                  {referral.milestones.map((m) => (
                    <span
                      key={m.target}
                      class={`text-[10px] px-2 py-0.5 rounded-full font-bold ${m.reached ? "badge-success" : "badge-muted"}`}
                    >
                      {t("milestone_item", { target: m.target, bonus: m.bonus_downloads })}
                    </span>
                  ))}
                </div>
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

      {/* Daily Lucky Wheel */}
      <div class="glass-card rounded-3xl p-4 flex items-center justify-between gap-3 border border-[var(--accent)]/30">
        <div class="flex items-center gap-2.5">
          <div class="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
            <Gift size={20} class={spinning ? "anim-wheel-spin" : ""} />
          </div>
          <div>
            <div class="font-bold text-xs">{t("wheel_title")}</div>
            <div class="text-[11px] text-[var(--text-secondary)]">{t("wheel_desc")}</div>
          </div>
        </div>
        <button
          type="button"
          disabled={!canSpin || spinning}
          onClick={spinWheel}
          class="px-3.5 py-2 rounded-2xl bg-[var(--accent)] text-[var(--text-on-accent)] text-xs font-bold disabled:opacity-45 shrink-0"
        >
          {spinning ? "..." : canSpin ? t("wheel_spin") : t("wheel_used")}
        </button>
      </div>

      {/* Phone Verification Gate for Card-to-Card */}
      {!me.user.phone_verified ? (
        <div class="glass-card rounded-3xl p-4 border border-status-warning/40 space-y-3">
          <div class="font-bold text-sm text-status-warning">{t("phone_gate_title")}</div>
          <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{t("phone_gate_desc")}</p>
          <button
            type="button"
            onClick={() => openVerifyPhoneInBot()}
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
              <span class="text-[11px] px-2 py-0.5 rounded-full badge-muted">
                {me.wallet.bank_name}
              </span>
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

      {/* Telegram Stars & Crypto Top-up */}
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

      {/* Subscription Plans + Pay-for-Me */}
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
              {p.allow_private_ig && (
                <span class="px-2 py-0.5 rounded-lg badge-ig">IG Private</span>
              )}
              {p.priority_queue && (
                <span class="px-2 py-0.5 rounded-lg badge-warning">VIP Queue</span>
              )}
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

      {/* Personal Report, Badges & Wrapped PNG Card */}
      {userReport && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="indigo" icon={BarChart3} size={15} />
              <span>{t("report_title")}</span>
            </div>
            <div class="flex gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const blob = await api.downloadBlob("/api/user/reports/export.csv");
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "mediapulse_history.csv";
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                class="badge-info px-2 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1"
              >
                <Download size={11} />
                <span>{t("report_csv_btn")}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const blob = await api.downloadBlob("/api/user/reports/card");
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "mediapulse_wrapped.png";
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                class="badge-accent px-2 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1"
              >
                <Award size={11} />
                <span>{t("report_card_btn")}</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 text-center text-[11px]">
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">موفق</div>
              <div class="font-extrabold">{userReport.completed_downloads}</div>
            </div>
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">ترافیک</div>
              <div class="font-extrabold">{fmtBytes(userReport.total_bytes)}</div>
            </div>
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">نرخ موفقیت</div>
              <div class="font-extrabold text-status-success">{userReport.success_rate_pct}%</div>
            </div>
          </div>

          <div class="flex items-end gap-1 h-14 pt-1">
            {userReport.daily_series.map((pt) => {
              const maxV = Math.max(1, ...userReport.daily_series.map((d) => d.count));
              const hPct = Math.max(12, Math.round((pt.count / maxV) * 100));
              return (
                <div
                  key={pt.date}
                  class="flex-1 rounded-t-md"
                  style={{ height: `${hPct}%`, backgroundColor: "var(--accent)" }}
                  title={`${pt.date}: ${pt.count}`}
                />
              );
            })}
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            {userReport.badges.map((b) => (
              <div
                key={b.id}
                class={`inset-box p-2 flex items-center gap-2 text-[11px] ${b.earned ? "border border-[var(--accent)]" : "opacity-60"}`}
              >
                <span class="text-base">{b.icon}</span>
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{lang === "en" ? b.title_en : b.title_fa}</div>
                  <div class="text-[10px] text-[var(--text-secondary)]">
                    {b.progress}/{b.target}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Viral Giveaway Gift Drop Creator */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-2">
          <IosTile color="pink" icon={Gift} size={15} />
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
                loadExtras();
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

      {/* Support Ticket Box */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="font-bold text-sm flex items-center gap-2">
          <LifeBuoy size={16} class="text-[var(--accent)]" />
          <span>{t("support_title")}</span>
        </div>
        <input
          type="text"
          value={tkSubject}
          onInput={(e) => setTkSubject((e.target as HTMLInputElement).value)}
          placeholder={t("ticket_subject_ph")}
          class="input-base"
        />
        <textarea
          rows={2}
          value={tkMessage}
          onInput={(e) => setTkMessage((e.target as HTMLTextAreaElement).value)}
          placeholder={t("ticket_msg_ph")}
          class="input-base"
        />
        <button type="button" disabled={busy} onClick={submitTicket} class="btn-secondary w-full">
          {t("ticket_submit")}
        </button>

        {tickets.length > 0 && (
          <div class="space-y-2 pt-1">
            {tickets.slice(0, 4).map((tk) => (
              <div key={tk.id} class="inset-box p-2.5 text-xs space-y-1">
                <div class="flex justify-between font-bold">
                  <span>#{tk.id} · {tk.subject}</span>
                  <span class={tk.status === "answered" ? "text-status-success" : "text-status-warning"}>{tk.status}</span>
                </div>
                <div class="text-[var(--text-secondary)]">{tk.message}</div>
                {tk.admin_reply && (
                  <div class="badge-success rounded-xl p-2 mt-1">
                    {t("ticket_reply")} {tk.admin_reply}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

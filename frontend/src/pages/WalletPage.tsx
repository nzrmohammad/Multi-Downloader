import { useState } from "preact/hooks";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Gift,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  Ticket,
  Wallet as WalletIcon,
  Zap,
} from "lucide-preact";
import { HappyHourBanner } from "../components/HappyHourBanner";
import { IosTile } from "../components/IosTile";
import { SegmentedBar } from "../components/settings/SettingControls";
import { GiftModal } from "../components/wallet/GiftModal";
import { TopupModal } from "../components/wallet/TopupModal";
import { TransferModal } from "../components/wallet/TransferModal";
import { WalletCard3d } from "../components/wallet/WalletCard3d";
import { api } from "../lib/api";
import { fmtJalaliDate, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { WalletCardColorId } from "../lib/themePresets";
import type { MePayload } from "../types";

type LedgerFilter = "all" | "topup" | "purchase" | "transfer";

interface Props {
  me: MePayload;
  lang: Lang;
  walletCard3d?: boolean;
  walletCardColor?: WalletCardColorId;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TOPUP_KINDS = new Set(["topup", "crypto", "stars", "wheel", "referral", "gift_received"]);
const TRANSFER_KINDS = new Set(["transfer_in", "transfer_out", "gift_sent", "gift_drop"]);

export function WalletPage({ me, lang, walletCard3d = true, walletCardColor = "indigo", onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupPreset, setTopupPreset] = useState<number>(100_000);
  const [giftOpen, setGiftOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>("all");
  const [ledgerQuery, setLedgerQuery] = useState("");
  const [giftCode, setGiftCode] = useState("");
  const [hideBalance, setHideBalance] = useState<boolean>(() => {
    try {
      return localStorage.getItem("mp_hide_balance") === "1";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  function togglePrivacy() {
    setHideBalance((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("mp_hide_balance", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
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

  const q = ledgerQuery.trim().toLowerCase();
  const filteredLedger = me.wallet.ledger.filter((item) => {
    const kind = (item.kind || "").toLowerCase();
    if (ledgerFilter === "topup" && !(TOPUP_KINDS.has(kind) || item.delta > 0 && !TRANSFER_KINDS.has(kind))) return false;
    if (ledgerFilter === "purchase" && !(kind.includes("plan") || kind.includes("addon") || kind.includes("paylink") || (item.delta < 0 && !TRANSFER_KINDS.has(kind)))) {
      return false;
    }
    if (ledgerFilter === "transfer" && !TRANSFER_KINDS.has(kind)) return false;
    if (!q) return true;
    return (
      (item.note || "").toLowerCase().includes(q) ||
      kind.includes(q) ||
      String(Math.abs(item.delta)).includes(q)
    );
  });

  return (
    <div class="space-y-3.5">
      <HappyHourBanner entitlements={me.entitlements} lang={lang} />

      {/* 3D Flipping Metallic Wallet Card (or classic fallback if disabled in Settings) */}
      {walletCard3d ? (
        <WalletCard3d
          me={me}
          lang={lang}
          cardColor={walletCardColor}
          hideBalance={hideBalance}
          onTogglePrivacy={togglePrivacy}
          onNotify={onNotify}
        />
      ) : (
        <div class="glass-card rounded-3xl p-4 sm:p-5 space-y-3 text-center">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-extrabold">
              <IosTile color="green" icon={WalletIcon} size={14} />
              <span>{t("wallet_card_title")}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  togglePrivacy();
                }}
                aria-label={t("wallet_privacy_toggle")}
                class="p-1.5 rounded-full inset-box text-[var(--text-secondary)]"
              >
                {hideBalance ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
              <span class="px-2.5 py-1 rounded-full inset-box text-[11px] font-bold flex items-center gap-1 text-[var(--accent)]">
                <RefreshCw size={11} />
                <span>{t("toman")}</span>
              </span>
            </div>
          </div>

          <div class="py-1">
            <div class="text-2xl sm:text-3xl font-black text-status-success tracking-tight tabular-nums">
              {hideBalance ? "•••••" : fmtToman(me.wallet.balance, lang)}{" "}
              <span class="text-base font-extrabold">{t("toman")}</span>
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
      )}

      {/* 3 Remnabot Quick Action Tiles */}
      <div class="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setTopupPreset(100_000);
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

      {/* Quick Top Up Amount Grid */}
      <div class="glass-card rounded-3xl p-3.5 space-y-2">
        <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("wallet_quick_topup_label")}</div>
        <div class="grid grid-cols-4 gap-1.5">
          {[50_000, 100_000, 200_000, 500_000].map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setTopupPreset(amt);
                setTopupOpen(true);
              }}
              class="py-1.5 px-1 rounded-full badge-accent text-[10.5px] font-extrabold tabular-nums text-center transition active:scale-[0.97]"
            >
              {fmtToman(amt, lang)}
            </button>
          ))}
        </div>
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
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy && giftCode.trim()) {
                redeemGift();
              }
            }}
            placeholder={t("gift_ph")}
            class="input-base rounded-full flex-1 px-4"
          />
          <button
            type="button"
            disabled={busy || !giftCode.trim()}
            onClick={redeemGift}
            class="btn-teal-action rounded-full px-4 py-2 font-extrabold text-xs shrink-0 flex items-center gap-1 disabled:opacity-50"
          >
            <Zap size={13} />
            <span>{t("wallet_apply_btn")}</span>
          </button>
        </div>
      </div>

      {/* Wallet Transactions & Order History (Screenshot 4 filter/search/empty state) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="font-extrabold text-xs flex items-center gap-2">
            <IosTile color="green" icon={FileText} size={14} />
            <span>{t("wallet_ledger_title")}</span>
          </div>
          <button
            type="button"
            onClick={onReloadMe}
            class="text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1 hover:text-[var(--accent)]"
          >
            <span>{t("wallet_ledger_sub")}</span>
            <RefreshCw size={11} />
          </button>
        </div>

        <SegmentedBar<LedgerFilter>
          compact
          value={ledgerFilter}
          onChange={setLedgerFilter}
          options={[
            { id: "all", label: t("wallet_filter_all") },
            { id: "topup", label: t("wallet_filter_topup") },
            { id: "purchase", label: t("wallet_filter_buy") },
            { id: "transfer", label: t("wallet_filter_transfer") },
          ]}
        />

        <input
          type="search"
          value={ledgerQuery}
          onInput={(e) => setLedgerQuery((e.target as HTMLInputElement).value)}
          placeholder={t("wallet_search_ph")}
          class="input-base rounded-2xl px-3.5 py-2 text-xs"
        />

        {filteredLedger.length === 0 ? (
          <div class="inset-box rounded-2xl py-6 px-4 text-center space-y-2">
            <div class="flex justify-center">
              <IosTile color="green" icon={FileText} size={20} />
            </div>
            <div class="font-extrabold text-xs">{t("wallet_ledger_empty")}</div>
            <p class="text-[11px] text-[var(--text-secondary)]">{t("wallet_ledger_empty_sub")}</p>
          </div>
        ) : (
          <div class="space-y-1.5">
            {filteredLedger.map((item) => {
              const kind = (item.kind || "").toLowerCase();
              const isTransfer = TRANSFER_KINDS.has(kind);
              const isCredit = item.delta >= 0;
              const TxIcon = isTransfer ? Gift : isCredit ? ArrowDownLeft : ArrowUpRight;
              const tileColor = isTransfer ? "pink" : isCredit ? "green" : "amber";
              return (
                <div key={item.id} class="inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <IosTile color={tileColor} icon={TxIcon} size={13} />
                    <div class="min-w-0">
                      <div class="font-bold truncate">{item.note || item.kind}</div>
                      <div class="text-[10px] text-[var(--text-secondary)] tabular-nums">{fmtJalaliDate(item.created_at, lang)}</div>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    class={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                      isCredit ? "badge-success" : "badge-danger"
                    }`}
                  >
                    {hideBalance ? "•••••" : isCredit ? `+${fmtToman(item.delta, lang)}` : fmtToman(item.delta, lang)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TopupModal
        open={topupOpen}
        me={me}
        lang={lang}
        initialAmount={topupPreset}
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

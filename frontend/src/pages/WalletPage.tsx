import { useState } from "preact/hooks";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Gift,
  PhoneCall,
  Plus,
  Printer,
  RefreshCw,
  Ticket,
  Wallet as WalletIcon,
  Zap,
} from "lucide-preact";
import { HappyHourBanner } from "../components/HappyHourBanner";
import { IosTile } from "../components/IosTile";
import { SearchPillInput } from "../components/SearchPillInput";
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

export function WalletPage({ me, lang, walletCard3d = true, walletCardColor, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupPreset, setTopupPreset] = useState<number>(me.wallet.min_topup || 100_000);
  const resolvedCardColor = (walletCardColor ||
    (me.wallet.card_blubank_color as WalletCardColorId) ||
    "indigo") as WalletCardColorId;
  const resolvedCard3d = walletCard3d && me.wallet.card_graphical_view_enabled !== false;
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
      {resolvedCard3d ? (
        <WalletCard3d
          me={me}
          lang={lang}
          cardColor={resolvedCardColor}
          hideBalance={hideBalance}
          onTogglePrivacy={togglePrivacy}
          onNotify={onNotify}
        />
      ) : (
        <div class="glass-card rounded-3xl p-4 sm:p-5 space-y-3 text-center">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-xs font-bold">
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
            <div class="text-2xl sm:text-3xl font-bold text-status-success tracking-tight tabular-nums">
              {hideBalance ? "•••••" : fmtToman(me.wallet.balance, lang)}{" "}
              <span class="text-base font-semibold">{t("toman")}</span>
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

      {/* 3 Circular Minimal Quick Actions (Remna-style) */}
      <div class="grid grid-cols-3 gap-2 py-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            const minT = me.wallet.min_topup || 10_000;
            const maxT = me.wallet.max_topup || 50_000_000;
            setTopupPreset(Math.max(minT, Math.min(maxT, 100_000)));
            setTopupOpen(true);
          }}
          class="flex flex-col items-center gap-2 transition active:scale-95"
        >
          <span class="w-12 h-12 rounded-2xl ios-tile-solid-blue flex items-center justify-center shadow-md">
            <Plus size={22} strokeWidth={2.4} />
          </span>
          <span class="text-[11px] font-bold">{t("wallet_act_topup")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setTransferOpen(true);
          }}
          class="flex flex-col items-center gap-2 transition active:scale-95"
        >
          <span class="w-12 h-12 rounded-2xl glass-card flex items-center justify-center text-[var(--text-primary)]">
            <ArrowLeft size={20} strokeWidth={2.2} />
          </span>
          <span class="text-[11px] font-bold">{t("wallet_act_transfer")}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setGiftOpen(true);
          }}
          class="flex flex-col items-center gap-2 transition active:scale-95"
        >
          <span class="w-12 h-12 rounded-2xl glass-card flex items-center justify-center">
            <IosTile color="pink" icon={Gift} size={14} compact solid />
          </span>
          <span class="text-[11px] font-bold">{t("wallet_act_gift")}</span>
        </button>
      </div>

      {/* Gift Code / Gift Link Redemption Pill Box */}
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-2">
          <IosTile color="amber" icon={Ticket} size={14} />
          <span>{t("wallet_gift_card_title")}</span>
        </div>
        <div dir="ltr" class="flex gap-2">
          <input
            id="mp-gift-input"
            type="text"
            dir={giftCode ? "ltr" : (lang === "en" ? "ltr" : "rtl")}
            value={giftCode}
            onInput={(e) => setGiftCode((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy && giftCode.trim()) {
                redeemGift();
              }
            }}
            placeholder={t("gift_ph")}
            class="input-base rounded-full flex-1 px-4 text-start"
          />
          <button
            type="button"
            disabled={busy || !giftCode.trim()}
            onClick={redeemGift}
            class="bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm rounded-full px-4 py-2 font-bold text-xs shrink-0 flex items-center gap-1 disabled:opacity-50"
          >
            <Zap size={13} />
            <span>{t("wallet_apply_btn")}</span>
          </button>
        </div>
      </div>

      {/* Wallet Transactions & Order History (Screenshot 4 filter/search/empty state) */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="font-bold text-xs flex items-center gap-2">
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

        <SearchPillInput
          value={ledgerQuery}
          onInput={setLedgerQuery}
          placeholder={t("wallet_search_ph")}
          count={filteredLedger.length}
        />

        {filteredLedger.length > 1 && (() => {
          const ordered = [...filteredLedger].slice(0, 14).reverse();
          const vals = ordered.map((x) => x.balance_after);
          const minV = Math.min(...vals);
          const maxV = Math.max(...vals);
          const span = Math.max(1, maxV - minV);
          const pts = vals
            .map((v, i) => {
              const x = (i / Math.max(1, vals.length - 1)) * 280;
              const y = 34 - ((v - minV) / span) * 26;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <div dir="ltr" class="inset-box rounded-2xl px-3 py-2 space-y-1">
              <div class="flex items-center justify-between text-[9.5px] font-bold text-[var(--text-secondary)]">
                <span>{lang === "en" ? "Balance Trend" : "روند موجودی"}</span>
                <span class="tabular-nums text-[var(--accent)]">
                  {hideBalance ? "•••••" : `${fmtToman(vals[vals.length - 1], lang)}`}
                </span>
              </div>
              <svg viewBox="0 0 280 40" class="w-full h-9 overflow-visible" aria-hidden="true">
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={pts}
                />
              </svg>
            </div>
          );
        })()}

        {filteredLedger.length === 0 ? (
          <div class="empty-state-dashed py-6 px-4 text-center space-y-2">
            <div class="flex justify-center">
              <IosTile color="green" icon={FileText} size={20} />
            </div>
            <div class="font-bold text-xs">{t("wallet_ledger_empty")}</div>
            <p class="text-[11px] text-[var(--text-secondary)]">{t("wallet_ledger_empty_sub")}</p>
          </div>
        ) : (
          <div class="divide-y divide-[var(--border-subtle)]">
            {(() => {
              let lastMonth = "";
              return filteredLedger.map((item) => {
                const kind = (item.kind || "").toLowerCase();
                const isTransfer = TRANSFER_KINDS.has(kind);
                const isCredit = item.delta >= 0;
                const TxIcon = isTransfer ? Gift : isCredit ? ArrowDownLeft : ArrowUpRight;
                const tileColor = isTransfer ? "pink" : isCredit ? "green" : "amber";
                let monthLbl = "";
                try {
                  monthLbl = new Intl.DateTimeFormat(
                    lang === "en" ? "en-US" : "fa-IR-u-ca-persian-nu-latn",
                    { year: "numeric", month: "long" },
                  ).format(new Date(item.created_at));
                } catch {
                  monthLbl = "";
                }
                const showMonth = Boolean(monthLbl) && monthLbl !== lastMonth;
                if (showMonth) lastMonth = monthLbl;
                return (
                  <div key={item.id}>
                    {showMonth && (
                      <div class="pt-2.5 pb-1 flex items-center gap-2">
                        <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold">
                          {monthLbl}
                        </span>
                        <span class="flex-1 border-t border-[var(--border-subtle)]" />
                      </div>
                    )}
                    <div class="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2 text-xs">
                      <div class="flex items-center gap-2.5 min-w-0">
                        <IosTile color={tileColor} icon={TxIcon} size={13} />
                        <div class="min-w-0">
                          <div class="font-bold truncate">{item.note || item.kind}</div>
                          <div class="text-[10.5px] text-[var(--text-secondary)] tabular-nums">{fmtJalaliDate(item.created_at, lang)}</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <span
                          dir="ltr"
                          class={`px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                            isCredit ? "badge-success" : "badge-danger"
                          }`}
                        >
                          {hideBalance ? "•••••" : isCredit ? `+${fmtToman(item.delta, lang)}` : fmtToman(item.delta, lang)}
                        </span>
                        <button
                          type="button"
                          title={lang === "en" ? "Print receipt (PDF)" : "چاپ رسید / PDF"}
                          aria-label={lang === "en" ? "Print receipt" : "چاپ رسید"}
                          onClick={() => {
                            const win = window.open("", "_blank", "width=460,height=600");
                            if (!win) return;
                            const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                            const amt = `${isCredit ? "+" : ""}${fmtToman(item.delta, lang)}`;
                            win.document.write(
                              `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>رسید تراکنش #${item.id}</title></head>` +
                              `<body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#fff">` +
                              `<h2 style="margin:0 0 8px">${esc(me.app_name || "MediaPulse")} — رسید تراکنش</h2>` +
                              `<hr style="border:none;border-top:1px solid #cbd5e1;margin:12px 0">` +
                              `<p><b>شماره رسید:</b> #${item.id}</p>` +
                              `<p><b>شرح:</b> ${esc(item.note || item.kind)}</p>` +
                              `<p><b>تاریخ:</b> ${esc(fmtJalaliDate(item.created_at, lang))}</p>` +
                              `<p><b>مبلغ:</b> <span dir="ltr">${esc(amt)}</span></p>` +
                              `<p><b>کاربر:</b> ${esc(me.user.full_name || String(me.user.telegram_id))}</p>` +
                              `<hr style="border:none;border-top:1px solid #cbd5e1;margin:12px 0">` +
                              `<p style="font-size:11px;color:#64748b">این رسید به‌صورت سیستمی صادر شده است.</p>` +
                              `</body></html>`,
                            );
                            win.document.close();
                            win.focus();
                            win.print();
                          }}
                          class="w-7 h-7 rounded-full inset-box flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent)]"
                        >
                          <Printer size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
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

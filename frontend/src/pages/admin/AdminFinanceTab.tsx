import { useEffect, useState } from "preact/hooks";
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  Gift,
  Globe,
  Megaphone,
  MessageSquare,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  X,
  Zap,
} from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import {
  BLOCKCHAIN_NETWORKS,
  BlockchainNetworkPickerModal,
  type BlockchainNetworkId,
  type CampaignItem,
  CreateCampaignModal,
  CreateRaffleModal,
  type RaffleItem,
} from "../../components/admin/AdminFinanceModals";
import { ConfirmActionModal } from "../../components/ConfirmActionModal";
import { PickerField } from "../../components/PickerField";
import { IosTile } from "../../components/IosTile";
import { api } from "../../lib/api";
import { deliverAdminCsv } from "../../lib/download";
import { fmtJalaliShortDate, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminOverview, SupportTicketItem } from "../../types";

interface Props {
  lang: Lang;
  adminRole?: "superadmin" | "finance" | "support" | null;
  data: AdminOverview;
  tickets: SupportTicketItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type FinanceSubtab = "topups" | "campaigns" | "txid";

interface TxVerifyResult {
  network_checked: string;
  found_in_db: boolean;
  invoice: {
    id: number;
    code: string;
    user_telegram_id: number;
    coin: string;
    amount_toman: number;
    expected_coin_amount: string;
    status: string;
    tx_hash: string | null;
    created_at: string;
  } | null;
  onchain_verified: boolean;
  onchain_tx: { network: string; hash: string; amount: string; memo: string } | null;
  onchain_error: string | null;
}

export function AdminFinanceTab({ lang, adminRole, data, tickets, onReload, onNotify }: Props) {
  const t = createT(lang);
  const isSupportOnly = adminRole === "support";
  const canCampaigns = !adminRole || adminRole === "superadmin";
  const canTickets = !adminRole || adminRole === "superadmin" || adminRole === "support";
  const [subtab, setSubtab] = useState<FinanceSubtab>("topups");

  // Topups & CSV state
  const [csvKind, setCsvKind] = useState("all");
  const [csvDays, setCsvDays] = useState("30");
  const [csvBusy, setCsvBusy] = useState(false);
  const [ticketsOpen, setTicketsOpen] = useState(isSupportOnly);
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});

  // Campaigns & Raffles state
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [raffles, setRaffles] = useState<RaffleItem[]>([]);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [raffleModalOpen, setRaffleModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // TxID verification state
  const [txNetwork, setTxNetwork] = useState<BlockchainNetworkId>("auto");
  const [networkPickerOpen, setNetworkPickerOpen] = useState(false);
  const [txidInput, setTxidInput] = useState("");
  const [txBusy, setTxBusy] = useState(false);
  const [txResult, setTxResult] = useState<TxVerifyResult | null>(null);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    kind: "delete_campaign" | "delete_raffle" | "draw_raffle";
    id: string;
    label: string;
  } | null>(null);

  const activeNetworkMeta = BLOCKCHAIN_NETWORKS.find((n) => n.id === txNetwork) || BLOCKCHAIN_NETWORKS[0];
  const openTicketsCount = tickets.filter((tk) => tk.status !== "answered").length;

  async function loadCampaignData() {
    try {
      const [cRes, rRes] = await Promise.all([
        api.get<{ campaigns: CampaignItem[] }>("/api/admin/finance/campaigns"),
        api.get<{ raffles: RaffleItem[] }>("/api/admin/finance/raffles"),
      ]);
      setCampaigns(cRes.campaigns || []);
      setRaffles(rRes.raffles || []);
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  useEffect(() => {
    if (subtab === "campaigns") {
      loadCampaignData();
    }
  }, [subtab]);

  async function decideTopup(id: number, approved: boolean) {
    if (actionBusyKey) return;
    setActionBusyKey(`topup_${id}`);
    hapticImpact("medium");
    try {
      await api.post(`/api/admin/topups/${id}/decide`, { approved });
      hapticNotify("success");
      onNotify(approved ? t("admin_topup_approved") : t("admin_topup_rejected"));
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setActionBusyKey(null);
    }
  }

  async function replyTicket(ticketId: number) {
    const reply = (replyMap[ticketId] || "").trim();
    if (!reply || actionBusyKey) return;
    setActionBusyKey(`ticket_${ticketId}`);
    try {
      await api.post(`/api/admin/tickets/${ticketId}/reply`, { reply });
      setReplyMap((prev) => ({ ...prev, [ticketId]: "" }));
      hapticNotify("success");
      onNotify(t("admin_ticket_replied"));
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setActionBusyKey(null);
    }
  }

  async function downloadCsv() {
    setCsvBusy(true);
    hapticImpact("light");
    try {
      await deliverAdminCsv(
        `/api/admin/finance/export.csv?kind=${csvKind}&days=${csvDays}`,
        `mediapulse_finance_${csvKind}_${csvDays}d.csv`,
        onNotify,
      );
    } finally {
      setCsvBusy(false);
    }
  }

  async function copyCampaignLink(item: CampaignItem) {
    const url = item.share_url || "";
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => {});
    hapticImpact("light");
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1400);
  }

  async function runConfirmAction() {
    if (!confirmAction || actionBusyKey) return;
    setActionBusyKey(`confirm_${confirmAction.kind}_${confirmAction.id}`);
    hapticImpact("medium");
    try {
      if (confirmAction.kind === "draw_raffle") {
        await api.post(`/api/admin/finance/raffles/${confirmAction.id}/draw`);
        onNotify("🎉 برندگان قرعه‌کشی انتخاب و جایزه واریز شد!");
      } else if (confirmAction.kind === "delete_campaign") {
        await api.del(`/api/admin/finance/campaigns/${confirmAction.id}`);
        onNotify("🗑 کمپین حذف شد.");
      } else {
        await api.del(`/api/admin/finance/raffles/${confirmAction.id}`);
        onNotify("🗑 قرعه‌کشی حذف شد.");
      }
      hapticNotify("success");
      setConfirmAction(null);
      await loadCampaignData();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setActionBusyKey(null);
    }
  }

  async function verifyTxid() {
    if (!txidInput.trim()) {
      onNotify("شناسه تراکنش یا کد فاکتور را وارد کنید.", true);
      return;
    }
    setTxBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<TxVerifyResult & { ok: boolean }>("/api/admin/finance/verify-txid", {
        txid: txidInput.trim(),
        network: txNetwork,
      });
      setTxResult(res);
      hapticNotify(res.found_in_db || res.onchain_verified ? "success" : "warning");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setTxBusy(false);
    }
  }

  async function pasteClipboardTx() {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setTxidInput(clip.trim());
    } catch {
      onNotify("دسترسی به کلیپ‌بورد مسدود است.", true);
    }
  }

  return (
    <div class="space-y-3">
      {/* Top Modern Icon Tab Bar (Matches Admin Overview & User Panel) */}
      {!isSupportOnly && (
        <div class={`glass-card rounded-3xl p-1.5 grid gap-1 ${canCampaigns ? "grid-cols-3" : "grid-cols-2"}`}>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSubtab("topups");
            }}
            class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
              subtab === "topups"
                ? "ios-segment-active text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
            }`}
          >
            <IosTile color="green" icon={Receipt} size={13} compact solid />
            <span class="truncate max-w-full">فیش‌ها</span>
          </button>
          {canCampaigns && (
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setSubtab("campaigns");
              }}
              class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
                subtab === "campaigns"
                  ? "ios-segment-active text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
              }`}
            >
              <IosTile color="violet" icon={Sparkles} size={13} compact solid />
              <span class="truncate max-w-full">کمپین‌ها</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSubtab("txid");
            }}
            class={`rounded-2xl py-2 px-1 flex flex-col items-center gap-1.5 transition text-[10.5px] font-bold min-w-0 ${
              subtab === "txid"
                ? "ios-segment-active text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] opacity-85 hover:opacity-100"
            }`}
          >
            <IosTile color="blue" icon={Search} size={13} compact solid />
            <span class="truncate max-w-full">استعلام TxID</span>
          </button>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 1: Pending Topups + CSV Accounting Export + Tickets       */}
      {/* ================================================================ */}
      {(subtab === "topups" || isSupportOnly) && (
        <div class="space-y-2.5">
          {!isSupportOnly && (
            <>
          <div class="flex items-center justify-between gap-2 px-0.5">
            <div class="flex items-center gap-2 min-w-0">
              <IosTile color="green" icon={Receipt} size={13} compact solid />
              <span class="font-extrabold text-xs truncate">فیش‌های در انتظار بررسی</span>
              {data.pending_topups.length > 0 && (
                <span class="px-2 py-0.5 rounded-full badge-warning text-[10px] font-bold tabular-nums shrink-0">
                  {data.pending_topups.length}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onReload();
              }}
              class="glass-card w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition active:scale-95"
              aria-label="Refresh topups"
            >
              <RefreshCw size={13} />
            </button>
          </div>

          {data.pending_topups.length === 0 ? (
            <div class="glass-card rounded-3xl p-4">
              <div class="empty-state-dashed p-5 text-center space-y-2">
                <div class="flex justify-center">
                  <IosTile color="green" icon={FileSpreadsheet} size={18} solid />
                </div>
                <div class="font-extrabold text-xs">هیچ فیش واریزی در انتظاری وجود ندارد</div>
                <div class="text-[10.5px] text-[var(--text-secondary)]">
                  تمامی پرداخت‌های کارت‌به‌کارت بررسی شده‌اند.
                </div>
              </div>
            </div>
          ) : (
            <div class="glass-card rounded-3xl divide-y divide-[var(--border-subtle)] px-3.5 py-1">
              {data.pending_topups.map((item) => (
                <div key={item.id} class="py-2.5 flex items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <IosTile color="amber" icon={Receipt} size={12} compact solid />
                    <div class="min-w-0">
                      <div class="text-xs font-extrabold tabular-nums">
                        {fmtToman(item.amount, lang)} {t("toman")}
                      </div>
                      <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate tabular-nums text-end mt-0.5">
                        #{item.id} · ID {item.user_telegram_id} · {item.tracking_code || t("admin_no_code")}
                      </div>
                    </div>
                  </div>
                  <div class="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusyKey === `topup_${item.id}`}
                      onClick={() => decideTopup(item.id, true)}
                      aria-label="Approve"
                      class="w-8 h-8 rounded-full badge-success flex items-center justify-center transition active:scale-95"
                    >
                      <Check size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyKey === `topup_${item.id}`}
                      onClick={() => decideTopup(item.id, false)}
                      aria-label="Reject"
                      class="w-8 h-8 rounded-full badge-danger flex items-center justify-center transition active:scale-95"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Accounting CSV Export Card */}
          <div class="glass-card rounded-3xl p-4 space-y-3">
            <div class="flex items-center gap-2">
              <IosTile color="green" icon={FileSpreadsheet} size={13} compact solid />
              <span class="font-extrabold text-xs">خروجی حسابداری (CSV / اکسل)</span>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <PickerField
                compact
                title="نوع خروجی گزارش CSV"
                icon={FileSpreadsheet}
                iconColor="green"
                value={csvKind}
                onChange={setCsvKind}
                options={[
                  { value: "all", label: "همه تراکنش‌ها" },
                  { value: "topups", label: "فیش‌های شارژ" },
                  { value: "orders", label: "سفارشات" },
                  { value: "wallet", label: "کیف پول" },
                ]}
                class="w-full rounded-2xl py-2 px-2.5"
              />

              <PickerField
                compact
                title="بازه زمانی گزارش"
                icon={FileSpreadsheet}
                iconColor="blue"
                value={csvDays}
                onChange={setCsvDays}
                options={[
                  { value: "7", label: "7 روز اخیر" },
                  { value: "30", label: "30 روز اخیر" },
                  { value: "90", label: "90 روز اخیر" },
                  { value: "365", label: "1 سال اخیر" },
                ]}
                class="w-full rounded-2xl py-2 px-2.5"
              />
            </div>

            <button
              type="button"
              disabled={csvBusy}
              onClick={downloadCsv}
              class="btn-teal-action w-full py-2.5 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Download size={13} />
              <span>{csvBusy ? "در حال آماده‌سازی..." : "دانلود گزارش CSV"}</span>
            </button>
          </div>
            </>
          )}

          {/* Support Tickets Accordion */}
          {canTickets && (
            <AccordionGroup
              title={t("admin_tickets_title", { count: tickets.length })}
              subtitle="پاسخ مستقیم به پیام‌های پشتیبانی کاربران"
              badge={openTicketsCount > 0 ? `${openTicketsCount} جدید` : `${tickets.length}`}
              badgeTone={openTicketsCount > 0 ? "accent" : "muted"}
              color="blue"
              icon={MessageSquare}
              open={ticketsOpen}
              onToggle={() => setTicketsOpen((v) => !v)}
            >
              <div class="divide-y divide-[var(--border-subtle)]">
                {tickets.length === 0 ? (
                  <div class="py-4 text-center text-xs text-[var(--text-secondary)]">
                    هیچ تیکت پشتیبانی ثبت نشده است.
                  </div>
                ) : (
                  tickets.map((tk) => (
                    <div key={tk.id} class="py-3 first:pt-1 last:pb-1 space-y-2 text-xs">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold truncate">
                          #{tk.id} · {tk.subject}{" "}
                          <span dir="ltr" class="text-[var(--text-secondary)] tabular-nums">({tk.user_telegram_id})</span>
                        </span>
                        <span
                          class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                            tk.status === "answered" ? "badge-success" : "badge-warning"
                          }`}
                        >
                          {tk.status === "answered" ? "پاسخ‌داده‌شده" : tk.status === "closed" ? "بسته‌شده" : "باز"}
                        </span>
                      </div>
                      <div class="text-[11px] text-[var(--text-secondary)] leading-relaxed">{tk.message}</div>
                      <div class="flex gap-1.5">
                        <input
                          type="text"
                          value={replyMap[tk.id] || ""}
                          onInput={(e) => setReplyMap({ ...replyMap, [tk.id]: (e.target as HTMLInputElement).value })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") replyTicket(tk.id);
                          }}
                          placeholder={t("admin_ticket_reply_ph")}
                          class="input-base rounded-2xl flex-1 py-2 text-xs"
                        />
                        <button
                          type="button"
                          disabled={actionBusyKey === `ticket_${tk.id}`}
                          onClick={() => replyTicket(tk.id)}
                          class="btn-teal-action px-3.5 py-2 rounded-2xl text-xs font-bold shrink-0 flex items-center gap-1"
                        >
                          <Send size={12} />
                          <span>{lang === "en" ? "Send" : "ارسال"}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </AccordionGroup>
          )}
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 2: Campaigns & Timed Raffles (Matching Screenshots 2 & 6) */}
      {/* ================================================================ */}
      {subtab === "campaigns" && (
        <div class="space-y-3">
          {/* Card 1: Ad Campaigns & Referral Tracking Links */}
          <div class="glass-card rounded-3xl p-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <IosTile color="violet" icon={Sparkles} size={14} solid />
                <div class="min-w-0">
                  <div class="font-extrabold text-xs">کمپین‌ها و لینک‌های تبلیغاتی</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] leading-snug">
                    ردیابی نرخ تبدیل و ورود هر منبع تبلیغات
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setCampaignModalOpen(true);
                }}
                class="btn-teal-action px-3 py-1.5 rounded-2xl text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
              >
                <Plus size={12} />
                <span>ساخت لینک</span>
              </button>
            </div>

            {campaigns.length === 0 ? (
              <div class="empty-state-dashed p-5 text-center space-y-2">
                <div class="flex justify-center">
                  <IosTile color="amber" icon={Megaphone} size={17} solid />
                </div>
                <div class="font-extrabold text-xs">هنوز هیچ کمپین یا لینکی ساخته نشده است</div>
                <div class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">
                  با ساخت اولین لینک تبلیغاتی، می‌توانید ورودی‌ها از کانال‌ها و افراد مختلف را ردیابی کنید.
                </div>
              </div>
            ) : (
              <div class="divide-y divide-[var(--border-subtle)]">
                {campaigns.map((c) => (
                  <div key={c.id} class="py-2.5 first:pt-0.5 last:pb-0.5 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <div class="min-w-0">
                        <div class="font-bold text-xs truncate">{c.title}</div>
                        <div class="text-[10px] text-[var(--text-secondary)]">منبع: {c.source}</div>
                      </div>
                      <span class="badge-info px-2.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0">
                        {c.clicks} ورودی
                      </span>
                    </div>

                    <div class="flex items-center gap-1.5">
                      <div dir="ltr" class="inset-box px-2.5 py-1.5 rounded-xl text-[10px] font-mono truncate flex-1 text-left">
                        {c.share_url || c.slug}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyCampaignLink(c)}
                        class="w-7 h-7 rounded-full badge-accent flex items-center justify-center shrink-0"
                        title="کپی لینک"
                      >
                        {copiedId === c.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusyKey !== null}
                        onClick={() => setConfirmAction({ kind: "delete_campaign", id: c.id, label: c.title })}
                        class="w-7 h-7 rounded-full badge-danger flex items-center justify-center shrink-0"
                        title="حذف"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 2: Timed Raffles */}
          <div class="glass-card rounded-3xl p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <IosTile color="pink" icon={Gift} size={14} solid />
                <div class="min-w-0">
                  <div class="font-extrabold text-xs">قرعه‌کشی‌های زمان‌دار</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] leading-snug">
                    انتخاب تصادفی برنده در زمان مقرر
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setRaffleModalOpen(true);
                }}
                class="bg-[var(--accent-solid)] text-[var(--text-on-accent)] px-3 py-1.5 rounded-2xl text-[11px] font-bold shrink-0 inline-flex items-center gap-1 shadow-sm"
              >
                <Plus size={12} />
                <span>جدید</span>
              </button>
            </div>

            {raffles.length === 0 ? (
              <div class="empty-state-dashed p-5 text-center text-[11px] text-[var(--text-secondary)]">
                هنوز قرعه‌کشی زمان‌داری تعریف نشده است.
              </div>
            ) : (
              <div class="divide-y divide-[var(--border-subtle)]">
                {raffles.map((r) => (
                  <div key={r.id} class="py-2.5 first:pt-0.5 last:pb-0.5 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <div class="font-bold text-xs truncate">{r.title}</div>
                      <span
                        class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                          r.status === "drawn" ? "badge-success" : "badge-warning"
                        }`}
                      >
                        {r.status === "drawn" ? "برندگان انتخاب شد" : "فعال"}
                      </span>
                    </div>

                    <div class="text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                      جایزه: {fmtToman(r.reward_amount, lang)}{" "}
                      {r.reward_type === "wallet_toman"
                        ? "تومان کیف پول"
                        : r.reward_type === "bonus_days"
                          ? "روز اشتراک"
                          : "دانلود هدیه"}{" "}
                      · {r.winners_count} برنده · پایان: {fmtJalaliShortDate(r.ends_at, lang)}
                    </div>

                    {r.status === "drawn" && r.winners.length > 0 && (
                      <div class="flex flex-wrap gap-1">
                        {r.winners.map((w) => (
                          <span key={w.telegram_id} class="badge-success px-2 py-0.5 rounded-full text-[10px] font-bold">
                            🏆 {w.label}
                          </span>
                        ))}
                      </div>
                    )}

                    <div class="flex items-center gap-1.5">
                      {r.status !== "drawn" && (
                        <button
                          type="button"
                          disabled={actionBusyKey !== null}
                          onClick={() => setConfirmAction({ kind: "draw_raffle", id: r.id, label: r.title })}
                          class="flex-1 py-1.5 rounded-xl badge-accent font-bold text-[10.5px] flex items-center justify-center gap-1"
                        >
                          <Trophy size={12} />
                          <span>قرعه‌کشی و انتخاب برنده</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionBusyKey !== null}
                        onClick={() => setConfirmAction({ kind: "delete_raffle", id: r.id, label: r.title })}
                        class="px-3 py-1.5 rounded-xl badge-danger font-bold text-[10.5px] flex items-center justify-center gap-1"
                      >
                        <Trash2 size={11} />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUBTAB 3: Crypto TxID Verification (Matching Screenshots 4 & 5)  */}
      {/* ================================================================ */}
      {subtab === "txid" && (
        <div class="space-y-2.5">
          <div class="glass-card rounded-3xl p-3.5 space-y-3">
            <div class="flex items-center gap-2.5">
              <IosTile color="green" icon={ShieldCheck} size={16} solid />
              <div class="min-w-0">
                <div class="font-extrabold text-xs">استعلام و راستی‌آزمایی تراکنش بلاک‌چین</div>
                <div class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed mt-0.5">
                  بررسی اصالت کد تراکنش، مبلغ و تطابق با سوابق سیستم
                </div>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block">شبکه ارز:</label>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setNetworkPickerOpen(true);
                }}
                class="w-full inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-start"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <IosTile color={activeNetworkMeta.color} icon={Globe} size={13} compact />
                  <span class="text-xs font-bold truncate">{activeNetworkMeta.title}</span>
                </div>
                <ChevronDown size={14} class="text-[var(--text-secondary)] shrink-0" />
              </button>
            </div>

            <div class="space-y-1.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block">
                شناسه تراکنش / هش (TxID / Hash):
              </label>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={pasteClipboardTx}
                  class="inset-box w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                  title="جای‌گذاری از کلیپ‌بورد"
                >
                  <ClipboardPaste size={15} />
                </button>
                <input
                  type="text"
                  dir="ltr"
                  value={txidInput}
                  onInput={(e) => setTxidInput((e.target as HTMLInputElement).value)}
                  placeholder="کد یا هش تراکنش ارسالی کاربر را وارد کنید"
                  class="input-base py-2.5 text-xs flex-1"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={txBusy || !txidInput.trim()}
              onClick={verifyTxid}
              class="btn-teal-action w-full rounded-2xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Zap size={14} />
              <span>{txBusy ? "در حال استعلام..." : "استعلام آنی از بلاک‌چین و دیتابیس"}</span>
            </button>
          </div>

          {txResult && (
            <div class="glass-card rounded-3xl p-3 space-y-2 text-xs">
              <div class="flex items-center justify-between gap-2">
                <span class="font-extrabold">نتیجه استعلام ({txResult.network_checked})</span>
                <span
                  class={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    txResult.onchain_verified || txResult.found_in_db ? "badge-success" : "badge-warning"
                  }`}
                >
                  {txResult.onchain_verified
                    ? "تاییدشده روی بلاک‌چین"
                    : txResult.found_in_db
                      ? "ثبت‌شده در سیستم"
                      : "یافت نشد"}
                </span>
              </div>

              {txResult.invoice && (
                <div class="inset-box p-2.5 rounded-2xl space-y-1 text-[11px]">
                  <div class="font-bold">
                    فاکتور #{txResult.invoice.code} · {fmtToman(txResult.invoice.amount_toman, lang)} {t("toman")}
                  </div>
                  <div dir="ltr" class="text-[10.5px] text-[var(--text-secondary)] text-start tabular-nums">
                    User #{txResult.invoice.user_telegram_id} · {txResult.invoice.expected_coin_amount}{" "}
                    {txResult.invoice.coin} ·{" "}
                    {txResult.invoice.status === "paid"
                      ? "پرداخت‌شده"
                      : txResult.invoice.status === "expired"
                        ? "منقضی"
                        : txResult.invoice.status === "pending"
                          ? "در انتظار"
                          : txResult.invoice.status}
                  </div>
                </div>
              )}

              {txResult.onchain_tx && (
                <div class="inset-box p-2.5 rounded-2xl space-y-1 text-[11px]">
                  <div class="font-bold text-status-success">
                    تراکنش تاییدشده: {txResult.onchain_tx.amount} {txResult.onchain_tx.network}
                  </div>
                  <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate text-left font-mono">
                    {txResult.onchain_tx.hash}
                  </div>
                </div>
              )}

              {txResult.onchain_error && (
                <div class="text-[10.5px] text-status-warning">{txResult.onchain_error}</div>
              )}

              {!txResult.found_in_db && !txResult.onchain_verified && !txResult.onchain_error && (
                <div class="text-[11px] text-[var(--text-secondary)]">
                  این شناسه تراکنش در فاکتورهای سیستم و 25 تراکنش اخیر کیف پول فروشگاه یافت نشد.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <CreateCampaignModal
        open={campaignModalOpen}
        onClose={() => setCampaignModalOpen(false)}
        onCreated={loadCampaignData}
        onNotify={onNotify}
      />
      <CreateRaffleModal
        open={raffleModalOpen}
        onClose={() => setRaffleModalOpen(false)}
        onCreated={loadCampaignData}
        onNotify={onNotify}
      />
      <BlockchainNetworkPickerModal
        open={networkPickerOpen}
        value={txNetwork}
        onSelect={setTxNetwork}
        onClose={() => setNetworkPickerOpen(false)}
      />
      <ConfirmActionModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.kind === "draw_raffle"
            ? "تایید اجرای قرعه‌کشی"
            : confirmAction?.kind === "delete_campaign"
              ? "حذف کمپین تبلیغاتی"
              : "حذف قرعه‌کشی"
        }
        message={
          confirmAction?.kind === "draw_raffle"
            ? `آیا از انتخاب تصادفی برندگان و واریز فوری جایزه برای «${confirmAction.label}» مطمئن هستید؟`
            : `آیا از حذف «${confirmAction?.label || ""}» اطمینان دارید؟`
        }
        confirmLabel={confirmAction?.kind === "draw_raffle" ? "قرعه‌کشی و واریز" : "بله، حذف شود"}
        danger={confirmAction?.kind !== "draw_raffle"}
        busy={actionBusyKey !== null}
        onCancel={() => {
          if (!actionBusyKey) setConfirmAction(null);
        }}
        onConfirm={runConfirmAction}
      />
    </div>
  );
}

import { useState } from "preact/hooks";
import { Check, MessageSquare, Receipt, Send, X } from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import { IosTile } from "../../components/IosTile";
import { SearchPillInput } from "../../components/SearchPillInput";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminOverview, SupportTicketItem } from "../../types";

interface Props {
  lang: Lang;
  data: AdminOverview;
  tickets: SupportTicketItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type FinanceGroup = "topups" | "tickets";

export function AdminFinanceTab({ lang, data, tickets, onReload, onNotify }: Props) {
  const t = createT(lang);
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});
  const [query, setQuery] = useState("");
  const [openGroup, setOpenGroup] = useState<FinanceGroup | null>(
    data.pending_topups.length > 0 ? "topups" : "tickets",
  );
  const toggleGroup = (g: FinanceGroup) => setOpenGroup((prev) => (prev === g ? null : g));

  async function decideTopup(id: number, approved: boolean) {
    hapticImpact("medium");
    try {
      await api.post(`/api/admin/topups/${id}/decide`, { approved });
      hapticNotify("success");
      onNotify(approved ? t("admin_topup_approved") : t("admin_topup_rejected"));
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function replyTicket(ticketId: number) {
    const reply = (replyMap[ticketId] || "").trim();
    if (!reply) return;
    try {
      await api.post(`/api/admin/tickets/${ticketId}/reply`, { reply });
      hapticNotify("success");
      onNotify(t("admin_ticket_replied"));
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  const q = query.trim().toLowerCase();
  const filteredTopups = data.pending_topups.filter(
    (item) =>
      !q ||
      String(item.user_telegram_id).includes(q) ||
      String(item.id).includes(q) ||
      (item.tracking_code || "").toLowerCase().includes(q),
  );
  const filteredTickets = tickets.filter(
    (tk) =>
      !q ||
      String(tk.user_telegram_id).includes(q) ||
      tk.subject.toLowerCase().includes(q) ||
      tk.message.toLowerCase().includes(q),
  );
  const openTicketsCount = filteredTickets.filter((tk) => tk.status !== "answered").length;

  return (
    <div class="space-y-3">
      {/* Top 2-Col Finance Summary */}
      <div class="grid grid-cols-2 gap-2.5">
        <div class="glass-card rounded-3xl p-2.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[10.5px] text-[var(--text-secondary)] truncate">واریز در انتظار</div>
            <div class="font-extrabold text-base text-status-warning tabular-nums mt-0.5">{filteredTopups.length}</div>
          </div>
          <IosTile color="amber" icon={Receipt} size={14} />
        </div>
        <div class="glass-card rounded-3xl p-2.5 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[10.5px] text-[var(--text-secondary)] truncate">تیکت‌های باز</div>
            <div class="font-extrabold text-base text-[var(--accent)] tabular-nums mt-0.5">{openTicketsCount}</div>
          </div>
          <IosTile color="blue" icon={MessageSquare} size={14} />
        </div>
      </div>

      <SearchPillInput
        value={query}
        onInput={setQuery}
        placeholder={t("admin_filter_ph")}
        surface="glass"
      />

      <AccordionGroup
        title={t("admin_pending_topups_title", { count: filteredTopups.length })}
        subtitle="بررسی فیش‌های کارت‌به‌کارت و شارژ فوری"
        badge={`${filteredTopups.length}`}
        badgeTone={filteredTopups.length > 0 ? "warning" : "muted"}
        color="amber"
        icon={Receipt}
        open={openGroup === "topups"}
        onToggle={() => toggleGroup("topups")}
      >
        <div class="space-y-2">
          {filteredTopups.length === 0 ? (
            <div class="inset-box p-3 rounded-2xl text-center text-xs text-[var(--text-secondary)]">
              {q ? t("admin_no_matches") : t("admin_no_pending_topups")}
            </div>
          ) : (
            filteredTopups.map((item) => (
              <div key={item.id} class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-xs font-bold tabular-nums">
                    #{item.id} · {fmtToman(item.amount, lang)} {t("toman")}
                  </div>
                  <div dir="ltr" class="text-[11px] text-[var(--text-secondary)] truncate tabular-nums text-start mt-0.5">
                    ID {item.user_telegram_id} · {item.tracking_code || t("admin_no_code")}
                  </div>
                </div>
                <div class="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => decideTopup(item.id, true)}
                    aria-label="Approve"
                    class="w-8 h-8 rounded-full badge-success flex items-center justify-center transition active:scale-95"
                  >
                    <Check size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => decideTopup(item.id, false)}
                    aria-label="Reject"
                    class="w-8 h-8 rounded-full badge-danger flex items-center justify-center transition active:scale-95"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </AccordionGroup>

      <AccordionGroup
        title={t("admin_tickets_title", { count: filteredTickets.length })}
        subtitle="پاسخ مستقیم به پیام‌های پشتیبانی کاربران"
        badge={openTicketsCount > 0 ? `${openTicketsCount} جدید` : `${filteredTickets.length}`}
        badgeTone={openTicketsCount > 0 ? "accent" : "muted"}
        color="blue"
        icon={MessageSquare}
        open={openGroup === "tickets"}
        onToggle={() => toggleGroup("tickets")}
      >
        <div class="space-y-2.5">
          {filteredTickets.length === 0 ? (
            <div class="inset-box p-3 rounded-2xl text-center text-xs text-[var(--text-secondary)]">
              {t("admin_no_matches")}
            </div>
          ) : (
            filteredTickets.map((tk) => (
              <div key={tk.id} class="inset-box p-3 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold truncate">
                    #{tk.id} · {tk.subject} <span class="text-[var(--text-secondary)]">({tk.user_telegram_id})</span>
                  </span>
                  <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${tk.status === "answered" ? "badge-success" : "badge-warning"}`}>
                    {tk.status}
                  </span>
                </div>
                <div class="text-[var(--text-secondary)] leading-relaxed">{tk.message}</div>
                <div class="flex gap-2">
                  <input
                    type="text"
                    value={replyMap[tk.id] || ""}
                    onInput={(e) => setReplyMap({ ...replyMap, [tk.id]: (e.target as HTMLInputElement).value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") replyTicket(tk.id);
                    }}
                    placeholder={t("admin_ticket_reply_ph")}
                    class="input-base rounded-2xl flex-1 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => replyTicket(tk.id)}
                    class="px-3.5 py-2 rounded-2xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] font-bold shrink-0 flex items-center gap-1"
                  >
                    <Send size={12} />
                    <span>{t("resend_btn")}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </AccordionGroup>
    </div>
  );
}

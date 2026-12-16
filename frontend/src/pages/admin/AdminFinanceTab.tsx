import { useState } from "preact/hooks";
import { Check, Ticket, X } from "lucide-preact";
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

export function AdminFinanceTab({ lang, data, tickets, onReload, onNotify }: Props) {
  const t = createT(lang);
  const [replyMap, setReplyMap] = useState<Record<number, string>>({});
  const [query, setQuery] = useState("");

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

  return (
    <div class="space-y-3">
      <SearchPillInput
        value={query}
        onInput={setQuery}
        placeholder={t("admin_filter_ph")}
        surface="glass"
      />

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs text-status-warning">{t("admin_pending_topups_title", { count: filteredTopups.length })}</div>
        {filteredTopups.length === 0 ? (
          <div class="text-xs text-[var(--text-secondary)]">{q ? t("admin_no_matches") : t("admin_no_pending_topups")}</div>
        ) : (
          filteredTopups.map((item) => (
            <div key={item.id} class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-bold tabular-nums">
                  #{item.id} · {fmtToman(item.amount, lang)} {t("toman")}
                </div>
                <div class="text-[11px] text-[var(--text-secondary)] truncate tabular-nums">
                  {t("admin_user_col")}: {item.user_telegram_id} · {item.tracking_code || t("admin_no_code")}
                </div>
              </div>
              <div class="flex gap-1.5 shrink-0">
                <button type="button" onClick={() => decideTopup(item.id, true)} class="w-8 h-8 rounded-full badge-success flex items-center justify-center">
                  <Check size={15} />
                </button>
                <button type="button" onClick={() => decideTopup(item.id, false)} class="w-8 h-8 rounded-full badge-danger flex items-center justify-center">
                  <X size={15} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-1.5">
          <Ticket size={14} class="text-[var(--accent)]" />
          <span>{t("admin_tickets_title", { count: filteredTickets.length })}</span>
        </div>
        {filteredTickets.length === 0 ? (
          <div class="text-xs text-[var(--text-secondary)]">{t("admin_no_matches")}</div>
        ) : (
          filteredTickets.map((tk) => (
            <div key={tk.id} class="inset-box p-3 rounded-2xl space-y-2 text-xs">
              <div class="flex justify-between font-bold gap-2">
                <span class="truncate">
                  #{tk.id} · {tk.subject} ({t("admin_user_col")} {tk.user_telegram_id})
                </span>
                <span class={tk.status === "answered" ? "text-status-success" : "text-status-warning"}>{tk.status}</span>
              </div>
              <div class="text-[var(--text-secondary)]">{tk.message}</div>
              <div class="flex gap-2">
                <input
                  type="text"
                  value={replyMap[tk.id] || ""}
                  onInput={(e) => setReplyMap({ ...replyMap, [tk.id]: (e.target as HTMLInputElement).value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") replyTicket(tk.id);
                  }}
                  placeholder={t("admin_ticket_reply_ph")}
                  class="input-base rounded-2xl flex-1 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => replyTicket(tk.id)}
                  class="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--text-on-accent)] font-bold shrink-0"
                >
                  {t("resend_btn")}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

import { useState } from "preact/hooks";
import { Check, Search, Ticket, X } from "lucide-preact";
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
      onNotify(approved ? "✅ فیش تایید شد." : "❌ فیش رد شد.");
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
      onNotify("💬 پاسخ تیکت برای کاربر ارسال شد.");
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
      <div class="relative">
        <Search size={14} class="absolute top-1/2 -translate-y-1/2 start-3.5 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          placeholder={t("admin_filter_ph")}
          class="input-base ps-9 rounded-full"
        />
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs text-status-warning">فیش‌های کارت‌به‌کارت در انتظار ({filteredTopups.length})</div>
        {filteredTopups.length === 0 ? (
          <div class="text-xs text-[var(--text-secondary)]">{q ? t("admin_no_matches") : "فیش در انتظاری وجود ندارد."}</div>
        ) : (
          filteredTopups.map((item) => (
            <div key={item.id} class="inset-box p-3 flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-bold">
                  #{item.id} · {fmtToman(item.amount)} تومان
                </div>
                <div class="text-[11px] text-[var(--text-secondary)] truncate">
                  کاربر: {item.user_telegram_id} · {item.tracking_code || "بدون کد"}
                </div>
              </div>
              <div class="flex gap-1.5 shrink-0">
                <button type="button" onClick={() => decideTopup(item.id, true)} class="p-2 rounded-xl badge-success">
                  <Check size={15} />
                </button>
                <button type="button" onClick={() => decideTopup(item.id, false)} class="p-2 rounded-xl badge-danger">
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
          <span>تیکت‌های پشتیبانی ({filteredTickets.length})</span>
        </div>
        {filteredTickets.length === 0 ? (
          <div class="text-xs text-[var(--text-secondary)]">{t("admin_no_matches")}</div>
        ) : (
          filteredTickets.map((tk) => (
            <div key={tk.id} class="inset-box p-3 space-y-2 text-xs">
              <div class="flex justify-between font-bold">
                <span>
                  #{tk.id} · {tk.subject} (کاربر {tk.user_telegram_id})
                </span>
                <span class={tk.status === "answered" ? "text-status-success" : "text-status-warning"}>{tk.status}</span>
              </div>
              <div class="text-[var(--text-secondary)]">{tk.message}</div>
              <div class="flex gap-2">
                <input
                  type="text"
                  value={replyMap[tk.id] || ""}
                  onInput={(e) => setReplyMap({ ...replyMap, [tk.id]: (e.target as HTMLInputElement).value })}
                  placeholder="پاسخ به کاربر..."
                  class="input-base flex-1 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => replyTicket(tk.id)}
                  class="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--text-on-accent)] font-bold"
                >
                  ارسال
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

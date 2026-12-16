import { useEffect, useState } from "preact/hooks";
import { LifeBuoy } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticNotify } from "../lib/telegram";
import type { SupportTicketItem } from "../types";

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SupportModal({ open, lang, onClose, onNotify }: Props) {
  const t = createT(lang);
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadTickets() {
    try {
      const res = await api.get<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/user/tickets");
      setTickets(res.tickets || []);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    if (open) loadTickets();
  }, [open]);

  async function submitTicket() {
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/tickets", { subject: subject.trim(), message: message.trim() });
      setSubject("");
      setMessage("");
      hapticNotify("success");
      onNotify(t("ticket_ok"));
      loadTickets();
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
      title={t("support_title")}
      subtitle={t("account_support_sub")}
      icon={LifeBuoy}
      iconColor="green"
      busy={busy}
      maxWidthClass="max-w-[400px]"
    >
      <input
        type="text"
        value={subject}
        onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
        placeholder={t("ticket_subject_ph")}
        class="input-base rounded-2xl"
      />
      <textarea
        rows={3}
        value={message}
        onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
        placeholder={t("ticket_msg_ph")}
        class="input-base rounded-2xl"
      />
      <button
        type="button"
        disabled={busy || !subject.trim() || !message.trim()}
        onClick={submitTicket}
        class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs"
      >
        {t("ticket_submit")}
      </button>

      {tickets.length > 0 && (
        <div class="space-y-2.5 max-h-56 overflow-y-auto pt-1 no-scrollbar">
          {tickets.slice(0, 6).map((tk) => (
            <div key={tk.id} class="inset-box p-3 rounded-2xl text-xs space-y-2">
              <div class="flex items-center justify-between font-bold">
                <span>#{tk.id} · {tk.subject}</span>
                <span class={`px-2 py-0.5 rounded-full text-[10px] ${tk.status === "answered" ? "badge-success" : "badge-warning"}`}>
                  {tk.status}
                </span>
              </div>
              <div class="chat-bubble-user p-2.5 text-[11px] space-y-0.5">
                <div class="text-[9.5px] font-bold text-[var(--accent)]">{t("support_you_label")}</div>
                <div class="text-[var(--text-primary)]">{tk.message}</div>
              </div>
              {tk.admin_reply && (
                <div class="chat-bubble-admin p-2.5 text-[11px] space-y-0.5">
                  <div class="text-[9.5px] font-bold text-status-success">{t("support_admin_label")}</div>
                  <div class="text-[var(--text-primary)]">{tk.admin_reply}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </SheetModal>
  );
}

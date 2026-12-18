import { useEffect, useState } from "preact/hooks";
import { CheckCircle2, Clock, Headphones, LifeBuoy, Loader2, MessageSquarePlus, Send } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../lib/telegram";
import type { SupportTicketItem } from "../types";

type SupportTab = "new" | "history";

interface Props {
  open: boolean;
  lang: Lang;
  supportContact?: string;
  supportDirectEnabled?: boolean;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SupportModal({
  open,
  lang,
  supportContact = "",
  supportDirectEnabled = false,
  onClose,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [tab, setTab] = useState<SupportTab>("new");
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
    hapticImpact("medium");
    try {
      await api.post("/api/user/tickets", { subject: subject.trim(), message: message.trim() });
      setSubject("");
      setMessage("");
      hapticNotify("success");
      onNotify(t("ticket_ok"));
      await loadTickets();
      setTab("history");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const quickTopics = [t("support_topic_dl"), t("support_topic_pay"), t("support_topic_idea")];
  const openCount = tickets.filter((tk) => tk.status !== "answered").length;

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      badgeText={openCount > 0 ? `${openCount} ${t("support_status_open")}` : undefined}
      title={t("support_title")}
      subtitle={t("account_support_sub")}
      icon={LifeBuoy}
      iconColor="green"
      busy={busy}
      maxWidthClass="max-w-[410px]"
    >
      <SegmentedBar<SupportTab>
        compact
        value={tab}
        onChange={setTab}
        options={[
          { id: "new", label: t("support_tab_new") },
          { id: "history", label: `${t("support_tab_history")} (${tickets.length})` },
        ]}
      />

      {tab === "new" ? (
        <div class="space-y-3">
          {/* Quick Topic Chips */}
          <div class="flex items-center gap-1.5 flex-wrap">
            {quickTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSubject(topic);
                }}
                class={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                  subject === topic ? "badge-accent" : "badge-muted"
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          <div class="inset-box rounded-2xl p-3 space-y-2.5">
            <input
              type="text"
              value={subject}
              onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
              placeholder={t("ticket_subject_ph")}
              class="input-base rounded-2xl"
            />
            <textarea
              rows={4}
              value={message}
              onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
              placeholder={t("ticket_msg_ph")}
              class="input-base rounded-2xl"
            />
          </div>

          <div class="inset-box rounded-2xl px-3 py-2.5 flex items-start gap-2 text-[11px] text-[var(--text-secondary)] leading-relaxed">
            <Headphones size={14} class="text-[var(--accent)] shrink-0 mt-0.5" />
            <span>{t("support_hint")}</span>
          </div>

          {supportDirectEnabled && supportContact.trim() && (
            <button
              type="button"
              onClick={() => {
                const raw = supportContact.trim();
                const href = raw.startsWith("http") ? raw : `https://t.me/${raw.replace(/^@/, "")}`;
                openTelegramUrl(href);
              }}
              class="inset-box w-full py-2 px-3 rounded-2xl text-[11px] font-bold flex items-center justify-between gap-2 text-[var(--accent)]"
            >
              <span>{lang === "en" ? "Direct Telegram Support" : "پشتیبانی مستقیم تلگرام"}</span>
              <span dir="ltr" class="font-mono">{supportContact.trim()}</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy || !subject.trim() || !message.trim()}
            onClick={submitTicket}
            class="btn-teal-action w-full py-2.5 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} class="animate-spin" /> : <Send size={13} />}
            <span>{t("ticket_submit")}</span>
          </button>
        </div>
      ) : tickets.length === 0 ? (
        <div class="empty-state-dashed p-6 text-center space-y-2.5">
          <MessageSquarePlus size={24} class="mx-auto text-[var(--accent)] opacity-75" />
          <div class="text-xs font-bold">{t("support_empty_title")}</div>
          <p class="text-[11px] text-[var(--text-secondary)]">{t("support_empty_sub")}</p>
          <button
            type="button"
            onClick={() => setTab("new")}
            class="px-4 py-1.5 rounded-full badge-accent text-xs font-bold"
          >
            {t("support_tab_new")}
          </button>
        </div>
      ) : (
        <div class="space-y-2.5 pb-1">
          {tickets.slice(0, 10).map((tk) => {
            const answered = tk.status === "answered";
            return (
              <div key={tk.id} class="inset-box p-3.5 rounded-2xl text-xs space-y-2.5">
                <div class="flex items-center justify-between gap-2 font-semibold">
                  <span class="truncate">#{tk.id} · {tk.subject}</span>
                  <span
                    class={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${
                      answered ? "badge-success" : "badge-warning"
                    }`}
                  >
                    {answered ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                    <span>{answered ? t("support_status_answered") : t("support_status_open")}</span>
                  </span>
                </div>
                <div class="chat-bubble-user p-2.5 text-[11.5px] space-y-1">
                  <div class="text-[10px] font-bold text-[var(--accent)]">{t("support_you_label")}</div>
                  <div class="text-[var(--text-primary)] leading-relaxed">{tk.message}</div>
                </div>
                {tk.admin_reply && (
                  <div class="chat-bubble-admin p-2.5 text-[11.5px] space-y-1">
                    <div class="text-[10px] font-bold text-status-success">{t("support_admin_label")}</div>
                    <div class="text-[var(--text-primary)] leading-relaxed">{tk.admin_reply}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SheetModal>
  );
}

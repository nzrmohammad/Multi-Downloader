import { useEffect, useState } from "preact/hooks";
import { CheckCircle2, Clock, Headphones, LifeBuoy, Loader2, MessageSquarePlus, Send } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { EmptyState } from "./EmptyState";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../lib/telegram";
import type { SupportTicketItem } from "../types";

type SupportTab = "new" | "history" | "roadmap";

interface RoadmapItem {
  id: string;
  title_fa: string;
  title_en: string;
  votes: number;
  voted: boolean;
}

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
  const [roadmap, setRoadmap] = useState<RoadmapItem[]>([]);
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

  async function loadRoadmap() {
    try {
      const res = await api.get<{ ok: boolean; items: RoadmapItem[] }>("/api/user/roadmap");
      setRoadmap(res.items || []);
    } catch {
      /* ignore */
    }
  }

  async function toggleVote(id: string) {
    try {
      const res = await api.post<{ ok: boolean; item_id: string; votes: number; voted: boolean }>(
        `/api/user/roadmap/${id}/vote`,
      );
      setRoadmap((prev) => prev.map((it) => (it.id === id ? { ...it, votes: res.votes, voted: res.voted } : it)));
      hapticImpact("light");
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  useEffect(() => {
    if (open) {
      loadTickets();
      loadRoadmap();
    }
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
      size="lg"
    >
      <SegmentedBar<SupportTab>
        compact
        value={tab}
        onChange={setTab}
        options={[
          { id: "new", label: t("support_tab_new") },
          { id: "history", label: `${t("support_tab_history")} (${tickets.length})` },
          { id: "roadmap", label: lang === "en" ? "Roadmap" : "رأی‌دهی" },
        ]}
      />

      {tab === "roadmap" ? (
        <div class="space-y-2 pb-1">
          {roadmap.map((it) => (
            <div key={it.id} class="inset-box rounded-control p-3 flex items-center justify-between gap-2 text-body">
              <span class="font-bold truncate">{lang === "en" ? it.title_en : it.title_fa}</span>
              <button
                type="button"
                onClick={() => toggleVote(it.id)}
                class={`px-2.5 py-1 rounded-full text-badge font-extrabold tabular-nums shrink-0 transition active:scale-95 ${
                  it.voted ? "badge-accent" : "badge-muted"
                }`}
              >
                ▲ {it.votes}
              </button>
            </div>
          ))}
        </div>
      ) : tab === "new" ? (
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
                class={`px-2.5 py-1 rounded-full text-meta font-semibold transition ${
                  subject === topic ? "badge-accent" : "badge-muted"
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          <div class="inset-box p-3 space-y-2.5">
            <input
              type="text"
              value={subject}
              onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
              placeholder={t("ticket_subject_ph")}
              class="input-base"
            />
            <textarea
              rows={4}
              value={message}
              onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
              placeholder={t("ticket_msg_ph")}
              class="input-base"
            />
          </div>

          <div class="inset-box px-3 py-2.5 flex items-start gap-2 field-hint leading-relaxed">
            <Headphones size={14} class="text-accent shrink-0 mt-0.5" />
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
              class="inset-box w-full py-2 px-3 text-meta font-bold flex items-center justify-between gap-2 text-accent"
            >
              <span>{lang === "en" ? "Direct Telegram Support" : "پشتیبانی مستقیم تلگرام"}</span>
              <span dir="ltr" class="font-mono">{supportContact.trim()}</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy || !subject.trim() || !message.trim()}
            onClick={submitTicket}
            class="btn-teal-action btn-md w-full btn-pill"
          >
            {busy ? <Loader2 size={14} class="animate-spin" /> : <Send size={13} />}
            <span>{t("ticket_submit")}</span>
          </button>
        </div>
      ) : tickets.length === 0 ? (
        <EmptyState class="space-y-2.5">
          <MessageSquarePlus size={24} class="mx-auto text-accent opacity-75" />
          <div class="text-body font-bold text-primary">{t("support_empty_title")}</div>
          <p class="field-hint">{t("support_empty_sub")}</p>
          <button
            type="button"
            onClick={() => setTab("new")}
            class="px-4 py-1.5 rounded-full badge-accent text-body font-bold"
          >
            {t("support_tab_new")}
          </button>
        </EmptyState>
      ) : (
        <div class="space-y-2.5 pb-1">
          {tickets.slice(0, 10).map((tk) => {
            const answered = tk.status === "answered";
            return (
              <div key={tk.id} class="inset-box p-3.5 text-body space-y-2.5">
                <div class="flex items-center justify-between gap-2 font-semibold">
                  <span class="truncate">#{tk.id} · {tk.subject}</span>
                  <span
                    class={`px-2 py-0.5 rounded-full text-badge font-bold inline-flex items-center gap-1 shrink-0 ${
                      answered ? "badge-success" : "badge-warning"
                    }`}
                  >
                    {answered ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                    <span>{answered ? t("support_status_answered") : t("support_status_open")}</span>
                  </span>
                </div>
                <div class="chat-bubble-user p-2.5 text-meta space-y-1">
                  <div class="text-badge font-bold text-accent">{t("support_you_label")}</div>
                  <div class="text-primary leading-relaxed">{tk.message}</div>
                </div>
                {tk.admin_reply && (
                  <div class="chat-bubble-admin p-2.5 text-meta space-y-1">
                    <div class="text-badge font-bold text-status-success">{t("support_admin_label")}</div>
                    <div class="text-primary leading-relaxed">{tk.admin_reply}</div>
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

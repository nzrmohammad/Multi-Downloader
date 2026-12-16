import { useState } from "preact/hooks";
import { ArrowLeft, Send, X } from "lucide-preact";
import { IosTile } from "../IosTile";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";

interface Props {
  open: boolean;
  balance: number;
  lang: Lang;
  onClose: () => void;
  onSuccess: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const PRESET_AMOUNTS = [20_000, 50_000, 100_000, 200_000];

export function TransferModal({ open, balance, lang, onClose, onSuccess, onNotify }: Props) {
  const t = createT(lang);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState(50_000);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const presetLabel = (val: number) =>
    lang === "fa" ? `${Math.round(val / 1000)} هزار` : `${Math.round(val / 1000)}K`;

  async function submitTransfer() {
    if (!recipient.trim() || amount < 5_000) return;
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ recipient_label: string; amount: number }>("/api/user/wallet/transfer", {
        recipient: recipient.trim(),
        amount,
        note: note.trim(),
      });
      hapticNotify("success");
      onNotify(
        lang === "fa"
          ? `✅ ${fmtToman(res.amount, lang)} تومان به ${res.recipient_label} منتقل شد.`
          : `✅ Transferred ${fmtToman(res.amount, lang)} Toman to ${res.recipient_label}.`,
      );
      setRecipient("");
      setNote("");
      onSuccess();
      onClose();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-50 modal-backdrop-blur flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto anim-pop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div class="w-full max-w-[410px] remna-sheet p-4 sm:p-5 my-auto space-y-3.5">
        <div class="remna-sheet-handle" />

        {/* Header */}
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <IosTile color="green" icon={Send} size={17} />
            <div class="min-w-0">
              <div class="font-extrabold text-sm">{t("transfer_modal_title")}</div>
              <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("transfer_modal_sub")}</div>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            class="w-8 h-8 rounded-full badge-muted flex items-center justify-center shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Recipient */}
        <div class="space-y-1.5">
          <label class="text-[11px] font-bold text-[var(--text-secondary)] block">{t("recipient_label")}</label>
          <input
            type="text"
            dir="ltr"
            value={recipient}
            onInput={(e) => setRecipient((e.target as HTMLInputElement).value)}
            placeholder={t("recipient_ph")}
            class="input-base rounded-2xl px-3.5 py-2.5 text-left"
          />
        </div>

        {/* Amount + Quick Presets */}
        <div class="space-y-2">
          <label class="text-[11px] font-bold text-[var(--text-secondary)] block">{t("transfer_amount_label")}</label>
          <input
            type="number"
            min={5000}
            step={1000}
            dir="ltr"
            value={amount || ""}
            onInput={(e) => setAmount(Number((e.target as HTMLInputElement).value) || 0)}
            class="input-base rounded-2xl px-3.5 py-2.5 font-mono font-bold text-left"
          />
          <div class="grid grid-cols-4 gap-1.5">
            {PRESET_AMOUNTS.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setAmount(v);
                }}
                class={`py-1.5 rounded-full text-[11px] font-bold transition ${
                  amount === v ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
                }`}
              >
                {presetLabel(v)}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Note */}
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="text-[11px] font-bold text-[var(--text-secondary)]">{t("transfer_note_label")}</label>
            <span class="px-2 py-0.5 rounded-full inset-box text-[10px] font-bold text-[var(--text-secondary)]">
              {t("optional_badge")}
            </span>
          </div>
          <input
            type="text"
            value={note}
            onInput={(e) => setNote((e.target as HTMLInputElement).value)}
            placeholder={t("transfer_note_ph")}
            class="input-base rounded-2xl px-3.5 py-2.5"
          />
        </div>

        {/* Balance Summary */}
        <div class="inset-box px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-xs">
          <span class="font-bold text-[var(--text-secondary)]">{t("your_current_balance")}</span>
          <span class="font-extrabold text-status-success">
            {fmtToman(balance, lang)} {t("toman")}
          </span>
        </div>

        {/* Submit */}
        <button
          type="button"
          disabled={busy || !recipient.trim() || amount < 5_000}
          onClick={submitTransfer}
          class="w-full py-3 rounded-full btn-teal-action font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <ArrowLeft size={15} />
          <span>{t("transfer_submit_btn")}</span>
        </button>
      </div>
    </div>
  );
}

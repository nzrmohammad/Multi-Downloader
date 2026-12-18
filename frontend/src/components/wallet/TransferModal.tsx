import { useEffect, useState } from "preact/hooks";
import { ArrowLeft, ArrowRight, Send } from "lucide-preact";
import { SheetModal } from "../SheetModal";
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

  useEffect(() => {
    if (open) {
      setRecipient("");
      setAmount(balance >= 5_000 ? Math.min(50_000, balance) : 5_000);
      setNote("");
    }
  }, [open, balance]);

  if (!open) return null;

  const presetLabel = (val: number) =>
    t("transfer_preset_k", { num: Math.round(val / 1000) });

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
        t("transfer_ok_toast", {
          amount: fmtToman(res.amount, lang),
          recipient: res.recipient_label,
        }),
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
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("transfer_modal_title")}
      subtitle={t("transfer_modal_sub")}
      icon={Send}
      iconColor="green"
      busy={busy}
      maxWidthClass="max-w-[410px]"
    >
      <form
        class="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && recipient.trim() && amount >= 5_000 && amount <= balance) {
            submitTransfer();
          }
        }}
      >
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
                  amount === v ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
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
            <span class="px-2 py-0.5 rounded-full inset-box text-[10.5px] font-bold text-[var(--text-secondary)]">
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

        {/* Balance Summary + Live Post-Transfer Calculation */}
        <div class="inset-box px-3.5 py-2.5 rounded-2xl space-y-1.5 text-xs">
          <div class="flex items-center justify-between">
            <span class="font-bold text-[var(--text-secondary)]">{t("your_current_balance")}</span>
            <span class="font-bold text-status-success tabular-nums">
              {fmtToman(balance, lang)} {t("toman")}
            </span>
          </div>
          {amount > 0 && amount < 5_000 ? (
            <div class="text-[11px] font-bold text-status-danger">{t("transfer_min_err")}</div>
          ) : amount > balance ? (
            <div class="text-[11px] font-bold text-status-danger">{t("balance_insufficient_hint")}</div>
          ) : amount >= 5_000 ? (
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-[var(--text-secondary)]">{t("transfer_after_balance")}</span>
              <span class="font-bold tabular-nums">
                {fmtToman(balance - amount, lang)} {t("toman")}
              </span>
            </div>
          ) : null}
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={busy || !recipient.trim() || amount < 5_000 || amount > balance}
          class="w-full py-3 rounded-full btn-teal-action font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {lang === "en" ? <ArrowRight size={15} /> : <ArrowLeft size={15} />}
          <span>{t("transfer_submit_btn")}</span>
        </button>
      </form>
    </SheetModal>
  );
}

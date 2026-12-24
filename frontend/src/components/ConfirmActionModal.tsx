import { AlertTriangle } from "lucide-preact";
import type { Lang } from "../lib/i18n";
import { SheetModal } from "./SheetModal";

interface Props {
  open: boolean;
  title: string;
  message: string;
  lang?: Lang;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  message,
  lang,
  confirmLabel,
  cancelLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const isEn = (lang ?? (document.documentElement.lang === "en" ? "en" : "fa")) === "en";
  const resolvedConfirm = confirmLabel ?? (isEn ? "Confirm" : "تایید و انجام");
  const resolvedCancel = cancelLabel ?? (isEn ? "Cancel" : "انصراف");
  const busyLabel = isEn ? "Working..." : "در حال انجام...";
  return (
    <SheetModal
      open={open}
      onClose={onCancel}
      title={title}
      icon={AlertTriangle}
      iconColor={danger ? "pink" : "amber"}
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            class="btn-secondary btn-md"
          >
            {resolvedCancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            class={`${danger ? "btn-danger" : "btn-accent"} py-2.5 font-extrabold`}
          >
            {busy ? busyLabel : resolvedConfirm}
          </button>
        </div>
      }
    >
      <p class="text-body leading-relaxed text-secondary">{message}</p>
    </SheetModal>
  );
}

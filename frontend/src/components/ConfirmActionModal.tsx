import { AlertTriangle } from "lucide-preact";
import { SheetModal } from "./SheetModal";

interface Props {
  open: boolean;
  title: string;
  message: string;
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
  confirmLabel = "تایید و انجام",
  cancelLabel = "انصراف",
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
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
            class="btn-secondary rounded-2xl py-2.5 text-xs"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            class={`${danger ? "badge-danger" : "btn-primary"} rounded-2xl py-2.5 text-xs font-extrabold`}
          >
            {busy ? "در حال انجام..." : confirmLabel}
          </button>
        </div>
      }
    >
      <p class="text-xs leading-relaxed text-[var(--text-secondary)]">{message}</p>
    </SheetModal>
  );
}

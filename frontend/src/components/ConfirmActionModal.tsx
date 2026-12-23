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
            class="btn-secondary py-2.5"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            class={`${danger ? "btn-danger" : "btn-accent"} rounded-2xl py-2.5 font-extrabold`}
          >
            {busy ? "در حال انجام..." : confirmLabel}
          </button>
        </div>
      }
    >
      <p class="text-body leading-relaxed text-secondary">{message}</p>
    </SheetModal>
  );
}

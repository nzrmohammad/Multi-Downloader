import { useState } from "preact/hooks";
import { AlertTriangle, Check, Copy, Loader2, RefreshCw } from "lucide-preact";
import { ErrorDetailBox } from "../ErrorDetailBox";
import { SheetModal } from "../SheetModal";
import { StatusDot } from "../StatusDot";
import { useCopyState } from "../../hooks/useCopyState";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";

interface Props {
  open: boolean;
  lang: Lang;
  url: string;
  isAdmin: boolean;
  hint: { id: string; label: string; color: string } | null;
  errorMessage: string | null;
  adminError: string | null;
  analyzing: boolean;
  errorReported: boolean;
  onErrorReported: () => void;
  onRetry: () => void;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function HomeAnalyzeErrorModal({
  open,
  lang,
  url,
  isAdmin,
  hint,
  errorMessage,
  adminError,
  analyzing,
  errorReported,
  onErrorReported,
  onRetry,
  onClose,
  onNotify,
}: Props) {
  const t = createT(lang);
  const { isCopied, copy } = useCopyState<string>();
  const errorCopied = isCopied("error");
  const [confirmReport, setConfirmReport] = useState(false);
  const [reporting, setReporting] = useState(false);

  function closeModal() {
    if (reporting) return;
    setConfirmReport(false);
    onClose();
  }

  return (
    <SheetModal
      open={open && Boolean(errorMessage)}
      onClose={closeModal}
      title={t("analyze_err_modal_title")}
      icon={AlertTriangle}
      iconColor="pink"
      busy={reporting}
      size="lg"
    >
      {errorMessage && (
        <div class="space-y-3">
          <div class="inset-box p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-2 text-meta font-bold text-secondary">
              <span>{t("analyze_err_source_label")}</span>
              {hint && (
                <span
                  dir="ltr"
                  class="gap-1.5 badge-muted badge-pill-md font-semibold text-primary"
                >
                  <StatusDot color={hint.color} />
                  <span>{hint.label}</span>
                </span>
              )}
            </div>
            <div dir="ltr" class="text-meta font-mono text-primary break-all line-clamp-2">
              {url.trim()}
            </div>
          </div>

          <ErrorDetailBox
            label={t("analyze_err_detail_label")}
            message={errorMessage || "Error"}
            adminError={adminError}
            isAdmin={isAdmin}
            lang={lang}
          />

          {hint?.id === "instagram" && (
            <div class="notice-warning-box px-3 py-2 field-hint leading-relaxed">
              💡 {t("analyze_err_tips_ig")}
            </div>
          )}

          {hint && confirmReport && !errorReported && (
            <div class="inset-box p-3 space-y-2 anim-pop">
              <p class="text-meta text-secondary leading-relaxed">
                {t("report_confirm_desc", { name: hint.label })}
              </p>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={reporting}
                  onClick={() => setConfirmReport(false)}
                  class="btn-secondary btn-pill"
                >
                  {t("invoice_cancel")}
                </button>
                <button
                  type="button"
                  disabled={reporting}
                  onClick={async () => {
                    setReporting(true);
                    hapticImpact("medium");
                    try {
                      await api.post(`/api/user/providers/${hint.id}/report-outage`, {
                        note: adminError || errorMessage,
                      });
                      hapticNotify("success");
                      onErrorReported();
                      setConfirmReport(false);
                      onNotify(t("report_outage_sent"));
                    } catch (err) {
                      hapticNotify("error");
                      onNotify((err as Error).message, true);
                    } finally {
                      setReporting(false);
                    }
                  }}
                  class="btn-gift-pink btn-pill py-2 px-3"
                >
                  {reporting ? <Loader2 size={13} class="animate-spin" /> : <AlertTriangle size={13} />}
                  <span>{t("report_confirm_send")}</span>
                </button>
              </div>
            </div>
          )}

          <div class="space-y-2 pt-0.5">
            {(isAdmin || hint) && (
              <div class={`grid gap-2 ${isAdmin && hint ? "grid-cols-2" : "grid-cols-1"}`}>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      await copy(adminError || errorMessage, "error");
                      hapticNotify("success");
                      onNotify(t("copied_toast"));
                    }}
                    class={`py-2.5 px-3 rounded-card font-bold text-body flex items-center justify-center gap-1.5 transition active:scale-95 ${
                      errorCopied ? "badge-success" : "inset-box text-primary"
                    }`}
                  >
                    {errorCopied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{errorCopied ? t("copied_toast") : t("copy_error_btn")}</span>
                  </button>
                )}
                {hint && (
                  <button
                    type="button"
                    disabled={errorReported || reporting}
                    onClick={() => {
                      hapticImpact("light");
                      setConfirmReport(true);
                    }}
                    class={`py-2.5 px-3 rounded-card font-bold text-body flex items-center justify-center gap-1.5 transition active:scale-95 ${
                      errorReported ? "badge-success" : "badge-danger"
                    }`}
                  >
                    {errorReported ? <Check size={14} /> : <AlertTriangle size={14} />}
                    <span>{errorReported ? t("report_sent_short") : t("report_short_btn")}</span>
                  </button>
                )}
              </div>
            )}

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={analyzing || reporting}
                onClick={() => {
                  onClose();
                  onRetry();
                }}
                class="btn-teal-action btn-md"
              >
                <RefreshCw size={13} />
                <span>{t("analyze_err_retry_btn")}</span>
              </button>
              <button type="button" disabled={reporting} onClick={closeModal} class="btn-secondary">
                {t("analyze_err_close_btn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </SheetModal>
  );
}

import { fmtJalaliDate, fmtToman } from "./format";
import type { Lang } from "./i18n";

interface ReceiptInput {
  id: number;
  appName?: string;
  delta: number;
  isCredit: boolean;
  note?: string | null;
  kind: string;
  createdAt: string;
  userLabel: string;
  lang: Lang;
}

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function printTransactionReceipt(input: ReceiptInput): void {
  const win = window.open("", "_blank", "width=460,height=600");
  if (!win) return;
  const amt = `${input.isCredit ? "+" : ""}${fmtToman(input.delta, input.lang)}`;
  const brand = escapeHtml(input.appName || "MediaPulse");
  win.document.write(
    `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>رسید تراکنش #${input.id}</title>` +
      `<style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#fff}h2{margin:0 0 8px}hr{border:none;border-top:1px solid #cbd5e1;margin:12px 0}.foot{font-size:11px;color:#64748b}</style>` +
      `</head><body>` +
      `<h2>${brand} — رسید تراکنش</h2><hr>` +
      `<p><b>شماره رسید:</b> #${input.id}</p>` +
      `<p><b>شرح:</b> ${escapeHtml(input.note || input.kind)}</p>` +
      `<p><b>تاریخ:</b> ${escapeHtml(fmtJalaliDate(input.createdAt, input.lang))}</p>` +
      `<p><b>مبلغ:</b> <span dir="ltr">${escapeHtml(amt)}</span></p>` +
      `<p><b>کاربر:</b> ${escapeHtml(input.userLabel)}</p><hr>` +
      `<p class="foot">این رسید به‌صورت سیستمی صادر شده است.</p>` +
      `</body></html>`,
  );
  win.document.close();
  win.focus();
  win.print();
}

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
  const isEn = input.lang === "en";
  const amt = `${input.isCredit ? "+" : ""}${fmtToman(input.delta, input.lang)}`;
  const brand = escapeHtml(input.appName || "App");
  win.document.write(
    `<!doctype html><html lang="${isEn ? "en" : "fa"}" dir="${isEn ? "ltr" : "rtl"}"><head><meta charset="utf-8"><title>${isEn ? "Transaction Receipt" : "رسید تراکنش"} #${input.id}</title>` +
      `<style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;background:#fff}h2{margin:0 0 8px}hr{border:none;border-top:1px solid #cbd5e1;margin:12px 0}.foot{font-size:11px;color:#64748b}</style>` +
      `</head><body>` +
      `<h2>${brand} — ${isEn ? "Transaction Receipt" : "رسید تراکنش"}</h2><hr>` +
      `<p><b>${isEn ? "Receipt ID" : "شماره رسید"}:</b> #${input.id}</p>` +
      `<p><b>${isEn ? "Description" : "شرح"}:</b> ${escapeHtml(input.note || input.kind)}</p>` +
      `<p><b>${isEn ? "Date" : "تاریخ"}:</b> ${escapeHtml(fmtJalaliDate(input.createdAt, input.lang))}</p>` +
      `<p><b>${isEn ? "Amount" : "مبلغ"}:</b> <span dir="ltr">${escapeHtml(amt)}</span></p>` +
      `<p><b>${isEn ? "User" : "کاربر"}:</b> ${escapeHtml(input.userLabel)}</p><hr>` +
      `<p class="foot">${isEn ? "This receipt was generated automatically." : "این رسید به‌صورت سیستمی صادر شده است."}</p>` +
      `</body></html>`,
  );
  win.document.close();
  win.focus();
  win.print();
}

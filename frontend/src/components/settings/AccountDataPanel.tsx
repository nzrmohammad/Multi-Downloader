import { useEffect, useState } from "preact/hooks";
import { Download, Receipt, Shield, Trash2 } from "lucide-preact";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { fmtJalaliShortDate, fmtToman } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { hapticNotify } from "../../lib/telegram";
import { AccordionGroup } from "../AccordionGroup";
import { ConfirmActionModal } from "../ConfirmActionModal";

interface OrderItem {
  id: number;
  plan_name_fa: string;
  plan_name_en: string;
  amount: number;
  discount_amount: number;
  coupon_code: string | null;
  status: string;
  created_at: string | null;
}

interface Props {
  lang: Lang;
  open: boolean;
  onToggle: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AccountDataPanel({ lang, open, onToggle, onReloadMe, onNotify }: Props) {
  const isEn = lang === "en";
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api
      .get<{ ok: boolean; orders: OrderItem[] }>("/api/user/orders")
      .then((res) => {
        if (!cancelled) setOrders(res.orders || []);
      })
      .catch(() => {
        if (!cancelled) setOrders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  async function handleExport() {
    setBusy(true);
    try {
      const blob = await api.downloadBlob("/api/user/account/export.json");
      triggerBlobDownload(blob, "mediapulse-account.json");
      hapticNotify("success");
      onNotify(isEn ? "Account data exported!" : "فایل خروجی اطلاعات حساب آماده شد!");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function handleClearHistory() {
    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; deleted: number }>("/api/user/history/clear");
      hapticNotify("success");
      onNotify(
        isEn
          ? `Cleared ${res.deleted} history items.`
          : `${res.deleted} مورد از تاریخچه دانلودها پاک شد.`,
      );
      setConfirmClear(false);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AccordionGroup
        title={isEn ? "Orders & Personal Data" : "سفارش‌ها و حریم خصوصی"}
        subtitle={isEn ? "Receipts, JSON export & history cleanup" : "رسید خریدها، خروجی JSON و پاک‌سازی تاریخچه"}
        icon={Shield}
        color="blue"
        open={open}
        onToggle={onToggle}
      >
        <div class="space-y-3 pt-1">
          <div class="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={handleExport} class="btn-secondary btn-sm flex items-center justify-center gap-1.5">
              <Download size={13} />
              <span>{isEn ? "Export JSON" : "خروجی JSON"}</span>
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmClear(true)} class="btn-danger btn-sm flex items-center justify-center gap-1.5">
              <Trash2 size={13} />
              <span>{isEn ? "Clear History" : "پاک‌سازی تاریخچه"}</span>
            </button>
          </div>

          <div class="space-y-1.5 pt-1 border-t border-subtle">
            <div class="flex items-center gap-1.5 text-meta font-bold">
              <Receipt size={13} class="text-accent" />
              <span>{isEn ? "Recent Orders" : "سفارش‌های اخیر"}</span>
            </div>
            {orders.length === 0 ? (
              <div class="text-badge text-secondary py-2">
                {isEn ? "No orders yet." : "هنوز سفارشی ثبت نشده است."}
              </div>
            ) : (
              <div class="divide-y divide-subtle">
                {orders.slice(0, 10).map((o) => (
                  <div key={o.id} class="py-2 flex items-center justify-between gap-2 text-badge">
                    <div class="min-w-0">
                      <div class="font-bold truncate">
                        #{o.id} · {isEn ? o.plan_name_en : o.plan_name_fa}
                      </div>
                      <div class="text-secondary tabular-nums">
                        {o.created_at ? fmtJalaliShortDate(o.created_at, lang) : ""}
                      </div>
                    </div>
                    <span class="badge-success badge-pill-md shrink-0 tabular-nums">
                      {fmtToman(o.amount)} {isEn ? "T" : "ت"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </AccordionGroup>

      <ConfirmActionModal
        open={confirmClear}
        lang={lang}
        title={isEn ? "Clear Download History?" : "پاک‌سازی تاریخچه دانلودها؟"}
        message={
          isEn
            ? "All completed, failed, and cancelled items will be deleted from your history. Active downloads stay untouched."
            : "تمام موارد تکمیل‌شده، ناموفق و لغوشده از تاریخچه شما حذف می‌شوند. دانلودهای فعال دست‌نخورده می‌مانند."
        }
        danger
        busy={busy}
        onCancel={() => setConfirmClear(false)}
        onConfirm={handleClearHistory}
      />
    </>
  );
}

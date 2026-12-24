import { useEffect, useState } from "preact/hooks";
import { Bell, Download, LifeBuoy, Wallet } from "lucide-preact";
import { api } from "../lib/api";
import type { Lang } from "../lib/i18n";
import { readStorage, writeStorage } from "../lib/storage";
import { EmptyState } from "./EmptyState";
import { SheetModal } from "./SheetModal";

export interface NotificationItem {
  id: string;
  kind: "wallet" | "download" | "support";
  title: string;
  body: string;
  created_at: string;
}

const SEEN_KEY = "mp_notif_seen_at";

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export function NotificationInboxModal({ open, lang, onClose }: Props) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const isEn = lang === "en";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setErrMsg(null);
    api
      .get<{ ok: boolean; notifications: NotificationItem[] }>("/api/user/notifications")
      .then((res) => {
        if (cancelled) return;
        const list = res.notifications || [];
        setItems(list);
        if (list[0]?.created_at) writeStorage(SEEN_KEY, list[0].created_at);
      })
      .catch((err) => {
        if (!cancelled) {
          setItems([]);
          setErrMsg((err as Error).message || (isEn ? "Failed to load notifications" : "خطا در دریافت اعلان‌ها"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, retryTick]);

  const seenAt = readStorage(SEEN_KEY) || "";

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={isEn ? "Notifications" : "مرکز اعلان‌ها"}
      subtitle={isEn ? "Wallet, downloads & support updates" : "شارژ، دانلودها و پاسخ پشتیبانی"}
      icon={Bell}
      iconColor="blue"
      size="md"
    >
      {loading ? (
        <div class="space-y-2 py-2">
          {[0, 1, 2].map((i) => (
            <div key={i} class="inset-box rounded-control h-12 animate-pulse opacity-60" />
          ))}
        </div>
      ) : errMsg ? (
        <div class="inset-box rounded-control p-3 flex items-center justify-between gap-2 text-meta">
          <span class="text-status-danger truncate">{errMsg}</span>
          <button type="button" onClick={() => setRetryTick((v) => v + 1)} class="btn-secondary btn-sm shrink-0">
            {isEn ? "Retry" : "تلاش مجدد"}
          </button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState class="space-y-1.5">
          <Bell size={22} class="mx-auto text-secondary opacity-60" />
          <div class="text-body font-bold">{isEn ? "No notifications yet" : "اعلان جدیدی ندارید"}</div>
        </EmptyState>
      ) : (
        <div class="divide-y divide-subtle">
          {items.map((n) => {
            const Icon = n.kind === "wallet" ? Wallet : n.kind === "support" ? LifeBuoy : Download;
            const isNew = seenAt && n.created_at > seenAt;
            return (
              <div key={n.id} class="py-2.5 flex items-start gap-2.5 text-meta">
                <span class={`btn-icon-sm shrink-0 ${n.kind === "wallet" ? "badge-success" : n.kind === "support" ? "badge-info" : "badge-accent"}`}>
                  <Icon size={12} />
                </span>
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-bold truncate">{n.title}</span>
                    {isNew && <span class="badge-accent px-1.5 py-0.5 rounded-full text-badge shrink-0">NEW</span>}
                  </div>
                  <div class="text-badge text-secondary truncate">{n.body}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SheetModal>
  );
}

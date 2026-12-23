import { useEffect, useState } from "preact/hooks";
import { Activity, AlertTriangle, Crown, SlidersHorizontal, Trash2, Wallet, Zap } from "lucide-preact";
import { PickerField } from "../../PickerField";
import { SheetModal } from "../../SheetModal";
import { FieldLabel } from "../../FieldLabel";
import { SegmentedBar } from "../../settings/SettingControls";
import { api } from "../../../lib/api";
import { fmtBytes, fmtJalaliShortDate, fmtToman } from "../../../lib/format";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { AdminPlan, AdminUser, AdminUserDetailPayload } from "../../../pages/admin/adminTypes";
import type { UserModalCommonProps as CommonProps } from "./types";

/* ------------------------------------------------------------------ */
/* 2. Wallet Adjust Modal (Screenshot #4)                             */
/* ------------------------------------------------------------------ */
export function UserWalletModal({
  user,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { user: AdminUser | null; onClose: () => void }) {
  const [mode, setMode] = useState<"add" | "sub">("add");
  const [amount, setAmount] = useState("50000");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setMode("add");
      setAmount("50000");
      setNote("");
    }
  }, [user]);

  async function submit() {
    if (!user) return;
    const val = Math.abs(Math.round(Number(amount || 0)));
    if (!val) return;
    const delta = mode === "add" ? val : -val;
    setBusy(true);
    try {
      await api.post(`/api/admin/users/${user.telegram_id}/wallet`, {
        delta,
        note: note.trim() || (mode === "add" ? "شارژ دستی توسط مدیریت" : "کسر موجودی توسط مدیریت"),
      });
      hapticNotify("success");
      onNotify(`✅ ${fmtToman(Math.abs(delta))} تومان ${mode === "add" ? "اضافه" : "کسر"} شد.`);
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const label = user ? user.full_name || user.username || `#${user.telegram_id}` : "";

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title={`کیف پول: ${label}`}
      icon={Wallet}
      iconColor="green"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class={`flex-1 py-2.5 ${mode === "add" ? "btn-emerald-instant" : "btn-danger"}`}
          >
            {busy ? "در حال ثبت..." : "ثبت تغییر موجودی"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        <SegmentedBar
          options={[
            { id: "add" as const, label: "+ افزایش موجودی", activeClass: "ios-segment-active text-status-success" },
            { id: "sub" as const, label: "- کسر موجودی", activeClass: "ios-segment-active text-status-danger" },
          ]}
          value={mode}
          onChange={setMode}
        />

        <div>
          <FieldLabel label="مبلغ به تومان:" />
          <input
            type="number"
            min={1}
            dir="ltr"
            value={amount}
            onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
            class="input-base font-mono text-subhead"
          />
        </div>

        <div>
          <FieldLabel label="توضیحات:" optional />
          <input
            type="text"
            value={note}
            onInput={(e) => setNote((e.target as HTMLInputElement).value)}
            placeholder={mode === "add" ? "شارژ دستی توسط مدیریت" : "کسر توسط مدیریت"}
            class="input-base text-body"
          />
        </div>
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Quota & Plan Extend Modal                                       */
/* ------------------------------------------------------------------ */
export function UserQuotaModal({
  user,
  plans,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { user: AdminUser | null; plans: AdminPlan[]; onClose: () => void }) {
  const [planId, setPlanId] = useState<string>("");
  const [extendDays, setExtendDays] = useState("0");
  const [extraDl, setExtraDl] = useState("10");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setPlanId("");
      setExtendDays(user.is_paid ? "30" : "0");
      setExtraDl("0");
    }
  }, [user]);

  async function submit() {
    if (!user) return;
    const isResetToFree = planId === "free";
    setBusy(true);
    try {
      await api.post(`/api/admin/users/${user.telegram_id}/quota`, {
        plan_id: isResetToFree || !planId ? 0 : Number(planId),
        extend_days: isResetToFree ? 0 : Number(extendDays || 0),
        extra_downloads: Number(extraDl || 0),
        reset_to_free: isResetToFree,
      });
      hapticNotify("success");
      onNotify(
        isResetToFree
          ? "✅ اشتراک کاربر لغو و به حالت رایگان برگردانده شد."
          : "✅ سهمیه و اشتراک کاربر به‌روزرسانی شد.",
      );
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const isResetToFree = planId === "free";

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title={`سهمیه و تمدید: ${user?.full_name || user?.telegram_id || ""}`}
      icon={SlidersHorizontal}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class={isResetToFree ? "btn-danger btn-md flex-1" : "btn-accent flex-1"}
          >
            {busy ? "در حال اعمال..." : isResetToFree ? "بازگشت به رایگان" : "اعمال تغییرات"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        <div>
          <FieldLabel label="تغییر / فعال‌سازی اشتراک:" />
          <PickerField
            title="تغییر / فعال‌سازی اشتراک"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={[
              { value: "", label: `بدون تغییر پلن (${user?.plan_name || "فعلی"})`, badgeTone: "muted" },
              ...(user?.is_paid
                ? [
                    {
                      value: "free",
                      label: "اشتراک رایگان (لغو اشتراک فعال)",
                      description: "بازگردانی کاربر به وضعیت پیش‌فرض رایگان",
                      badge: "Free",
                      badgeTone: "warning" as const,
                    },
                  ]
                : []),
              ...plans.map((p) => ({
                value: String(p.id),
                label: p.name_fa,
                description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
              })),
            ]}
            class="w-full"
          />
        </div>

        {isResetToFree && (
          <div class="notice-warning-box px-3 py-2 text-meta leading-relaxed">
            اشتراک فعال فعلی کاربر منقضی می‌شود و سهمیه و دسترسی‌های او به تنظیمات سطح رایگان برمی‌گردد.
          </div>
        )}

        <div class="grid grid-cols-2 gap-2.5">
          <div class={isResetToFree ? "opacity-50 pointer-events-none" : ""}>
            <FieldLabel label="افزودن روز اشتراک:" />
            <input
              type="number"
              dir="ltr"
              disabled={isResetToFree}
              value={isResetToFree ? "0" : extendDays}
              onInput={(e) => setExtendDays((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <FieldLabel label="سهمیه دانلود اضافه:" />
            <input
              type="number"
              dir="ltr"
              value={extraDl}
              onInput={(e) => setExtraDl((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
        </div>

        <div class="inset-box p-2.5 field-hint flex items-center justify-between">
          <span>سهمیه اضافه فعلی کاربر:</span>
          <span class="font-bold text-accent tabular-nums">{user?.extra_quota_balance ?? 0} دانلود</span>
        </div>
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 4. User Downloads History Modal (adapted from Devices modal)       */
/* ------------------------------------------------------------------ */
export function UserDownloadsModal({
  user,
  onClose,
}: {
  user: AdminUser | null;
  onClose: () => void;
}) {
  const [items, setItems] = useState<AdminUserDetailPayload["recent_downloads"]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setItems([]);
    setLoadError(null);
    setLoading(true);
    api
      .get<{ ok: boolean } & AdminUserDetailPayload>(`/api/admin/users/${user.telegram_id}`)
      .then((res) => {
        if (!cancelled) setItems(res.recent_downloads || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setItems([]);
          setLoadError((err as Error).message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title={`تاریخچه دانلود: ${user?.full_name || user?.telegram_id || ""}`}
      icon={Activity}
      iconColor="cyan"
    >
      <div class="space-y-2 text-body">
        {loading ? (
          <div class="py-6 text-center text-secondary">در حال بارگذاری...</div>
        ) : loadError ? (
          <div class="inset-box p-4 text-center text-status-danger">{loadError}</div>
        ) : items.length === 0 ? (
          <div class="inset-box p-5 text-center text-secondary">هنوز دانلودی ثبت نشده است.</div>
        ) : (
          <div class="divide-y divide-subtle">
            {items.map((dl) => (
              <div key={dl.job_uid} dir="ltr" class="py-2.5 flex items-center justify-between gap-2.5">
                <div class="min-w-0 flex-1 text-left">
                  <div dir="auto" class="font-bold text-body truncate text-left">{dl.title}</div>
                  <div class="text-meta text-secondary truncate mt-0.5 tabular-nums">
                    {dl.platform.toUpperCase()} · {dl.quality} · {fmtBytes(dl.file_size_bytes)}
                  </div>
                </div>
                <span
                  class={`px-2 py-0.5 rounded-md text-badge font-bold shrink-0 ${
                    dl.status === "done" ? "badge-success" : dl.status === "failed" ? "badge-danger" : "badge-warning"
                  }`}
                >
                  {dl.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Ban Confirm Modal (Screenshot #3)                               */
/* ------------------------------------------------------------------ */
export function UserBanConfirmModal({
  user,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { user: AdminUser | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);

  async function confirmBan() {
    if (!user) return;
    setBusy(true);
    try {
      const res = await api.post<{ is_banned: boolean }>(`/api/admin/users/${user.telegram_id}/ban`);
      hapticNotify("success");
      onNotify(res.is_banned ? "🚫 کاربر مسدود شد." : "✅ مسدودیت کاربر برداشته شد.");
      onClose();
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title={user?.is_banned ? "رفع مسدودیت کاربر" : "مسدود کردن کاربر"}
      subtitle="نیاز به تایید مدیریت"
      icon={AlertTriangle}
      iconColor="pink"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirmBan}
            class={`flex-1 py-2.5 ${user?.is_banned ? "btn-emerald-instant" : "btn-danger"}`}
          >
            {user?.is_banned ? "بله، رفع مسدودی" : "بله، مسدود کردن"}
          </button>
        </div>
      }
    >
      <div class="inset-box p-3.5 text-center text-body leading-relaxed">
        {user?.is_banned
          ? `آیا از رفع مسدودیت «${user.full_name || user.telegram_id}» اطمینان دارید؟`
          : `آیا از مسدود کردن «${user?.full_name || user?.telegram_id}» اطمینان دارید؟`}
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Delete User Confirm Modal (Screenshot #1)                       */
/* ------------------------------------------------------------------ */
export function UserDeleteConfirmModal({
  user,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { user: AdminUser | null; onClose: () => void }) {
  const [purgeDownloads, setPurgeDownloads] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) setPurgeDownloads(false);
  }, [user]);

  async function confirmDelete() {
    if (!user) return;
    setBusy(true);
    try {
      await api.del(`/api/admin/users/${user.telegram_id}?purge_downloads=${purgeDownloads ? "1" : "0"}`);
      hapticNotify("success");
      onNotify("🗑 کاربر با موفقیت از دیتابیس ربات حذف شد.");
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title="حذف کاربر از ربات"
      icon={Trash2}
      iconColor="pink"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary px-4">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirmDelete}
            class="btn-danger btn-md flex-1"
          >
            {busy ? "در حال حذف..." : "تایید و حذف کاربر"}
          </button>
        </div>
      }
    >
      {user && (
        <div class="space-y-2.5 text-body">
          <div class="inset-box p-3 space-y-1.5">
            <div class="flex items-center justify-between font-bold">
              <span>{user.full_name || user.username || "کاربر"}</span>
              <span dir="ltr" class="font-mono text-secondary">#{user.telegram_id}</span>
            </div>
            <p class="field-hint leading-relaxed">
              سابقه کاربری، موجودی کیف پول، سفارش‌ها و اشتراک از دیتابیس ربات حذف می‌شود تا کاربر در صورت /start مجدد
              مانند کاربر جدید ثبت‌نام کند.
            </p>
          </div>

          <label class="inset-box p-3 flex items-center justify-between gap-2 cursor-pointer">
            <span class="text-meta leading-relaxed">
              حذف همزمان تاریخچه دانلودها و کلکسیون‌ها (در صورت تیک نزدن، آمار کلی دانلودها حفظ می‌شود)
            </span>
            <input
              type="checkbox"
              checked={purgeDownloads}
              onChange={(e) => setPurgeDownloads((e.target as HTMLInputElement).checked)}
              class="w-4 h-4 shrink-0"
            />
          </label>
        </div>
      )}
    </SheetModal>
  );
}


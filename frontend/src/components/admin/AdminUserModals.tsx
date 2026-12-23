import { useEffect, useState } from "preact/hooks";
import {
  Activity,
  AlertTriangle,
  Cake,
  Calendar,
  Check,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Mail,
  Pencil,
  Phone,
  Send,
  SlidersHorizontal,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from "lucide-preact";
import { IosTile } from "../IosTile";
import { PickerField } from "../PickerField";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { fmtBytes, fmtJalaliShortDate, fmtToman } from "../../lib/format";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../lib/telegram";
import type { AdminPlan, AdminUser, AdminUserDetailPayload } from "../../pages/admin/adminTypes";

interface CommonProps {
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

/* ------------------------------------------------------------------ */
/* 1. User Dossier Modal (Screenshots #6 & #7)                        */
/* ------------------------------------------------------------------ */
export function UserDossierModal({
  user,
  onClose,
  onOpenDelete,
  onOpenMessage,
  onReload,
  onNotify,
}: CommonProps & {
  user: AdminUser | null;
  onClose: () => void;
  onOpenDelete: (u: AdminUser) => void;
  onOpenMessage: (u: AdminUser) => void;
}) {
  const [detail, setDetail] = useState<AdminUserDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [txFilter, setTxFilter] = useState<"all" | "success" | "pending">("all");
  const [editing, setEditing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    phone_number: "",
    email: "",
    birth_date_jalali: "",
  });

  useEffect(() => {
    if (!user) {
      setDetail(null);
      setEditing(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setEditing(false);
    setTxFilter("all");
    api
      .get<{ ok: boolean } & AdminUserDetailPayload>(`/api/admin/users/${user.telegram_id}`)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setForm({
          full_name: res.user.full_name || "",
          username: res.user.username || "",
          phone_number: res.user.phone_number || "",
          email: res.user.email || "",
          birth_date_jalali: res.user.birth_date_jalali || "",
        });
      })
      .catch((err) => {
        if (!cancelled) onNotify((err as Error).message, true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function copyValue(key: string, val: string) {
    await navigator.clipboard.writeText(val).catch(() => {});
    hapticImpact("light");
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1400);
  }

  async function saveProfile() {
    if (!user || profileBusy) return;
    setProfileBusy(true);
    try {
      await api.post(`/api/admin/users/${user.telegram_id}/update`, form);
      hapticNotify("success");
      onNotify("✅ مشخصات کاربر به‌روزرسانی شد.");
      setEditing(false);
      await onReload();
      const refreshed = await api.get<{ ok: boolean } & AdminUserDetailPayload>(`/api/admin/users/${user.telegram_id}`);
      setDetail(refreshed);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setProfileBusy(false);
    }
  }

  const u = detail?.user || user;
  const txs = (detail?.transactions || []).filter((t) => txFilter === "all" || t.status === txFilter);
  const quotaMax = Math.max(1, u?.daily_quota || 1);
  const quotaPct = u && (u.daily_quota || 0) > 0 ? Math.min(100, Math.round(((u.used_today || 0) / quotaMax) * 100)) : 0;

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title="مشخصات و شناسنامه کاربر"
      icon={UserIcon}
      iconColor="blue"
      headerActions={
        u && (
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setEditing((v) => !v);
            }}
            aria-label="ویرایش مشخصات"
            title="ویرایش مشخصات"
            class={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition active:scale-90 ${
              editing ? "badge-accent border border-[var(--accent-border)]" : "badge-muted"
            }`}
          >
            <Pencil size={14} />
          </button>
        )
      }
      footer={
        u && (
          <div class="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenDelete(u)}
              class="px-3.5 py-2.5 rounded-xl badge-danger border border-[var(--status-danger)] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition active:scale-95"
            >
              <Trash2 size={14} />
              <span>حذف کاربر</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenMessage(u)}
              class="btn-teal-action flex-1 rounded-xl py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <Send size={14} />
              <span>ارسال پیام در تلگرام</span>
            </button>
          </div>
        )
      }
    >
      {u && (
        <div class="space-y-3 text-xs">
          {/* Remnabot Hero Identity Card */}
          <div class="inset-box rounded-2xl p-3 flex items-center gap-3">
            <div class="relative w-12 h-12 rounded-full ios-tile-solid-indigo flex items-center justify-center font-black text-base shrink-0 shadow-md">
              {(u.full_name || u.username || "U").slice(0, 1).toUpperCase()}
              <span
                class={`w-3 h-3 rounded-full absolute -bottom-0.5 -end-0.5 border-2 border-[var(--bg-surface)] ${
                  u.is_banned ? "bg-status-danger" : u.is_paid ? "bg-status-success" : "bg-[var(--text-secondary)]"
                }`}
              />
            </div>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="font-extrabold text-[14px] leading-tight truncate">
                {u.full_name || u.username || `#${u.telegram_id}`}
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class={`px-2 py-0.5 rounded-full font-bold text-[10px] ${u.is_paid ? "badge-success" : "badge-muted"}`}>
                  {u.plan_name}
                </span>
                {u.is_banned && (
                  <span class="px-2 py-0.5 rounded-full badge-danger font-bold text-[10px]">مسدود</span>
                )}
                {(u.commission_percent || 0) > 0 && (
                  <span class="px-2 py-0.5 rounded-full badge-info font-bold text-[10px]">
                    معرف {u.commission_percent}%
                  </span>
                )}
              </div>
            </div>
          </div>

          {editing ? (
            <div class="inset-box rounded-2xl p-3 space-y-2.5">
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">نام نمایشی</label>
                <input
                  type="text"
                  value={form.full_name}
                  onInput={(e) => setForm({ ...form, full_name: (e.target as HTMLInputElement).value })}
                  placeholder="نام نمایشی"
                  class="input-base text-xs"
                />
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">نام کاربری</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.username}
                  onInput={(e) => setForm({ ...form, username: (e.target as HTMLInputElement).value })}
                  placeholder="username"
                  class="input-base text-xs font-mono text-start"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">شماره تماس</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.phone_number}
                    onInput={(e) => setForm({ ...form, phone_number: (e.target as HTMLInputElement).value })}
                    placeholder="+989..."
                    class="input-base text-xs font-mono text-start"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">تاریخ تولد</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.birth_date_jalali}
                    onInput={(e) => setForm({ ...form, birth_date_jalali: (e.target as HTMLInputElement).value })}
                    placeholder="1377/01/14"
                    class="input-base text-xs font-mono text-start"
                  />
                </div>
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">ایمیل</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.email}
                  onInput={(e) => setForm({ ...form, email: (e.target as HTMLInputElement).value })}
                  placeholder="email@example.com"
                  class="input-base text-xs font-mono text-start"
                />
              </div>
              <div class="flex gap-2 pt-1">
                <button type="button" disabled={profileBusy} onClick={() => setEditing(false)} class="btn-secondary flex-1 rounded-xl text-xs">
                  انصراف
                </button>
                <button type="button" disabled={profileBusy} onClick={saveProfile} class="btn-teal-action flex-1 rounded-xl py-2.5 text-xs font-bold">
                  {profileBusy ? "در حال ذخیره..." : "ذخیره تغییرات"}
                </button>
              </div>
            </div>
          ) : (
            <div class="space-y-1.5">
              {/* Remnabot Pill Key/Value Rows */}
              <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                  <IosTile color="blue" icon={UserIcon} size={13} compact solid />
                  <span>نام کاربری:</span>
                </span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <span dir="ltr" class="font-bold text-[var(--accent)] truncate">
                    {u.username ? `@${u.username}` : "ثبت نشده"}
                  </span>
                  {u.username && (
                    <>
                      <button
                        type="button"
                        onClick={() => copyValue("uname", `@${u.username}`)}
                        aria-label="کپی نام کاربری"
                        class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                      >
                        {copiedKey === "uname" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openTelegramUrl(`https://t.me/${u.username}`)}
                        aria-label="باز کردن در تلگرام"
                        class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                      >
                        <ExternalLink size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                  <IosTile color="green" icon={ShieldIconFallback} size={13} compact solid />
                  <span>شناسه عددی تلگرام:</span>
                </span>
                <div class="flex items-center gap-1.5">
                  <span dir="ltr" class="font-mono font-bold tabular-nums">{u.telegram_id}</span>
                  <button
                    type="button"
                    onClick={() => copyValue("uid", String(u.telegram_id))}
                    aria-label="کپی شناسه عددی"
                    class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                  >
                    {copiedKey === "uid" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openTelegramUrl(`tg://user?id=${u.telegram_id}`)}
                    aria-label="باز کردن پروفایل"
                    class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                  >
                    <ExternalLink size={12} />
                  </button>
                </div>
              </div>

              {u.phone_number && (
                <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                    <IosTile color="cyan" icon={Phone} size={13} compact solid />
                    <span>شماره تماس:</span>
                  </span>
                  <div class="flex items-center gap-1.5">
                    <span dir="ltr" class="font-mono font-bold text-status-success tabular-nums">{u.phone_number}</span>
                    <button
                      type="button"
                      onClick={() => copyValue("phone", u.phone_number || "")}
                      aria-label="کپی شماره تماس"
                      class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                    >
                      {copiedKey === "phone" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              )}

              {u.email && (
                <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                    <IosTile color="indigo" icon={Mail} size={13} compact solid />
                    <span>ایمیل:</span>
                  </span>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span dir="ltr" class="font-bold text-[var(--accent)] truncate">{u.email}</span>
                    <button
                      type="button"
                      onClick={() => copyValue("email", u.email || "")}
                      aria-label="کپی ایمیل"
                      class="w-7 h-7 rounded-lg badge-muted flex items-center justify-center shrink-0 transition active:scale-90"
                    >
                      {copiedKey === "email" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              )}

              {u.birth_date_jalali && (
                <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                    <IosTile color="pink" icon={Cake} size={13} compact solid />
                    <span>تاریخ تولد:</span>
                  </span>
                  <span dir="ltr" class="font-mono font-bold text-brand-ig tabular-nums">{u.birth_date_jalali}</span>
                </div>
              )}

              <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                  <IosTile color="green" icon={Wallet} size={13} compact solid />
                  <span>موجودی کیف پول:</span>
                </span>
                <span class="font-extrabold text-status-success tabular-nums">{fmtToman(u.balance)} تومان</span>
              </div>

              {u.created_at && (
                <div class="inset-box rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-[var(--text-secondary)] font-semibold shrink-0">
                    <IosTile color="blue" icon={Calendar} size={13} compact solid />
                    <span>تاریخ عضویت در ربات:</span>
                  </span>
                  <span dir="ltr" class="font-mono font-bold tabular-nums">{fmtJalaliShortDate(u.created_at)}</span>
                </div>
              )}
            </div>
          )}

          {/* Subscription & Quota Card */}
          <div class="inset-box rounded-2xl p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-bold">
                <IosTile color="amber" icon={Crown} size={12} compact solid />
                <span>سرویس و اشتراک پنل</span>
              </div>
              <span class={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${u.is_paid ? "badge-success" : "badge-muted"}`}>
                {u.plan_name}
              </span>
            </div>
            <div class="flex items-center justify-between text-[11px] tabular-nums">
              <span class="text-[var(--accent)] font-bold">
                {u.days_left != null ? `${u.days_left} روز باقی‌مانده` : "بدون محدودیت زمانی"}
              </span>
              <span class="text-[var(--text-secondary)]">
                امروز: {u.used_today || 0} / {(u.daily_quota || 0) === 0 ? "نامحدود" : u.daily_quota} · کل: {fmtBytes(u.total_bytes || 0)}
              </span>
            </div>
            <div class="h-1.5 rounded-full bg-[var(--gauge-track)] overflow-hidden">
              <div class="h-full rounded-full bg-[var(--accent)]" style={{ width: `${quotaPct}%` }} />
            </div>
          </div>

          {/* Recent Transactions Card (Remnabot Style) */}
          <div class="inset-box rounded-2xl p-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-bold">
                <IosTile color="green" icon={CreditCard} size={12} compact solid />
                <span>تراکنش‌های اخیر</span>
              </div>
              <span class="badge-muted px-2 py-0.5 rounded-lg text-[10px] font-bold tabular-nums">
                {txs.length} مورد
              </span>
            </div>

            <div class="ios-segment-track">
              {[
                { id: "all", label: "همه" },
                { id: "success", label: "موفق" },
                { id: "pending", label: "در انتظار" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTxFilter(tab.id as typeof txFilter)}
                  class={`ios-segment-btn ${txFilter === tab.id ? "ios-segment-active" : ""}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {loading ? (
              <div class="py-4 text-center text-[11px] text-[var(--text-secondary)]">در حال بارگذاری...</div>
            ) : txs.length === 0 ? (
              <div class="py-4 text-center text-[11px] text-[var(--text-secondary)]">تراکنشی در این فیلتر ثبت نشده است.</div>
            ) : (
              <div class="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                {txs.map((tx) => (
                  <div key={tx.id} class="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5">
                        <span class="font-bold text-[11px] truncate">{tx.title}</span>
                        <span
                          class={`px-1.5 py-0.5 rounded-md text-[9.5px] font-bold shrink-0 ${
                            tx.status === "success"
                              ? "badge-success"
                              : tx.status === "pending"
                                ? "badge-warning"
                                : "badge-danger"
                          }`}
                        >
                          {tx.status_label}
                        </span>
                      </div>
                      <div dir="ltr" class="text-[9.5px] font-mono text-[var(--text-secondary)] truncate mt-0.5 text-start tabular-nums">
                        {fmtJalaliShortDate(tx.created_at)} · {tx.ref}
                      </div>
                    </div>
                    <div
                      dir="ltr"
                      class={`font-bold text-[11px] tabular-nums shrink-0 ${
                        tx.direction === "in" ? "text-status-success" : "text-status-warning"
                      }`}
                    >
                      {tx.direction === "in" ? "+" : "-"}
                      {fmtToman(tx.amount)} ت
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Referral Network Card (Remnabot Style) */}
          <div class="inset-box rounded-2xl p-3 space-y-2.5">
            <div class="flex items-center gap-2 font-bold">
              <IosTile color="blue" icon={Users} size={12} compact solid />
              <span>شبکه دعوت و همکاری</span>
            </div>
            <div class="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
              <span class="text-[var(--text-secondary)]">معرف کاربر:</span>
              <span class="font-bold">{detail?.referral.referrer_label || "بدون معرف (مستقیم)"}</span>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] rounded-xl p-2">
                <div class="text-[10px] text-[var(--text-secondary)]">دعوت‌ها</div>
                <div class="font-extrabold text-xs tabular-nums mt-0.5">{detail?.referral.invited_count ?? 0}</div>
              </div>
              <div class="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] rounded-xl p-2">
                <div class="text-[10px] text-[var(--text-secondary)]">فروش کل</div>
                <div class="font-extrabold text-xs text-[var(--accent)] tabular-nums mt-0.5">
                  {fmtToman(detail?.referral.referred_sales_toman ?? 0)} ت
                </div>
              </div>
              <div class="border border-[var(--border-subtle)] bg-[var(--bg-elevated)] rounded-xl p-2">
                <div class="text-[10px] text-[var(--text-secondary)]">پورسانت</div>
                <div class="font-extrabold text-xs text-status-success tabular-nums mt-0.5">
                  {fmtToman(detail?.referral.commission_earned_toman ?? 0)} ت
                </div>
              </div>
            </div>
            {(detail?.referral.invited_count ?? 0) === 0 && (
              <div class="text-center text-[10.5px] text-[var(--text-secondary)] pt-0.5">
                هنوز کاربری را دعوت نکرده است.
              </div>
            )}
          </div>
        </div>
      )}
    </SheetModal>
  );
}

const ShieldIconFallback = Activity;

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
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class={`flex-1 py-2.5 rounded-2xl font-bold text-xs ${mode === "add" ? "btn-emerald-instant" : "badge-danger"}`}
          >
            {busy ? "در حال ثبت..." : "ثبت تغییر موجودی"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <div class="ios-segment-track">
          <button
            type="button"
            onClick={() => setMode("add")}
            class={`ios-segment-btn ${mode === "add" ? "ios-segment-active text-status-success" : ""}`}
          >
            + افزایش موجودی
          </button>
          <button
            type="button"
            onClick={() => setMode("sub")}
            class={`ios-segment-btn ${mode === "sub" ? "ios-segment-active text-status-danger" : ""}`}
          >
            - کسر موجودی
          </button>
        </div>

        <div>
          <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">مبلغ به تومان:</label>
          <input
            type="number"
            min={1}
            dir="ltr"
            value={amount}
            onInput={(e) => setAmount((e.target as HTMLInputElement).value)}
            class="input-base font-mono text-sm"
          />
        </div>

        <div>
          <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">توضیحات (اختیاری):</label>
          <input
            type="text"
            value={note}
            onInput={(e) => setNote((e.target as HTMLInputElement).value)}
            placeholder={mode === "add" ? "شارژ دستی توسط مدیریت" : "کسر توسط مدیریت"}
            class="input-base text-xs"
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
    setBusy(true);
    try {
      await api.post(`/api/admin/users/${user.telegram_id}/quota`, {
        plan_id: planId ? Number(planId) : 0,
        extend_days: Number(extendDays || 0),
        extra_downloads: Number(extraDl || 0),
      });
      hapticNotify("success");
      onNotify("✅ سهمیه و اشتراک کاربر به‌روزرسانی شد.");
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
      title={`سهمیه و تمدید: ${user?.full_name || user?.telegram_id || ""}`}
      icon={SlidersHorizontal}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button type="button" disabled={busy} onClick={submit} class="btn-primary flex-1 rounded-2xl text-xs">
            {busy ? "در حال اعمال..." : "اعمال تغییرات"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <div>
          <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
            تغییر / فعال‌سازی اشتراک:
          </label>
          <PickerField
            title="تغییر / فعال‌سازی اشتراک"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={[
              { value: "", label: `بدون تغییر پلن (${user?.plan_name || "فعلی"})`, badgeTone: "muted" },
              ...plans.map((p) => ({
                value: String(p.id),
                label: p.name_fa,
                description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
              })),
            ]}
            class="w-full"
          />
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">افزودن روز اشتراک:</label>
            <input
              type="number"
              dir="ltr"
              value={extendDays}
              onInput={(e) => setExtendDays((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
          <div>
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              سهمیه دانلود اضافه:
            </label>
            <input
              type="number"
              dir="ltr"
              value={extraDl}
              onInput={(e) => setExtraDl((e.target as HTMLInputElement).value)}
              class="input-base font-mono"
            />
          </div>
        </div>

        <div class="inset-box p-2.5 text-[10.5px] text-[var(--text-secondary)] flex items-center justify-between">
          <span>سهمیه اضافه فعلی کاربر:</span>
          <span class="font-bold text-[var(--accent)] tabular-nums">{user?.extra_quota_balance ?? 0} دانلود</span>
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
      <div class="space-y-2 text-xs">
        {loading ? (
          <div class="py-6 text-center text-[var(--text-secondary)]">در حال بارگذاری...</div>
        ) : loadError ? (
          <div class="inset-box p-4 text-center text-status-danger">{loadError}</div>
        ) : items.length === 0 ? (
          <div class="inset-box p-5 text-center text-[var(--text-secondary)]">هنوز دانلودی ثبت نشده است.</div>
        ) : (
          items.map((dl) => (
            <div key={dl.job_uid} class="inset-box p-2.5 flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="font-bold truncate">{dl.title}</div>
                <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate mt-0.5 text-start">
                  {dl.platform.toUpperCase()} · {dl.quality} · {fmtBytes(dl.file_size_bytes)}
                </div>
              </div>
              <span
                class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                  dl.status === "done" ? "badge-success" : dl.status === "failed" ? "badge-danger" : "badge-warning"
                }`}
              >
                {dl.status}
              </span>
            </div>
          ))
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
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirmBan}
            class={`flex-1 py-2.5 rounded-2xl font-bold text-xs ${user?.is_banned ? "btn-emerald-instant" : "badge-danger"}`}
          >
            {user?.is_banned ? "بله، رفع مسدودی" : "بله، مسدود کردن"}
          </button>
        </div>
      }
    >
      <div class="inset-box p-3.5 text-center text-xs leading-relaxed">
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
          <button type="button" onClick={onClose} class="btn-secondary px-4 rounded-2xl text-xs">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirmDelete}
            class="flex-1 py-2.5 rounded-2xl badge-danger font-bold text-xs"
          >
            {busy ? "در حال حذف..." : "تایید و حذف کاربر"}
          </button>
        </div>
      }
    >
      {user && (
        <div class="space-y-2.5 text-xs">
          <div class="inset-box p-3 space-y-1.5">
            <div class="flex items-center justify-between font-bold">
              <span>{user.full_name || user.username || "کاربر"}</span>
              <span dir="ltr" class="font-mono text-[var(--text-secondary)]">#{user.telegram_id}</span>
            </div>
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              سابقه کاربری، موجودی کیف پول، سفارش‌ها و اشتراک از دیتابیس ربات حذف می‌شود تا کاربر در صورت /start مجدد
              مانند کاربر جدید ثبت‌نام کند.
            </p>
          </div>

          <label class="inset-box p-3 flex items-center justify-between gap-2 cursor-pointer">
            <span class="text-[11px] leading-relaxed">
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

/* ------------------------------------------------------------------ */
/* 7. Create / Register User Modal                                    */
/* ------------------------------------------------------------------ */
export function UserCreateModal({
  open,
  plans,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { open: boolean; plans: AdminPlan[]; onClose: () => void }) {
  const [tgId, setTgId] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [planId, setPlanId] = useState("");
  const [balance, setBalance] = useState("0");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!tgId.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/admin/users", {
        telegram_id: Number(tgId.trim()),
        full_name: fullName.trim() || null,
        username: username.trim().replace(/^@/, "") || null,
        plan_id: planId ? Number(planId) : null,
        balance_toman: Number(balance || 0),
      });
      hapticNotify("success");
      onNotify("✅ کاربر با موفقیت ثبت شد.");
      setTgId("");
      setFullName("");
      setUsername("");
      setPlanId("");
      setBalance("0");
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
      open={open}
      onClose={onClose}
      title="افزودن کاربر جدید"
      icon={UserPlus}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button type="button" disabled={busy || !tgId.trim()} onClick={submit} class="btn-primary flex-1 rounded-2xl text-xs">
            ثبت کاربر
          </button>
        </div>
      }
    >
      <div class="space-y-2.5 text-xs">
        <input
          type="number"
          dir="ltr"
          value={tgId}
          onInput={(e) => setTgId((e.target as HTMLInputElement).value)}
          placeholder="شناسه عددی تلگرام (مثلاً 265455450)"
          class="input-base font-mono"
        />
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={fullName}
            onInput={(e) => setFullName((e.target as HTMLInputElement).value)}
            placeholder="نام کامل"
            class="input-base"
          />
          <input
            type="text"
            dir="ltr"
            value={username}
            onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
            placeholder="@username"
            class="input-base"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <PickerField
            title="انتخاب اشتراک اولیه"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={[
              { value: "", label: "اشتراک رایگان", badgeTone: "muted" },
              ...plans.map((p) => ({
                value: String(p.id),
                label: p.name_fa,
                description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
              })),
            ]}
            class="w-full"
          />
          <input
            type="number"
            min={0}
            dir="ltr"
            value={balance}
            onInput={(e) => setBalance((e.target as HTMLInputElement).value)}
            placeholder="موجودی اولیه (تومان)"
            class="input-base font-mono"
          />
        </div>
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Bulk Actions & Direct Message Modals                            */
/* ------------------------------------------------------------------ */
export function UserBulkModal({
  open,
  targetIds,
  plans,
  onClose,
  onDone,
  onReload,
  onNotify,
}: CommonProps & {
  open: boolean;
  targetIds: number[];
  plans: AdminPlan[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [action, setAction] = useState<"gift_wallet" | "grant_plan" | "broadcast" | "ban" | "unban">("gift_wallet");
  const [delta, setDelta] = useState("50000");
  const [planId, setPlanId] = useState(plans[0] ? String(plans[0].id) : "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAction("gift_wallet");
      setDelta("50000");
      setMsg("");
      setPlanId(plans[0] ? String(plans[0].id) : "");
    }
  }, [open, plans]);

  async function submit() {
    setBusy(true);
    try {
      const res = await api.post<{ affected: number }>("/api/admin/users/bulk", {
        telegram_ids: targetIds,
        action,
        delta: Number(delta || 0),
        plan_id: planId ? Number(planId) : 0,
        message: msg,
      });
      hapticNotify("success");
      onNotify(`✅ عملیات گروهی روی ${res.affected} کاربر انجام شد.`);
      onDone();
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
      open={open}
      onClose={onClose}
      title={`عملیات گروهی (${targetIds.length} کاربر)`}
      icon={Zap}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button type="button" disabled={busy || targetIds.length === 0} onClick={submit} class="btn-primary flex-1 rounded-2xl text-xs">
            اجرای عملیات گروهی
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <PickerField
          title="نوع عملیات گروهی"
          icon={SlidersHorizontal}
          iconColor="blue"
          value={action}
          onChange={setAction}
          options={[
            { value: "gift_wallet", label: "هدیه / تغییر موجودی کیف پول", icon: Wallet, color: "green" },
            { value: "grant_plan", label: "اعطای اشتراک هدیه", icon: Crown, color: "amber" },
            { value: "broadcast", label: "ارسال پیام همگانی", icon: Send, color: "cyan" },
            { value: "ban", label: "مسدود کردن انتخاب‌شده‌ها", icon: AlertTriangle, color: "pink" },
            { value: "unban", label: "رفع مسدودیت انتخاب‌شده‌ها", icon: Check, color: "blue" },
          ]}
          class="w-full"
        />

        {action === "gift_wallet" && (
          <input
            type="number"
            dir="ltr"
            value={delta}
            onInput={(e) => setDelta((e.target as HTMLInputElement).value)}
            placeholder="مبلغ به تومان"
            class="input-base font-mono"
          />
        )}

        {action === "grant_plan" && (
          <PickerField
            title="انتخاب پلن هدیه"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={plans.map((p) => ({
              value: String(p.id),
              label: p.name_fa,
              description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
            }))}
            class="w-full"
          />
        )}

        {action === "broadcast" && (
          <textarea
            rows={3}
            value={msg}
            onInput={(e) => setMsg((e.target as HTMLTextAreaElement).value)}
            placeholder="متن پیام..."
            class="input-base resize-y"
          />
        )}
      </div>
    </SheetModal>
  );
}

export function UserDirectMessageModal({
  user,
  onClose,
  onNotify,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText("");
  }, [user]);

  async function send() {
    if (!user || !text.trim()) return;
    setBusy(true);
    try {
      const res = await api.post<{ affected: number }>("/api/admin/users/bulk", {
        telegram_ids: [user.telegram_id],
        action: "broadcast",
        message: text.trim(),
      });
      if (res.affected > 0) {
        hapticNotify("success");
        onNotify("✅ پیام برای کاربر ارسال شد.");
        setText("");
        onClose();
      } else {
        onNotify("امکان ارسال پیام به این کاربر در ربات وجود نداشت.", true);
      }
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
      title={`ارسال پیام به ${user?.full_name || user?.telegram_id || ""}`}
      icon={Send}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1 rounded-2xl text-xs">
            انصراف
          </button>
          <button type="button" disabled={busy || !text.trim()} onClick={send} class="btn-primary flex-1 rounded-2xl text-xs">
            ارسال پیام
          </button>
        </div>
      }
    >
      <div class="space-y-2.5 text-xs">
        <textarea
          rows={4}
          value={text}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          placeholder="متن پیام با پشتیبانی از HTML..."
          class="input-base resize-y"
        />
        {user?.username && (
          <button
            type="button"
            onClick={() => openTelegramUrl(`https://t.me/${user.username}`)}
            class="btn-secondary w-full rounded-xl text-[11px] flex items-center justify-center gap-1.5"
          >
            <ExternalLink size={12} />
            <span>باز کردن چت تلگرام (@{user.username})</span>
          </button>
        )}
      </div>
    </SheetModal>
  );
}

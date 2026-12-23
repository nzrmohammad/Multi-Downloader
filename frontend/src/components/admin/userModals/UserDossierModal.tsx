import { useEffect, useState } from "preact/hooks";
import {
  Activity,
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
  Trash2,
  User as UserIcon,
  Users,
  Wallet,
} from "lucide-preact";
import { FieldLabel } from "../../FieldLabel";
import { IosTile } from "../../IosTile";
import { SheetModal } from "../../SheetModal";
import { SegmentedBar } from "../../settings/SettingControls";
import { useCopyState } from "../../../hooks/useCopyState";
import { api } from "../../../lib/api";
import { fmtBytes, fmtJalaliShortDate, fmtToman } from "../../../lib/format";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../../lib/telegram";
import type { AdminUser, AdminUserDetailPayload } from "../../../pages/admin/adminTypes";
import type { UserModalCommonProps as CommonProps } from "./types";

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
  const { copiedKey, copy } = useCopyState<string>(1400);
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
    await copy(val, key);
    hapticImpact("light");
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
            class={`btn-icon-lg-round shrink-0 transition active:scale-90 ${
              editing ? "badge-accent border border-accent-border" : "badge-muted"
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
              class="btn-danger px-3.5 py-2.5 rounded-xl border border-status-danger shrink-0"
            >
              <Trash2 size={14} />
              <span>حذف کاربر</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenMessage(u)}
              class="btn-teal-action flex-1 py-2.5"
            >
              <Send size={14} />
              <span>ارسال پیام در تلگرام</span>
            </button>
          </div>
        )
      }
    >
      {u && (
        <div class="space-y-3 text-body">
          {/* Remnabot Hero Identity Card */}
          <div class="inset-box p-3 flex items-center gap-3">
            <div class="relative w-12 h-12 rounded-full ios-tile-solid-indigo flex items-center justify-center font-black text-heading shrink-0 shadow-md">
              {(u.full_name || u.username || "U").slice(0, 1).toUpperCase()}
              <span
                class={`w-3 h-3 rounded-full absolute -bottom-0.5 -end-0.5 border-2 border-surface ${
                  u.is_banned ? "bg-status-danger" : u.is_paid ? "bg-status-success" : "bg-muted-dot"
                }`}
              />
            </div>
            <div class="min-w-0 flex-1 space-y-1">
              <div class="font-extrabold text-subhead leading-tight truncate">
                {u.full_name || u.username || `#${u.telegram_id}`}
              </div>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class={`px-2 py-0.5 rounded-full font-bold text-badge ${u.is_paid ? "badge-success" : "badge-muted"}`}>
                  {u.plan_name}
                </span>
                {u.is_banned && (
                  <span class="px-2 py-0.5 rounded-full badge-danger font-bold text-badge">مسدود</span>
                )}
                {(u.commission_percent || 0) > 0 && (
                  <span class="px-2 py-0.5 rounded-full badge-info font-bold text-badge">
                    معرف {u.commission_percent}%
                  </span>
                )}
              </div>
            </div>
          </div>

          {editing ? (
            <div class="inset-box p-3 space-y-2.5">
              <div>
                <FieldLabel label="نام نمایشی" />
                <input
                  type="text"
                  value={form.full_name}
                  onInput={(e) => setForm({ ...form, full_name: (e.target as HTMLInputElement).value })}
                  placeholder="نام نمایشی"
                  class="input-base text-body"
                />
              </div>
              <div>
                <FieldLabel label="نام کاربری" />
                <input
                  type="text"
                  dir="ltr"
                  value={form.username}
                  onInput={(e) => setForm({ ...form, username: (e.target as HTMLInputElement).value })}
                  placeholder="username"
                  class="input-base text-body font-mono text-start"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel label="شماره تماس" />
                  <input
                    type="text"
                    dir="ltr"
                    value={form.phone_number}
                    onInput={(e) => setForm({ ...form, phone_number: (e.target as HTMLInputElement).value })}
                    placeholder="+989..."
                    class="input-base text-body font-mono text-start"
                  />
                </div>
                <div>
                  <FieldLabel label="تاریخ تولد" />
                  <input
                    type="text"
                    dir="ltr"
                    value={form.birth_date_jalali}
                    onInput={(e) => setForm({ ...form, birth_date_jalali: (e.target as HTMLInputElement).value })}
                    placeholder="1377/01/14"
                    class="input-base text-body font-mono text-start"
                  />
                </div>
              </div>
              <div>
                <FieldLabel label="ایمیل" />
                <input
                  type="text"
                  dir="ltr"
                  value={form.email}
                  onInput={(e) => setForm({ ...form, email: (e.target as HTMLInputElement).value })}
                  placeholder="email@example.com"
                  class="input-base text-body font-mono text-start"
                />
              </div>
              <div class="flex gap-2 pt-1">
                <button type="button" disabled={profileBusy} onClick={() => setEditing(false)} class="btn-secondary flex-1">
                  انصراف
                </button>
                <button type="button" disabled={profileBusy} onClick={saveProfile} class="btn-teal-action flex-1 py-2.5">
                  {profileBusy ? "در حال ذخیره..." : "ذخیره تغییرات"}
                </button>
              </div>
            </div>
          ) : (
            <div class="space-y-1.5">
              {/* Remnabot Pill Key/Value Rows */}
              <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                  <IosTile color="blue" icon={UserIcon} size={13} compact solid />
                  <span>نام کاربری:</span>
                </span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <span dir="ltr" class="font-bold text-accent truncate">
                    {u.username ? `@${u.username}` : "ثبت نشده"}
                  </span>
                  {u.username && (
                    <>
                      <button
                        type="button"
                        onClick={() => copyValue("uname", `@${u.username}`)}
                        aria-label="کپی نام کاربری"
                        class="btn-icon-sm badge-muted"
                      >
                        {copiedKey === "uname" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openTelegramUrl(`https://t.me/${u.username}`)}
                        aria-label="باز کردن در تلگرام"
                        class="btn-icon-sm badge-muted"
                      >
                        <ExternalLink size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                  <IosTile color="green" icon={ShieldIconFallback} size={13} compact solid />
                  <span>شناسه عددی تلگرام:</span>
                </span>
                <div class="flex items-center gap-1.5">
                  <span dir="ltr" class="font-mono font-bold tabular-nums">{u.telegram_id}</span>
                  <button
                    type="button"
                    onClick={() => copyValue("uid", String(u.telegram_id))}
                    aria-label="کپی شناسه عددی"
                    class="btn-icon-sm badge-muted"
                  >
                    {copiedKey === "uid" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openTelegramUrl(`tg://user?id=${u.telegram_id}`)}
                    aria-label="باز کردن پروفایل"
                    class="btn-icon-sm badge-muted"
                  >
                    <ExternalLink size={12} />
                  </button>
                </div>
              </div>

              {u.phone_number && (
                <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                    <IosTile color="cyan" icon={Phone} size={13} compact solid />
                    <span>شماره تماس:</span>
                  </span>
                  <div class="flex items-center gap-1.5">
                    <span dir="ltr" class="font-mono font-bold text-status-success tabular-nums">{u.phone_number}</span>
                    <button
                      type="button"
                      onClick={() => copyValue("phone", u.phone_number || "")}
                      aria-label="کپی شماره تماس"
                      class="btn-icon-sm badge-muted"
                    >
                      {copiedKey === "phone" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              )}

              {u.email && (
                <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                    <IosTile color="indigo" icon={Mail} size={13} compact solid />
                    <span>ایمیل:</span>
                  </span>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span dir="ltr" class="font-bold text-accent truncate">{u.email}</span>
                    <button
                      type="button"
                      onClick={() => copyValue("email", u.email || "")}
                      aria-label="کپی ایمیل"
                      class="btn-icon-sm badge-muted"
                    >
                      {copiedKey === "email" ? <Check size={12} class="text-status-success" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              )}

              {u.birth_date_jalali && (
                <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                    <IosTile color="pink" icon={Cake} size={13} compact solid />
                    <span>تاریخ تولد:</span>
                  </span>
                  <span dir="ltr" class="font-mono font-bold text-brand-ig tabular-nums">{u.birth_date_jalali}</span>
                </div>
              )}

              <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                  <IosTile color="green" icon={Wallet} size={13} compact solid />
                  <span>موجودی کیف پول:</span>
                </span>
                <span class="font-extrabold text-status-success tabular-nums">{fmtToman(u.balance)} تومان</span>
              </div>

              {u.created_at && (
                <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
                  <span class="flex items-center gap-2 text-secondary font-semibold shrink-0">
                    <IosTile color="blue" icon={Calendar} size={13} compact solid />
                    <span>تاریخ عضویت در ربات:</span>
                  </span>
                  <span dir="ltr" class="font-mono font-bold tabular-nums">{fmtJalaliShortDate(u.created_at)}</span>
                </div>
              )}
            </div>
          )}

          {/* Subscription & Quota Card */}
          <div class="inset-box p-3 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-bold">
                <IosTile color="amber" icon={Crown} size={12} compact solid />
                <span>سرویس و اشتراک پنل</span>
              </div>
              <span class={`px-2 py-0.5 rounded-lg text-badge font-bold ${u.is_paid ? "badge-success" : "badge-muted"}`}>
                {u.plan_name}
              </span>
            </div>
            <div class="flex items-center justify-between text-meta tabular-nums">
              <span class="text-accent font-bold">
                {u.days_left != null ? `${u.days_left} روز باقی‌مانده` : "بدون محدودیت زمانی"}
              </span>
              <span class="text-secondary">
                امروز: {u.used_today || 0} / {(u.daily_quota || 0) === 0 ? "نامحدود" : u.daily_quota} · کل: {fmtBytes(u.total_bytes || 0)}
              </span>
            </div>
            <div class="h-1.5 rounded-full bg-gauge-track overflow-hidden">
              <div class="h-full rounded-full bg-accent" style={{ width: `${quotaPct}%` }} />
            </div>
          </div>

          {/* Recent Transactions Card (Remnabot Style) */}
          <div class="inset-box p-3 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 font-bold">
                <IosTile color="green" icon={CreditCard} size={12} compact solid />
                <span>تراکنش‌های اخیر</span>
              </div>
              <span class="badge-muted px-2 py-0.5 rounded-lg text-badge font-bold tabular-nums">
                {txs.length} مورد
              </span>
            </div>

            <SegmentedBar
              options={[
                { id: "all", label: "همه" },
                { id: "success", label: "موفق" },
                { id: "pending", label: "در انتظار" },
              ]}
              value={txFilter}
              onChange={(next) => setTxFilter(next as typeof txFilter)}
            />

            {loading ? (
              <div class="py-4 text-center field-hint">در حال بارگذاری...</div>
            ) : txs.length === 0 ? (
              <div class="py-4 text-center field-hint">تراکنشی در این فیلتر ثبت نشده است.</div>
            ) : (
              <div class="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                {txs.map((tx) => (
                  <div key={tx.id} class="border border-subtle rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5">
                        <span class="font-bold text-meta truncate">{tx.title}</span>
                        <span
                          class={`px-1.5 py-0.5 rounded-md text-badge font-bold shrink-0 ${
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
                      <div dir="ltr" class="text-badge font-mono text-secondary truncate mt-0.5 text-start tabular-nums">
                        {fmtJalaliShortDate(tx.created_at)} · {tx.ref}
                      </div>
                    </div>
                    <div
                      dir="ltr"
                      class={`font-bold text-meta tabular-nums shrink-0 ${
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
          <div class="inset-box p-3 space-y-2.5">
            <div class="flex items-center gap-2 font-bold">
              <IosTile color="blue" icon={Users} size={12} compact solid />
              <span>شبکه دعوت و همکاری</span>
            </div>
            <div class="border border-subtle rounded-xl px-3 py-2 flex items-center justify-between text-meta">
              <span class="text-secondary">معرف کاربر:</span>
              <span class="font-bold">{detail?.referral.referrer_label || "بدون معرف (مستقیم)"}</span>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="border border-subtle rounded-xl p-2">
                <div class="text-badge text-secondary">دعوت‌ها</div>
                <div class="font-extrabold text-body tabular-nums mt-0.5">{detail?.referral.invited_count ?? 0}</div>
              </div>
              <div class="border border-subtle rounded-xl p-2">
                <div class="text-badge text-secondary">فروش کل</div>
                <div class="font-extrabold text-body text-accent tabular-nums mt-0.5">
                  {fmtToman(detail?.referral.referred_sales_toman ?? 0)} ت
                </div>
              </div>
              <div class="border border-subtle rounded-xl p-2">
                <div class="text-badge text-secondary">پورسانت</div>
                <div class="font-extrabold text-body text-status-success tabular-nums mt-0.5">
                  {fmtToman(detail?.referral.commission_earned_toman ?? 0)} ت
                </div>
              </div>
            </div>
            {(detail?.referral.invited_count ?? 0) === 0 && (
              <div class="text-center field-hint pt-0.5">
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


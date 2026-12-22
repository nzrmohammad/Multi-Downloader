import {
  Check,
  Clock,
  Copy,
  Database,
  Film,
  Lock,
  Megaphone,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Users,
} from "lucide-preact";
import { BackupRestorePanel } from "../../../../components/admin/BackupRestorePanel";
import { ConfirmActionModal } from "../../../../components/ConfirmActionModal";
import { IosTile } from "../../../../components/IosTile";
import { OptionPickerModal, type PickerOption } from "../../../../components/OptionPickerModal";
import { IosToggleRow } from "../../../../components/settings/SettingControls";
import { SheetModal } from "../../../../components/SheetModal";
import { api } from "../../../../lib/api";
import { fmtJalaliShortDate } from "../../../../lib/format";
import { hapticNotify } from "../../../../lib/telegram";
import type {
  AccessInviteItem,
  AdminAuditLogItem,
  AdminRoleId,
  AdminStoreSettings,
  ProviderItem,
  SponsorItem,
  SystemAccessPolicy,
  WaitlistEntry,
} from "../../../../types";

export type AccessModeValue = "open" | "invite" | "vip" | "maintenance";

export interface RoleMetaItem {
  id: AdminRoleId;
  title: string;
  desc: string;
  color: "amber" | "green" | "blue";
}

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  accessMode: AccessModeValue;
  onPatchAccessPolicy: (patch: Partial<SystemAccessPolicy>) => void;
  accessModalOpen: boolean;
  setAccessModalOpen: (v: boolean) => void;
  waitlist: WaitlistEntry[];
  adminInvites: AccessInviteItem[];
  inviteBusy: boolean;
  setInviteBusy: (v: boolean) => void;
  inviteMaxUses: string;
  setInviteMaxUses: (v: string) => void;
  waitlistBusyId: number | null;
  setWaitlistBusyId: (v: number | null) => void;
  tzModalOpen: boolean;
  setTzModalOpen: (v: boolean) => void;
  timezoneOptions: readonly PickerOption<string>[];
  qualityModalOpen: boolean;
  setQualityModalOpen: (v: boolean) => void;
  qualityOptions: readonly PickerOption<string>[];
  selectedQualityValue: string;
  sponsorModalOpen: boolean;
  setSponsorModalOpen: (v: boolean) => void;
  sponsorTitle: string;
  setSponsorTitle: (v: string) => void;
  sponsorChat: string;
  setSponsorChat: (v: string) => void;
  sponsorLink: string;
  setSponsorLink: (v: string) => void;
  sponsorBusy: boolean;
  setSponsorBusy: (v: boolean) => void;
  onAddSponsor: () => Promise<void>;
  confirmSponsor: SponsorItem | null;
  setConfirmSponsor: (v: SponsorItem | null) => void;
  bannerModalOpen: boolean;
  setBannerModalOpen: (v: boolean) => void;
  providers: ProviderItem[];
  onTogglePlatformTarget: (pid: string) => void;
  rbacModalRole: AdminRoleId | null;
  setRbacModalRole: (v: AdminRoleId | null) => void;
  roleMeta: readonly RoleMetaItem[];
  newSubAdminId: string;
  setNewSubAdminId: (v: string) => void;
  onAddSubAdmin: () => void;
  backupModalOpen: boolean;
  setBackupModalOpen: (v: boolean) => void;
  auditModalOpen: boolean;
  setAuditModalOpen: (v: boolean) => void;
  liveAuditLogs: AdminAuditLogItem[];
  auditQuery: string;
  setAuditQuery: (v: string) => void;
  auditBusy: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const ACCESS_MODE_OPTIONS: readonly {
  id: AccessModeValue;
  title: string;
  desc: string;
  patch: Partial<SystemAccessPolicy>;
}[] = [
  {
    id: "open",
    title: "عمومی (آزاد)",
    desc: "ورود و استفاده برای تمامی کاربران تلگرام آزاد است.",
    patch: { maintenance_mode: false, invite_only: false, vip_only_mode: false },
  },
  {
    id: "invite",
    title: "فقط با دعوت‌نامه",
    desc: "تنها کاربران دارای کد دعوت یا رفرال مجاز به استفاده هستند.",
    patch: { maintenance_mode: false, invite_only: true, vip_only_mode: false },
  },
  {
    id: "vip",
    title: "فقط کاربران VIP",
    desc: "تنها مشترکین فعال امکان ثبت درخواست دانلود جدید دارند.",
    patch: { maintenance_mode: false, invite_only: false, vip_only_mode: true },
  },
  {
    id: "maintenance",
    title: "بسته / تعمیرات",
    desc: "ربات موقتاً برای همه کاربران عادی در حالت نگهداری قرار می‌گیرد.",
    patch: { maintenance_mode: true, invite_only: false, vip_only_mode: false },
  },
];

export function GeneralSettingsModals(props: Props) {
  const {
    settings,
    onPatch,
    accessMode,
    onPatchAccessPolicy,
    accessModalOpen,
    setAccessModalOpen,
    waitlist,
    adminInvites,
    inviteBusy,
    setInviteBusy,
    inviteMaxUses,
    setInviteMaxUses,
    waitlistBusyId,
    setWaitlistBusyId,
    tzModalOpen,
    setTzModalOpen,
    timezoneOptions,
    qualityModalOpen,
    setQualityModalOpen,
    qualityOptions,
    selectedQualityValue,
    sponsorModalOpen,
    setSponsorModalOpen,
    sponsorTitle,
    setSponsorTitle,
    sponsorChat,
    setSponsorChat,
    sponsorLink,
    setSponsorLink,
    sponsorBusy,
    setSponsorBusy,
    onAddSponsor,
    confirmSponsor,
    setConfirmSponsor,
    bannerModalOpen,
    setBannerModalOpen,
    providers,
    onTogglePlatformTarget,
    rbacModalRole,
    setRbacModalRole,
    roleMeta,
    newSubAdminId,
    setNewSubAdminId,
    onAddSubAdmin,
    backupModalOpen,
    setBackupModalOpen,
    auditModalOpen,
    setAuditModalOpen,
    liveAuditLogs,
    auditQuery,
    setAuditQuery,
    auditBusy,
    onReload,
    onNotify,
  } = props;

  return (
    <>
      {/* Modal: Access Mode */}
      <SheetModal
        open={accessModalOpen}
        onClose={() => setAccessModalOpen(false)}
        title="حالت دسترسی و ثبت‌نام ربات"
        icon={Lock}
        iconColor="blue"
      >
        <div class="space-y-2 text-xs">
          {ACCESS_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                onPatchAccessPolicy(opt.patch);
                setAccessModalOpen(false);
              }}
              class={`w-full p-3 rounded-2xl inset-box text-start flex items-center justify-between gap-2 transition ${
                accessMode === opt.id ? "border-[var(--accent)]" : ""
              }`}
            >
              <div>
                <div class="font-bold">{opt.title}</div>
                <div class="text-[11px] text-[var(--text-secondary)] mt-0.5">{opt.desc}</div>
              </div>
              {accessMode === opt.id && <Check size={16} class="text-[var(--accent)] shrink-0" />}
            </button>
          ))}

          {/* Invite Codes Section */}
          <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[11px] text-[var(--text-primary)]">کدهای دعوت دسترسی (Invite-Only)</span>
              <span class="badge-muted px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums">
                {adminInvites.length}
              </span>
            </div>
            <div class="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={100}
                dir="ltr"
                value={inviteMaxUses}
                onInput={(e) => setInviteMaxUses((e.target as HTMLInputElement).value)}
                placeholder="سقف استفاده"
                class="input-base w-24 py-1.5 text-[11px] font-mono"
              />
              <button
                type="button"
                disabled={inviteBusy}
                onClick={async () => {
                  setInviteBusy(true);
                  try {
                    const uses = Math.max(1, Math.min(100, Number(inviteMaxUses) || 1));
                    const res = await api.post<{ code: string }>("/api/admin/access-policy/invites", {
                      max_uses: uses,
                    });
                    await navigator.clipboard?.writeText(res.code).catch(() => {});
                    hapticNotify("success");
                    onNotify(`کد دعوت ${res.code} ساخته و کپی شد.`);
                    await onReload();
                  } catch (err) {
                    hapticNotify("error");
                    onNotify((err as Error).message, true);
                  } finally {
                    setInviteBusy(false);
                  }
                }}
                class="flex-1 py-1.5 px-3 rounded-2xl btn-secondary text-[11px] font-bold inline-flex items-center justify-center gap-1"
              >
                <Plus size={13} />
                <span>{inviteBusy ? "در حال ساخت..." : "ساخت کد دعوت جدید"}</span>
              </button>
            </div>
            {adminInvites.length > 0 && (
              <div class="space-y-1 max-h-36 overflow-y-auto no-scrollbar">
                {adminInvites.map((inv) => (
                  <div key={inv.code} class="inset-box px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                    <div class="flex items-center gap-2 min-w-0">
                      <code dir="ltr" class="font-mono font-bold truncate">
                        {inv.code}
                      </code>
                      <span class="text-[10px] text-[var(--text-secondary)] tabular-nums">
                        {inv.used_count}/{inv.max_uses}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(inv.code).catch(() => {});
                        onNotify(`کد ${inv.code} کپی شد.`);
                      }}
                      class="badge-info px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Copy size={11} />
                      <span>کپی</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Waitlist Entries */}
          <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="font-bold text-[11px] text-[var(--text-primary)]">صف انتظار ورود (Waitlist)</span>
              <span class="badge-warning px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums">
                {waitlist.length} در انتظار
              </span>
            </div>
            {waitlist.length === 0 ? (
              <div class="inset-box p-2.5 rounded-xl text-center text-[11px] text-[var(--text-secondary)]">
                درخواست در انتظاری در صف نیست.
              </div>
            ) : (
              <div class="space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
                {waitlist.map((w) => (
                  <div key={w.user_telegram_id} class="inset-box p-2 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                    <div class="min-w-0">
                      <code dir="ltr" class="font-mono font-bold">#{w.user_telegram_id}</code>
                      {w.note && <div class="text-[10px] text-[var(--text-secondary)] truncate">{w.note}</div>}
                    </div>
                    <div class="flex gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={waitlistBusyId === w.user_telegram_id}
                        onClick={async () => {
                          setWaitlistBusyId(w.user_telegram_id);
                          try {
                            await api.post(`/api/admin/access-policy/waitlist/${w.user_telegram_id}/decide`, {
                              approved: true,
                            });
                            onNotify(`کاربر #${w.user_telegram_id} تایید شد.`);
                            await onReload();
                          } catch (err) {
                            onNotify((err as Error).message, true);
                          } finally {
                            setWaitlistBusyId(null);
                          }
                        }}
                        class="badge-success px-2 py-1 rounded-lg text-[10px] font-bold"
                      >
                        تایید
                      </button>
                      <button
                        type="button"
                        disabled={waitlistBusyId === w.user_telegram_id}
                        onClick={async () => {
                          setWaitlistBusyId(w.user_telegram_id);
                          try {
                            await api.post(`/api/admin/access-policy/waitlist/${w.user_telegram_id}/decide`, {
                              approved: false,
                            });
                            onNotify(`درخواست #${w.user_telegram_id} رد شد.`);
                            await onReload();
                          } catch (err) {
                            onNotify((err as Error).message, true);
                          } finally {
                            setWaitlistBusyId(null);
                          }
                        }}
                        class="badge-danger px-2 py-1 rounded-lg text-[10px] font-bold"
                      >
                        رد
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </SheetModal>

      {/* Modal: Timezone (Custom Picker) */}
      <OptionPickerModal
        open={tzModalOpen}
        onClose={() => setTzModalOpen(false)}
        title="منطقه زمانی سامانه"
        subtitle="مبنای محاسبه تاریخ، سهمیه روزانه و گزارش‌های مالی"
        icon={Clock}
        iconColor="indigo"
        options={timezoneOptions}
        value={settings.timezone}
        onSelect={(tz) => onPatch({ timezone: tz })}
      />

      {/* Modal: Free Max Quality (Custom Picker) */}
      <OptionPickerModal
        open={qualityModalOpen}
        onClose={() => setQualityModalOpen(false)}
        title="سقف کیفیت مجاز کاربران رایگان"
        subtitle="حداکثر رزولوشن ویدیوی قابل دانلود بدون اشتراک ویژه"
        icon={Film}
        iconColor="cyan"
        options={qualityOptions}
        value={selectedQualityValue}
        onSelect={(quality) => onPatch({ free_max_quality: quality })}
      />

      {/* Modal: Add Sponsor Channel */}
      <SheetModal
        open={sponsorModalOpen}
        onClose={() => {
          if (!sponsorBusy) setSponsorModalOpen(false);
        }}
        title="افزودن کانال اسپانسر جدید"
        subtitle="ربات باید در کانال مقصد ادمین باشد تا عضویت بررسی شود"
        icon={Megaphone}
        iconColor="cyan"
        busy={sponsorBusy}
        footer={
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={sponsorBusy}
              onClick={() => setSponsorModalOpen(false)}
              class="btn-secondary rounded-2xl py-2.5 text-xs"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={sponsorBusy || !sponsorChat.trim()}
              onClick={onAddSponsor}
              class="btn-teal-action rounded-2xl py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Plus size={14} />
              <span>{sponsorBusy ? "در حال ثبت..." : "ثبت کانال"}</span>
            </button>
          </div>
        }
      >
        <div class="space-y-3 text-xs">
          <div>
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              عنوان نمایشی کانال
            </label>
            <input
              type="text"
              value={sponsorTitle}
              onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
              placeholder="مثال: کانال رسمی مدیاپالس"
              class="input-base"
            />
          </div>
          <div>
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              آیدی عددی یا یوزرنیم کانال <span class="text-status-danger">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={sponsorChat}
              onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
              placeholder="@MyChannel یا -1001234567890"
              class="input-base font-mono text-start"
            />
          </div>
          <div>
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
              لینک دعوت اختصاصی (اختیاری)
            </label>
            <input
              type="text"
              dir="ltr"
              value={sponsorLink}
              onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
              placeholder="https://t.me/+..."
              class="input-base font-mono text-start"
            />
            <div class="text-[10px] text-[var(--text-secondary)] mt-1">
              برای کانال‌های خصوصی که یوزرنیم عمومی ندارند حتماً لینک دعوت وارد کنید.
            </div>
          </div>

          {(sponsorTitle.trim() || sponsorChat.trim()) && (
            <div class="pt-1 space-y-1.5">
              <div class="text-[10.5px] font-semibold text-[var(--text-secondary)]">پیش‌نمایش کارت کانال:</div>
              <div class="inset-box rounded-2xl p-2.5 flex items-center gap-2.5">
                <IosTile color="violet" icon={Send} size={13} compact />
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="font-bold text-[12px] truncate">
                    {sponsorTitle.trim() || sponsorChat.trim()}
                  </div>
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <code dir="ltr" class="badge-muted px-1.5 py-0.5 rounded-md font-mono text-[10px]">
                      {sponsorChat.trim() || "@channel"}
                    </code>
                    {sponsorLink.trim() && (
                      <span class="badge-info px-1.5 py-0.5 rounded-md text-[10px] font-bold">لینک دعوت</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </SheetModal>

      {/* Modal: Smart Maintenance Banner */}
      <SheetModal
        open={bannerModalOpen}
        onClose={() => setBannerModalOpen(false)}
        title="تنظیم بنر هوشمند نگهداری سرویس‌ها"
        icon={ShieldAlert}
        iconColor="amber"
      >
        <div class="space-y-3 text-xs">
          <IosToggleRow
            flat
            title="فعال‌سازی بنر اطلاع‌رسانی / اختلال"
            checked={settings.platform_maintenance_enabled}
            onToggle={() =>
              onPatch({ platform_maintenance_enabled: !settings.platform_maintenance_enabled })
            }
          />
          <div>
            <div class="text-[11px] text-[var(--text-secondary)] mb-1.5 font-semibold">سرویس‌های هدف:</div>
            <div class="flex flex-wrap gap-1.5">
              {providers.map((p) => {
                const active = settings.platform_maintenance_targets.includes(p.platform_id);
                return (
                  <button
                    key={p.platform_id}
                    type="button"
                    onClick={() => onTogglePlatformTarget(p.platform_id)}
                    class={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      active ? "badge-warning" : "badge-muted"
                    }`}
                  >
                    {p.display_name}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label class="text-[11px] text-[var(--text-secondary)] block mb-1">متن پیام بنر:</label>
            <textarea
              rows={3}
              value={settings.platform_maintenance_message}
              onInput={(e) =>
                onPatch({ platform_maintenance_message: (e.target as HTMLTextAreaElement).value })
              }
              placeholder="مثال: دانلود از اینستاگرام به دلیل بروزرسانی موقتاً با کندی همراه است."
              class="input-base rounded-2xl"
            />
          </div>
          <button
            type="button"
            onClick={() => setBannerModalOpen(false)}
            class="btn-teal-action w-full py-2.5 rounded-2xl font-bold text-xs"
          >
            تایید
          </button>
        </div>
      </SheetModal>

      {/* Modal: Sub-Admin Role Editor */}
      <SheetModal
        open={rbacModalRole !== null}
        onClose={() => setRbacModalRole(null)}
        title={
          rbacModalRole
            ? `مدیریت نقش ${roleMeta.find((r) => r.id === rbacModalRole)?.title || ""}`
            : "مدیریت ادمین"
        }
        icon={Users}
        iconColor="green"
      >
        {rbacModalRole && (
          <div class="space-y-3 text-xs">
            <p class="text-[11px] text-[var(--text-secondary)]">
              {roleMeta.find((r) => r.id === rbacModalRole)?.desc}
            </p>
            <div class="flex gap-2">
              <input
                type="number"
                dir="ltr"
                value={newSubAdminId}
                onInput={(e) => setNewSubAdminId((e.target as HTMLInputElement).value)}
                placeholder="Telegram ID (مثلاً 123456789)"
                class="input-base flex-1 font-mono"
              />
              <button
                type="button"
                onClick={onAddSubAdmin}
                class="px-3.5 py-2 rounded-2xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Plus size={14} />
                <span>افزودن</span>
              </button>
            </div>
            {settings.immutable_admin_ids && settings.immutable_admin_ids.length > 0 && (
              <div class="inset-box p-2.5 rounded-2xl text-[11px] text-[var(--text-secondary)]">
                مدیران کل (.env):{" "}
                <code dir="ltr" class="font-mono font-bold text-[var(--text-primary)]">
                  {settings.immutable_admin_ids.join(", ")}
                </code>
              </div>
            )}
            <div class="badge-warning px-3 py-2 rounded-2xl text-[10.5px] font-semibold">
              پس از افزودن یا حذف شناسه ادمین، برای ثبت در سرور حتماً دکمه «ذخیره تنظیمات» پایین صفحه را بزنید.
            </div>
          </div>
        )}
      </SheetModal>

      {/* Modal: Backup & Restore */}
      <SheetModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        title="پیش‌نمایش و بازیابی بکاپ"
        icon={Database}
        iconColor="indigo"
      >
        <BackupRestorePanel onReload={onReload} onNotify={onNotify} />
      </SheetModal>

      {/* Modal: Audit Logs Explorer */}
      <SheetModal
        open={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        title="کاوشگر لاگ عملیات ادمین"
        icon={MessageSquare}
        iconColor="green"
      >
        <div class="space-y-2 text-xs">
          <div class="flex gap-2">
            <input
              type="text"
              value={auditQuery}
              onInput={(e) => setAuditQuery((e.currentTarget as HTMLInputElement).value)}
              placeholder="فیلتر بر اساس اکشن، هدف یا آیدی..."
              class="input-base flex-1 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const q = auditQuery.trim().toLowerCase();
                const rows = liveAuditLogs.filter(
                  (l) =>
                    !q ||
                    l.action.toLowerCase().includes(q) ||
                    (l.target || "").toLowerCase().includes(q) ||
                    String(l.admin_telegram_id).includes(q),
                );
                const csv = [
                  "id,admin_telegram_id,action,target,created_at",
                  ...rows.map((l) =>
                    [l.id, l.admin_telegram_id, l.action, (l.target || "").replace(/,/g, " "), l.created_at].join(","),
                  ),
                ].join("\n");
                const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "admin_audit_logs.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
              class="badge-accent px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0"
            >
              CSV
            </button>
          </div>
          <div class="space-y-2 max-h-72 overflow-y-auto no-scrollbar">
            {auditBusy ? (
              <div class="py-6 text-center text-[var(--text-secondary)]">در حال بارگذاری...</div>
            ) : (() => {
              const q = auditQuery.trim().toLowerCase();
              const filtered = liveAuditLogs.filter(
                (l) =>
                  !q ||
                  l.action.toLowerCase().includes(q) ||
                  (l.target || "").toLowerCase().includes(q) ||
                  String(l.admin_telegram_id).includes(q),
              );
              if (filtered.length === 0) {
                return (
                  <div class="inset-box p-4 rounded-2xl text-center text-[var(--text-secondary)]">
                    لاگی مطابق فیلتر یافت نشد.
                  </div>
                );
              }
              return filtered.map((log) => (
                <div key={log.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold truncate">
                      {log.action} {log.target ? `- ${log.target}` : ""}
                    </div>
                    <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start">
                      {fmtJalaliShortDate(log.created_at)}
                    </div>
                  </div>
                  <code dir="ltr" class="text-[10.5px] font-mono badge-muted px-2 py-0.5 rounded-full shrink-0">
                    #{log.admin_telegram_id}
                  </code>
                </div>
              ));
            })()}
          </div>
        </div>
      </SheetModal>

      <ConfirmActionModal
        open={Boolean(confirmSponsor)}
        title="حذف کانال اسپانسر"
        message={`آیا از حذف کانال اسپانسر «${confirmSponsor?.title || confirmSponsor?.chat_id || ""}» مطمئن هستید؟`}
        confirmLabel="حذف کانال"
        busy={sponsorBusy}
        onCancel={() => setConfirmSponsor(null)}
        onConfirm={async () => {
          if (!confirmSponsor) return;
          setSponsorBusy(true);
          try {
            await api.del(`/api/admin/sponsors/${confirmSponsor.id}`);
            onNotify("کانال اسپانسر حذف شد.");
            setConfirmSponsor(null);
            await onReload();
          } catch (err) {
            onNotify((err as Error).message, true);
          } finally {
            setSponsorBusy(false);
          }
        }}
      />
    </>
  );
}

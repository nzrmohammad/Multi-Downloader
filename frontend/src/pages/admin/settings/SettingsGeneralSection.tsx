import { useState } from "preact/hooks";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Crown,
  Database,
  FileText,
  Globe,
  Headphones,
  Image,
  Inbox,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wallet,
} from "lucide-preact";
import { AccordionGroup } from "../../../components/AccordionGroup";
import { BackupRestorePanel } from "../../../components/admin/BackupRestorePanel";
import { IosTile } from "../../../components/IosTile";
import { IosToggleRow, SegmentedBar } from "../../../components/settings/SettingControls";
import { SheetModal } from "../../../components/SheetModal";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type {
  AdminAuditLogItem,
  AdminRoleId,
  AdminStoreSettings,
  ProviderItem,
  SponsorItem,
  SystemAccessPolicy,
} from "../../../types";

export type GeneralBoxId = "general" | "topics" | "branding" | "banner" | "rbac" | "infra_ai";

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  accessPolicy: SystemAccessPolicy;
  onPatchAccessPolicy: (patch: Partial<SystemAccessPolicy>) => void;
  providers: ProviderItem[];
  sponsors: SponsorItem[];
  auditLogs: AdminAuditLogItem[];
  openBox: GeneralBoxId | null;
  onToggleBox: (id: GeneralBoxId) => void;
  matchesSearch: (keywords: string) => boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TIMEZONE_OPTIONS = [
  { id: "Asia/Tehran", label: "Asia/Tehran (ایران)" },
  { id: "UTC", label: "UTC (جهانی)" },
  { id: "Asia/Dubai", label: "Asia/Dubai (امارات)" },
  { id: "Europe/Istanbul", label: "Europe/Istanbul (ترکیه)" },
  { id: "Europe/Berlin", label: "Europe/Berlin (آلمان)" },
  { id: "America/New_York", label: "America/New_York (آمریکا)" },
] as const;

const TOPIC_ROWS: {
  key: keyof AdminStoreSettings;
  kind: string;
  label: string;
  tag: string;
  tone: "info" | "success" | "warning" | "danger" | "accent";
}[] = [
  { key: "topic_topups", kind: "topups", label: "تاپیک فیش‌های واریزی", tag: "Topups", tone: "info" },
  { key: "topic_orders", kind: "orders", label: "تاپیک سفارشات و خرید", tag: "Orders", tone: "success" },
  { key: "topic_support", kind: "support", label: "تاپیک پشتیبانی و تیکت", tag: "Support", tone: "info" },
  { key: "topic_alerts", kind: "alerts", label: "تاپیک هشدارهای سیستم", tag: "Alerts", tone: "warning" },
  { key: "topic_backups", kind: "backups", label: "تاپیک بکاپ دیتابیس", tag: "Backups", tone: "success" },
  { key: "topic_reports", kind: "reports", label: "تاپیک گزارش‌های مدیریتی", tag: "Reports", tone: "accent" },
  { key: "topic_crypto", kind: "crypto", label: "تاپیک پرداخت کریپتو", tag: "Crypto", tone: "warning" },
  { key: "topic_errors", kind: "errors", label: "تاپیک لاگ و خطای سیستم", tag: "Errors", tone: "danger" },
  { key: "topic_sms_logs", kind: "sms_logs", label: "تاپیک لاگ وب‌هوک پیامک", tag: "SmsLogs", tone: "info" },
];

const ROLE_META: { id: AdminRoleId; title: string; desc: string; icon: typeof Crown; color: "amber" | "green" | "blue" }[] = [
  { id: "superadmin", title: "مدیرکل", desc: "دسترسی کامل به تنظیمات، بکاپ و کل پنل", icon: Crown, color: "amber" },
  { id: "finance", title: "مالی", desc: "تایید فیش‌ها، کیف پول، پلن‌ها و کد تخفیف", icon: Wallet, color: "green" },
  { id: "support", title: "پشتیبان", desc: "پاسخ به تیکت‌ها و مدیریت کاربران", icon: Headphones, color: "blue" },
];

type AccessModeValue = "open" | "invite" | "vip" | "maintenance";

function deriveAccessMode(p: SystemAccessPolicy): AccessModeValue {
  if (p.maintenance_mode) return "maintenance";
  if (p.invite_only) return "invite";
  if (p.vip_only_mode) return "vip";
  return "open";
}

function randomSecretToken(len = 24): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

export function SettingsGeneralSection({
  settings,
  onPatch,
  accessPolicy,
  onPatchAccessPolicy,
  providers,
  sponsors,
  auditLogs,
  openBox,
  onToggleBox,
  matchesSearch,
  onReload,
  onNotify,
}: Props) {
  const [sponsorTitle, setSponsorTitle] = useState("");
  const [sponsorChat, setSponsorChat] = useState("");
  const [sponsorLink, setSponsorLink] = useState("");
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [tzModalOpen, setTzModalOpen] = useState(false);
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [rbacModalRole, setRbacModalRole] = useState<AdminRoleId | null>(null);
  const [newSubAdminId, setNewSubAdminId] = useState("");
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [testingTopic, setTestingTopic] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const accessMode = deriveAccessMode(accessPolicy);
  const accessBadgeText =
    accessMode === "maintenance"
      ? "بسته / تعمیرات"
      : accessMode === "invite"
        ? "فقط با دعوت"
        : accessMode === "vip"
          ? "فقط VIP"
          : "عمومی (آزاد)";
  const accessBadgeClass =
    accessMode === "maintenance"
      ? "badge-danger"
      : accessMode === "open"
        ? "badge-success"
        : "badge-info";

  async function testTopic(kind: string, topicId: number | null) {
    setTestingTopic(kind);
    hapticImpact("light");
    try {
      const res = await api.post<{ message: string }>("/api/admin/settings/test-topic", {
        kind,
        topic_id: topicId,
      });
      hapticNotify("success");
      onNotify(`✅ ${res.message}`);
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setTestingTopic(null);
    }
  }

  async function uploadLogo(file: File) {
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload<{ logo_url: string }>("/api/admin/settings/upload-logo", fd);
      onPatch({ store_logo_url: res.logo_url });
      hapticNotify("success");
      onNotify("✅ لوگوی جدید با موفقیت ذخیره شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setUploadingLogo(false);
    }
  }

  async function clearLogo() {
    setUploadingLogo(true);
    try {
      await api.post("/api/admin/settings/delete-logo");
      onPatch({ store_logo_url: "" });
      onNotify("لوگو حذف شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setUploadingLogo(false);
    }
  }

  function addSubAdmin() {
    if (!rbacModalRole) return;
    const tid = newSubAdminId.trim();
    if (!/^\d{5,15}$/.test(tid)) {
      onNotify("شناسه عددی تلگرام معتبر نیست.", true);
      return;
    }
    onPatch({ admin_roles: { ...settings.admin_roles, [tid]: rbacModalRole } });
    setNewSubAdminId("");
    hapticNotify("success");
  }

  function removeSubAdmin(tid: string) {
    const next = { ...settings.admin_roles };
    delete next[tid];
    onPatch({ admin_roles: next });
  }

  function togglePlatformTarget(pid: string) {
    const cur = settings.platform_maintenance_targets || [];
    const next = cur.includes(pid) ? cur.filter((x) => x !== pid) : [...cur, pid];
    onPatch({ platform_maintenance_targets: next });
  }

  const subAdminEntries = Object.entries(settings.admin_roles || {});

  return (
    <div class="space-y-3">
      {/* 1. General & Access Control */}
      {matchesSearch("عمومی دسترسی تعمیرات زمان timezone تاریخچه پشتیبانی عضویت اجباری کانال رایگان سهمیه کیفیت گروه") && (
        <AccordionGroup
          title="تنظیمات عمومی و کنترل دسترسی"
          subtitle="دسترسی ربات، عضویت اجباری، پشتیبانی و منطقه زمانی"
          badge={accessBadgeText}
          badgeTone={accessMode === "open" ? "success" : accessMode === "maintenance" ? "warning" : "accent"}
          color="blue"
          icon={Settings}
          open={openBox === "general"}
          onToggle={() => onToggleBox("general")}
        >
          <div class="space-y-2.5 text-xs">
            {/* Access Mode Picker Row */}
            <div class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="green" icon={Globe} size={15} />
                <div class="min-w-0">
                  <div class="font-bold text-xs">حالت دسترسی ربات</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] truncate">
                    {accessMode === "open"
                      ? "ورود و ثبت‌نام برای تمامی کاربران آزاد است"
                      : accessMode === "invite"
                        ? "فقط کاربران دارای کد دعوت مجاز هستند"
                        : accessMode === "vip"
                          ? "فقط کاربران دارای اشتراک فعال مجاز هستند"
                          : "حالت تعمیرات فعال است"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAccessModalOpen(true)}
                class={`px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 ${accessBadgeClass}`}
              >
                {accessBadgeText} ▾
              </button>
            </div>

            {/* Timezone Picker Row */}
            <div class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="indigo" icon={Clock} size={15} />
                <div class="min-w-0">
                  <div class="font-bold text-xs">منطقه زمانی سامانه</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] truncate">
                    مبنای ثبت تاریخ، سهمیه روزانه و گزارش‌ها
                  </div>
                </div>
              </div>
              <button
                type="button"
                dir="ltr"
                onClick={() => setTzModalOpen(true)}
                class="px-3 py-1.5 rounded-xl badge-muted font-bold text-[11px] shrink-0"
              >
                {settings.timezone} ▾
              </button>
            </div>

            {/* History Page Size */}
            <div class="space-y-1">
              <label class="text-[11px] text-[var(--text-secondary)] font-semibold block">
                تعداد آیتم تاریخچه تراکنش‌ها و سفارشات در هر صفحه:
              </label>
              <input
                type="number"
                min={5}
                max={100}
                dir="ltr"
                value={settings.history_page_size}
                onInput={(e) =>
                  onPatch({ history_page_size: Number((e.target as HTMLInputElement).value) || 15 })
                }
                class="input-base font-mono font-bold text-start"
              />
            </div>

            {/* MultiDownloader-Specific Free Tier & Modes */}
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                محدودیت‌های پیش‌فرض کاربران رایگان و قابلیت‌ها
              </div>
              <div class="grid grid-cols-3 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">سهمیه روزانه</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    dir="ltr"
                    value={settings.free_daily_quota}
                    onInput={(e) =>
                      onPatch({ free_daily_quota: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                    }
                    class="input-base py-2 font-mono text-center"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">سقف حجم (MB)</label>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    dir="ltr"
                    value={settings.free_max_file_mb}
                    onInput={(e) =>
                      onPatch({ free_max_file_mb: Number((e.target as HTMLInputElement).value) || 50 })
                    }
                    class="input-base py-2 font-mono text-center"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">سقف کیفیت</label>
                  <select
                    dir="ltr"
                    value={settings.free_max_quality}
                    onChange={(e) => onPatch({ free_max_quality: (e.target as HTMLSelectElement).value })}
                    class="input-base py-2 font-mono text-center"
                  >
                    <option value="480p">480p</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                    <option value="4k">4K</option>
                  </select>
                </div>
              </div>
              <IosToggleRow
                title="پشتیبانی از دانلود در گروه‌ها"
                subtitle="امکان استفاده از دستورات دانلود در گروه‌های مجاز"
                checked={settings.group_mode_enabled}
                onToggle={() => onPatch({ group_mode_enabled: !settings.group_mode_enabled })}
              />
              <IosToggleRow
                title="بخش محتوای بزرگسالان (+18)"
                subtitle="نیازمند احراز سن قانونی کاربر قبل از دسترسی"
                checked={settings.adult_enabled}
                onToggle={() => onPatch({ adult_enabled: !settings.adult_enabled })}
              />
            </div>

            {/* Support & Force-Join */}
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <IosToggleRow
                title="چت پشتیبانی درون ربات"
                subtitle="ارسال مستقیم پیام تیکت به تاپیک پشتیبانی ادمین"
                checked={settings.support_direct_enabled}
                onToggle={() => onPatch({ support_direct_enabled: !settings.support_direct_enabled })}
              />
              <div>
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">آیدی پشتیبان تلگرام</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.support_contact}
                  onInput={(e) => onPatch({ support_contact: (e.target as HTMLInputElement).value })}
                  placeholder="@Support_Admin"
                  class="input-base font-mono text-start"
                />
              </div>
              <IosToggleRow
                title="عضویت اجباری در کانال"
                subtitle="اجبار عضویت در کانال تلگرام جهت استفاده از ربات و مینی‌اپ (ربات باید ادمین کانال باشد)"
                checked={settings.join_gate_enabled}
                onToggle={() => onPatch({ join_gate_enabled: !settings.join_gate_enabled })}
              />
              <div>
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">آیدی یا لینک کانال تلگرام</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.join_gate_channel}
                  onInput={(e) => onPatch({ join_gate_channel: (e.target as HTMLInputElement).value })}
                  placeholder="@MyChannel"
                  class="input-base font-mono text-start"
                />
              </div>

              {/* Multi-Sponsor Force-Join Channels */}
              <div class="inset-box p-2.5 rounded-2xl space-y-2 mt-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-[11px]">کانال‌های اسپانسر عضویت اجباری</span>
                  <span class="badge-success px-2 py-0.5 rounded-full text-[9.5px] font-bold">
                    {sponsors.length} کانال
                  </span>
                </div>
                {sponsors.map((sp) => (
                  <div key={sp.id} class="glass-card p-2 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                    <div class="min-w-0 truncate">
                      <span class="font-bold">{sp.title}</span> ·{" "}
                      <code dir="ltr" class="text-[var(--text-secondary)]">{sp.chat_id}</code>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.del(`/api/admin/sponsors/${sp.id}`);
                        onNotify("کانال اسپانسر حذف شد.");
                        await onReload();
                      }}
                      class="w-7 h-7 rounded-full badge-danger flex items-center justify-center shrink-0"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
                <div class="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    value={sponsorTitle}
                    onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
                    placeholder="عنوان"
                    class="input-base py-1.5 text-[11px]"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={sponsorChat}
                    onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
                    placeholder="@channel"
                    class="input-base py-1.5 text-[11px]"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={sponsorLink}
                    onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
                    placeholder="https://t.me/..."
                    class="input-base py-1.5 text-[11px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!sponsorChat.trim()) return;
                    await api.post("/api/admin/sponsors", {
                      title: sponsorTitle.trim() || sponsorChat.trim(),
                      chat_id: sponsorChat.trim(),
                      invite_link: sponsorLink.trim(),
                    });
                    setSponsorTitle("");
                    setSponsorChat("");
                    setSponsorLink("");
                    onNotify("✅ کانال اسپانسر اضافه شد.");
                    await onReload();
                  }}
                  class="btn-secondary w-full py-1.5 rounded-xl text-[11px] flex items-center justify-center gap-1"
                >
                  <Plus size={13} />
                  <span>افزودن کانال اسپانسر</span>
                </button>
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Telegram Forum Topics & Backups */}
      {matchesSearch("تاپیک topic سوپرگروه فیش سفارش پشتیبانی هشدار بکاپ گزارش کریپتو خطا پیامک آرشیو") && (
        <AccordionGroup
          title="شناسه تاپیک‌های تلگرام"
          subtitle="تفکیک فیش، سفارشات، تیکت، هشدار و خطا (همراه تست آنی)"
          badge="۹ تاپیک"
          badgeTone="muted"
          color="amber"
          icon={Inbox}
          open={openBox === "topics"}
          onToggle={() => onToggleBox("topics")}
        >
          <div class="space-y-3 text-xs">
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              شناسه (Message Thread ID) هر تاپیک را وارد کنید و با دکمه ارسال کنار هر ردیف، رسیدن پیام را همان لحظه تست نمایید.
            </p>
            <div class="grid grid-cols-2 gap-2">
              {TOPIC_ROWS.map((row) => {
                const val = settings[row.key] as number | null;
                return (
                  <div key={row.kind} class={row.kind === "sms_logs" ? "col-span-2" : ""}>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1 truncate font-semibold">
                      {row.label}
                    </label>
                    <div class="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={testingTopic === row.kind}
                        onClick={() => testTopic(row.kind, val)}
                        title="ارسال پیام تست"
                        class="w-8 h-8 rounded-xl inset-box flex items-center justify-center shrink-0 text-[var(--accent)] transition active:scale-95"
                      >
                        <Send size={13} class={testingTopic === row.kind ? "animate-pulse" : ""} />
                      </button>
                      <input
                        type="number"
                        dir="ltr"
                        value={val ?? ""}
                        onInput={(e) => {
                          const raw = (e.target as HTMLInputElement).value.trim();
                          onPatch({ [row.key]: raw ? Number(raw) : null } as Partial<AdminStoreSettings>);
                        }}
                        placeholder={row.tag}
                        class="input-base py-1.5 px-2 text-[11px] font-mono text-start"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <IosToggleRow
              title="حذف خودکار گزارش قبلی"
              subtitle="پس از ارسال هر گزارش جدید، پیام گزارش قبلی حذف شود تا تاپیک گزارش‌ها همیشه خلوت باشد."
              checked={settings.auto_clean_reports}
              onToggle={() => onPatch({ auto_clean_reports: !settings.auto_clean_reports })}
            />

            <div class="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--border-subtle)]">
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">آیدی کانال آرشیو مدیا</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.archive_channel_id || ""}
                  onInput={(e) =>
                    onPatch({ archive_channel_id: Number((e.target as HTMLInputElement).value) || 0 })
                  }
                  placeholder="-100..."
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">کانال/چت بکاپ دوم</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.secondary_backup_channel}
                  onInput={(e) => onPatch({ secondary_backup_channel: (e.target as HTMLInputElement).value })}
                  placeholder="@Backup / -100..."
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
              <div class="col-span-2">
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">
                  تعداد نگهداری بکاپ چرخشی در تلگرام (۱ تا ۲۰)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  dir="ltr"
                  value={settings.backup_keep_count}
                  onInput={(e) =>
                    onPatch({ backup_keep_count: Number((e.target as HTMLInputElement).value) || 5 })
                  }
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 3. Logo & Brand Identity */}
      {matchesSearch("لوگو logo برند فروشگاه فاکتور شرکت نام app_name") && (
        <AccordionGroup
          title="لوگو و هویت برند فروشگاه"
          subtitle="آپلود لوگوی باکیفیت برای نمایش در مینی‌اپ و رسیدهای رسمی"
          color="violet"
          icon={Sparkles}
          open={openBox === "branding"}
          onToggle={() => onToggleBox("branding")}
        >
          <div class="space-y-3 text-xs">
            <div class="flex items-center gap-3">
              <div class="w-14 h-14 rounded-2xl inset-box flex items-center justify-center overflow-hidden shrink-0">
                {settings.store_logo_url ? (
                  <img src={settings.store_logo_url} alt="Logo" class="w-full h-full object-contain" />
                ) : (
                  <Image size={24} class="text-[var(--text-secondary)]" />
                )}
              </div>
              <div class="flex-1 min-w-0 space-y-1.5">
                <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  این تصویر در بالای فاکتورها، رسیدهای دیجیتال تلگرام و مینی‌اپ نمایش داده می‌شود.
                </p>
                <div class="flex items-center gap-2">
                  <label class="btn-primary w-auto px-3 py-1.5 rounded-xl text-[11px] cursor-pointer inline-flex items-center gap-1.5">
                    <Upload size={13} />
                    <span>{uploadingLogo ? "در حال آپلود..." : "آپلود فایل لوگو"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      class="hidden"
                      disabled={uploadingLogo}
                      onChange={(e) => {
                        const f = (e.target as HTMLInputElement).files?.[0];
                        if (f) uploadLogo(f);
                      }}
                    />
                  </label>
                  {settings.store_logo_url && (
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={clearLogo}
                      class="px-3 py-1.5 rounded-xl badge-danger text-[11px] font-bold"
                    >
                      حذف لوگو
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label class="text-[11px] text-[var(--text-secondary)] block mb-1">آدرس مستقیم تصویر لوگو (URL):</label>
              <input
                type="text"
                dir="ltr"
                value={settings.store_logo_url}
                onInput={(e) => onPatch({ store_logo_url: (e.target as HTMLInputElement).value })}
                placeholder="https://example.com/logo.png یا /media/uploads/store_logo.png"
                class="input-base font-mono text-[11px] text-start"
              />
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">نام برند / ربات:</label>
                <input
                  type="text"
                  value={settings.app_name}
                  onInput={(e) => onPatch({ app_name: (e.target as HTMLInputElement).value })}
                  placeholder="MediaPulse"
                  class="input-base"
                />
              </div>
              <div>
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">نام در فاکتورها:</label>
                <input
                  type="text"
                  value={settings.invoice_company_name}
                  onInput={(e) => onPatch({ invoice_company_name: (e.target as HTMLInputElement).value })}
                  placeholder="مثال: سرویس ابری مدیاپالس"
                  class="input-base"
                />
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 4. Smart Maintenance & Service Status Banner */}
      {matchesSearch("بنر نگهداری اختلال سرویس پلتفرم banner maintenance") && (
        <AccordionGroup
          title="بنر هوشمند نگهداری سرویس‌ها"
          subtitle="نمایش اعلان اختلال یا نگهداری فقط برای سرویس‌ها یا کل کاربران"
          badge={settings.platform_maintenance_enabled ? "فعال" : "غیرفعال"}
          badgeTone={settings.platform_maintenance_enabled ? "warning" : "muted"}
          color="amber"
          icon={AlertTriangle}
          open={openBox === "banner"}
          onToggle={() => onToggleBox("banner")}
        >
          <div class="space-y-2.5 text-xs">
            <div class="inset-box p-3 rounded-2xl space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-bold text-[11px]">وضعیت فعلی بنر نگهداری:</span>
                <span
                  class={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                    settings.platform_maintenance_enabled ? "badge-warning" : "badge-muted"
                  }`}
                >
                  {settings.platform_maintenance_enabled ? "فعال" : "غیرفعال"}
                </span>
              </div>
              <div class="flex items-center justify-between text-[11px]">
                <span class="text-[var(--text-secondary)]">سرویس‌های هدف:</span>
                <span class="font-bold truncate">
                  {settings.platform_maintenance_targets.length > 0
                    ? settings.platform_maintenance_targets.join(", ")
                    : "انتخاب نشده"}
                </span>
              </div>
              <p class="text-[11px] text-[var(--text-secondary)]">
                {settings.platform_maintenance_message || "متن اطلاعیه‌ای تنظیم نشده است."}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setBannerModalOpen(true)}
              class="btn-secondary w-full py-2.5 rounded-2xl flex items-center justify-center gap-1.5 text-xs"
            >
              <AlertTriangle size={14} class="text-status-warning" />
              <span>تنظیم و مدیریت بنر نگهداری</span>
            </button>
          </div>
        </AccordionGroup>
      )}

      {/* 5. Admin Team RBAC, Prometheus Metrics & Backup Restore */}
      {matchesSearch("ادمین دسترسی نقش rbac متریک prometheus metrics لاگ بکاپ restore") && (
        <AccordionGroup
          title="تیم ادمین‌ها، متریک و بازیابی بکاپ"
          subtitle="تفکیک دسترسی مالی/پشتیبانی، توکن /metrics و بازیابی امن دیتابیس"
          badge={subAdminEntries.length > 0 ? `${subAdminEntries.length} ادمین` : undefined}
          badgeTone="accent"
          color="green"
          icon={Shield}
          open={openBox === "rbac"}
          onToggle={() => onToggleBox("rbac")}
        >
          <div class="space-y-3 text-xs">
            <div class="space-y-2">
              <div class="font-bold text-[11.5px]">مدیریت ادمین‌های فرعی</div>
              <div class="grid grid-cols-3 gap-2">
                {ROLE_META.map((role) => {
                  const Icon = role.icon;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setRbacModalRole(role.id)}
                      class="inset-box rounded-2xl p-2.5 flex flex-col items-center gap-1.5 transition active:scale-95"
                    >
                      <IosTile color={role.color} icon={Icon} size={15} />
                      <span class="font-bold text-[11px]">{role.title}</span>
                    </button>
                  );
                })}
              </div>

              {subAdminEntries.length === 0 ? (
                <div class="inset-box p-2.5 rounded-2xl text-center text-[11px] text-[var(--text-secondary)]">
                  ادمین فرعی تعریف نشده است
                </div>
              ) : (
                <div class="space-y-1.5">
                  {subAdminEntries.map(([tid, role]) => (
                    <div key={tid} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <code dir="ltr" class="font-mono font-bold text-[11px]">#{tid}</code>
                        <span class="px-2 py-0.5 rounded-full badge-accent text-[10px] font-bold">
                          {ROLE_META.find((r) => r.id === role)?.title || role}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSubAdmin(tid)}
                        class="w-7 h-7 rounded-full badge-danger flex items-center justify-center"
                        aria-label="Remove sub-admin"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] text-[var(--text-secondary)] font-semibold">
                  توکن دسترسی Prometheus:
                </label>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onPatch({ metrics_token: randomSecretToken(28) })}
                    class="w-6 h-6 rounded-lg inset-box flex items-center justify-center text-[var(--accent)]"
                    title="تولید توکن تصادفی"
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!settings.metrics_token) return;
                      await navigator.clipboard.writeText(settings.metrics_token).catch(() => {});
                      onNotify("توکن کپی شد.");
                    }}
                    class="w-6 h-6 rounded-lg inset-box flex items-center justify-center text-[var(--accent)]"
                    title="کپی توکن"
                  >
                    <Copy size={12} />
                  </button>
                  <span class="px-2 py-0.5 rounded-full badge-muted text-[10px]">اختیاری</span>
                </div>
              </div>
              <input
                type="text"
                dir="ltr"
                value={settings.metrics_token}
                onInput={(e) => onPatch({ metrics_token: (e.target as HTMLInputElement).value })}
                placeholder="Bearer token (/metrics auth)"
                class="input-base font-mono text-[11px] text-start"
              />
              <div class="text-[10.5px] text-[var(--text-secondary)]">
                مسیر مانیتورینگ: <code dir="ltr" class="text-[var(--accent)]">/metrics</code> و وضعیت سلامت زنده:{" "}
                <code dir="ltr" class="text-status-success">/health</code>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBackupModalOpen(true)}
                class="btn-secondary py-2.5 rounded-2xl text-[11px] flex items-center justify-center gap-1.5"
              >
                <Database size={13} class="text-[var(--accent)]" />
                <span>پیش‌نمایش و بازیابی بکاپ</span>
              </button>
              <button
                type="button"
                onClick={() => setAuditModalOpen(true)}
                class="btn-secondary py-2.5 rounded-2xl text-[11px] flex items-center justify-center gap-1.5"
              >
                <FileText size={13} class="text-status-success" />
                <span>کاوشگر لاگ عملیات</span>
              </button>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 6. Anti-Ban Tunnels, Fallback Engines & Pro AI Keys */}
      {matchesSearch("پروکسی warp opera psiphon gluetun cobalt piped canary هوش مصنوعی whisper llm audd shazam") && (
        <AccordionGroup
          title="تونل‌های ضدتحریم و کلیدهای هوش مصنوعی"
          subtitle="پراکسی Fallback، موتورهای کمکی دانلود، هشدار Canary و کلیدهای AI"
          badge="Runtime"
          badgeTone="accent"
          color="cyan"
          icon={Globe}
          open={openBox === "infra_ai"}
          onToggle={() => onToggleBox("infra_ai")}
        >
          <div class="space-y-3 text-xs">
            <div class="inset-box p-2.5 rounded-2xl space-y-2">
              <div class="font-bold text-[11px] text-[var(--accent)]">تونل‌های پشتیبان و ضدتحریم (Proxy Fallback)</div>
              <div class="grid grid-cols-1 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">WARP Proxy URL</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.warp_proxy_url}
                    onInput={(e) => onPatch({ warp_proxy_url: (e.target as HTMLInputElement).value })}
                    placeholder="socks5://warp:1080"
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Gluetun / Outbound Proxy URL</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.outbound_proxy_url}
                    onInput={(e) => onPatch({ outbound_proxy_url: (e.target as HTMLInputElement).value })}
                    placeholder="http://gluetun:8888"
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Opera Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.opera_proxy_url}
                      onInput={(e) => onPatch({ opera_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="http://opera-proxy:18080"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Psiphon Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.psiphon_proxy_url}
                      onInput={(e) => onPatch({ psiphon_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="socks5://psiphon:1080"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">تاخیر درخواست yt-dlp (ثانیه)</label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={5}
                      dir="ltr"
                      value={settings.ytdlp_sleep_requests}
                      onInput={(e) =>
                        onPatch({ ytdlp_sleep_requests: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                      }
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">قرنطینه پروکسی خطادار (ثانیه)</label>
                    <input
                      type="number"
                      min={30}
                      max={7200}
                      dir="ltr"
                      value={settings.proxy_cooldown_seconds}
                      onInput={(e) =>
                        onPatch({ proxy_cooldown_seconds: Math.max(30, Number((e.target as HTMLInputElement).value) || 300) })
                      }
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Cobalt Fallback URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.cobalt_api_url}
                      onInput={(e) => onPatch({ cobalt_api_url: (e.target as HTMLInputElement).value })}
                      placeholder="https://..."
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Piped API URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.piped_api_url}
                      onInput={(e) => onPatch({ piped_api_url: (e.target as HTMLInputElement).value })}
                      placeholder="https://pipedapi.kavin.rocks"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                </div>
              </div>
              <IosToggleRow
                title="هشدار ساعتی خودکار Canary در تاپیک Alerts"
                checked={settings.canary_alerts_enabled}
                onToggle={() => onPatch({ canary_alerts_enabled: !settings.canary_alerts_enabled })}
              />
            </div>

            <div class="inset-box p-2.5 rounded-2xl space-y-2">
              <div class="font-bold text-[11px] text-status-info">کلیدهای ابزارهای هوشمند (Pro AI Suite)</div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">AudD API Token (تشخیص آهنگ / Shazam)</label>
                <input
                  type="password"
                  dir="ltr"
                  value={settings.audd_api_token}
                  onInput={(e) => onPatch({ audd_api_token: (e.target as HTMLInputElement).value })}
                  placeholder="AudD Token..."
                  class="input-base py-1.5 text-[11px] font-mono text-start"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Whisper API Key</label>
                  <input
                    type="password"
                    dir="ltr"
                    value={settings.whisper_api_key}
                    onInput={(e) => onPatch({ whisper_api_key: (e.target as HTMLInputElement).value })}
                    placeholder="sk-..."
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Whisper Model</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.whisper_model}
                    onInput={(e) => onPatch({ whisper_model: (e.target as HTMLInputElement).value })}
                    placeholder="whisper-1"
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Whisper Endpoint URL</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.whisper_api_url}
                  onInput={(e) => onPatch({ whisper_api_url: (e.target as HTMLInputElement).value })}
                  class="input-base py-1.5 text-[11px] font-mono text-start"
                />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">LLM API Key (خلاصه‌سازی / ترجمه)</label>
                  <input
                    type="password"
                    dir="ltr"
                    value={settings.llm_api_key}
                    onInput={(e) => onPatch({ llm_api_key: (e.target as HTMLInputElement).value })}
                    placeholder="sk-..."
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
                <div>
                  <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">LLM Model</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.llm_model}
                    onInput={(e) => onPatch({ llm_model: (e.target as HTMLInputElement).value })}
                    placeholder="gpt-4o-mini"
                    class="input-base py-1.5 text-[11px] font-mono text-start"
                  />
                </div>
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">LLM Endpoint URL</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.llm_api_url}
                  onInput={(e) => onPatch({ llm_api_url: (e.target as HTMLInputElement).value })}
                  class="input-base py-1.5 text-[11px] font-mono text-start"
                />
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* Modal: Access Mode */}
      <SheetModal
        open={accessModalOpen}
        onClose={() => setAccessModalOpen(false)}
        title="حالت دسترسی و ثبت‌نام ربات"
        icon={Lock}
        iconColor="blue"
      >
        <div class="space-y-2 text-xs">
          {(
            [
              {
                id: "open" as const,
                title: "عمومی (آزاد)",
                desc: "ورود و استفاده برای تمامی کاربران تلگرام آزاد است.",
                patch: { maintenance_mode: false, invite_only: false, vip_only_mode: false },
              },
              {
                id: "invite" as const,
                title: "فقط با دعوت‌نامه",
                desc: "تنها کاربران دارای کد دعوت یا رفرال مجاز به استفاده هستند.",
                patch: { maintenance_mode: false, invite_only: true, vip_only_mode: false },
              },
              {
                id: "vip" as const,
                title: "فقط کاربران VIP",
                desc: "تنها مشترکین فعال امکان ثبت درخواست دانلود جدید دارند.",
                patch: { maintenance_mode: false, invite_only: false, vip_only_mode: true },
              },
              {
                id: "maintenance" as const,
                title: "بسته / تعمیرات",
                desc: "ربات موقتاً برای همه کاربران عادی در حالت نگهداری قرار می‌گیرد.",
                patch: { maintenance_mode: true, invite_only: false, vip_only_mode: false },
              },
            ]
          ).map((opt) => (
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
        </div>
      </SheetModal>

      {/* Modal: Timezone */}
      <SheetModal
        open={tzModalOpen}
        onClose={() => setTzModalOpen(false)}
        title="منطقه زمانی سامانه"
        icon={Clock}
        iconColor="indigo"
      >
        <div class="space-y-2 text-xs">
          {TIMEZONE_OPTIONS.map((tz) => (
            <button
              key={tz.id}
              type="button"
              onClick={() => {
                onPatch({ timezone: tz.id });
                setTzModalOpen(false);
              }}
              class="w-full p-3 rounded-2xl inset-box flex items-center justify-between gap-2"
            >
              <span dir="ltr" class="font-mono font-bold">{tz.label}</span>
              {settings.timezone === tz.id && <Check size={16} class="text-[var(--accent)]" />}
            </button>
          ))}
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
                    onClick={() => togglePlatformTarget(p.platform_id)}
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
          <button type="button" onClick={() => setBannerModalOpen(false)} class="btn-primary rounded-2xl">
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
            ? `مدیریت نقش ${ROLE_META.find((r) => r.id === rbacModalRole)?.title || ""}`
            : "مدیریت ادمین"
        }
        icon={Users}
        iconColor="green"
      >
        {rbacModalRole && (
          <div class="space-y-3 text-xs">
            <p class="text-[11px] text-[var(--text-secondary)]">
              {ROLE_META.find((r) => r.id === rbacModalRole)?.desc}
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
                onClick={addSubAdmin}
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
        <div class="space-y-2 max-h-80 overflow-y-auto no-scrollbar text-xs">
          {auditLogs.length === 0 ? (
            <div class="inset-box p-4 rounded-2xl text-center text-[var(--text-secondary)]">
              لاگی ثبت نشده است.
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="font-bold truncate">
                    {log.action} {log.target ? `· ${log.target}` : ""}
                  </div>
                  <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start">
                    {log.created_at}
                  </div>
                </div>
                <code dir="ltr" class="text-[10.5px] font-mono badge-muted px-2 py-0.5 rounded-full shrink-0">
                  #{log.admin_telegram_id}
                </code>
              </div>
            ))
          )}
        </div>
      </SheetModal>
    </div>
  );
}

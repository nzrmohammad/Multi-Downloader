import { useState } from "preact/hooks";
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  Database,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  HardDrive,
  Headphones,
  Image,
  Inbox,
  Megaphone,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wallet,
} from "lucide-preact";
import { AccordionGroup } from "../../../components/AccordionGroup";
import { IosTile } from "../../../components/IosTile";
import type { PickerOption } from "../../../components/OptionPickerModal";
import { IosToggleRow } from "../../../components/settings/SettingControls";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import { GeneralSettingsModals, type AccessModeValue } from "./general/GeneralModals";
import type {
  AccessInviteItem,
  AdminAuditLogItem,
  AdminRoleId,
  AdminStoreSettings,
  ProviderItem,
  SponsorItem,
  SystemAccessPolicy,
  WaitlistEntry,
} from "../../../types";

export type GeneralBoxId = "general" | "access" | "limits" | "topics" | "branding" | "banner" | "rbac" | "infra_ai";

interface Props {
  mode?: "all" | "general" | "infra";
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  onSyncField?: (patch: Partial<AdminStoreSettings>) => void;
  accessPolicy: SystemAccessPolicy;
  onPatchAccessPolicy: (patch: Partial<SystemAccessPolicy>) => void;
  waitlist: WaitlistEntry[];
  adminInvites: AccessInviteItem[];
  providers: ProviderItem[];
  sponsors: SponsorItem[];
  auditLogs: AdminAuditLogItem[];
  openBox: GeneralBoxId | null;
  onToggleBox: (id: GeneralBoxId) => void;
  matchesSearch: (keywords: string) => boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TIMEZONE_OPTIONS: readonly PickerOption<string>[] = [
  { value: "Asia/Tehran", label: "Asia/Tehran", description: "ایران (تهران) · زمان استاندارد", badge: "UTC+3:30", badgeTone: "accent", icon: Clock, color: "indigo", ltr: true },
  { value: "UTC", label: "UTC", description: "ساعت هماهنگ جهانی", badge: "UTC+0", badgeTone: "muted", icon: Clock, color: "blue", ltr: true },
  { value: "Asia/Dubai", label: "Asia/Dubai", description: "امارات متحده عربی (دبی)", badge: "UTC+4", badgeTone: "muted", icon: Clock, color: "cyan", ltr: true },
  { value: "Europe/Istanbul", label: "Europe/Istanbul", description: "ترکیه (استانبول)", badge: "UTC+3", badgeTone: "muted", icon: Clock, color: "violet", ltr: true },
  { value: "Europe/Berlin", label: "Europe/Berlin", description: "آلمان / اروپای مرکزی", badge: "CET", badgeTone: "muted", icon: Clock, color: "green", ltr: true },
  { value: "America/New_York", label: "America/New_York", description: "آمریکا (نیویورک)", badge: "EST", badgeTone: "muted", icon: Clock, color: "amber", ltr: true },
];

const QUALITY_OPTIONS: readonly PickerOption<string>[] = [
  { value: "480p", label: "480p", description: "مصرف اینترنت کم و مناسب دانلود سریع", badge: "SD", badgeTone: "muted", icon: Film, color: "indigo", ltr: true },
  { value: "720p", label: "720p", description: "تعادل عالی بین وضوح تصویر و حجم فایل", badge: "پیشنهادی", badgeTone: "accent", icon: Film, color: "cyan", ltr: true },
  { value: "1080p", label: "1080p", description: "کیفیت بالا و شفاف برای نمایشگرهای بزرگ", badge: "Full HD", badgeTone: "info", icon: Film, color: "blue", ltr: true },
  { value: "4k", label: "4K", description: "حداکثر وضوح ممکن (مصرف ترافیک و فضای بیشتر)", badge: "Ultra HD", badgeTone: "warning", icon: Film, color: "amber", ltr: true },
];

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
  mode = "all",
  settings,
  onPatch,
  onSyncField,
  accessPolicy,
  onPatchAccessPolicy,
  waitlist,
  adminInvites,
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
  const [sponsorBusy, setSponsorBusy] = useState(false);
  const [sponsorModalOpen, setSponsorModalOpen] = useState(false);
  const [confirmSponsor, setConfirmSponsor] = useState<SponsorItem | null>(null);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [qualityModalOpen, setQualityModalOpen] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteMaxUses, setInviteMaxUses] = useState("1");
  const [waitlistBusyId, setWaitlistBusyId] = useState<number | null>(null);
  const [tzModalOpen, setTzModalOpen] = useState(false);
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [rbacModalRole, setRbacModalRole] = useState<AdminRoleId | null>(null);
  const [newSubAdminId, setNewSubAdminId] = useState("");
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [liveAuditLogs, setLiveAuditLogs] = useState<AdminAuditLogItem[]>(auditLogs);
  const [auditQuery, setAuditQuery] = useState("");
  const [auditBusy, setAuditBusy] = useState(false);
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
  const accessBadgeTone =
    accessMode === "maintenance" ? "danger" : accessMode === "open" ? "success" : "accent";
  const accessModeDesc =
    accessMode === "open"
      ? "ورود و ثبت‌نام برای تمامی کاربران آزاد است"
      : accessMode === "invite"
        ? "فقط کاربران دارای کد دعوت مجاز هستند"
        : accessMode === "vip"
          ? "فقط کاربران دارای اشتراک فعال مجاز هستند"
          : "حالت تعمیرات فعال است";
  const selectedQuality =
    QUALITY_OPTIONS.find((q) => q.value.toLowerCase() === (settings.free_max_quality || "720p").toLowerCase()) ||
    QUALITY_OPTIONS[1];

  async function handleAddSponsor() {
    const chat = sponsorChat.trim();
    if (!chat) {
      onNotify("آیدی عددی یا یوزرنیم کانال را وارد کنید.", true);
      return;
    }
    setSponsorBusy(true);
    try {
      await api.post("/api/admin/sponsors", {
        title: sponsorTitle.trim() || chat,
        chat_id: chat,
        invite_link: sponsorLink.trim(),
      });
      setSponsorTitle("");
      setSponsorChat("");
      setSponsorLink("");
      setSponsorModalOpen(false);
      hapticNotify("success");
      onNotify("✅ کانال اسپانسر اضافه شد.");
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSponsorBusy(false);
    }
  }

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

  async function openAuditExplorer() {
    setLiveAuditLogs(auditLogs);
    setAuditModalOpen(true);
    setAuditBusy(true);
    try {
      const res = await api.get<{ ok: boolean; logs: AdminAuditLogItem[] }>("/api/admin/audit-logs");
      setLiveAuditLogs(res.logs || []);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setAuditBusy(false);
    }
  }

  async function uploadLogo(file: File) {
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload<{ logo_url: string }>("/api/admin/settings/upload-logo", fd);
      (onSyncField || onPatch)({ store_logo_url: res.logo_url });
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
      (onSyncField || onPatch)({ store_logo_url: "" });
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
      {/* 1. General & Support */}
      {(mode === "all" || mode === "general") && matchesSearch("عمومی زمان timezone تاریخچه صفحه‌بندی پشتیبانی تیکت support آیدی") && (
        <AccordionGroup
          title="تنظیمات عمومی و پشتیبانی"
          subtitle="منطقه زمانی، تاریخچه و پشتیبانی"
          color="blue"
          icon={Settings}
          open={openBox === "general"}
          onToggle={() => onToggleBox("general")}
        >
          <div class="divide-y divide-[var(--border-subtle)] text-xs">
            {/* Timezone Picker Trigger */}
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setTzModalOpen(true);
              }}
              class="w-full pb-3 flex items-center justify-between gap-2.5 text-start transition active:opacity-80"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="indigo" icon={Clock} size={14} compact solid />
                <div class="min-w-0">
                  <div class="font-bold text-xs">منطقه زمانی سامانه</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] truncate">
                    مبنای ثبت تاریخ، سهمیه روزانه و گزارش‌ها
                  </div>
                </div>
              </div>
              <span
                dir="ltr"
                class="px-2.5 py-1 rounded-xl badge-muted font-mono font-bold text-[10.5px] inline-flex items-center gap-1 shrink-0"
              >
                <span>{settings.timezone}</span>
                <ChevronDown size={13} class="text-[var(--text-secondary)]" />
              </span>
            </button>

            {/* History Page Size Stepper */}
            <div class="py-3 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="font-bold text-xs">آیتم‌های تاریخچه در هر صفحه</div>
                <div class="text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                  تراکنش‌ها و سفارشات (بین ۵ تا ۱۰۰)
                </div>
              </div>
              <div dir="ltr" class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="کاهش تعداد"
                  onClick={() => {
                    hapticImpact("light");
                    onPatch({ history_page_size: Math.max(5, (settings.history_page_size || 15) - 5) });
                  }}
                  class="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center text-[var(--text-primary)] active:scale-90 transition"
                >
                  <Minus size={13} />
                </button>
                <input
                  type="number"
                  min={5}
                  max={100}
                  dir="ltr"
                  value={settings.history_page_size}
                  onInput={(e) => {
                    const val = (e.target as HTMLInputElement).value;
                    if (val === "") return;
                    const n = Number(val);
                    if (!Number.isNaN(n)) onPatch({ history_page_size: n });
                  }}
                  onBlur={(e) => {
                    const n = Math.min(100, Math.max(5, Number((e.target as HTMLInputElement).value) || 15));
                    onPatch({ history_page_size: n });
                  }}
                  class="input-base w-14 py-1.5 px-1 font-mono font-extrabold text-center tabular-nums"
                />
                <button
                  type="button"
                  aria-label="افزایش تعداد"
                  onClick={() => {
                    hapticImpact("light");
                    onPatch({ history_page_size: Math.min(100, (settings.history_page_size || 15) + 5) });
                  }}
                  class="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center text-[var(--text-primary)] active:scale-90 transition"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            {/* Support */}
            <div class="pt-2 space-y-2.5">
              <IosToggleRow
                flat
                icon={MessageSquare}
                color="cyan"
                title="چت پشتیبانی درون ربات"
                subtitle="ارسال تیکت به تاپیک پشتیبانی ادمین"
                checked={settings.support_direct_enabled}
                onToggle={() => onPatch({ support_direct_enabled: !settings.support_direct_enabled })}
              />
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  آیدی پشتیبان تلگرام
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.support_contact}
                  onInput={(e) => onPatch({ support_contact: (e.target as HTMLInputElement).value })}
                  placeholder="@Support_Admin"
                  class="input-base font-mono text-start"
                />
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 1b. Access Control & Force-Join Sponsors */}
      {(mode === "all" || mode === "general") && matchesSearch("دسترسی تعمیرات دعوت waitlist vip عضویت اجباری کانال اسپانسر sponsor") && (
        <AccordionGroup
          title="کنترل دسترسی و عضویت اجباری"
          subtitle="دسترسی ربات، کانال اصلی و اسپانسرها"
          badge={accessBadgeText}
          badgeTone={accessBadgeTone}
          color="green"
          icon={Shield}
          open={openBox === "access"}
          onToggle={() => onToggleBox("access")}
        >
          <div class="divide-y divide-[var(--border-subtle)] text-xs">
            {/* Access Mode Selector Row */}
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setAccessModalOpen(true);
              }}
              class="w-full pb-3 flex items-center justify-between gap-2.5 text-start transition active:opacity-80"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile
                  color={accessMode === "maintenance" ? "pink" : accessMode === "open" ? "green" : "amber"}
                  icon={Globe}
                  size={14}
                  compact
                  solid
                />
                <div class="min-w-0">
                  <div class="font-bold text-xs">حالت دسترسی ربات</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] truncate">{accessModeDesc}</div>
                </div>
              </div>
              <span class={`px-2.5 py-1 rounded-xl font-bold text-[10.5px] inline-flex items-center gap-1 shrink-0 ${accessBadgeClass}`}>
                <span>{accessBadgeText}</span>
                <ChevronDown size={13} />
              </span>
            </button>

            {/* Primary Join Gate */}
            <div class="py-2.5 space-y-2.5">
              <IosToggleRow
                flat
                icon={Send}
                color="violet"
                title="عضویت اجباری در کانال اصلی"
                subtitle="ربات باید در کانال ادمین باشد"
                checked={settings.join_gate_enabled}
                onToggle={() => onPatch({ join_gate_enabled: !settings.join_gate_enabled })}
              />
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  آیدی یا لینک کانال تلگرام
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.join_gate_channel}
                  onInput={(e) => onPatch({ join_gate_channel: (e.target as HTMLInputElement).value })}
                  placeholder="@MyChannel"
                  class="input-base font-mono text-start"
                />
              </div>
            </div>

            {/* Redesigned Multi-Sponsor Force-Join Channels */}
            <div class="pt-3 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <IosTile color="cyan" icon={Megaphone} size={13} compact solid />
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="font-bold text-[11.5px] truncate">کانال‌های اسپانسر</span>
                      <span class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${sponsors.length > 0 ? "badge-success" : "badge-muted"}`}>
                        {sponsors.length} کانال
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sponsorBusy}
                  onClick={() => {
                    hapticImpact("light");
                    setSponsorModalOpen(true);
                  }}
                  class="btn-teal-action px-3 py-1.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  <Plus size={13} strokeWidth={2.6} />
                  <span>افزودن</span>
                </button>
              </div>

              {sponsors.length === 0 ? (
                <div class="empty-state-dashed p-4 text-center space-y-2">
                  <div class="flex justify-center">
                    <span class="ios-tile ios-tile-cyan">
                      <Megaphone size={15} />
                    </span>
                  </div>
                  <div class="space-y-0.5">
                    <div class="font-bold text-[11.5px]">هنوز کانال اسپانسری ثبت نشده</div>
                    <div class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">
                      کاربران پیش از دانلود باید عضو کانال‌های ثبت‌شده باشند
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setSponsorModalOpen(true);
                    }}
                    class="btn-secondary px-3.5 py-1.5 rounded-xl text-[11px] inline-flex items-center gap-1"
                  >
                    <Plus size={13} />
                    <span>افزودن اولین کانال</span>
                  </button>
                </div>
              ) : (
                <div class="divide-y divide-[var(--border-subtle)]">
                  {sponsors.map((sp) => (
                    <div key={sp.id} class="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2.5">
                      <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <IosTile color="violet" icon={Send} size={13} compact />
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="font-bold text-[12px] truncate leading-tight">{sp.title}</div>
                          <div class="flex items-center gap-1.5 flex-wrap">
                            <code dir="ltr" class="badge-muted px-1.5 py-0.5 rounded-md font-mono text-[10px] truncate max-w-[160px]">
                              {sp.chat_id}
                            </code>
                            {sp.invite_link && (
                              <a
                                href={sp.invite_link}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="badge-info px-1.5 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                              >
                                <ExternalLink size={10} />
                                <span>لینک دعوت</span>
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={sponsorBusy}
                        aria-label="حذف اسپانسر"
                        onClick={() => setConfirmSponsor(sp)}
                        class="w-8 h-8 rounded-xl badge-danger flex items-center justify-center shrink-0 transition active:scale-90"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 1c. Default Free Limits & Capabilities */}
      {(mode === "all" || mode === "general") && matchesSearch("محدودیت پیش‌فرض رایگان سهمیه حجم mb کیفیت 480p 720p 1080p 4k قابلیت گروه بزرگسالان 18") && (
        <AccordionGroup
          title="محدودیت‌های پیش‌فرض و قابلیت‌ها"
          subtitle="سهمیه، حجم، کیفیت و قابلیت‌های عمومی"
          badge={`${settings.free_max_file_mb}MB · ${selectedQuality.label}`}
          badgeTone="accent"
          color="cyan"
          icon={SlidersHorizontal}
          open={openBox === "limits"}
          onToggle={() => onToggleBox("limits")}
        >
          <div class="divide-y divide-[var(--border-subtle)] text-xs">
            {/* Numeric Metric Steppers (Unified on Outer Surface) */}
            <div class="grid grid-cols-2 gap-3 pb-3">
              {/* Daily Quota */}
              <div class="space-y-2.5 min-w-0">
                <div class="flex items-center gap-2 min-w-0">
                  <IosTile color="cyan" icon={Download} size={13} compact solid />
                  <div class="min-w-0">
                    <div class="font-bold text-[11.5px] leading-tight truncate">سهمیه روزانه</div>
                    <div class="text-[10px] text-[var(--text-secondary)]">دانلود در روز</div>
                  </div>
                </div>
                <div dir="ltr" class="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="کاهش سهمیه"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ free_daily_quota: Math.max(0, (settings.free_daily_quota || 0) - 1) });
                    }}
                    class="w-7 h-7 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center shrink-0 active:scale-90 transition"
                  >
                    <Minus size={12} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    dir="ltr"
                    value={settings.free_daily_quota}
                    onInput={(e) =>
                      onPatch({ free_daily_quota: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                    }
                    class="input-base flex-1 min-w-0 py-1 px-1 text-center font-mono font-extrabold text-[13.5px] tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label="افزایش سهمیه"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ free_daily_quota: Math.min(1000, (settings.free_daily_quota || 0) + 1) });
                    }}
                    class="w-7 h-7 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center shrink-0 active:scale-90 transition"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>

              {/* Max File Size */}
              <div class="space-y-2.5 min-w-0">
                <div class="flex items-center gap-2 min-w-0">
                  <IosTile color="blue" icon={HardDrive} size={13} compact solid />
                  <div class="min-w-0">
                    <div class="font-bold text-[11.5px] leading-tight truncate">سقف حجم</div>
                    <div class="text-[10px] text-[var(--text-secondary)]">مگابایت (MB)</div>
                  </div>
                </div>
                <div dir="ltr" class="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="کاهش حجم"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ free_max_file_mb: Math.max(10, (settings.free_max_file_mb || 50) - 10) });
                    }}
                    class="w-7 h-7 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center shrink-0 active:scale-90 transition"
                  >
                    <Minus size={12} />
                  </button>
                  <input
                    type="number"
                    min={10}
                    max={4000}
                    dir="ltr"
                    value={settings.free_max_file_mb}
                    onInput={(e) => {
                      const val = (e.target as HTMLInputElement).value;
                      if (val === "") return;
                      const n = Number(val);
                      if (!Number.isNaN(n)) onPatch({ free_max_file_mb: n });
                    }}
                    onBlur={(e) => {
                      const n = Math.min(4000, Math.max(10, Number((e.target as HTMLInputElement).value) || 50));
                      onPatch({ free_max_file_mb: n });
                    }}
                    class="input-base flex-1 min-w-0 py-1 px-1 text-center font-mono font-extrabold text-[13.5px] tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label="افزایش حجم"
                    onClick={() => {
                      hapticImpact("light");
                      onPatch({ free_max_file_mb: Math.min(4000, (settings.free_max_file_mb || 50) + 10) });
                    }}
                    class="w-7 h-7 rounded-xl border border-[var(--border-subtle)] bg-transparent flex items-center justify-center shrink-0 active:scale-90 transition"
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            </div>

            {/* Custom Quality Picker Trigger Row */}
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setQualityModalOpen(true);
              }}
              class="w-full py-3 flex items-center justify-between gap-2.5 text-start transition active:opacity-80"
            >
              <div class="flex items-center gap-2.5 min-w-0 flex-1">
                <IosTile color={selectedQuality.color || "cyan"} icon={Film} size={14} compact solid />
                <div class="min-w-0 flex-1">
                  <div class="font-bold text-xs leading-tight">سقف کیفیت مجاز رایگان</div>
                  <div class="text-[10.5px] text-[var(--text-secondary)] truncate mt-0.5">
                    {selectedQuality.description}
                  </div>
                </div>
              </div>
              <span
                dir="ltr"
                class="badge-accent px-2.5 py-1 rounded-xl font-mono font-extrabold text-[11px] inline-flex items-center gap-1 shrink-0"
              >
                <span>{selectedQuality.label}</span>
                <ChevronDown size={13} />
              </span>
            </button>

            {/* Capabilities Toggles */}
            <div class="pt-2.5 space-y-1">
              <div class="text-[10.5px] font-bold text-[var(--text-secondary)]">
                قابلیت‌های عمومی ربات
              </div>
              <div class="divide-y divide-[var(--border-subtle)]">
                <IosToggleRow
                  flat
                  icon={Users}
                  color="blue"
                  title="پشتیبانی از دانلود در گروه‌ها"
                  subtitle="استفاده از ربات در گروه‌های مجاز"
                  checked={settings.group_mode_enabled}
                  onToggle={() => onPatch({ group_mode_enabled: !settings.group_mode_enabled })}
                />
                <IosToggleRow
                  flat
                  icon={ShieldAlert}
                  color="pink"
                  title="بخش محتوای بزرگسالان (+18)"
                  subtitle="نیازمند تایید سن قانونی کاربر"
                  checked={settings.adult_enabled}
                  onToggle={() => onPatch({ adult_enabled: !settings.adult_enabled })}
                />
              </div>
            </div>

            {/* Free Tier Allowed Platforms */}
            <div class="pt-2.5 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10.5px] font-bold text-[var(--text-secondary)]">
                  سرویس‌های مجاز کاربران رایگان
                </span>
                <span class="badge-muted px-2 py-0.5 rounded-full text-[9.5px] font-bold">
                  {(settings.free_allowed_platforms || []).length === 0
                    ? "همه سرویس‌ها"
                    : `${(settings.free_allowed_platforms || []).length} سرویس`}
                </span>
              </div>
              <div dir="ltr" class="flex flex-wrap gap-1.5">
                {providers.map((p) => {
                  const list = settings.free_allowed_platforms || [];
                  const active = list.includes(p.platform_id);
                  return (
                    <button
                      key={p.platform_id}
                      type="button"
                      onClick={() => {
                        const next = active ? list.filter((x) => x !== p.platform_id) : [...list, p.platform_id];
                        onPatch({ free_allowed_platforms: next });
                      }}
                      class={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold transition ${
                        active ? "badge-accent border border-[var(--accent-border)]" : "badge-muted"
                      }`}
                    >
                      {p.platform_id}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Telegram Forum Topics & Backups */}
      {(mode === "all" || mode === "general") && matchesSearch("تاپیک topic سوپرگروه فیش سفارش پشتیبانی هشدار بکاپ گزارش کریپتو خطا پیامک آرشیو") && (
        <AccordionGroup
          title="شناسه تاپیک‌های تلگرام"
          subtitle="تفکیک پیام‌های مدیریتی با تست آنی"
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
                flat
              title="حذف خودکار گزارش قبلی"
              subtitle="حذف گزارش قبلی پس از ارسال جدید"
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
                  تعداد نگهداری بکاپ چرخشی در تلگرام (1 تا 20)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  dir="ltr"
                  value={settings.backup_keep_count}
                  onInput={(e) => {
                    const val = (e.target as HTMLInputElement).value;
                    if (val === "") return;
                    const n = Number(val);
                    if (!Number.isNaN(n)) onPatch({ backup_keep_count: n });
                  }}
                  onBlur={(e) => {
                    const n = Math.min(20, Math.max(1, Number((e.target as HTMLInputElement).value) || 5));
                    onPatch({ backup_keep_count: n });
                  }}
                  class="input-base py-2 text-[11px] font-mono"
                />
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 3. Logo & Brand Identity */}
      {(mode === "all" || mode === "general") && matchesSearch("لوگو logo برند فروشگاه فاکتور شرکت نام app_name") && (
        <AccordionGroup
          title="لوگو و هویت برند فروشگاه"
          subtitle="لوگو و نام برند در مینی‌اپ و رسید"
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
                  <label class="btn-teal-action px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload size={13} />
                    <span>{uploadingLogo ? "در حال آپلود..." : "آپلود فایل لوگو"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      class="hidden"
                      disabled={uploadingLogo}
                      onChange={(e) => {
                        const input = e.target as HTMLInputElement;
                        const f = input.files?.[0];
                        input.value = "";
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
      {(mode === "all" || mode === "general") && matchesSearch("بنر نگهداری اختلال سرویس پلتفرم banner maintenance") && (
        <AccordionGroup
          title="بنر هوشمند نگهداری سرویس‌ها"
          subtitle="اعلان اختلال برای سرویس‌ها یا کل ربات"
          color="amber"
          icon={AlertTriangle}
          open={openBox === "banner"}
          onToggle={() => onToggleBox("banner")}
        >
          <div class="space-y-3 text-xs">
            <div class="space-y-1.5 pb-1">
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
      {(mode === "all" || mode === "infra") && matchesSearch("ادمین دسترسی نقش rbac متریک prometheus metrics لاگ بکاپ restore") && (
        <AccordionGroup
          title="تیم ادمین‌ها، متریک و بازیابی بکاپ"
          subtitle="نقش ادمین، توکن metrics و بکاپ"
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
                      onClick={() => {
                        setNewSubAdminId("");
                        setRbacModalRole(role.id);
                      }}
                      class="rounded-2xl border border-[var(--border-subtle)] p-2.5 flex flex-col items-center gap-1.5 transition active:scale-95"
                    >
                      <IosTile color={role.color} icon={Icon} size={15} />
                      <span class="font-bold text-[11px]">{role.title}</span>
                    </button>
                  );
                })}
              </div>

              {subAdminEntries.length === 0 ? (
                <div class="py-2.5 text-center text-[11px] text-[var(--text-secondary)] border-t border-[var(--border-subtle)]">
                  ادمین فرعی تعریف نشده است
                </div>
              ) : (
                <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                  {subAdminEntries.map(([tid, role]) => (
                    <div key={tid} class="py-2.5 last:pb-0 flex items-center justify-between gap-2">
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
                onClick={openAuditExplorer}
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
      {(mode === "all" || mode === "infra") && matchesSearch("پروکسی warp opera psiphon windscribe nordvpn hideme hide.me gluetun cobalt piped canary هوش مصنوعی whisper llm audd shazam") && (
        <AccordionGroup
          title="تونل‌های ضدتحریم و کلیدهای هوش مصنوعی"
          subtitle="پراکسی کمکی، هشدار و کلیدهای AI"
          color="cyan"
          icon={Globe}
          open={openBox === "infra_ai"}
          onToggle={() => onToggleBox("infra_ai")}
        >
          <div class="space-y-4 text-xs">
            <div class="space-y-2.5">
              <div class="flex items-center gap-2 font-extrabold text-[11.5px] text-[var(--accent)]">
                <IosTile color="cyan" icon={Globe} size={12} compact solid />
                <span>تونل‌های پشتیبان و ضدتحریم (Proxy Fallback)</span>
              </div>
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
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Windscribe Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.windscribe_proxy_url}
                      onInput={(e) => onPatch({ windscribe_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="http://windscribe:8888"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">NordVPN Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.nordvpn_proxy_url}
                      onInput={(e) => onPatch({ nordvpn_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="http://nordvpn:8888"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Hide.me 1 Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.hideme_proxy_url}
                      onInput={(e) => onPatch({ hideme_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="socks5://hideme:1080"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Hide.me 2 Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.hideme2_proxy_url}
                      onInput={(e) => onPatch({ hideme2_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="socks5://hideme-2:1080"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Lantern Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.lantern_proxy_url}
                      onInput={(e) => onPatch({ lantern_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="socks5://lantern:1080"
                      class="input-base py-1.5 text-[11px] font-mono text-start"
                    />
                  </div>
                  <div>
                    <label class="text-[10.5px] text-[var(--text-secondary)] block mb-0.5">Geph5 Proxy URL</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.geph_proxy_url}
                      onInput={(e) => onPatch({ geph_proxy_url: (e.target as HTMLInputElement).value })}
                      placeholder="socks5://geph:9909"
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
                      onInput={(e) => {
                        const val = (e.target as HTMLInputElement).value;
                        if (val === "") return;
                        const n = Number(val);
                        if (!Number.isNaN(n)) onPatch({ proxy_cooldown_seconds: n });
                      }}
                      onBlur={(e) => {
                        const n = Math.min(7200, Math.max(30, Number((e.target as HTMLInputElement).value) || 300));
                        onPatch({ proxy_cooldown_seconds: n });
                      }}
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
              <div class="pt-1 border-t border-[var(--border-subtle)]">
                <IosToggleRow
                  flat
                  icon={AlertTriangle}
                  color="amber"
                  title="هشدار ساعتی خودکار Canary در تاپیک Alerts"
                  checked={settings.canary_alerts_enabled}
                  onToggle={() => onPatch({ canary_alerts_enabled: !settings.canary_alerts_enabled })}
                />
              </div>
            </div>

            <div class="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div class="flex items-center gap-2 font-extrabold text-[11.5px] text-status-info">
                <IosTile color="violet" icon={Sparkles} size={12} compact solid />
                <span>کلیدهای ابزارهای هوشمند (Pro AI Suite)</span>
              </div>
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

      <GeneralSettingsModals
        settings={settings}
        onPatch={onPatch}
        accessMode={accessMode}
        onPatchAccessPolicy={onPatchAccessPolicy}
        accessModalOpen={accessModalOpen}
        setAccessModalOpen={setAccessModalOpen}
        waitlist={waitlist}
        adminInvites={adminInvites}
        inviteBusy={inviteBusy}
        setInviteBusy={setInviteBusy}
        inviteMaxUses={inviteMaxUses}
        setInviteMaxUses={setInviteMaxUses}
        waitlistBusyId={waitlistBusyId}
        setWaitlistBusyId={setWaitlistBusyId}
        tzModalOpen={tzModalOpen}
        setTzModalOpen={setTzModalOpen}
        timezoneOptions={TIMEZONE_OPTIONS}
        qualityModalOpen={qualityModalOpen}
        setQualityModalOpen={setQualityModalOpen}
        qualityOptions={QUALITY_OPTIONS}
        selectedQualityValue={selectedQuality.value}
        sponsorModalOpen={sponsorModalOpen}
        setSponsorModalOpen={setSponsorModalOpen}
        sponsorTitle={sponsorTitle}
        setSponsorTitle={setSponsorTitle}
        sponsorChat={sponsorChat}
        setSponsorChat={setSponsorChat}
        sponsorLink={sponsorLink}
        setSponsorLink={setSponsorLink}
        sponsorBusy={sponsorBusy}
        setSponsorBusy={setSponsorBusy}
        onAddSponsor={handleAddSponsor}
        confirmSponsor={confirmSponsor}
        setConfirmSponsor={setConfirmSponsor}
        bannerModalOpen={bannerModalOpen}
        setBannerModalOpen={setBannerModalOpen}
        providers={providers}
        onTogglePlatformTarget={togglePlatformTarget}
        rbacModalRole={rbacModalRole}
        setRbacModalRole={setRbacModalRole}
        roleMeta={ROLE_META}
        newSubAdminId={newSubAdminId}
        setNewSubAdminId={setNewSubAdminId}
        onAddSubAdmin={addSubAdmin}
        backupModalOpen={backupModalOpen}
        setBackupModalOpen={setBackupModalOpen}
        auditModalOpen={auditModalOpen}
        setAuditModalOpen={setAuditModalOpen}
        liveAuditLogs={liveAuditLogs}
        auditQuery={auditQuery}
        setAuditQuery={setAuditQuery}
        auditBusy={auditBusy}
        onReload={onReload}
        onNotify={onNotify}
      />
    </div>
  );
}

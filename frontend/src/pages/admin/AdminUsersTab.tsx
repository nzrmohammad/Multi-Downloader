import { useMemo, useState } from "preact/hooks";
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Handshake,
  Megaphone,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
  Wallet,
  Zap,
} from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import {
  UserBanConfirmModal,
  UserBulkModal,
  UserCreateModal,
  UserDeleteConfirmModal,
  UserDirectMessageModal,
  UserDossierModal,
  UserDownloadsModal,
  UserQuotaModal,
  UserWalletModal,
} from "../../components/admin/AdminUserModals";
import { IosTile } from "../../components/IosTile";
import { SearchPillInput } from "../../components/SearchPillInput";
import { api } from "../../lib/api";
import { fmtBytes, fmtJalaliShortDate, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { SponsorItem } from "../../types";
import type { AdminPlan, AdminUser } from "./adminTypes";

interface Props {
  lang: Lang;
  sponsors: SponsorItem[];
  users: AdminUser[];
  plans: AdminPlan[];
  userSearch: string;
  onUserSearchChange: (q: string) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type StatusFilter = "all" | "active" | "expiring" | "free" | "banned";
type SortMode = "default" | "most_used" | "nearest_expiry" | "highest_balance";
type ExtraGroup = "broadcast" | "sponsors" | null;

const PAGE_SIZE = 10;

export function AdminUsersTab({
  lang,
  sponsors,
  users,
  plans,
  userSearch,
  onUserSearchChange,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("default");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [page, setPage] = useState(1);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Modals state
  const [dossierUser, setDossierUser] = useState<AdminUser | null>(null);
  const [walletUser, setWalletUser] = useState<AdminUser | null>(null);
  const [quotaUser, setQuotaUser] = useState<AdminUser | null>(null);
  const [downloadsUser, setDownloadsUser] = useState<AdminUser | null>(null);
  const [banUser, setBanUser] = useState<AdminUser | null>(null);
  const [deleteUser, setDeleteUser] = useState<AdminUser | null>(null);
  const [msgUser, setMsgUser] = useState<AdminUser | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Operational tools
  const [extraGroup, setExtraGroup] = useState<ExtraGroup>(null);
  const [broadcastText, setBroadcastText] = useState("");
  const [sponsorTitle, setSponsorTitle] = useState("");
  const [sponsorChat, setSponsorChat] = useState("");
  const [sponsorLink, setSponsorLink] = useState("");

  const q = userSearch.trim().toLowerCase();

  const planCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const u of users) {
      const slug = u.plan_slug || "free";
      map[slug] = (map[slug] || 0) + 1;
    }
    return map;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const list = users.filter((u) => {
      if (q) {
        const hay = `${u.full_name || ""} ${u.username || ""} ${u.telegram_id} ${u.phone_number || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === "banned" && !u.is_banned) return false;
      if (statusFilter === "active" && (u.is_banned || !u.is_paid)) return false;
      if (statusFilter === "expiring" && u.status_tag !== "expiring") return false;
      if (statusFilter === "free" && (u.is_banned || u.is_paid)) return false;
      if (planFilter !== "all" && (u.plan_slug || "free") !== planFilter) return false;
      return true;
    });

    if (sortMode === "most_used") {
      return [...list].sort((a, b) => (b.total_bytes || 0) - (a.total_bytes || 0) || (b.total_downloads || 0) - (a.total_downloads || 0));
    }
    if (sortMode === "nearest_expiry") {
      return [...list].sort((a, b) => {
        const da = a.days_left ?? 99999;
        const db = b.days_left ?? 99999;
        return da - db;
      });
    }
    if (sortMode === "highest_balance") {
      return [...list].sort((a, b) => b.balance - a.balance);
    }
    return list;
  }, [users, q, statusFilter, planFilter, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function toggleSelected(tgId: number) {
    setSelectedIds((prev) => (prev.includes(tgId) ? prev.filter((id) => id !== tgId) : [...prev, tgId]));
  }

  function openBulkAction() {
    hapticImpact("light");
    if (!selectMode || selectedIds.length === 0) {
      setSelectedIds(filteredUsers.map((u) => u.telegram_id));
    }
    setBulkOpen(true);
  }

  return (
    <div class="space-y-2.5">
      {/* 1. Search Input */}
      <SearchPillInput
        value={userSearch}
        onInput={(val) => {
          onUserSearchChange(val);
          setPage(1);
        }}
        placeholder="جستجوی کاربر (نام، نام کاربری یا شناسه)..."
        surface="glass"
      />

      {/* 2. Top 3-Button Row (+ کاربر جدید | عملیات گروهی | انتخاب) */}
      <div class="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setCreateOpen(true);
          }}
          class="glass-card rounded-full py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1"
        >
          <UserPlus size={13} class="text-[var(--accent)]" />
          <span>کاربر جدید</span>
        </button>

        <button
          type="button"
          onClick={openBulkAction}
          class="glass-card rounded-full py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1"
        >
          <Zap size={13} class="text-status-warning" />
          <span>عملیات گروهی</span>
        </button>

        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSelectMode((v) => {
              if (v) setSelectedIds([]);
              return !v;
            });
          }}
          class={`rounded-full py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1 ${
            selectMode ? "badge-success" : "glass-card"
          }`}
        >
          <CheckCircle2 size={13} />
          <span>{selectMode ? `انتخاب (${selectedIds.length})` : "انتخاب"}</span>
        </button>
      </div>

      {/* 3. Status Filter Strip */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: "all", label: "همه کاربران" },
          { id: "active", label: "اشتراک فعال", dot: "bg-status-success" },
          { id: "expiring", label: "رو به اتمام", dot: "bg-status-warning" },
          { id: "free", label: "رایگان / منقضی", dot: "bg-[var(--text-secondary)]" },
          { id: "banned", label: "مسدودشده", dot: "bg-status-danger" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setStatusFilter(item.id as StatusFilter);
              setPage(1);
            }}
            class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              statusFilter === item.id ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
            }`}
          >
            {item.dot && <span class={`w-1.5 h-1.5 rounded-full ${item.dot}`} />}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* 4. Sort Filter Strip */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: "default", label: "پیش‌فرض" },
          { id: "most_used", label: "بیشترین مصرف" },
          { id: "nearest_expiry", label: "نزدیک‌ترین انقضا" },
          { id: "highest_balance", label: "بیشترین موجودی" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSortMode(item.id as SortMode);
              setPage(1);
            }}
            class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 ${
              sortMode === item.id ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 5. Plan Filter Strip */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => {
            setPlanFilter("all");
            setPage(1);
          }}
          class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 ${
            planFilter === "all" ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
          }`}
        >
          همه پلن‌ها ({users.length})
        </button>
        {plans.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => {
              setPlanFilter(pl.slug);
              setPage(1);
            }}
            class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
              planFilter === pl.slug ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
            }`}
          >
            <span>{pl.name_fa}</span>
            <span class="opacity-80 tabular-nums">{planCounts[pl.slug] || 0}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setPlanFilter("free");
            setPage(1);
          }}
          class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
            planFilter === "free" ? "btn-primary w-auto" : "glass-card text-[var(--text-secondary)]"
          }`}
        >
          <span>رایگان</span>
          <span class="opacity-80 tabular-nums">{planCounts.free || 0}</span>
        </button>
      </div>

      {selectMode && (
        <div class="glass-card rounded-2xl px-3 py-2 flex items-center justify-between text-[11px]">
          <span class="font-bold">{selectedIds.length} کاربر انتخاب شده</span>
          <button
            type="button"
            onClick={() =>
              setSelectedIds(
                selectedIds.length === filteredUsers.length ? [] : filteredUsers.map((u) => u.telegram_id),
              )
            }
            class="text-[var(--accent)] font-bold"
          >
            {selectedIds.length === filteredUsers.length ? "لغو همه" : "انتخاب همه"}
          </button>
        </div>
      )}

      {/* 6. Remnabot-Style User Cards */}
      {pageItems.length === 0 ? (
        <div class="glass-card rounded-3xl p-6 text-center text-xs text-[var(--text-secondary)]">
          کاربری با این فیلتر یافت نشد.
        </div>
      ) : (
        <div class="space-y-2.5">
          {pageItems.map((u) => {
            const isSelected = selectedIds.includes(u.telegram_id);
            const quotaMax = Math.max(1, u.daily_quota || 1);
            const used = u.used_today || 0;
            const pct = (u.daily_quota || 0) > 0 ? Math.min(100, Math.round((used / quotaMax) * 100)) : 0;
            const pctTone = pct >= 85 ? "badge-danger" : pct >= 60 ? "badge-warning" : "badge-success";
            const fillColor =
              pct >= 85 ? "var(--status-danger)" : pct >= 60 ? "var(--status-warning)" : "var(--accent)";
            const dotClass = u.is_banned
              ? "bg-status-danger"
              : u.status_tag === "expiring"
                ? "bg-status-warning"
                : u.is_paid
                  ? "bg-status-success"
                  : "bg-[var(--text-secondary)]";

            return (
              <div
                key={u.telegram_id}
                class={`glass-card rounded-3xl p-3 space-y-2.5 transition ${
                  isSelected ? "border-[var(--accent)]" : ""
                }`}
              >
                {/* Header */}
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2.5 min-w-0 flex-1">
                    {selectMode && (
                      <button
                        type="button"
                        onClick={() => toggleSelected(u.telegram_id)}
                        class={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                          isSelected ? "btn-primary p-0" : "inset-box"
                        }`}
                      >
                        {isSelected && <Check size={12} />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setDossierUser(u);
                      }}
                      class="relative w-9 h-9 rounded-full ios-tile-indigo flex items-center justify-center font-extrabold text-xs text-[var(--text-on-accent)] shrink-0"
                    >
                      {(u.full_name || u.username || "U").slice(0, 1).toUpperCase()}
                      <span
                        class={`w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -end-0.5 border border-[var(--bg-surface)] ${dotClass}`}
                      />
                    </button>

                    <div class="min-w-0 flex-1">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            hapticImpact("light");
                            setDossierUser(u);
                          }}
                          class="font-bold text-xs truncate hover:text-[var(--accent)]"
                        >
                          {u.full_name || u.username || `#${u.telegram_id}`}
                        </button>

                        {u.is_paid && (
                          <span class="badge-success px-1.5 py-0.5 rounded-md text-[9.5px] font-bold">
                            {u.plan_name}
                          </span>
                        )}

                        {(u.commission_percent || 0) > 0 && (u.invited_count || 0) > 0 && (
                          <span class="badge-info px-1.5 py-0.5 rounded-md text-[9.5px] font-bold inline-flex items-center gap-0.5">
                            <Handshake size={10} />
                            <span>معرف {u.commission_percent}%</span>
                          </span>
                        )}
                      </div>
                      <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate text-start mt-0.5">
                        {u.username ? `@${u.username} · ` : ""}#{u.telegram_id}
                      </div>
                    </div>
                  </div>

                  <div class="text-end shrink-0 tabular-nums">
                    <div class="font-extrabold text-xs text-status-success">{fmtToman(u.balance)}</div>
                    <div class="text-[9.5px] text-[var(--text-secondary)]">تومان</div>
                  </div>
                </div>

                {/* Quota / Subscription Box */}
                {u.is_paid ? (
                  <div class="inset-box p-2.5 space-y-2">
                    <div class="flex items-center justify-between gap-2 text-[10.5px]">
                      <span class={`px-2 py-0.5 rounded-md font-bold tabular-nums ${pctTone}`}>{pct}%</span>
                      <span class="text-[var(--text-secondary)] tabular-nums">
                        امروز: {used} از {(u.daily_quota || 0) === 0 ? "نامحدود" : u.daily_quota} ·{" "}
                        {fmtBytes(u.total_bytes || 0)}
                      </span>
                    </div>

                    <div class="h-1.5 rounded-full bg-[var(--gauge-track)] overflow-hidden">
                      <div class="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: fillColor }} />
                    </div>

                    <div class="grid grid-cols-2 gap-2">
                      <div class="glass-card rounded-xl p-2 flex items-center justify-between gap-1.5">
                        <div class="min-w-0">
                          <div class="text-[9.5px] text-[var(--text-secondary)]">سهمیه باقی‌مانده</div>
                          <div class="text-[10.5px] font-bold text-[var(--accent)] tabular-nums truncate">
                            {(u.daily_quota || 0) === 0
                              ? "نامحدود"
                              : `${Math.max(0, (u.daily_quota || 0) - used) + (u.extra_quota_balance || 0)} دانلود`}
                          </div>
                        </div>
                        <IosTile color="amber" icon={Zap} size={11} compact />
                      </div>

                      <div class="glass-card rounded-xl p-2 flex items-center justify-between gap-1.5">
                        <div class="min-w-0">
                          <div dir="ltr" class="text-[9.5px] text-[var(--text-secondary)] text-end tabular-nums">
                            {u.expires_at ? `تا ${fmtJalaliShortDate(u.expires_at)}` : "نامحدود"}
                          </div>
                          <div class="text-[10.5px] font-bold text-status-success tabular-nums truncate">
                            {u.days_left != null ? `${u.days_left} روز اعتبار` : "دائمی"}
                          </div>
                        </div>
                        <IosTile color="cyan" icon={Clock} size={11} compact />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div class="empty-state-dashed py-2 px-3 text-center text-[10.5px] text-[var(--text-secondary)]">
                    • فاقد اشتراک فعال در پنل ({u.total_downloads || 0} دانلود · {fmtBytes(u.total_bytes || 0)})
                  </div>
                )}

                {/* 2x3 Action Grid */}
                <div class="grid grid-cols-3 gap-1.5 text-[10.5px] font-bold">
                  <button
                    type="button"
                    onClick={() => setQuotaUser(u)}
                    class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1"
                  >
                    <SlidersHorizontal size={12} class="text-[var(--accent)]" />
                    <span class="truncate">سهمیه و تمدید</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWalletUser(u)}
                    class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-success"
                  >
                    <Wallet size={12} />
                    <span>موجودی</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDownloadsUser(u)}
                    class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-[var(--accent)]"
                  >
                    <Activity size={12} />
                    <span class="truncate">دانلودها</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMsgUser(u)}
                    class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-info"
                  >
                    <Send size={12} />
                    <span>ارسال پیام</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBanUser(u)}
                    class={`inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 ${
                      u.is_banned ? "text-status-success" : "text-status-warning"
                    }`}
                  >
                    <Ban size={12} />
                    <span>{u.is_banned ? "رفع مسدودی" : "مسدود"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteUser(u)}
                    class="inset-box py-1.5 px-2 rounded-xl flex items-center justify-center gap-1 text-status-danger"
                  >
                    <Trash2 size={12} />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 7. Pagination Footer */}
      {filteredUsers.length > 0 && (
        <div class="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            class="glass-card w-9 h-9 rounded-xl flex items-center justify-center disabled:opacity-40"
            aria-label="Prev"
          >
            <ChevronRight size={15} />
          </button>
          <span class="text-[11px] text-[var(--text-secondary)] font-bold tabular-nums">
            صفحه {safePage} از {totalPages} ({filteredUsers.length} کاربر)
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            class="glass-card w-9 h-9 rounded-xl flex items-center justify-center disabled:opacity-40"
            aria-label="Next"
          >
            <ChevronLeft size={15} />
          </button>
        </div>
      )}

      {/* 8. Compact Operational Accordions (Winback Broadcast & Sponsors) */}
      <div class="space-y-2 pt-1">
        <AccordionGroup
          title={t("admin_broadcast_title")}
          subtitle="ارسال همگانی و کمپین بازگشت کاربران منقضی"
          color="amber"
          icon={Megaphone}
          open={extraGroup === "broadcast"}
          onToggle={() => setExtraGroup((prev) => (prev === "broadcast" ? null : "broadcast"))}
        >
          <div class="space-y-2">
            <textarea
              rows={3}
              value={broadcastText}
              onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
              placeholder={t("admin_broadcast_ph")}
              class="input-base rounded-2xl"
            />
            <button
              type="button"
              onClick={async () => {
                if (!broadcastText.trim()) return;
                const res = await api.post<{ sent: number; failed: number }>("/api/admin/broadcast", {
                  text: broadcastText.trim(),
                });
                setBroadcastText("");
                onNotify(`📣 ارسال همگانی تمام شد: ${res.sent} موفق، ${res.failed} ناموفق`);
              }}
              class="btn-primary rounded-2xl py-2.5 text-xs"
            >
              {t("admin_broadcast_btn")}
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ sent: number }>("/api/admin/retention/run");
                onNotify(`💌 کمپین بازگشت کاربر اجرا شد (${res.sent} تخفیف ارسال شد).`);
              }}
              class="w-full py-2 rounded-2xl badge-warning font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles size={14} />
              <span>ارسال کد تخفیف Winback به منقضی‌شده‌ها</span>
            </button>
          </div>
        </AccordionGroup>

        <AccordionGroup
          title={t("admin_sponsors_title")}
          subtitle="کانال‌های عضویت اجباری و اسپانسر"
          badge={`${sponsors.length}`}
          badgeTone="success"
          color="green"
          icon={ShieldCheck}
          open={extraGroup === "sponsors"}
          onToggle={() => setExtraGroup((prev) => (prev === "sponsors" ? null : "sponsors"))}
        >
          <div class="space-y-2">
            {sponsors.map((sp) => (
              <div key={sp.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0 truncate">
                  <span class="font-bold">{sp.title}</span> ·{" "}
                  <code dir="ltr" class="text-[var(--text-secondary)]">{sp.chat_id}</code>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.del(`/api/admin/sponsors/${sp.id}`);
                    onReload();
                  }}
                  class="w-8 h-8 rounded-full badge-danger flex items-center justify-center shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <div class="grid grid-cols-3 gap-1.5 pt-1">
              <input
                type="text"
                value={sponsorTitle}
                onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
                placeholder="عنوان"
                class="input-base py-2 text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={sponsorChat}
                onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
                placeholder="@channel"
                class="input-base py-2 text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={sponsorLink}
                onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
                placeholder="https://t.me/..."
                class="input-base py-2 text-xs"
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
                onReload();
              }}
              class="btn-secondary w-full py-2 rounded-2xl text-xs flex items-center justify-center gap-1"
            >
              <Plus size={14} />
              <span>افزودن کانال اسپانسر</span>
            </button>
          </div>
        </AccordionGroup>
      </div>

      {/* All Remnabot-Style User Modals */}
      <UserDossierModal
        user={dossierUser}
        onClose={() => setDossierUser(null)}
        onOpenDelete={(target) => {
          setDossierUser(null);
          setDeleteUser(target);
        }}
        onOpenMessage={(target) => {
          setDossierUser(null);
          setMsgUser(target);
        }}
        onReload={onReload}
        onNotify={onNotify}
      />

      <UserWalletModal user={walletUser} onClose={() => setWalletUser(null)} onReload={onReload} onNotify={onNotify} />

      <UserQuotaModal
        user={quotaUser}
        plans={plans}
        onClose={() => setQuotaUser(null)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <UserDownloadsModal user={downloadsUser} onClose={() => setDownloadsUser(null)} />

      <UserBanConfirmModal user={banUser} onClose={() => setBanUser(null)} onReload={onReload} onNotify={onNotify} />

      <UserDeleteConfirmModal
        user={deleteUser}
        onClose={() => setDeleteUser(null)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <UserCreateModal
        open={createOpen}
        plans={plans}
        onClose={() => setCreateOpen(false)}
        onReload={onReload}
        onNotify={onNotify}
      />

      <UserBulkModal
        open={bulkOpen}
        targetIds={selectedIds}
        plans={plans}
        onClose={() => setBulkOpen(false)}
        onDone={() => {
          setSelectMode(false);
          setSelectedIds([]);
        }}
        onReload={onReload}
        onNotify={onNotify}
      />

      <UserDirectMessageModal user={msgUser} onClose={() => setMsgUser(null)} onNotify={onNotify} />
    </div>
  );
}

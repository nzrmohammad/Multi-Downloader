import { useMemo, useState } from "preact/hooks";
import { ProgressBar } from "../../components/ProgressBar";
import { EmptyState } from "../../components/EmptyState";
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Handshake,
  HardDrive,
  Send,
  SlidersHorizontal,
  Trash2,
  Wallet,
  Zap,
} from "lucide-preact";
import {
  UserBanConfirmModal,
  UserBulkModal,
  UserDeleteConfirmModal,
  UserDirectMessageModal,
  UserDossierModal,
  UserDownloadsModal,
  UserQuotaModal,
  UserWalletModal,
} from "../../components/admin/AdminUserModals";
import { UserAvatar } from "../../components/admin/UserAvatar";
import { IosTile } from "../../components/IosTile";
import { SearchPillInput } from "../../components/SearchPillInput";
import { SegmentedBar } from "../../components/settings/SettingControls";
import { api } from "../../lib/api";
import { fmtBytes, fmtJalaliShortDate, fmtToman } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import type { AdminPlan, AdminUser } from "./adminTypes";

interface Props {
  lang: Lang;
  users: AdminUser[];
  plans: AdminPlan[];
  userSearch: string;
  onUserSearchChange: (q: string) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type StatusFilter = "all" | "active" | "expiring" | "free" | "banned";
type SortMode = "default" | "most_used" | "nearest_expiry" | "highest_balance";

const PAGE_SIZE = 10;

export function AdminUsersTab({
  lang,
  users,
  plans,
  userSearch,
  onUserSearchChange,
  onReload,
  onNotify,
}: Props) {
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
  const [bulkOpen, setBulkOpen] = useState(false);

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

      {/* 2. Top 2-Button Row (عملیات گروهی | انتخاب) */}
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={openBulkAction}
          class="glass-card rounded-control py-2.5 px-3 text-body font-bold flex items-center justify-center gap-2 transition active:scale-95"
        >
          <IosTile color="amber" icon={Zap} size={13} compact solid />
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
          class={`rounded-control py-2.5 px-3 text-body font-bold flex items-center justify-center gap-2 transition active:scale-95 ${
            selectMode ? "badge-success shadow-sm" : "glass-card"
          }`}
        >
          <IosTile color={selectMode ? "green" : "blue"} icon={CheckCircle2} size={13} compact solid />
          <span>{selectMode ? `انتخاب (${selectedIds.length})` : "انتخاب چندتایی"}</span>
        </button>
      </div>

      {/* 3. Status Filter Strip */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: "all", label: "همه کاربران" },
          { id: "active", label: "اشتراک فعال", dot: "bg-status-success" },
          { id: "expiring", label: "رو به اتمام", dot: "bg-status-warning" },
          { id: "free", label: "رایگان / منقضی", dot: "bg-muted-dot" },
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
            class={`px-3 py-1.5 rounded-control text-meta font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition ${
              statusFilter === item.id
                ? "bg-accent-solid text-on-accent shadow-sm"
                : "glass-card text-secondary"
            }`}
          >
            {item.dot && <span class={`w-1.5 h-1.5 rounded-full ${item.dot}`} />}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* 4. Sort Segmented Control */}
      <SegmentedBar
        columns={4}
        options={[
          { id: "default" as const, label: "پیش‌فرض" },
          { id: "most_used" as const, label: "پرمصرف" },
          { id: "nearest_expiry" as const, label: "انقضا" },
          { id: "highest_balance" as const, label: "موجودی" },
        ]}
        value={sortMode}
        onChange={(next) => {
          setSortMode(next);
          setPage(1);
        }}
      />

      {/* 5. Plan Filter Strip */}
      <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => {
            setPlanFilter("all");
            setPage(1);
          }}
          class={`px-3 py-1 rounded-md text-meta font-bold whitespace-nowrap shrink-0 transition ${
            planFilter === "all" ? "badge-accent shadow-sm" : "inset-box text-secondary"
          }`}
        >
          همه بسته‌ها ({users.length})
        </button>
        {plans.map((pl) => (
          <button
            key={pl.id}
            type="button"
            onClick={() => {
              setPlanFilter(pl.slug);
              setPage(1);
            }}
            class={`px-3 py-1 rounded-md text-meta font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition ${
              planFilter === pl.slug ? "badge-accent shadow-sm" : "inset-box text-secondary"
            }`}
          >
            <span>{pl.name_fa}</span>
            <span class="opacity-75 tabular-nums">({planCounts[pl.slug] || 0})</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setPlanFilter("free");
            setPage(1);
          }}
          class={`px-3 py-1 rounded-md text-meta font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition ${
            planFilter === "free" ? "badge-accent shadow-sm" : "inset-box text-secondary"
          }`}
        >
          <span>رایگان</span>
          <span class="opacity-75 tabular-nums">({planCounts.free || 0})</span>
        </button>
      </div>

      {selectMode && (
        <div class="glass-card rounded-card px-3 py-2 flex items-center justify-between text-meta">
          <span class="font-bold">{selectedIds.length} کاربر انتخاب شده</span>
          <button
            type="button"
            onClick={() =>
              setSelectedIds(
                selectedIds.length === filteredUsers.length ? [] : filteredUsers.map((u) => u.telegram_id),
              )
            }
            class="text-accent font-bold"
          >
            {selectedIds.length === filteredUsers.length ? "لغو همه" : "انتخاب همه"}
          </button>
        </div>
      )}

      {/* 6. Remnabot-Style User Cards */}
      {pageItems.length === 0 ? (
        <EmptyState>
          کاربری با این فیلتر یافت نشد.
        </EmptyState>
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

            return (
              <div
                key={u.telegram_id}
                class={`glass-card rounded-card p-3.5 space-y-2.5 transition ${
                  isSelected ? "border-accent" : ""
                }`}
              >
                {/* Header: Avatar + Name on LEFT (LTR), Balance Pill on RIGHT */}
                <div dir="ltr" class="flex items-center justify-between gap-2.5">
                  <div class="flex items-center gap-2.5 min-w-0 flex-1">
                    {selectMode && (
                      <button
                        type="button"
                        onClick={() => toggleSelected(u.telegram_id)}
                        class={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition ${
                          isSelected ? "bg-accent-solid text-on-accent" : "inset-box"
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
                      class="shrink-0 rounded-full"
                    >
                      <UserAvatar tgId={u.telegram_id} name={u.full_name || u.username} sizeClass="w-10 h-10" />
                    </button>

                    <div class="min-w-0 flex-1 text-left">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            hapticImpact("light");
                            setDossierUser(u);
                          }}
                          dir="auto"
                          class="font-extrabold text-subhead truncate hover:text-accent"
                        >
                          {u.full_name || u.username || `#${u.telegram_id}`}
                        </button>
                        <span
                          class={`px-2 py-0.5 rounded-md text-badge font-bold ${
                            u.is_paid ? "badge-success" : "badge-muted"
                          }`}
                        >
                          {u.is_paid ? u.plan_name : "Free"}
                        </span>
                        {u.is_banned && (
                          <span dir="rtl" class="badge-danger px-2 py-0.5 rounded-md text-badge font-bold">
                            مسدود
                          </span>
                        )}
                        {(u.commission_percent || 0) > 0 && (u.invited_count || 0) > 0 && (
                          <span dir="rtl" class="badge-info px-1.5 py-0.5 rounded-md text-badge font-bold inline-flex items-center gap-0.5">
                            <Handshake size={10} />
                            <span>{u.commission_percent}%</span>
                          </span>
                        )}
                      </div>
                      <div class="text-meta text-secondary truncate mt-0.5 tabular-nums font-mono">
                        {u.username ? `@${u.username} · ` : ""}#{u.telegram_id}
                      </div>
                    </div>
                  </div>

                  <div dir="rtl" class="px-2.5 py-1.5 rounded-control badge-success text-center shrink-0 tabular-nums">
                    <div class="font-black text-body leading-tight">{fmtToman(u.balance, lang)}</div>
                    <div class="text-badge opacity-80 leading-tight">تومان</div>
                  </div>
                </div>

                {/* Quota / Subscription Strip (Clean flat divider, zero triple nesting) */}
                {u.is_paid ? (
                  <div class="pt-2.5 border-t border-subtle space-y-2">
                    <div class="flex items-center justify-between gap-2 text-meta">
                      <span class="text-secondary font-semibold tabular-nums">
                        امروز: {used} از {(u.daily_quota || 0) === 0 ? "نامحدود" : u.daily_quota} ·{" "}
                        <span dir="ltr">{fmtBytes(u.total_bytes || 0)}</span>
                      </span>
                      <span class={`px-2 py-0.5 rounded-md font-bold tabular-nums text-meta ${pctTone}`}>{pct}%</span>
                    </div>

                    <ProgressBar value={pct} size="sm" fillColor={fillColor} />

                    <div class="grid grid-cols-2 gap-2 pt-0.5">
                      <div class="flex items-center gap-2 min-w-0">
                        <IosTile color="amber" icon={Zap} size={12} compact solid />
                        <div class="min-w-0">
                          <div class="text-badge text-secondary">سهمیه باقی‌مانده</div>
                          <div class="text-body font-extrabold text-accent tabular-nums truncate">
                            {(u.daily_quota || 0) === 0
                              ? "نامحدود"
                              : `${Math.max(0, (u.daily_quota || 0) - used) + (u.extra_quota_balance || 0)} دانلود`}
                          </div>
                        </div>
                      </div>

                      <div class="flex items-center gap-2 min-w-0">
                        <IosTile color="cyan" icon={Clock} size={12} compact solid />
                        <div class="min-w-0">
                          <div dir="ltr" class="text-badge text-secondary text-end tabular-nums truncate">
                            {u.expires_at ? `تا ${fmtJalaliShortDate(u.expires_at, lang)}` : "نامحدود"}
                          </div>
                          <div class="text-body font-extrabold text-status-success tabular-nums truncate">
                            {u.days_left != null ? `${u.days_left} روز اعتبار` : "دائمی"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div class="pt-2.5 border-t border-subtle grid grid-cols-3 gap-2 text-center">
                    <div class="space-y-0.5">
                      <div class="text-badge text-secondary inline-flex items-center justify-center gap-1">
                        <Download size={11} class="text-accent" />
                        <span>کل دانلود</span>
                      </div>
                      <div class="text-body font-extrabold text-primary tabular-nums">
                        {u.total_downloads || 0}
                      </div>
                    </div>
                    <div class="space-y-0.5 border-x border-subtle px-1">
                      <div class="text-badge text-secondary inline-flex items-center justify-center gap-1">
                        <HardDrive size={11} class="text-status-info" />
                        <span>حجم مصرفی</span>
                      </div>
                      <div dir="ltr" class="text-body font-extrabold text-primary tabular-nums">
                        {fmtBytes(u.total_bytes || 0)}
                      </div>
                    </div>
                    <div class="space-y-0.5">
                      <div class="text-badge text-secondary inline-flex items-center justify-center gap-1">
                        <Zap size={11} class="text-status-warning" />
                        <span>مصرف امروز</span>
                      </div>
                      <div dir="ltr" class="text-body font-extrabold text-accent tabular-nums">
                        {used} / {(u.daily_quota || 0) === 0 ? "∞" : u.daily_quota}
                      </div>
                    </div>
                  </div>
                )}

                {/* Modern Color-Coded 2x3 Action Grid */}
                <div class="grid grid-cols-3 gap-1.5 text-meta font-bold pt-0.5">
                  <button
                    type="button"
                    onClick={() => setQuotaUser(u)}
                    class="badge-accent py-2 px-2 rounded-control flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <SlidersHorizontal size={12} />
                    <span class="truncate">سهمیه</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWalletUser(u)}
                    class="badge-success py-2 px-2 rounded-control flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <Wallet size={12} />
                    <span>موجودی</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDownloadsUser(u)}
                    class="badge-muted py-2 px-2 rounded-control flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <Activity size={12} />
                    <span class="truncate">دانلودها</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMsgUser(u)}
                    class="badge-info py-2 px-2 rounded-control flex items-center justify-center gap-1 transition active:scale-95"
                  >
                    <Send size={12} />
                    <span>پیام</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBanUser(u)}
                    class={`${
                      u.is_banned ? "badge-success" : "badge-warning"
                    } py-2 px-2 rounded-control flex items-center justify-center gap-1 transition active:scale-95`}
                  >
                    <Ban size={12} />
                    <span>{u.is_banned ? "رفع مسدودی" : "مسدود"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteUser(u)}
                    class="btn-danger py-2 px-2 text-meta"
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

      {/* 7. Pagination Footer (shown only when exceeding PAGE_SIZE) */}
      {totalPages > 1 && (
        <div class="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            class="glass-card btn-icon-lg-round disabled:opacity-40 transition active:scale-95"
            aria-label="Prev"
          >
            <ChevronRight size={15} />
          </button>
          <span class="px-3 py-1 rounded-control glass-card text-meta font-bold tabular-nums">
            صفحه {safePage} از {totalPages} ({filteredUsers.length} کاربر)
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            class="glass-card btn-icon-lg-round disabled:opacity-40 transition active:scale-95"
            aria-label="Next"
          >
            <ChevronLeft size={15} />
          </button>
        </div>
      )}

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

      <UserBulkModal
        open={bulkOpen}
        targetIds={selectedIds}
        plans={plans}
        onClose={() => {
          setBulkOpen(false);
          if (!selectMode) setSelectedIds([]);
        }}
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

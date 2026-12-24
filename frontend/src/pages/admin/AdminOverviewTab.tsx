import { useState } from "preact/hooks";
import { StatusDot } from "../../components/StatusDot";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Cog,
  Coins,
  Cpu,
  CreditCard,
  Crown,
  FileSpreadsheet,
  Globe,
  Megaphone,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-preact";
import {
  AreaTrendChart,
  ChartEmptyState,
  DashboardChartCard,
  DonutShareChart,
  DualTrendChart,
  PlatformLogoBarChart,
  VerticalBarChart,
} from "../../components/admin/DashboardCharts";
import { SegmentedBar } from "../../components/settings/SettingControls";
import { BroadcastModal } from "../../components/admin/BroadcastModal";
import { AdminAiCostCard } from "../../components/admin/overview/AdminAiCostCard";
import { AdminResellerBrandCard } from "../../components/admin/overview/AdminResellerBrandCard";
import { OverviewServerTab } from "../../components/admin/overview/OverviewServerTab";
import { IosTile, type IosTileColor } from "../../components/IosTile";
import { PlatformBrandTile } from "../../components/PlatformThumb";
import { api } from "../../lib/api";
import { deliverAdminCsv } from "../../lib/download";
import { fmtBytes, fmtCompactGb, fmtCompactToman, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import { JOB_STATUS_LABELS } from "./adminTypes";
import type {
  AdminAnalytics,
  AdminDashboardAnalytics,
  AdminDetailedReport,
  AdminOverview,
  AdminQueueJobItem,
  ServerTelemetry,
} from "../../types";

interface Props {
  lang: Lang;
  adminRole?: "superadmin" | "finance" | "support" | null;
  data: AdminOverview;
  telemetry: ServerTelemetry | null;
  analytics: AdminAnalytics | null;
  dashboard: AdminDashboardAnalytics | null;
  detailedReport: AdminDetailedReport | null;
  queueJobs: AdminQueueJobItem[];
  queueActiveCount: number;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type DashSubtab = "sales" | "retention" | "traffic" | "server";
type ConsumerWindow = "daily" | "night" | "days_7" | "days_30";

const DASH_TABS: { id: DashSubtab; label: string; icon: typeof Coins; color: IosTileColor }[] = [
  { id: "sales", label: "فروش", icon: Coins, color: "green" },
  { id: "retention", label: "کاربران", icon: Users, color: "blue" },
  { id: "traffic", label: "ترافیک", icon: Globe, color: "violet" },
  { id: "server", label: "سرور", icon: Cpu, color: "cyan" },
];

const CONSUMER_WINDOWS: { id: ConsumerWindow; label: string }[] = [
  { id: "daily", label: "روزانه" },
  { id: "night", label: "شبانه" },
  { id: "days_7", label: "7 روز" },
  { id: "days_30", label: "30 روز" },
];

export function AdminOverviewTab({
  lang,
  adminRole,
  data,
  telemetry,
  analytics,
  dashboard,
  detailedReport,
  queueJobs,
  queueActiveCount,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const isSuperAdmin = !adminRole || adminRole === "superadmin";
  const [dashTab, setDashTab] = useState<DashSubtab>("sales");
  const [peakDay, setPeakDay] = useState<"today" | "yesterday">("today");
  const [consumerWin, setConsumerWin] = useState<ConsumerWindow>("daily");
  const [selectedPlatBar, setSelectedPlatBar] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const ramPct =
    telemetry && telemetry.ram_total_mb > 0
      ? Math.min(100, Math.round((telemetry.ram_used_mb / telemetry.ram_total_mb) * 100))
      : 0;
  const healthyCount = data.providers.filter(
    (p) => p.is_enabled && (!p.health_status || p.health_status === "healthy"),
  ).length;

  const kpis = dashboard?.kpis;
  const sales7Total = (dashboard?.sales_7d || []).reduce((s, x) => s + x.amount, 0);
  const sales30Total = (dashboard?.sales_30d || []).reduce((s, x) => s + x.amount, 0);
  const traffic7Total = (dashboard?.traffic_7d || []).reduce((s, x) => s + x.bytes, 0);

  const peakSeries = peakDay === "today" ? dashboard?.peak_hours.today || [] : dashboard?.peak_hours.yesterday || [];
  const peakLabel =
    peakDay === "today" ? dashboard?.peak_hours.peak_today || "--:--" : dashboard?.peak_hours.peak_yesterday || "--:--";
  const consumers = dashboard?.top_consumers[consumerWin] || [];

  async function syncAllData() {
    setSyncing(true);
    hapticImpact("medium");
    try {
      await api.post("/api/admin/ops/sync-dashboard");
      await onReload();
      hapticNotify("success");
      onNotify("✅ کش و آمار داشبورد به‌روزرسانی شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div class="space-y-3">
      {/* 3x2 Executive KPI Bento Grid (Solid Jewel Tiles + Clean LTR Numbers) */}
      <div class="grid grid-cols-2 gap-2.5">
        {/* 1. Users */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="blue" icon={Users} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">کل کاربران</span>
          </div>
          <div dir="ltr" class="font-black text-lead tabular-nums text-start">
            {fmtToman(kpis?.total_users ?? data.total_users)}
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            {kpis?.active_subscriptions ?? analytics?.active_subscriptions ?? 0} اشتراک فعال
          </div>
        </div>

        {/* 2. Live Queue & Services */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="cyan" icon={Activity} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">صف و سرویس‌ها</span>
          </div>
          <div class="flex items-center justify-between gap-1.5">
            <span class="font-black text-lead text-accent tabular-nums">{queueActiveCount}</span>
            <span class="badge-success badge-pill tabular-nums">
              {healthyCount}/{data.providers.length} سالم
            </span>
          </div>
          <div class="text-badge font-semibold text-secondary truncate">صف پردازش زنده</div>
        </div>

        {/* 3. Total Download Traffic */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="violet" icon={Globe} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">حجم دانلودها</span>
          </div>
          <div dir="ltr" class="font-black text-lead text-accent tabular-nums text-start">
            {fmtBytes(kpis?.total_traffic_bytes ?? analytics?.period_traffic_bytes ?? 0)}
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            {kpis?.total_downloads ?? analytics?.period_downloads ?? 0} دانلود موفق
          </div>
        </div>

        {/* 4. Today & 30d Plan Sales */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="amber" icon={Coins} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">فروش امروز</span>
          </div>
          <div class="flex items-baseline gap-1">
            <span class="font-black text-lead text-status-success tabular-nums">
              {fmtToman(kpis?.sales_today_toman ?? 0)}
            </span>
            <span class="text-badge font-semibold text-secondary">ت</span>
          </div>
          <div class="text-badge font-semibold text-secondary tabular-nums truncate">
            ماهانه: {fmtToman(kpis?.sales_30d_toman ?? 0)} ت
          </div>
        </div>

        {/* 5. Topups & Pending */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="indigo" icon={Wallet} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">شارژ ۳۰ روزه</span>
          </div>
          <div class="flex items-baseline gap-1">
            <span class="font-black text-lead tabular-nums">
              {fmtToman(kpis?.topups_30d_toman ?? analytics?.approved_topups_toman ?? 0)}
            </span>
            <span class="text-badge font-semibold text-secondary">ت</span>
          </div>
          <div>
            <span
              class={`inline-flex items-center px-2 py-0.5 rounded-full text-badge font-bold tabular-nums ${
                (kpis?.pending_topups_count ?? data.pending_topups.length) > 0 ? "badge-warning" : "badge-muted"
              }`}
            >
              فیش منتظر: {kpis?.pending_topups_count ?? data.pending_topups.length}
            </span>
          </div>
        </div>

        {/* 6. Server RAM & Cache Savings */}
        <div class="glass-card rounded-card p-3.5 space-y-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <IosTile color="green" icon={Cpu} size={13} compact solid />
            <span class="text-meta font-bold text-secondary truncate">سرور و رم</span>
          </div>
          <div dir="ltr" class="flex items-baseline justify-start gap-1.5">
            <span class={`font-black text-lead tabular-nums ${ramPct >= 85 ? "text-status-danger" : ""}`}>
              {ramPct}%
            </span>
            <span class="text-badge font-bold text-secondary">RAM</span>
          </div>
          <div dir="ltr" class="text-badge font-semibold text-secondary tabular-nums truncate text-start">
            {telemetry?.disk_free_gb ?? analytics?.disk_free_gb ?? 0} GB Free
          </div>
        </div>
      </div>

      {/* Modern 4-Tab Icon Segmented Bar (Matches User Panel Reports & Shop) */}
      <div class="glass-card rounded-card p-1.5 grid grid-cols-4 gap-1">
        {DASH_TABS.map((tab) => {
          const active = dashTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setDashTab(tab.id);
              }}
              class={`rounded-card py-2 px-1 flex flex-col items-center gap-1.5 transition text-meta font-bold min-w-0 ${
                active
                  ? "ios-segment-active text-primary"
                  : "text-secondary opacity-85 hover:opacity-100"
              }`}
            >
              <IosTile color={tab.color} icon={tab.icon} size={13} compact solid />
              <span class="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Sales & Finance */}
      {dashTab === "sales" && (
        <div class="space-y-3">
          <DashboardChartCard
            title="روند فروش و درآمد 7 روز اخیر"
            icon={Coins}
            color="green"
            rightSlot={
              <span class="text-meta font-bold text-secondary tabular-nums">
                {fmtToman(sales7Total)} تومان
              </span>
            }
          >
            <AreaTrendChart
              gradId="sales7Grad"
              points={(dashboard?.sales_7d || []).map((p) => ({ label: p.date, value: p.amount }))}
              strokeColor="var(--status-success)"
              formatTick={fmtCompactToman}
              emptyIcon={Coins}
              emptyColor="green"
              emptyText="فروشی در 7 روز گذشته ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="روند فروش 1 ماه گذشته"
            icon={BarChart3}
            color="blue"
            rightSlot={
              <span class="text-meta font-bold text-secondary tabular-nums">
                {fmtToman(sales30Total)} تومان
              </span>
            }
          >
            <AreaTrendChart
              gradId="sales30Grad"
              points={(dashboard?.sales_30d || []).map((p) => ({ label: p.date, value: p.amount }))}
              strokeColor="var(--accent)"
              formatTick={fmtCompactToman}
              emptyIcon={BarChart3}
              emptyColor="blue"
              emptyText="تراکنشی در 30 روز گذشته ثبت نشده است"
              maxLabels={8}
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="محبوبیت سرویس‌ها و تعرفه‌ها"
            icon={Package}
            color="amber"
            rightSlot={<span class="text-meta font-bold text-brand-ig">سهم سفارشات</span>}
          >
            <DonutShareChart
              items={(dashboard?.plan_share || []).map((p) => ({ label: p.label, value: p.count }))}
              emptyIcon={Package}
              emptyColor="amber"
              emptyText="سفارشی برای پلن‌ها ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="روش‌های پرداخت"
            icon={CreditCard}
            color="green"
            rightSlot={<span class="text-meta font-bold text-secondary">کارت / استارز / کریپتو</span>}
          >
            <DonutShareChart
              items={(dashboard?.payment_methods || []).map((m) => ({
                label: m.label,
                value: (m.amount ?? 0) > 0 ? (m.amount ?? 0) : m.count,
              }))}
              emptyIcon={CreditCard}
              emptyColor="green"
              emptyText="تراکنش موفقی در این بازه ثبت نشده است"
            />
          </DashboardChartCard>
        </div>
      )}

      {/* TAB 2: Retention & User Behavior */}
      {dashTab === "retention" && (
        <div class="space-y-3">
          <DashboardChartCard
            title="ساعات اوج مصرف"
            icon={Clock}
            color="indigo"
            rightSlot={
              <div class="flex items-center gap-1.5">
                <div class="inset-box p-0.5 rounded-full inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setPeakDay("today")}
                    class={`px-2 py-0.5 rounded-full text-badge font-bold ${
                      peakDay === "today" ? "ios-segment-active" : "text-secondary"
                    }`}
                  >
                    امروز
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeakDay("yesterday")}
                    class={`px-2 py-0.5 rounded-full text-badge font-bold ${
                      peakDay === "yesterday" ? "ios-segment-active" : "text-secondary"
                    }`}
                  >
                    دیروز
                  </button>
                </div>
                <span dir="ltr" class="text-badge font-bold text-status-warning tabular-nums">
                  Peak: {peakLabel}
                </span>
              </div>
            }
          >
            <VerticalBarChart
              bars={peakSeries.map((h) => ({
                label: h.hour.slice(0, 5),
                value: h.bytes > 0 ? h.bytes : h.count,
                highlight: h.hour === peakLabel && (h.bytes > 0 || h.count > 0),
              }))}
              barColor="var(--accent)"
              highlightColor="var(--status-warning)"
              formatTick={(v) => (peakSeries.some((x) => x.bytes > 0) ? fmtCompactGb(v) : String(Math.round(v)))}
              emptyIcon={Clock}
              emptyColor="indigo"
              emptyText="دانلودی در این روز ثبت نشده است"
              labelStep={2}
              rotateLabels
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="کاربران جدید و تمدید اشتراک‌ها"
            icon={Users}
            color="blue"
            rightSlot={
              <div class="flex items-center gap-2 text-badge font-bold">
                <span class="inline-flex items-center gap-1">
                  <StatusDot tone="success" />
                  <span>جدید</span>
                </span>
                <span class="inline-flex items-center gap-1">
                  <StatusDot tone="info" />
                  <span>تمدید</span>
                </span>
              </div>
            }
          >
            <DualTrendChart
              points={(dashboard?.users_vs_renewals_7d || []).map((d) => ({
                label: d.date,
                a: d.new_users,
                b: d.renewals,
              }))}
              labelA="کاربر جدید"
              labelB="تمدید"
              emptyIcon={Users}
              emptyColor="blue"
              emptyText="داده‌ای برای کاربران جدید و تمدید در این بازه ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="سهم پلتفرم‌های دانلود"
            icon={Crown}
            color="cyan"
            rightSlot={<span class="text-meta font-bold text-status-success">سهم پلتفرم‌ها</span>}
          >
            <DonutShareChart
              items={(dashboard?.platform_share || []).map((p) => ({ label: p.label, value: p.count }))}
              emptyIcon={Crown}
              emptyColor="cyan"
              emptyText="هنوز دانلودی برای تحلیل پلتفرم‌ها ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="نرخ تمدید و ریزش اشتراک"
            icon={ShieldCheck}
            color="green"
            rightSlot={
              <span class="text-meta font-bold text-status-info tabular-nums">
                تمدید: {dashboard?.renewal_stats.rate_pct ?? 0}%
              </span>
            }
          >
            {(dashboard?.renewal_stats.paying_users ?? 0) === 0 ? (
              <ChartEmptyState
                icon={ShieldCheck}
                color="green"
                message="داده‌ای برای تحلیل نرخ تمدید و ریزش نیست"
              />
            ) : (
              <DonutShareChart
                items={[
                  { label: "مشتریان با تمدید", value: dashboard?.renewal_stats.renewed_users || 0 },
                  {
                    label: "خرید یک‌بار",
                    value: Math.max(
                      0,
                      (dashboard?.renewal_stats.paying_users || 0) - (dashboard?.renewal_stats.renewed_users || 0),
                    ),
                  },
                  { label: "منقضی‌شده", value: dashboard?.renewal_stats.expired_count || 0 },
                ]}
                emptyIcon={ShieldCheck}
                emptyColor="green"
                emptyText="داده‌ای برای تحلیل نرخ تمدید و ریزش نیست"
              />
            )}
          </DashboardChartCard>

          <DashboardChartCard
            title="پایش خطاها و ریسک مصرف"
            icon={AlertTriangle}
            color="amber"
            rightSlot={
              <span class="text-meta font-bold text-status-danger tabular-nums">
                ⚠ {dashboard?.risk_stats.risk_users_count ?? 0} کاربر پرریسک
              </span>
            }
          >
            {(dashboard?.risk_stats.failed_24h_users.length || 0) === 0 ? (
              <div class="py-5 flex items-center justify-center gap-2 text-body text-status-success font-bold">
                <ShieldCheck size={16} />
                <span>وضعیت پایدار است ({dashboard?.risk_stats.banned_count ?? 0} کاربر مسدود)</span>
              </div>
            ) : (
              <VerticalBarChart
                bars={(dashboard?.risk_stats.failed_24h_users || []).map((u) => ({
                  label: u.label,
                  value: u.failed,
                  highlight: u.failed >= 5,
                }))}
                barColor="var(--status-warning)"
                highlightColor="var(--status-danger)"
                emptyIcon={ShieldCheck}
                emptyColor="green"
                emptyText="خطای غیرعادی ثبت نشده است"
                rotateLabels
              />
            )}
          </DashboardChartCard>
        </div>
      )}

      {/* TAB 3: Traffic & Downloads */}
      {dashTab === "traffic" && (
        <div class="space-y-3">
          <DashboardChartCard
            title="روند حجم دانلود و ترافیک"
            icon={Zap}
            color="amber"
            rightSlot={
              <span dir="ltr" class="text-meta font-bold text-primary tabular-nums">
                {fmtBytes(traffic7Total)}
              </span>
            }
          >
            <AreaTrendChart
              gradId="traffic7Grad"
              points={(dashboard?.traffic_7d || []).map((p) => ({ label: p.date, value: p.bytes }))}
              strokeColor="var(--accent)"
              formatTick={fmtCompactGb}
              emptyIcon={Zap}
              emptyColor="amber"
              emptyText="ترافیکی در 7 روز گذشته ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="سهم انواع مدیا و خروجی"
            icon={TrendingUp}
            color="violet"
            rightSlot={<span class="text-meta font-bold text-secondary">تفکیک مدیا</span>}
          >
            <DonutShareChart
              items={(dashboard?.media_share || []).map((m) => ({ label: m.label, value: m.count }))}
              emptyIcon={TrendingUp}
              emptyColor="violet"
              emptyText="هنوز مدیایی دانلود نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard title="برترین مصرف‌کنندگان دوره" icon={Trophy} color="amber">
            <div class="space-y-2.5">
              <SegmentedBar
                options={CONSUMER_WINDOWS}
                value={consumerWin}
                onChange={setConsumerWin}
              />

              <VerticalBarChart
                bars={consumers.map((c) => ({
                  label: c.label,
                  value: c.bytes > 0 ? c.bytes : c.downloads,
                }))}
                barColor="var(--tile-indigo)"
                formatTick={(v) => (consumers.some((c) => c.bytes > 0) ? fmtCompactGb(v) : String(Math.round(v)))}
                emptyIcon={Trophy}
                emptyColor="amber"
                emptyText="مصرفی در این بازه ثبت نشده است"
                rotateLabels
              />
            </div>
          </DashboardChartCard>

          {(detailedReport?.platform_breakdown?.length || 0) > 0 && (
            <DashboardChartCard
              title="حجم و دانلود به تفکیک سرویس"
              icon={Globe}
              color="cyan"
              rightSlot={<span class="text-meta font-bold text-secondary">نمودار لوگودار</span>}
            >
              <PlatformLogoBarChart
                bars={(detailedReport?.platform_breakdown || []).slice(0, 8).map((pl) => {
                  const prov = data.providers.find((p) => p.platform_id === pl.platform);
                  return {
                    key: pl.platform,
                    label: pl.platform.slice(0, 4).toUpperCase(),
                    fullLabel: prov?.display_name || pl.platform.toUpperCase(),
                    count: pl.total,
                    completed: pl.done,
                    failed: pl.failed,
                    bytes: pl.total_bytes,
                    topPlatform: pl.platform,
                  };
                })}
                providers={data.providers}
                lang={lang}
                barWidthClass="w-5"
                selectedKey={selectedPlatBar}
                onSelect={setSelectedPlatBar}
              />
            </DashboardChartCard>
          )}

          {(detailedReport?.size_accuracy?.length || 0) > 0 && (
            <DashboardChartCard
              title="دقت تخمین حجم پیش از دانلود"
              icon={Activity}
              color="cyan"
              rightSlot={<span class="text-meta font-bold text-secondary">کالیبراسیون سرویس‌ها</span>}
            >
              <div class="divide-y divide-subtle">
                {(detailedReport?.size_accuracy || []).map((row) => {
                  const prov = data.providers.find((p) => p.platform_id === row.platform);
                  const badgeCls =
                    row.avg_error_pct <= 15
                      ? "badge-success"
                      : row.avg_error_pct <= 35
                        ? "badge-warning"
                        : "badge-danger";
                  return (
                    <div
                      key={row.platform}
                      dir="ltr"
                      class="py-2.5 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2"
                    >
                      <div class="flex items-center gap-2.5 min-w-0">
                        <PlatformBrandTile
                          platform={row.platform}
                          accentColor={prov?.accent_color || "var(--accent)"}
                          sizeClass="w-7 h-7"
                          radiusClass="rounded-xl"
                          iconSize={14}
                        />
                        <div class="min-w-0 text-left">
                          <div class="text-body font-bold truncate">{prov?.display_name || row.platform.toUpperCase()}</div>
                          <div class="text-badge text-secondary tabular-nums">{row.samples} sample(s)</div>
                        </div>
                      </div>
                      <span class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums shrink-0 ${badgeCls}`}>
                        ±{row.avg_error_pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </DashboardChartCard>
          )}
        </div>
      )}

      {dashTab === "server" && (
        <div class="space-y-3">
          {(isSuperAdmin || adminRole === "finance") && (
            <AdminAiCostCard
              lang={lang}
              refreshKey={data.total_users ?? 0}
            />
          )}
          {isSuperAdmin && <AdminResellerBrandCard lang={lang} onNotify={onNotify} />}
          <OverviewServerTab
            lang={lang}
            isSuperAdmin={isSuperAdmin}
            data={data}
            telemetry={telemetry}
            detailedReport={detailedReport}
            queueJobs={queueJobs}
            queueActiveCount={queueActiveCount}
            ramPct={ramPct}
            onReload={onReload}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* Bottom 2-Column Executive Quick Action Bar */}
      {isSuperAdmin && (
        <div class="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setBroadcastOpen(true);
            }}
            class="glass-card rounded-card p-3.5 flex items-center gap-2.5 text-start transition active:scale-95"
          >
            <IosTile color="amber" icon={Megaphone} size={15} solid />
            <div class="min-w-0">
              <div class="font-extrabold text-body truncate">پیام همگانی</div>
              <div class="text-badge text-secondary truncate">ارسال سریع به کاربران</div>
            </div>
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={syncAllData}
            class="glass-card rounded-card p-3.5 flex items-center gap-2.5 text-start transition active:scale-95 disabled:opacity-60"
          >
            <IosTile color="cyan" icon={RefreshCw} size={15} solid />
            <div class="min-w-0">
              <div class="font-extrabold text-body truncate">سینک کامل داده‌ها</div>
              <div class="text-badge text-secondary truncate">به‌روزرسانی کش و آمار</div>
            </div>
          </button>
        </div>
      )}

      <BroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} onNotify={onNotify} />
    </div>
  );
}

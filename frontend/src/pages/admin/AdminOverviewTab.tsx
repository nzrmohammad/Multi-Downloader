import { useState } from "preact/hooks";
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
  Send,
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
  VerticalBarChart,
} from "../../components/admin/DashboardCharts";
import { IosTile, type IosTileColor } from "../../components/IosTile";
import { SheetModal } from "../../components/SheetModal";
import { api } from "../../lib/api";
import { fmtBytes, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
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
  { id: "sales", label: "فروش و مالی", icon: Coins, color: "green" },
  { id: "retention", label: "رفتار و نگهداشت", icon: Users, color: "blue" },
  { id: "traffic", label: "ترافیک و دانلود", icon: Globe, color: "violet" },
  { id: "server", label: "سرور و صف", icon: Cpu, color: "cyan" },
];

const CONSUMER_WINDOWS: { id: ConsumerWindow; label: string }[] = [
  { id: "daily", label: "روزانه" },
  { id: "night", label: "شبانه" },
  { id: "days_7", label: "7 روز" },
  { id: "days_30", label: "30 روز" },
];

function fmtCompactToman(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(Math.round(v));
}

function fmtCompactGb(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1).replace(/\.0$/, "")} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return "0";
}

export function AdminOverviewTab({
  lang,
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
  const [dashTab, setDashTab] = useState<DashSubtab>("sales");
  const [peakDay, setPeakDay] = useState<"today" | "yesterday">("today");
  const [consumerWin, setConsumerWin] = useState<ConsumerWindow>("daily");
  const [syncing, setSyncing] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState("");
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  const ramPct =
    telemetry && telemetry.ram_total_mb > 0
      ? Math.min(100, Math.round((telemetry.ram_used_mb / telemetry.ram_total_mb) * 100))
      : 0;
  const healthyCount = data.providers.filter((p) => !p.health_status || p.health_status === "healthy").length;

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

  async function sendBroadcast() {
    if (!broadcastText.trim()) return;
    setBroadcastBusy(true);
    try {
      const res = await api.post<{ sent: number; failed: number }>("/api/admin/broadcast", {
        text: broadcastText.trim(),
      });
      setBroadcastText("");
      setBroadcastOpen(false);
      hapticNotify("success");
      onNotify(`📣 ارسال همگانی تمام شد: ${res.sent} موفق، ${res.failed} ناموفق`);
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBroadcastBusy(false);
    }
  }

  return (
    <div class="space-y-3">
      {/* 3x2 Executive KPI Bento Grid (All 6 Icons Positioned on Start/Right Side) */}
      <div class="grid grid-cols-2 gap-2.5">
        {/* 1. Users */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="blue" icon={Users} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">کل کاربران ربات</span>
          </div>
          <div class="font-extrabold text-base tabular-nums">{kpis?.total_users ?? data.total_users}</div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            {kpis?.active_subscriptions ?? analytics?.active_subscriptions ?? 0} اشتراک فعال
          </div>
        </div>

        {/* 2. Live Queue & Services */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="cyan" icon={Activity} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">صف و سرویس‌ها</span>
          </div>
          <div class="flex items-baseline gap-1.5">
            <span class="font-extrabold text-base text-[var(--accent)] tabular-nums">{queueActiveCount}</span>
            <span class="text-[10.5px] font-bold text-status-success">
              {healthyCount}/{data.providers.length} سالم
            </span>
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] truncate">صف پردازش زنده روی ورکر</div>
        </div>

        {/* 3. Total Download Traffic */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="violet" icon={Globe} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">حجم کل دانلودها</span>
          </div>
          <div dir="ltr" class="font-extrabold text-base text-[var(--accent)] tabular-nums text-end">
            {fmtBytes(kpis?.total_traffic_bytes ?? analytics?.period_traffic_bytes ?? 0)}
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            {kpis?.total_downloads ?? analytics?.period_downloads ?? 0} دانلود تکمیل‌شده
          </div>
        </div>

        {/* 4. Today & 30d Plan Sales */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="amber" icon={Coins} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">فروش امروز</span>
          </div>
          <div class="flex items-baseline gap-1">
            <span class="font-extrabold text-base text-status-success tabular-nums">
              {fmtToman(kpis?.sales_today_toman ?? 0)}
            </span>
            <span class="text-[10px] text-[var(--text-secondary)]">تومان</span>
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            ۳۰ روز اخیر: {fmtToman(kpis?.sales_30d_toman ?? 0)} تومان
          </div>
        </div>

        {/* 5. Topups & Pending */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="indigo" icon={Wallet} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">شارژ ۳۰ روز اخیر</span>
          </div>
          <div class="flex items-baseline gap-1">
            <span class="font-extrabold text-base tabular-nums">
              {fmtToman(kpis?.topups_30d_toman ?? analytics?.approved_topups_toman ?? 0)}
            </span>
            <span class="text-[10px] text-[var(--text-secondary)]">تومان</span>
          </div>
          <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full inset-box text-[9.5px] font-bold tabular-nums">
            <span class={data.pending_topups.length > 0 ? "text-status-warning" : "text-[var(--text-secondary)]"}>
              فیش منتظر: {data.pending_topups.length}
            </span>
          </div>
        </div>

        {/* 6. Server RAM & Cache Savings */}
        <div class="glass-card rounded-3xl p-3 space-y-1">
          <div class="flex items-center gap-1.5 min-w-0">
            <IosTile color="green" icon={Cpu} size={13} compact />
            <span class="text-[11px] text-[var(--text-secondary)] truncate">سرور و رم سیستم</span>
          </div>
          <div dir="ltr" class="flex items-baseline justify-end gap-1.5">
            <span class={`font-extrabold text-base tabular-nums ${ramPct >= 85 ? "text-status-danger" : ""}`}>
              {ramPct}%
            </span>
            <span class="text-[10px] text-[var(--text-secondary)]">RAM</span>
          </div>
          <div class="text-[10px] text-[var(--text-secondary)] tabular-nums truncate">
            دیسک: {telemetry?.disk_free_gb ?? analytics?.disk_free_gb ?? 0} GB · کش:{" "}
            {fmtBytes(kpis?.cache_saved_bytes ?? detailedReport?.cache_savings.saved_bytes_estimate ?? 0)}
          </div>
        </div>
      </div>

      {/* 4-Tab Switcher (Sales | Retention | Traffic | Server & Queue) */}
      <div class="ios-segment-track overflow-x-auto no-scrollbar">
        {DASH_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = dashTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setDashTab(tab.id);
              }}
              class={`ios-segment-btn flex items-center justify-center gap-1 px-2 whitespace-nowrap ${
                active ? "ios-segment-active" : ""
              }`}
            >
              <Icon size={12} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Sales & Finance */}
      {dashTab === "sales" && (
        <div class="space-y-3">
          <DashboardChartCard
            title="روند فروش و درآمد ۷ روز اخیر"
            icon={Coins}
            color="green"
            rightSlot={
              <span class="text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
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
              emptyText="فروشی در ۷ روز گذشته ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="روند فروش ۱ ماه گذشته"
            icon={BarChart3}
            color="blue"
            rightSlot={
              <span class="text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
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
              emptyText="تراکنشی در ۳۰ روز گذشته ثبت نشده است"
              maxLabels={8}
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="محبوبیت سرویس‌ها و تعرفه‌ها"
            icon={Package}
            color="amber"
            rightSlot={<span class="text-[10.5px] font-bold text-[var(--brand-ig)]">سهم سفارشات</span>}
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
            rightSlot={<span class="text-[10.5px] font-bold text-[var(--text-secondary)]">کارت / استارز / کریپتو</span>}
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
                    class={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      peakDay === "today" ? "ios-segment-active" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    امروز
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeakDay("yesterday")}
                    class={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      peakDay === "yesterday" ? "ios-segment-active" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    دیروز
                  </button>
                </div>
                <span dir="ltr" class="text-[10px] font-bold text-status-warning tabular-nums">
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
              <div class="flex items-center gap-2 text-[10px] font-bold">
                <span class="inline-flex items-center gap-1">
                  <span class="w-2 h-2 rounded-full bg-status-success" />
                  <span>جدید</span>
                </span>
                <span class="inline-flex items-center gap-1">
                  <span class="w-2 h-2 rounded-full bg-status-info" />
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
            rightSlot={<span class="text-[10.5px] font-bold text-status-success">سهم پلتفرم‌ها</span>}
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
              <span class="text-[11px] font-bold text-status-info tabular-nums">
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
              <span class="text-[10.5px] font-bold text-status-danger tabular-nums">
                ⚠ {dashboard?.risk_stats.risk_users_count ?? 0} کاربر پرریسک
              </span>
            }
          >
            {(dashboard?.risk_stats.failed_24h_users.length || 0) === 0 ? (
              <div class="py-5 flex items-center justify-center gap-2 text-xs text-status-success font-bold">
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
              <span dir="ltr" class="text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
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
              emptyText="ترافیکی در ۷ روز گذشته ثبت نشده است"
            />
          </DashboardChartCard>

          <DashboardChartCard
            title="سهم انواع مدیا و خروجی"
            icon={TrendingUp}
            color="violet"
            rightSlot={<span class="text-[10.5px] font-bold text-[var(--text-secondary)]">تفکیک مدیا</span>}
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
              <div class="ios-segment-track">
                {CONSUMER_WINDOWS.map((win) => (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setConsumerWin(win.id);
                    }}
                    class={`ios-segment-btn ${consumerWin === win.id ? "ios-segment-active" : ""}`}
                  >
                    {win.label}
                  </button>
                ))}
              </div>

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
        </div>
      )}

      {/* TAB 4: Live Server Telemetry, Workers & Queue Jobs */}
      {dashTab === "server" && (
        <div class="space-y-3">
          {telemetry && (
            <DashboardChartCard
              title={t("admin_telemetry_title", { cores: telemetry.cpu_cores })}
              icon={Cpu}
              color="cyan"
              rightSlot={
                <span
                  class={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    telemetry.redis_connected ? "badge-success" : "badge-warning"
                  }`}
                >
                  {telemetry.redis_connected ? "Redis متصل" : "حالت محلی"}
                </span>
              }
            >
              <div class="space-y-2.5">
                <div class="inset-box p-3 rounded-2xl space-y-1.5">
                  <div class="flex items-center justify-between text-[11px] font-bold tabular-nums">
                    <span class="text-[var(--text-secondary)]">{t("admin_ram_label")}</span>
                    <span dir="ltr">
                      {telemetry.ram_used_mb}/{telemetry.ram_total_mb} MB ({ramPct}%)
                    </span>
                  </div>
                  <div class="h-2 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
                    <div
                      class={`h-full rounded-full transition-all duration-300 ${
                        ramPct >= 85 ? "bg-status-danger" : ramPct >= 65 ? "bg-status-warning" : "bg-[var(--accent)]"
                      }`}
                      style={{ width: `${ramPct}%` }}
                    />
                  </div>
                </div>

                <div class="grid grid-cols-3 gap-2 text-[11px] text-center">
                  <div class="inset-box p-2.5 rounded-2xl">
                    <div class="text-[var(--text-secondary)]">هسته‌ها</div>
                    <div class="font-extrabold text-xs tabular-nums mt-0.5">{telemetry.cpu_cores} Core</div>
                  </div>
                  <div class="inset-box p-2.5 rounded-2xl">
                    <div class="text-[var(--text-secondary)]">{t("admin_disk_label")}</div>
                    <div dir="ltr" class="font-extrabold text-xs tabular-nums mt-0.5">
                      {telemetry.disk_free_gb} GB
                    </div>
                  </div>
                  <div class="inset-box p-2.5 rounded-2xl">
                    <div class="text-[var(--text-secondary)]">{t("admin_redis_label")}</div>
                    <div
                      class={`font-extrabold text-xs mt-0.5 ${
                        telemetry.redis_connected ? "text-status-success" : "text-status-warning"
                      }`}
                    >
                      {telemetry.redis_connected ? "متصل" : "محلی"}
                    </div>
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      hapticImpact("medium");
                      const res = await api.post<{ freed_mb: number; deleted_entries: number }>(
                        "/api/admin/ops/cleanup-temp",
                      );
                      hapticNotify("success");
                      onNotify(`🧹 ${res.freed_mb} MB پاک‌سازی شد.`);
                      onReload();
                    }}
                    class="py-2 px-3 rounded-2xl badge-danger text-[11px] font-bold flex items-center justify-center gap-1.5 tabular-nums"
                  >
                    <Trash2 size={13} />
                    <span>پاک‌سازی Temp ({telemetry.temp_dir_mb} MB)</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const blob = await api.downloadBlob("/api/admin/reports/export.csv");
                      const u = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = u;
                      a.download = "mediapulse_admin_report.csv";
                      a.click();
                      URL.revokeObjectURL(u);
                    }}
                    class="py-2 px-3 rounded-2xl badge-info text-[11px] font-bold flex items-center justify-center gap-1.5"
                  >
                    <FileSpreadsheet size={13} />
                    <span>خروجی CSV گزارش</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await api.post("/api/admin/reports/send-nightly");
                    onNotify("📊 گزارش شبانه به تاپیک ادمین ارسال شد!");
                  }}
                  class="w-full py-2 px-3 rounded-2xl badge-accent text-[11px] font-bold flex items-center justify-center gap-1.5"
                >
                  <Send size={13} />
                  <span>ارسال دستی گزارش شبانه به تاپیک</span>
                </button>
              </div>
            </DashboardChartCard>
          )}

          <DashboardChartCard
            title="صف زنده Worker و جاب‌ها"
            icon={Cog}
            color="amber"
            rightSlot={
              <span
                class={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  queueActiveCount > 0 ? "badge-warning" : "badge-muted"
                }`}
              >
                {queueActiveCount} فعال
              </span>
            }
          >
            {queueJobs.length === 0 ? (
              <div class="inset-box p-4 rounded-2xl text-center text-xs text-[var(--text-secondary)]">
                صف پردازش ورکر در حال حاضر خالی است.
              </div>
            ) : (
              <div class="space-y-1.5 max-h-72 overflow-y-auto no-scrollbar">
                {queueJobs.slice(0, 20).map((qj) => (
                  <div
                    key={qj.job_uid}
                    class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div class="min-w-0 flex-1">
                      <div class="font-bold truncate">
                        {qj.title} <span class="text-[var(--text-secondary)]">({qj.platform})</span>
                      </div>
                      <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] text-start tabular-nums">
                        #{qj.user_telegram_id} · {qj.status} ({qj.progress}%)
                      </div>
                    </div>
                    <div class="flex gap-1 shrink-0">
                      {(qj.status === "failed" || qj.status === "cancelled") && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/admin/ops/jobs/${qj.job_uid}/retry`);
                            onNotify("🔄 جاب مجدداً به صف اضافه شد.");
                            onReload();
                          }}
                          class="px-2.5 py-1 rounded-full badge-success font-bold text-[10px] inline-flex items-center gap-1"
                        >
                          <RotateCcw size={11} />
                          <span>Retry</span>
                        </button>
                      )}
                      {qj.status !== "done" && qj.status !== "failed" && qj.status !== "cancelled" && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/admin/ops/jobs/${qj.job_uid}/cancel`);
                            onNotify("❌ جاب لغو شد.");
                            onReload();
                          }}
                          class="px-2.5 py-1 rounded-full badge-danger font-bold text-[10px] inline-flex items-center gap-1"
                        >
                          <X size={11} />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DashboardChartCard>
        </div>
      )}

      {/* Bottom 2-Column Executive Quick Action Bar */}
      <div class="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setBroadcastOpen(true);
          }}
          class="glass-card rounded-2xl p-3 flex items-center gap-2.5 text-start transition active:scale-[0.98]"
        >
          <IosTile color="amber" icon={Megaphone} size={15} />
          <div class="min-w-0">
            <div class="font-bold text-xs truncate">پیام همگانی</div>
            <div class="text-[10px] text-[var(--text-secondary)] truncate">ارسال سریع به کاربران</div>
          </div>
        </button>

        <button
          type="button"
          disabled={syncing}
          onClick={syncAllData}
          class="glass-card rounded-2xl p-3 flex items-center gap-2.5 text-start transition active:scale-[0.98] disabled:opacity-60"
        >
          <span class="w-8 h-8 rounded-xl inset-box flex items-center justify-center shrink-0">
            <RefreshCw size={15} class={syncing ? "animate-spin text-[var(--accent)]" : ""} />
          </span>
          <div class="min-w-0">
            <div class="font-bold text-xs truncate">سینک کامل داده‌ها</div>
            <div class="text-[10px] text-[var(--text-secondary)] truncate">به‌روزرسانی کش و آمار</div>
          </div>
        </button>
      </div>

      <SheetModal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="ارسال پیام همگانی"
        icon={Megaphone}
        iconColor="amber"
        busy={broadcastBusy}
      >
        <div class="space-y-3 text-xs">
          <textarea
            rows={4}
            value={broadcastText}
            onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
            placeholder="متن پیام همگانی با پشتیبانی از HTML..."
            class="input-base resize-y"
          />
          <button
            type="button"
            disabled={broadcastBusy || !broadcastText.trim()}
            onClick={sendBroadcast}
            class="btn-primary rounded-2xl py-2.5 flex items-center justify-center gap-1.5"
          >
            <Send size={14} />
            <span>{broadcastBusy ? "در حال ارسال..." : "ارسال به تمام کاربران"}</span>
          </button>
        </div>
      </SheetModal>
    </div>
  );
}

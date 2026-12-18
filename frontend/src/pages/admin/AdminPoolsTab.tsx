import { useState } from "preact/hooks";
import { Activity, Bot, Camera, FlaskConical, Globe, Plus, Power, RefreshCw, RotateCcw, Shield, Trash2, Zap } from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import { PlatformBrandTile } from "../../components/PlatformThumb";
import { IosToggleRow } from "../../components/settings/SettingControls";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { AdminOverview, ProxyItem, ProxyLatencySample } from "../../types";

interface Props {
  lang: Lang;
  data: AdminOverview;
  proxies: ProxyItem[];
  proxyHistory: ProxyLatencySample[];
  autoProxyEnabled: boolean;
  setAutoProxyEnabled: (v: boolean) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type PoolsGroup = "proxies" | "ig" | "tg" | "providers";

export function AdminPoolsTab({
  lang,
  data,
  proxies,
  proxyHistory,
  autoProxyEnabled,
  setAutoProxyEnabled,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [openGroup, setOpenGroup] = useState<PoolsGroup | null>("proxies");
  const toggleGroup = (g: PoolsGroup) => setOpenGroup((prev) => (prev === g ? null : g));

  const [warpInfo, setWarpInfo] = useState<{ configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string } | null>(null);
  const [proxyBusy, setProxyBusy] = useState(false);

  const [proxyUrl, setProxyUrl] = useState("");
  const [proxyLabel, setProxyLabel] = useState("");

  const [igLabel, setIgLabel] = useState("");
  const [igUser, setIgUser] = useState("");
  const [igCookie, setIgCookie] = useState("");
  const [igProxy, setIgProxy] = useState("");

  const [ubLabel, setUbLabel] = useState("");
  const [ubPhone, setUbPhone] = useState("");
  const [ubSession, setUbSession] = useState("");

  const healthyProxies = proxies.filter((px) => px.healthy).length;
  const healthyProviders = data.providers.filter((p) => !p.health_status || p.health_status === "healthy").length;

  async function toggleProvider(platformId: string) {
    hapticImpact("light");
    try {
      await api.post(`/api/admin/providers/${platformId}/toggle`);
      hapticNotify("success");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function addIGSession() {
    if (!igLabel.trim() || !igUser.trim() || !igCookie.trim()) return;
    try {
      await api.post("/api/admin/ig-sessions", {
        label: igLabel.trim(),
        username: igUser.trim(),
        cookies: igCookie.trim(),
        proxy_url: igProxy.trim() || null,
      });
      setIgLabel("");
      setIgUser("");
      setIgCookie("");
      setIgProxy("");
      hapticNotify("success");
      onNotify("✅ اکانت اینستاگرام به استخر اضافه شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function resetIG(id: number) {
    try {
      await api.post(`/api/admin/ig-sessions/${id}/reset`);
      onNotify("سشن ریست شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function addTGUserbot() {
    if (!ubLabel.trim() || !ubSession.trim()) return;
    try {
      await api.post("/api/admin/tg-userbots", {
        label: ubLabel.trim(),
        phone_hint: ubPhone.trim() || null,
        session_string: ubSession.trim(),
      });
      setUbLabel("");
      setUbPhone("");
      setUbSession("");
      hapticNotify("success");
      onNotify("🤖 یوزربات MTProto اضافه شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function deleteUserbot(id: number) {
    try {
      await api.del(`/api/admin/tg-userbots/${id}`);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3">
      {/* 1. Proxy Rotator, Gluetun/WARP & Speedtest */}
      <AccordionGroup
        title="استخر پروکسی، WARP و تست سرعت"
        subtitle="چرخش خودکار، وضعیت Gluetun/WARP و پینگ"
        badge={`${healthyProxies}/${proxies.length}`}
        badgeTone={healthyProxies > 0 ? "success" : "muted"}
        color="cyan"
        icon={Globe}
        open={openGroup === "proxies"}
        onToggle={() => toggleGroup("proxies")}
      >
        <div class="space-y-3">
          <div class="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={proxyBusy}
              onClick={async () => {
                setProxyBusy(true);
                try {
                  const res = await api.post<{
                    verified_count: number;
                    warp?: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string };
                  }>("/api/admin/proxies/auto-fetch");
                  if (res.warp) setWarpInfo(res.warp);
                  onNotify(`🔄 ${res.verified_count} پروکسی سالم جدید دریافت و جایگزین شد!`);
                  onReload();
                } finally {
                  setProxyBusy(false);
                }
              }}
              class="badge-success py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <RefreshCw size={12} class={proxyBusy ? "animate-spin" : ""} />
              <span class="truncate">{proxyBusy ? "دریافت..." : "دریافت خودکار"}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.get<{ warp: { configured: boolean; active: boolean; ip?: string; colo?: string; warp?: string } }>(
                  "/api/admin/proxies/warp-status",
                );
                setWarpInfo(res.warp);
                onNotify(
                  res.warp.active
                    ? `🛡 WARP فعال (${res.warp.colo || res.warp.ip})`
                    : res.warp.configured
                      ? "⚠️ WARP در دسترس نیست"
                      : "ℹ️ WARP_PROXY_URL تنظیم نشده است",
                );
              }}
              class="badge-warning py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <Shield size={12} />
              <span class="truncate">وضعیت WARP</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ direct_latency_ms: number }>("/api/admin/proxies/speedtest");
                onNotify(`⚡ تست سرعت انجام شد (Direct: ${res.direct_latency_ms}ms)`);
                onReload();
              }}
              class="badge-info py-2 px-2 rounded-2xl text-[10.5px] font-bold flex items-center justify-center gap-1"
            >
              <Zap size={12} />
              <span class="truncate">تست سرعت</span>
            </button>
          </div>

          <IosToggleRow
            title="به‌روزرسانی خودکار پروکسی (هر ۶ ساعت)"
            subtitle={
              warpInfo
                ? `WARP: ${warpInfo.active ? `متصل (${warpInfo.colo || warpInfo.ip})` : warpInfo.configured ? warpInfo.warp : "پیکربندی نشده"}`
                : undefined
            }
            checked={autoProxyEnabled}
            onToggle={async () => {
              const nextVal = !autoProxyEnabled;
              await api.post("/api/admin/proxies/auto-config", { enabled: nextVal });
              setAutoProxyEnabled(nextVal);
              onNotify(nextVal ? "✅ دریافت خودکار ۶ ساعته فعال شد" : "⏸ دریافت خودکار متوقف شد");
            }}
          />

          {proxyHistory.length > 0 && (
            <div class="inset-box p-3 rounded-2xl space-y-1.5">
              <div class="text-[10.5px] text-[var(--text-secondary)] flex items-center gap-1.5 font-semibold">
                <Activity size={12} class="text-[var(--accent)]" />
                <span>نمودار پینگ اخیر (ms)</span>
              </div>
              <div class="flex items-end gap-1 h-12">
                {proxyHistory.slice(-15).map((pt, idx) => {
                  const maxMs = Math.max(100, ...proxyHistory.slice(-15).map((x) => x.latency_ms || 0));
                  const hPct = Math.max(12, Math.round(((pt.latency_ms || 50) / maxMs) * 100));
                  return (
                    <div
                      key={`${pt.ts}-${idx}`}
                      class={`flex-1 rounded-t-sm ${pt.healthy ? "bg-status-success" : "bg-status-danger"}`}
                      style={{ height: `${hPct}%` }}
                      title={`${pt.label}: ${pt.latency_ms}ms (${pt.ts})`}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {proxies.map((px) => (
            <div key={px.id} class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2 text-xs">
              <div class="min-w-0 flex-1">
                <div class="font-bold truncate flex items-center gap-1.5">
                  <span class={`w-2 h-2 rounded-full shrink-0 ${px.healthy ? "bg-status-success" : "bg-status-danger"}`} />
                  <span class="truncate">{px.label}</span>
                </div>
                <div dir="ltr" class="text-[10.5px] text-[var(--text-secondary)] truncate text-start mt-0.5 tabular-nums">
                  {px.url} {px.latency_ms ? `· ${px.latency_ms}ms` : ""}
                </div>
              </div>
              <div class="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await api.post(`/api/admin/proxies/${px.id}/check`);
                    onReload();
                  }}
                  class="px-2.5 py-1 rounded-full badge-info font-bold text-[10.5px]"
                >
                  تست
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.del(`/api/admin/proxies/${px.id}`);
                    onReload();
                  }}
                  class="w-7 h-7 rounded-full badge-danger flex items-center justify-center"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}

          <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div class="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                dir="ltr"
                value={proxyUrl}
                onInput={(e) => setProxyUrl((e.target as HTMLInputElement).value)}
                placeholder="http://gluetun:8888"
                class="input-base col-span-2 py-2 text-xs"
              />
              <input
                type="text"
                value={proxyLabel}
                onInput={(e) => setProxyLabel((e.target as HTMLInputElement).value)}
                placeholder="برچسب"
                class="input-base py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!proxyUrl.trim()) return;
                await api.post("/api/admin/proxies", { url: proxyUrl.trim(), label: proxyLabel.trim() });
                setProxyUrl("");
                setProxyLabel("");
                onReload();
              }}
              class="btn-primary rounded-2xl py-2.5 text-xs flex items-center justify-center gap-1.5"
            >
              <Plus size={14} />
              <span>افزودن پروکسی چرخشی</span>
            </button>
          </div>
        </div>
      </AccordionGroup>

      {/* 2. Instagram Sessions Pool */}
      <AccordionGroup
        title={t("admin_ig_pool")}
        subtitle="اکانت‌های اینستاگرام برای ریلز، استوری و پیج‌های پرایوت"
        badge={`${data.ig_sessions.length}`}
        badgeTone="accent"
        color="pink"
        icon={Camera}
        open={openGroup === "ig"}
        onToggle={() => toggleGroup("ig")}
      >
        <div class="space-y-2.5">
          {data.ig_sessions.map((s) => (
            <div key={s.id} class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-xs font-bold truncate">
                  {s.label} <span dir="ltr" class="text-[var(--text-secondary)]">(@{s.username})</span>
                </div>
                <div class="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                  وضعیت:{" "}
                  <span class={`font-bold ${s.status === "healthy" ? "text-status-success" : "text-status-warning"}`}>
                    {s.status}
                  </span>{" "}
                  · درخواست: {s.request_count}
                </div>
              </div>
              {s.status !== "healthy" && (
                <button
                  type="button"
                  onClick={() => resetIG(s.id)}
                  class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          ))}

          <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={igLabel}
                onInput={(e) => setIgLabel((e.target as HTMLInputElement).value)}
                placeholder="برچسب (acc-1)"
                class="input-base py-2 text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={igUser}
                onInput={(e) => setIgUser((e.target as HTMLInputElement).value)}
                placeholder="IG Username"
                class="input-base py-2 text-xs"
              />
            </div>
            <input
              type="text"
              dir="ltr"
              value={igProxy}
              onInput={(e) => setIgProxy((e.target as HTMLInputElement).value)}
              placeholder="Proxy (socks5://user:pass@ip:port)"
              class="input-base py-2 text-xs"
            />
            <textarea
              rows={2}
              dir="ltr"
              value={igCookie}
              onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
              placeholder="sessionid یا cookies.txt"
              class="input-base text-xs"
            />
            <button
              type="button"
              onClick={addIGSession}
              class="w-full py-2.5 rounded-2xl bg-brand-ig text-[var(--text-on-accent)] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus size={15} />
              <span>افزودن اکانت به استخر</span>
            </button>
          </div>
        </div>
      </AccordionGroup>

      {/* 3. Telegram MTProto Userbot Pool */}
      <AccordionGroup
        title="استخر یوزربات MTProto تلگرام"
        subtitle="دریافت فایل‌ها از کانال‌ها و لینک‌های خصوصی تلگرام"
        badge={`${data.tg_userbots.length}`}
        badgeTone="accent"
        color="blue"
        icon={Bot}
        open={openGroup === "tg"}
        onToggle={() => toggleGroup("tg")}
      >
        <div class="space-y-2.5">
          {data.tg_userbots.map((b) => (
            <div key={b.id} class="inset-box p-3 rounded-2xl flex items-center justify-between text-xs">
              <div>
                <span class="font-bold">{b.label}</span>{" "}
                {b.phone_hint && <span dir="ltr" class="text-[var(--text-secondary)]">({b.phone_hint})</span>}
              </div>
              <button
                type="button"
                onClick={() => deleteUserbot(b.id)}
                class="w-8 h-8 rounded-full badge-danger flex items-center justify-center"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <div class="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={ubLabel}
                onInput={(e) => setUbLabel((e.target as HTMLInputElement).value)}
                placeholder="نام (bot-1)"
                class="input-base py-2 text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={ubPhone}
                onInput={(e) => setUbPhone((e.target as HTMLInputElement).value)}
                placeholder="+98912..."
                class="input-base py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              dir="ltr"
              value={ubSession}
              onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
              placeholder="Pyrogram / Kurigram String Session"
              class="input-base text-xs"
            />
            <button
              type="button"
              onClick={addTGUserbot}
              class="w-full py-2.5 rounded-2xl bg-brand-tg text-[var(--text-on-accent)] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus size={15} />
              <span>افزودن Userbot تلگرام</span>
            </button>
          </div>
        </div>
      </AccordionGroup>

      {/* 4. Download Providers & Canary Health */}
      <AccordionGroup
        title="کنترل سرویس‌های دانلود و تست سلامت"
        subtitle="روشن/خاموش کردن پلتفرم‌ها و اجرای تست Canary"
        badge={`${healthyProviders}/${data.providers.length}`}
        badgeTone={healthyProviders === data.providers.length ? "success" : "warning"}
        color="violet"
        icon={Power}
        open={openGroup === "providers"}
        onToggle={() => toggleGroup("providers")}
      >
        <div class="space-y-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await api.post<{ results: Record<string, { ok: boolean }> }>("/api/admin/health/canary");
                const entries = Object.values(res.results || {});
                const healthy = entries.filter((x) => x.ok).length;
                onNotify(`🧪 تست سلامت Canary تکمیل شد: ${healthy}/${entries.length} سالم`);
                onReload();
              } catch (err) {
                onNotify((err as Error).message, true);
              }
            }}
            class="w-full py-2 px-3 rounded-2xl badge-accent text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <FlaskConical size={14} />
            <span>اجرای دستی تست سلامت Canary</span>
          </button>

          <div class="space-y-1.5">
            {data.providers.map((p) => (
              <div key={p.platform_id} class="inset-box rounded-2xl flex items-center justify-between px-3 py-2 gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <PlatformBrandTile
                    platform={p.platform_id}
                    accentColor={p.accent_color}
                    sizeClass="w-6 h-6"
                    radiusClass="rounded-lg"
                    iconSize={13}
                  />
                  <span class="text-xs font-bold truncate">{p.display_name}</span>
                  {p.health_status && p.health_status !== "healthy" && (
                    <span
                      class={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        p.health_status === "down" ? "badge-danger" : "badge-warning"
                      }`}
                    >
                      {p.health_status}
                    </span>
                  )}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  {p.health_status && p.health_status !== "healthy" && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.post(`/api/admin/providers/${p.platform_id}/reset-health`);
                        onNotify("وضعیت سلامت سرویس ریست شد.");
                        onReload();
                      }}
                      title="ریست سلامت سرویس"
                      class="w-7 h-7 rounded-full badge-accent flex items-center justify-center"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleProvider(p.platform_id)}
                    class={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 ${
                      p.is_enabled ? "badge-success" : "badge-danger"
                    }`}
                  >
                    <Power size={11} />
                    <span>{p.is_enabled ? "فعال" : "غیرفعال"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </AccordionGroup>
    </div>
  );
}

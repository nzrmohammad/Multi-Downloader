import { useState } from "preact/hooks";
import { Plus, RotateCcw, Trash2 } from "lucide-preact";
import { IosToggleRow } from "../../components/settings/SettingControls";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticNotify } from "../../lib/telegram";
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
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="font-bold text-xs text-brand-ig">{t("admin_ig_pool")}</div>
        {data.ig_sessions.map((s) => (
          <div key={s.id} class="inset-box p-2.5 flex items-center justify-between">
            <div class="min-w-0">
              <div class="text-xs font-bold">
                {s.label} (@{s.username})
              </div>
              <div class="text-[11px] text-[var(--text-secondary)]">
                وضعیت: <span class="font-semibold">{s.status}</span> · درخواست: {s.request_count}
              </div>
            </div>
            {s.status !== "healthy" && (
              <button type="button" onClick={() => resetIG(s.id)} class="w-8 h-8 rounded-full badge-accent flex items-center justify-center shrink-0">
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
              class="input-base py-2"
            />
            <input
              type="text"
              dir="ltr"
              value={igUser}
              onInput={(e) => setIgUser((e.target as HTMLInputElement).value)}
              placeholder="IG Username"
              class="input-base py-2"
            />
          </div>
          <input
            type="text"
            dir="ltr"
            value={igProxy}
            onInput={(e) => setIgProxy((e.target as HTMLInputElement).value)}
            placeholder="Proxy (socks5://user:pass@ip:port)"
            class="input-base py-2"
          />
          <textarea
            rows={2}
            dir="ltr"
            value={igCookie}
            onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
            placeholder="sessionid یا cookies.txt"
            class="input-base"
          />
          <button
            type="button"
            onClick={addIGSession}
            class="w-full py-2 rounded-xl bg-brand-ig text-[var(--text-on-accent)] font-bold text-xs flex items-center justify-center gap-1"
          >
            <Plus size={15} />
            <span>افزودن اکانت به استخر</span>
          </button>
        </div>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="font-bold text-xs text-brand-tg">استخر یوزربات MTProto تلگرام</div>
        {data.tg_userbots.map((b) => (
          <div key={b.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
            <div>
              <span class="font-bold">{b.label}</span> {b.phone_hint ? `(${b.phone_hint})` : ""}
            </div>
            <button type="button" onClick={() => deleteUserbot(b.id)} class="p-1.5 rounded-xl badge-danger">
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
              class="input-base py-2"
            />
            <input
              type="text"
              dir="ltr"
              value={ubPhone}
              onInput={(e) => setUbPhone((e.target as HTMLInputElement).value)}
              placeholder="+98912..."
              class="input-base py-2"
            />
          </div>
          <textarea
            rows={2}
            dir="ltr"
            value={ubSession}
            onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
            placeholder="Pyrogram / Kurigram String Session"
            class="input-base"
          />
          <button type="button" onClick={addTGUserbot} class="w-full py-2 rounded-xl bg-brand-tg text-[var(--text-on-accent)] font-bold text-xs">
            + افزودن Userbot تلگرام
          </button>
        </div>
      </div>

      {/* Proxy Rotator + WARP + Latency */}
      <div class="glass-card rounded-3xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-bold text-xs text-status-info">استخر پروکسی، دریافت خودکار و WARP</div>
          <div class="flex flex-wrap gap-1.5">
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
              class="badge-success px-2.5 py-1 rounded-xl text-[10px] font-bold"
            >
              {proxyBusy ? "⏳ در حال دریافت..." : "🔄 دریافت خودکار پروکسی"}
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
              class="badge-warning px-2.5 py-1 rounded-xl text-[10px] font-bold"
            >
              🛡 وضعیت WARP
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await api.post<{ direct_latency_ms: number }>("/api/admin/proxies/speedtest");
                onNotify(`⚡ تست سرعت انجام شد (Direct: ${res.direct_latency_ms}ms)`);
                onReload();
              }}
              class="badge-info px-2.5 py-1 rounded-xl text-[10px] font-bold"
            >
              ⚡ تست سرعت کلی
            </button>
          </div>
        </div>

        <IosToggleRow
          title="به‌روزرسانی خودکار پروکسی (هر ۶ ساعت)"
          subtitle={
            warpInfo
              ? `WARP: ${warpInfo.active ? `✅ متصل (${warpInfo.colo || warpInfo.ip})` : warpInfo.configured ? `❌ ${warpInfo.warp}` : "پیکربندی نشده"}`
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
          <div class="inset-box p-2.5 space-y-1">
            <div class="text-[10px] text-[var(--text-secondary)]">نمودار پینگ اخیر (ms)</div>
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
          <div key={px.id} class="inset-box p-2.5 flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0 flex-1">
              <div class="font-bold truncate">{px.label}</div>
              <div class="text-[10px] text-[var(--text-secondary)] truncate">
                {px.healthy ? "✅ سالم" : "❌ خطا"} {px.latency_ms ? `· ${px.latency_ms}ms` : ""}
              </div>
            </div>
            <div class="flex gap-1 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await api.post(`/api/admin/proxies/${px.id}/check`);
                  onReload();
                }}
                class="px-2 py-1 rounded-xl badge-info font-bold text-[10px]"
              >
                تست
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.del(`/api/admin/proxies/${px.id}`);
                  onReload();
                }}
                class="p-1.5 rounded-xl badge-danger"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}

        <div class="grid grid-cols-3 gap-1.5">
          <input
            type="text"
            dir="ltr"
            value={proxyUrl}
            onInput={(e) => setProxyUrl((e.target as HTMLInputElement).value)}
            placeholder="socks5://ip:port"
            class="input-base col-span-2 py-1.5"
          />
          <input
            type="text"
            value={proxyLabel}
            onInput={(e) => setProxyLabel((e.target as HTMLInputElement).value)}
            placeholder="برچسب"
            class="input-base py-1.5"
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
          class="btn-primary py-2"
        >
          + افزودن پروکسی چرخشی
        </button>
      </div>
    </div>
  );
}

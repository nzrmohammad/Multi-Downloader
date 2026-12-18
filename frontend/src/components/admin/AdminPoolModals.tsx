import { useEffect, useState } from "preact/hooks";
import { Bot, Camera, Check, FlaskConical, Globe, Plus, RefreshCw, Shield, Trash2, Zap } from "lucide-preact";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { ProxyItem } from "../../types";

interface AddProxyModalProps {
  open: boolean;
  onClose: () => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AddProxyModal({ open, onClose, onReload, onNotify }: AddProxyModalProps) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!url.trim()) {
      onNotify("آدرس پروکسی را وارد کنید.", true);
      return;
    }
    setBusy(true);
    hapticImpact("medium");
    try {
      await api.post("/api/admin/proxies", {
        url: url.trim(),
        label: label.trim() || undefined,
      });
      setUrl("");
      setLabel("");
      hapticNotify("success");
      onNotify("✅ پروکسی جدید به استخر اضافه شد.");
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="افزودن پروکسی چرخشی"
      subtitle="پشتیبانی از HTTP، SOCKS5 و Gluetun"
      icon={Globe}
      iconColor="cyan"
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} class="inset-box py-2.5 rounded-2xl text-xs font-bold">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !url.trim()}
            onClick={submit}
            class="btn-primary py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5"
          >
            <Check size={14} />
            <span>{busy ? "در حال ثبت..." : "افزودن پروکسی"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-2.5">
        <div class="space-y-1">
          <div class="text-[10.5px] font-bold text-[var(--text-secondary)]">افزودن سریع تونل‌های بومی:</div>
          <div class="flex flex-wrap gap-1.5">
            {[
              { label: "Opera Proxy", url: "http://opera-proxy:18080" },
              { label: "Psiphon", url: "socks5://psiphon:1080" },
              { label: "WARP", url: "socks5://warp:1080" },
              { label: "Gluetun", url: "http://gluetun:8888" },
            ].map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => {
                  setUrl(preset.url);
                  setLabel(preset.label);
                }}
                class="inset-box px-2.5 py-1 rounded-full text-[10px] font-bold text-[var(--accent)]"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div class="inset-box p-3 space-y-2.5">
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">آدرس پروکسی:</label>
            <input
              type="text"
              dir="ltr"
              value={url}
              onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
              placeholder="http://opera-proxy:18080 یا socks5://psiphon:1080"
              class="input-base text-xs py-2"
            />
          </div>
          <div>
            <div class="flex items-center justify-between gap-2 mb-1">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)]">برچسب نمایشی:</label>
              <span class="inset-box px-2 py-0.5 rounded-full text-[9.5px] font-bold text-[var(--text-secondary)]">
                اختیاری
              </span>
            </div>
            <input
              type="text"
              value={label}
              onInput={(e) => setLabel((e.target as HTMLInputElement).value)}
              placeholder="مثلاً: Opera EU یا Psiphon"
              class="input-base text-xs py-2"
            />
          </div>
        </div>
      </div>
    </SheetModal>
  );
}

interface AddPoolAccountModalProps {
  open: boolean;
  initialKind?: "ig" | "tg";
  onClose: () => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AddPoolAccountModal({
  open,
  initialKind = "ig",
  onClose,
  onReload,
  onNotify,
}: AddPoolAccountModalProps) {
  const [kind, setKind] = useState<"ig" | "tg">(initialKind);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setKind(initialKind);
  }, [open, initialKind]);

  // IG fields
  const [igLabel, setIgLabel] = useState("");
  const [igUser, setIgUser] = useState("");
  const [igProxy, setIgProxy] = useState("");
  const [igCookie, setIgCookie] = useState("");

  // TG fields
  const [ubLabel, setUbLabel] = useState("");
  const [ubPhone, setUbPhone] = useState("");
  const [ubSession, setUbSession] = useState("");

  async function submit() {
    setBusy(true);
    hapticImpact("medium");
    try {
      if (kind === "ig") {
        if (!igLabel.trim() || !igUser.trim() || !igCookie.trim()) {
          onNotify("برچسب، یوزرنیم و کوکی الزامی است.", true);
          return;
        }
        await api.post("/api/admin/ig-sessions", {
          label: igLabel.trim(),
          username: igUser.trim().replace(/^@/, ""),
          cookies: igCookie.trim(),
          proxy_url: igProxy.trim() || null,
        });
        setIgLabel("");
        setIgUser("");
        setIgProxy("");
        setIgCookie("");
        onNotify("✅ اکانت اینستاگرام به استخر اضافه شد.");
      } else {
        if (!ubLabel.trim() || !ubSession.trim()) {
          onNotify("نام و رشته سشن الزامی است.", true);
          return;
        }
        await api.post("/api/admin/tg-userbots", {
          label: ubLabel.trim(),
          phone_hint: ubPhone.trim() || null,
          session_string: ubSession.trim(),
        });
        setUbLabel("");
        setUbPhone("");
        setUbSession("");
        onNotify("🤖 یوزربات MTProto اضافه شد.");
      }
      hapticNotify("success");
      onClose();
      await onReload();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="افزودن سشن / یوزربات"
      subtitle="افزودن حساب کمکی برای افزایش پایداری دانلود"
      icon={kind === "ig" ? Camera : Bot}
      iconColor={kind === "ig" ? "pink" : "blue"}
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} class="inset-box py-2.5 rounded-2xl text-xs font-bold">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class="btn-primary py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5"
          >
            <Plus size={14} />
            <span>{busy ? "در حال ذخیره..." : "ثبت در استخر"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3">
        {/* Kind Segment */}
        <div class="ios-segment-track">
          <button
            type="button"
            onClick={() => setKind("ig")}
            class={`ios-segment-btn flex items-center justify-center gap-1.5 ${kind === "ig" ? "ios-segment-active" : ""}`}
          >
            <Camera size={12} class="text-brand-ig" />
            <span>اکانت اینستاگرام</span>
          </button>
          <button
            type="button"
            onClick={() => setKind("tg")}
            class={`ios-segment-btn flex items-center justify-center gap-1.5 ${kind === "tg" ? "ios-segment-active" : ""}`}
          >
            <Bot size={12} class="text-brand-tg" />
            <span>یوزربات تلگرام</span>
          </button>
        </div>

        {kind === "ig" ? (
          <div class="inset-box p-3 space-y-2">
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
              placeholder="Proxy اختصاصی (اختیاری: socks5://...)"
              class="input-base py-2 text-xs"
            />
            <textarea
              rows={3}
              dir="ltr"
              value={igCookie}
              onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
              placeholder="sessionid یا محتوای Netscape cookies.txt"
              class="input-base text-xs"
            />
          </div>
        ) : (
          <div class="inset-box p-3 space-y-2">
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
              rows={3}
              dir="ltr"
              value={ubSession}
              onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
              placeholder="Pyrogram / Kurigram String Session"
              class="input-base text-xs"
            />
          </div>
        )}
      </div>
    </SheetModal>
  );
}

export interface NativeTunnelItem {
  id: string;
  label: string;
  configured: boolean;
  active: boolean;
  url: string;
  default_url: string;
  ip?: string;
  latency_ms?: number | null;
  error?: string;
}

export type PoolResultModalState =
  | {
      kind: "auto_fetch";
      fetched_candidates: number;
      verified_count: number;
      total_pool: number;
      proxies: ProxyItem[];
    }
  | {
      kind: "tunnels";
      tunnels: NativeTunnelItem[];
    }
  | {
      kind: "speedtest";
      direct_healthy: boolean;
      direct_latency_ms: number;
      proxies: ProxyItem[];
    }
  | {
      kind: "canary";
      results: Record<string, { ok: boolean; detail: string }>;
    };

interface ConfirmDeleteProxyModalProps {
  proxy: ProxyItem | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: (proxy: ProxyItem) => Promise<void>;
}

export function ConfirmDeleteProxyModal({
  proxy,
  busy,
  onClose,
  onConfirm,
}: ConfirmDeleteProxyModalProps) {
  return (
    <SheetModal
      open={proxy !== null}
      onClose={onClose}
      title="تایید حذف پروکسی"
      subtitle="این پروکسی از استخر چرخشی حذف خواهد شد"
      icon={Trash2}
      iconColor="pink"
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            class="inset-box py-2.5 rounded-2xl text-xs font-bold"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !proxy}
            onClick={() => {
              if (proxy) void onConfirm(proxy);
            }}
            class="badge-danger py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Trash2 size={14} />
            <span>{busy ? "در حال حذف..." : "حذف نهایی"}</span>
          </button>
        </div>
      }
    >
      {proxy && (
        <div class="inset-box p-3 space-y-2">
          <div class="text-xs font-bold text-[var(--text-primary)]">
            آیا از حذف «{proxy.label || "Proxy"}» مطمئن هستید؟
          </div>
          <div dir="ltr" class="text-[10.5px] font-mono text-[var(--text-secondary)] truncate text-left">
            {proxy.url}
          </div>
        </div>
      )}
    </SheetModal>
  );
}

interface PoolActionResultModalProps {
  state: PoolResultModalState | null;
  onClose: () => void;
}

export function PoolActionResultModal({ state, onClose }: PoolActionResultModalProps) {
  if (!state) return null;

  let title = "";
  let subtitle = "";
  let icon = Globe;
  let iconColor: "green" | "amber" | "blue" | "violet" = "blue";

  if (state.kind === "auto_fetch") {
    title = "نتیجه دریافت خودکار پروکسی‌ها";
    subtitle = `${state.verified_count} سالم از ${state.fetched_candidates} کاندیدا (کل استخر: ${state.total_pool})`;
    icon = RefreshCw;
    iconColor = "green";
  } else if (state.kind === "tunnels") {
    const activeCount = state.tunnels.filter((t) => t.active).length;
    title = "وضعیت تونل‌های بومی سرور";
    subtitle = `${activeCount} از ${state.tunnels.length} تونل متصل و آماده سرویس‌دهی`;
    icon = Shield;
    iconColor = "amber";
  } else if (state.kind === "speedtest") {
    const okCount = state.proxies.filter((p) => p.healthy).length;
    title = "نتیجه تست سرعت استخر";
    subtitle = `مسیر مستقیم ${state.direct_latency_ms}ms · ${okCount}/${state.proxies.length} پروکسی سالم`;
    icon = Zap;
    iconColor = "blue";
  } else {
    const entries = Object.values(state.results);
    const okCount = entries.filter((x) => x.ok).length;
    title = "نتایج تست سلامت Canary";
    subtitle = `${okCount} از ${entries.length} سرویس سالم (نمایش داخلی پنل)`;
    icon = FlaskConical;
    iconColor = "violet";
  }

  return (
    <SheetModal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
      footer={
        <button type="button" onClick={onClose} class="btn-primary py-2.5 rounded-2xl text-xs">
          بستن
        </button>
      }
    >
      {state.kind === "auto_fetch" && (
        <div class="space-y-2">
          <div class="inset-box p-2.5 text-[10px] leading-relaxed text-[var(--text-secondary)]">
            پروکسی‌های عمومی رایگان به‌دلیل اشتراکی‌بودن معمولاً پینگ بالاتری (۴۰۰ تا ۲۵۰۰ میلی‌ثانیه) دارند و بیشتر به‌عنوان پشتیبان در کنار تونل‌های بومی عمل می‌کنند.
          </div>
          {state.proxies.filter((p) => p.source === "auto").length === 0 ? (
            <div class="inset-box p-4 text-center text-xs text-[var(--text-secondary)]">
              پروکسی عمومی سالم و سریع جدیدی در این نوبت یافت نشد.
            </div>
          ) : (
            <div class="space-y-1.5 max-h-64 overflow-y-auto no-scrollbar">
              {state.proxies
                .filter((p) => p.source === "auto")
                .map((p) => (
                  <div key={p.id} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2">
                    <span dir="ltr" class="px-2 py-0.5 rounded-full text-[9.5px] font-bold badge-success tabular-nums shrink-0">
                      {p.latency_ms ?? 0}ms
                    </span>
                    <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] truncate text-left flex-1">
                      {p.url}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {state.kind === "tunnels" && (
        <div class="space-y-2">
          {state.tunnels.map((tun) => (
            <div key={tun.id} class="inset-box p-2.5 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span
                  dir="ltr"
                  class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                    tun.active ? "badge-success" : "badge-danger"
                  }`}
                >
                  {tun.active ? `متصل · ${tun.latency_ms ?? 0}ms` : "قطع / خطا"}
                </span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-bold text-xs truncate">{tun.label}</span>
                  <span
                    class={`w-2 h-2 rounded-full shrink-0 ${
                      tun.active ? "bg-status-success" : "bg-status-danger"
                    }`}
                  />
                </div>
              </div>
              <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] flex items-center justify-between gap-2">
                <span class="truncate">{tun.url || tun.default_url}</span>
                {tun.ip && <span class="shrink-0">IP: {tun.ip}</span>}
              </div>
              {!tun.active && tun.error && (
                <div dir="ltr" class="text-[9.5px] font-mono text-status-danger break-all text-left">
                  {tun.error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.kind === "speedtest" && (
        <div class="space-y-1.5 max-h-72 overflow-y-auto no-scrollbar">
          <div class="inset-box px-2.5 py-2 flex items-center justify-between gap-2">
            <span
              dir="ltr"
              class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums ${
                state.direct_healthy ? "badge-success" : "badge-danger"
              }`}
            >
              {state.direct_healthy ? `${state.direct_latency_ms}ms` : "خطا"}
            </span>
            <span class="text-xs font-extrabold">مسیر مستقیم سرور (Direct)</span>
          </div>
          {state.proxies.map((p) => (
            <div key={p.id} class="inset-box p-2.5 space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span
                  dir="ltr"
                  class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                    p.healthy ? "badge-success" : "badge-danger"
                  }`}
                >
                  {p.healthy && p.latency_ms != null ? `${p.latency_ms}ms` : `خطا (${p.failures})`}
                </span>
                <span class="text-xs font-bold truncate">{p.label || "Proxy"}</span>
              </div>
              <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] truncate text-left">
                {p.url}
              </div>
              {!p.healthy && p.last_error && (
                <div dir="ltr" class="text-[9.5px] font-mono text-status-danger break-all text-left">
                  {p.last_error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.kind === "canary" && (
        <div class="space-y-1.5 max-h-72 overflow-y-auto no-scrollbar">
          {Object.entries(state.results)
            .sort(([, a], [, b]) => Number(a.ok) - Number(b.ok))
            .map(([pid, info]) => (
              <div key={pid} class="inset-box px-2.5 py-2 space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span
                    class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                      info.ok ? "badge-success" : "badge-danger"
                    }`}
                  >
                    {info.ok ? "سالم" : "خطا"}
                  </span>
                  <span dir="ltr" class="font-mono font-bold text-[11px] truncate">
                    {pid}
                  </span>
                </div>
                {info.detail && (
                  <div dir="ltr" class="text-[9.5px] font-mono text-[var(--text-secondary)] break-all text-left">
                    {info.detail}
                  </div>
                )}
              </div>
            ))}
        </div>
      )}
    </SheetModal>
  );
}

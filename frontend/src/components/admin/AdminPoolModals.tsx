import { useEffect, useState } from "preact/hooks";
import { Bot, Camera, Check, Copy, FlaskConical, Globe, Plus, RefreshCw, Shield, Trash2, Zap } from "lucide-preact";
import { PickerField } from "../PickerField";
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

  useEffect(() => {
    if (!open) {
      setUrl("");
      setLabel("");
    }
  }, [open]);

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
          <div dir="ltr" class="flex flex-wrap justify-start gap-1.5">
            {[
              { label: "Opera Proxy", url: "http://opera-proxy:18080" },
              { label: "Psiphon", url: "socks5://psiphon:1080" },
              { label: "WARP", url: "socks5://warp:1080" },
              { label: "Windscribe", url: "http://windscribe:8888" },
              { label: "NordVPN", url: "http://nordvpn:8888" },
              { label: "Hide.me 1", url: "socks5://hideme:1080" },
              { label: "Hide.me 2", url: "socks5://hideme-2:1080" },
              { label: "Lantern", url: "socks5://lantern:1080" },
              { label: "Geph5", url: "socks5://geph:9909" },
              { label: "Gluetun 1", url: "http://gluetun:8888" },
              { label: "Gluetun 2", url: "http://gluetun-2:8888" },
            ].map((preset) => (
              <button
                key={preset.url}
                type="button"
                dir="ltr"
                onClick={() => {
                  setUrl(preset.url);
                  setLabel(preset.label);
                }}
                class="inset-box px-2.5 py-1 rounded-full text-[10px] font-bold text-[var(--accent)] inline-flex items-center gap-1"
              >
                <Plus size={11} strokeWidth={2.5} />
                <span>{preset.label}</span>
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
              placeholder="http://opera-proxy:18080 / socks5://psiphon:1080"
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
    if (open) {
      setKind(initialKind);
    } else {
      setIgPlatform("instagram");
      setIgLabel("");
      setIgUser("");
      setIgProxy("");
      setIgCookie("");
      setIgMaxDaily("25");
      setIgMinInterval("45");
      setUbLabel("");
      setUbPhone("");
      setUbSession("");
    }
  }, [open, initialKind]);

  // Multi-platform Cookie fields
  const [igPlatform, setIgPlatform] = useState("instagram");
  const [igLabel, setIgLabel] = useState("");
  const [igUser, setIgUser] = useState("");
  const [igProxy, setIgProxy] = useState("");
  const [igCookie, setIgCookie] = useState("");
  const [igMaxDaily, setIgMaxDaily] = useState("25");
  const [igMinInterval, setIgMinInterval] = useState("45");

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
          platform: igPlatform,
          label: igLabel.trim(),
          username: igUser.trim().replace(/^@/, ""),
          cookies: igCookie.trim(),
          proxy_url: igProxy.trim() || null,
          max_daily_requests: Math.max(0, Number(igMaxDaily) || 0),
          min_interval_seconds: Math.max(0, Number(igMinInterval) || 0),
        });
        setIgPlatform("instagram");
        setIgLabel("");
        setIgUser("");
        setIgProxy("");
        setIgCookie("");
        setIgMaxDaily("25");
        setIgMinInterval("45");
        onNotify("✅ اکانت/کوکی به استخر چندپلتفرمه اضافه شد.");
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
      subtitle="حساب کمکی برای پایداری و سرعت دانلود"
      icon={kind === "ig" ? Camera : Bot}
      iconColor={kind === "ig" ? "pink" : "blue"}
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            class="btn-secondary rounded-2xl py-2.5 text-xs"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class="btn-teal-action rounded-2xl py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus size={14} strokeWidth={2.6} />
            <span>{busy ? "در حال ذخیره..." : "ثبت در استخر"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3.5 text-xs">
        {/* Kind Segment */}
        <div class="ios-segment-track p-1">
          <button
            type="button"
            onClick={() => setKind("ig")}
            class={`ios-segment-btn py-2 flex items-center justify-center gap-1.5 ${kind === "ig" ? "ios-segment-active" : ""}`}
          >
            <Camera size={13} class="text-brand-ig" />
            <span>اکانت / کوکی</span>
          </button>
          <button
            type="button"
            onClick={() => setKind("tg")}
            class={`ios-segment-btn py-2 flex items-center justify-center gap-1.5 ${kind === "tg" ? "ios-segment-active" : ""}`}
          >
            <Bot size={13} class="text-brand-tg" />
            <span>یوزربات تلگرام</span>
          </button>
        </div>

        {kind === "ig" ? (
          <div class="space-y-3">
            <div>
              <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                پلتفرم هدف (مخصوص کاربران سوپر VIP+)
              </label>
              <PickerField
                ltr
                title="انتخاب پلتفرم کوکی"
                icon={Camera}
                iconColor="pink"
                value={igPlatform}
                onChange={setIgPlatform}
                options={[
                  { value: "instagram", label: "Instagram", description: "استوری، پیج خصوصی و ریلز", ltr: true },
                  { value: "youtube", label: "YouTube", description: "دور زدن خطای not a bot و کیفیت 4K", ltr: true },
                  { value: "ytmusic", label: "YouTube Music", description: "موزیک و پلی‌لیست با کیفیت بالا", ltr: true },
                  { value: "twitter", label: "X / Twitter", description: "پست‌های حساس و کاهش ریت‌لیمیت", ltr: true },
                  { value: "tiktok", label: "TikTok", description: "پست‌های نیازمند لاگین", ltr: true },
                  { value: "facebook", label: "Facebook", description: "ویدیوهای خصوصی و محدود", ltr: true },
                  { value: "threads", label: "Threads", description: "محتوای محدود Meta", ltr: true },
                  { value: "reddit", label: "Reddit", description: "پست‌های NSFW و محدود", ltr: true },
                  { value: "twitch", label: "Twitch", description: "VODهای سابسکرایبر", ltr: true },
                  { value: "spotify", label: "Spotify", description: "لینک‌های خصوصی", ltr: true },
                  { value: "apple_music", label: "Apple Music", description: "ترک‌ها و متادیتا", ltr: true },
                  { value: "soundcloud", label: "SoundCloud", description: "استریم با کیفیت بالاتر", ltr: true },
                  { value: "adult_18", label: "Adult (+18)", description: "سایت‌های نیازمند نشست", ltr: true },
                ]}
                class="w-full"
              />
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  برچسب اکانت <span class="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  value={igLabel}
                  onInput={(e) => setIgLabel((e.target as HTMLInputElement).value)}
                  placeholder="مثلاً: yt-acc-1"
                  class="input-base py-2 text-xs"
                />
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  یوزرنیم / شناسه اکانت <span class="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={igUser}
                  onInput={(e) => setIgUser((e.target as HTMLInputElement).value)}
                  placeholder="@username"
                  class="input-base py-2 text-xs font-mono text-start"
                />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  سقف روزانه ضدبن (0=نامحدود)
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={igMaxDaily}
                  onInput={(e) => setIgMaxDaily((e.target as HTMLInputElement).value)}
                  class="input-base py-2 text-xs font-mono text-start"
                />
              </div>
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  فاصله هر درخواست (ثانیه)
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={igMinInterval}
                  onInput={(e) => setIgMinInterval((e.target as HTMLInputElement).value)}
                  class="input-base py-2 text-xs font-mono text-start"
                />
              </div>
            </div>
            <div>
              <div class="flex items-center justify-between gap-2 mb-1">
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)]">پروکسی چسبان اختصاصی (Sticky)</label>
                <span class="badge-muted px-2 py-0.5 rounded-full text-[9.5px] font-bold">پیشنهادی</span>
              </div>
              <input
                type="text"
                dir="ltr"
                value={igProxy}
                onInput={(e) => setIgProxy((e.target as HTMLInputElement).value)}
                placeholder="socks5://host:port"
                class="input-base py-2 text-xs font-mono text-start"
              />
            </div>
            <div>
              <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                کوکی نشست (sessionid / Netscape) <span class="text-status-danger">*</span>
              </label>
              <textarea
                rows={4}
                dir="ltr"
                value={igCookie}
                onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                placeholder="sessionid=... یا محتوای کامل cookies.txt"
                class="input-base text-[11px] font-mono text-start leading-relaxed"
              />
              <div class="text-[10px] text-[var(--text-secondary)] mt-1">
                کوکی قبل از ذخیره رمزنگاری می‌شود و فقط در هر job به‌صورت ایزوله مصرف خواهد شد.
              </div>
            </div>
          </div>
        ) : (
          <div class="space-y-3">
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                  نام نمایشی <span class="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  value={ubLabel}
                  onInput={(e) => setUbLabel((e.target as HTMLInputElement).value)}
                  placeholder="مثلاً: bot-1"
                  class="input-base py-2 text-xs"
                />
              </div>
              <div>
                <div class="flex items-center justify-between gap-1 mb-1">
                  <label class="text-[10.5px] font-semibold text-[var(--text-secondary)]">شماره تماس</label>
                  <span class="badge-muted px-1.5 py-0.5 rounded-full text-[9px] font-bold">اختیاری</span>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={ubPhone}
                  onInput={(e) => setUbPhone((e.target as HTMLInputElement).value)}
                  placeholder="+98912..."
                  class="input-base py-2 text-xs font-mono text-start"
                />
              </div>
            </div>
            <div>
              <label class="text-[10.5px] font-semibold text-[var(--text-secondary)] block mb-1">
                رشته سشن MTProto <span class="text-status-danger">*</span>
              </label>
              <textarea
                rows={4}
                dir="ltr"
                value={ubSession}
                onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
                placeholder="Pyrogram / Kurigram String Session"
                class="input-base text-[11px] font-mono text-start leading-relaxed"
              />
              <div class="text-[10px] text-[var(--text-secondary)] mt-1">
                سشن رمزنگاری‌شده نگهداری می‌شود و برای دریافت لینک‌های خصوصی تلگرام استفاده می‌شود.
              </div>
            </div>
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

export interface CanaryResultEntry {
  ok: boolean;
  detail: string;
  method?: string;
  route?: string;
  reason?: string;
}

export type PoolResultModalState =
  | {
      kind: "auto_fetch";
      fetched_candidates: number;
      verified_count: number;
      total_pool: number;
      sources?: string[];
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
      results: Record<string, CanaryResultEntry>;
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

function CopyChip({ value, label }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard.writeText(value).catch(() => {});
        hapticImpact("light");
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
      title="کپی"
      class="inset-box px-2 py-1 rounded-lg text-[9.5px] font-bold inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--accent)] shrink-0 select-none touch-manipulation"
    >
      {done ? <Check size={11} class="text-status-success" /> : <Copy size={11} />}
      {label && <span>{done ? "کپی شد" : label}</span>}
    </button>
  );
}

function buildReportText(state: PoolResultModalState): string {
  if (state.kind === "tunnels") {
    return state.tunnels
      .map(
        (t) =>
          `${t.label} (${t.url || t.default_url}): ${t.active ? `${t.latency_ms ?? 0}ms IP=${t.ip || "-"}` : `ERROR: ${t.error || "unreachable"}`}`,
      )
      .join("\n");
  }
  if (state.kind === "speedtest") {
    const lines = [`Direct: ${state.direct_healthy ? `${state.direct_latency_ms}ms` : "ERROR"}`];
    for (const p of state.proxies) {
      lines.push(`${p.label || p.id} (${p.url}): ${p.healthy ? `${p.latency_ms ?? 0}ms` : p.last_error || `failures=${p.failures}`}`);
    }
    return lines.join("\n");
  }
  if (state.kind === "auto_fetch") {
    const autoList = state.proxies.filter((p) => p.source === "auto");
    return [
      `Auto-Fetch: ${state.verified_count}/${state.fetched_candidates} verified (total pool: ${state.total_pool})`,
      ...(state.sources || []).map((s) => `Feed: ${s}`),
      ...autoList.map((p) => `${p.url} -> ${p.latency_ms ?? 0}ms`),
    ].join("\n");
  }
  return Object.entries(state.results)
    .map(
      ([pid, info]) =>
        `${pid}: ${info.ok ? "OK" : "FAIL"} | method=${info.method || "-"} | route=${info.route || "-"} | ${info.detail || ""}${info.reason ? ` | reason=${info.reason}` : ""}`,
    )
    .join("\n");
}

interface PoolActionResultModalProps {
  state: PoolResultModalState | null;
  onClose: () => void;
}

interface ProxyMatrixRoute {
  id: string;
  label: string;
  url: string;
  ok: boolean;
  detail: string;
  latency_ms: number;
  reason?: string;
}

interface ProxyMatrixReport {
  platform_id: string;
  ok_count: number;
  total: number;
  direct: { ok: boolean; detail: string; latency_ms: number; reason?: string };
  routes: ProxyMatrixRoute[];
}

export function PoolActionResultModal({ state, onClose }: PoolActionResultModalProps) {
  const [copiedAll, setCopiedAll] = useState(false);
  const [matrixByPlatform, setMatrixByPlatform] = useState<Record<string, ProxyMatrixReport>>({});
  const [matrixBusyId, setMatrixBusyId] = useState<string | null>(null);
  const [matrixErrByPlatform, setMatrixErrByPlatform] = useState<Record<string, string>>({});

  async function runProxyMatrix(pid: string) {
    setMatrixBusyId(pid);
    setMatrixErrByPlatform((prev) => ({ ...prev, [pid]: "" }));
    hapticImpact("light");
    try {
      const res = await api.post<{ ok: boolean } & ProxyMatrixReport>(
        `/api/admin/health/canary/${encodeURIComponent(pid)}/proxies`,
      );
      setMatrixByPlatform((prev) => ({
        ...prev,
        [pid]: {
          platform_id: res.platform_id,
          ok_count: res.ok_count,
          total: res.total,
          direct: res.direct,
          routes: res.routes || [],
        },
      }));
      hapticNotify(res.ok_count > 0 || res.direct.ok ? "success" : "warning");
    } catch (err) {
      hapticNotify("error");
      setMatrixErrByPlatform((prev) => ({ ...prev, [pid]: (err as Error).message }));
    } finally {
      setMatrixBusyId(null);
    }
  }

  if (!state) return null;

  let title = "";
  let subtitle: string | undefined;
  let icon = Globe;
  let iconColor: "green" | "amber" | "blue" | "violet" = "blue";

  if (state.kind === "auto_fetch") {
    title = "نتیجه دریافت خودکار پروکسی‌ها";
    subtitle = `${state.verified_count} سالم از ${state.fetched_candidates} کاندیدا (کل استخر: ${state.total_pool})`;
    icon = RefreshCw;
    iconColor = "green";
  } else if (state.kind === "tunnels") {
    title = "وضعیت تونل‌های بومی سرور";
    icon = Shield;
    iconColor = "amber";
  } else if (state.kind === "speedtest") {
    title = "نتیجه تست سرعت استخر";
    icon = Zap;
    iconColor = "blue";
  } else {
    title = "نتایج تست سلامت Canary";
    icon = FlaskConical;
    iconColor = "violet";
  }

  return (
    <SheetModal
      open
      tall
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              void navigator.clipboard.writeText(buildReportText(state)).catch(() => {});
              hapticImpact("light");
              setCopiedAll(true);
              setTimeout(() => setCopiedAll(false), 1500);
            }}
            class="inset-box py-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 select-none touch-manipulation"
          >
            {copiedAll ? <Check size={14} class="text-status-success" /> : <Copy size={14} />}
            <span>{copiedAll ? "گزارش کپی شد" : "کپی کل گزارش"}</span>
          </button>
          <button type="button" onClick={onClose} class="btn-primary py-2.5 rounded-2xl text-xs">
            بستن
          </button>
        </div>
      }
    >
      {state.kind === "auto_fetch" && (
        <div class="space-y-2.5 select-text">
          <div class="inset-box p-3 space-y-1.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
            <div class="font-bold text-[var(--text-primary)]">این عملیات چه کاری انجام داد؟</div>
            <div>
              1. از فیدهای عمومی پروکسی لیست کاندیداها را دریافت کرد ({state.fetched_candidates} مورد).
            </div>
            <div>
              2. اتصال هم‌زمان آن‌ها را به <span dir="ltr" class="font-mono">api.telegram.org</span> تست کرد ({state.verified_count} مورد سالم).
            </div>
            <div>
              3. پروکسی‌های سالم و سریع با برچسب <span dir="ltr" class="font-mono">Auto-</span> جایگزین شدند (پروکسی‌های دستی و تونل‌های بومی دست‌نخورده می‌مانند؛ پینگ 400 تا 2500ms برای پروکسی عمومی رایگان طبیعی است).
            </div>
          </div>

          {state.sources && state.sources.length > 0 && (
            <div class="inset-box p-2.5 space-y-1">
              <div class="text-[10px] font-bold text-[var(--text-secondary)]">منابع فید بررسی‌شده:</div>
              {state.sources.map((src) => (
                <div key={src} class="flex items-center justify-between gap-2">
                  <CopyChip value={src} />
                  <div dir="ltr" class="text-[9.5px] font-mono text-[var(--text-secondary)] break-all text-left flex-1 select-text">
                    {src}
                  </div>
                </div>
              ))}
            </div>
          )}

          {state.proxies.filter((p) => p.source === "auto").length === 0 ? (
            <div class="inset-box p-4 text-center text-xs text-[var(--text-secondary)]">
              پروکسی عمومی سالمی در این نوبت یافت نشد (ممکن است لیست منبع موقتاً کند یا محدود شده باشد).
            </div>
          ) : (
            <div class="space-y-1.5">
              {state.proxies
                .filter((p) => p.source === "auto")
                .map((p) => (
                  <div key={p.id} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2">
                    <span dir="ltr" class="px-2 py-0.5 rounded-full text-[9.5px] font-bold badge-success tabular-nums shrink-0">
                      {p.latency_ms ?? 0}ms
                    </span>
                    <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] break-all text-left flex-1 select-text">
                      {p.url}
                    </div>
                    <CopyChip value={p.url} />
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {state.kind === "tunnels" && (
        <div class="space-y-2 select-text">
          {state.tunnels.map((tun) => {
            const copyTarget = `${tun.url || tun.default_url}${tun.ip ? ` | IP: ${tun.ip}` : ""}${!tun.active && tun.error ? ` | ${tun.error}` : ""}`;
            const notStarted =
              !tun.active &&
              /name or service not known|nodename nor servname|temporary failure in name resolution/i.test(
                tun.error || "",
              );
            return (
              <div key={tun.id} class="inset-box p-3 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span
                    dir="ltr"
                    class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                      tun.active ? "badge-success" : "badge-danger"
                    }`}
                  >
                    {tun.active
                      ? tun.latency_ms != null
                        ? `${tun.latency_ms}ms`
                        : "فعال"
                      : notStarted
                        ? "غیرفعال"
                        : "قطع / خطا"}
                  </span>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <CopyChip value={copyTarget} />
                    <span dir="ltr" class="font-bold text-xs truncate">{tun.label}</span>
                    <span
                      class={`w-2 h-2 rounded-full shrink-0 ${
                        tun.active ? "bg-status-success" : "bg-status-danger"
                      }`}
                    />
                  </div>
                </div>
                <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] flex items-center justify-between gap-2 select-text">
                  <span class="break-all">{tun.url || tun.default_url}</span>
                  {tun.ip && <span class="shrink-0 font-bold text-[var(--text-primary)]">IP: {tun.ip}</span>}
                </div>
                {!tun.active && tun.error && (
                  <div class="space-y-0.5">
                    <div dir="ltr" class="text-[10px] font-mono text-status-danger break-all text-left select-text">
                      {tun.error}
                    </div>
                    {notStarted && (
                      <div class="text-[9.5px] text-[var(--text-secondary)]">
                        کانتینر این سرویس با پروفایل Docker مربوطه بالا نیامده است.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {state.kind === "speedtest" && (
        <div class="space-y-2 select-text">
          <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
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
            <div key={p.id} class="inset-box p-3 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span
                  dir="ltr"
                  class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                    p.healthy ? "badge-success" : "badge-danger"
                  }`}
                >
                  {p.healthy && p.latency_ms != null ? `${p.latency_ms}ms` : `خطا (${p.failures})`}
                </span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <CopyChip value={`${p.url}${p.last_error ? ` | ${p.last_error}` : ""}`} />
                  <span dir="ltr" class="text-xs font-bold truncate">{p.label || "Proxy"}</span>
                </div>
              </div>
              <div dir="ltr" class="text-[10px] font-mono text-[var(--text-secondary)] break-all text-left select-text">
                {p.url}
              </div>
              {!p.healthy && p.last_error && (
                <div dir="ltr" class="text-[10px] font-mono text-status-danger break-all text-left select-text">
                  {p.last_error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.kind === "canary" && (
        <div class="space-y-2 select-text">
          {Object.entries(state.results)
            .sort(([, a], [, b]) => Number(a.ok) - Number(b.ok))
            .map(([pid, info]) => {
              const matrix = matrixByPlatform[pid];
              const busy = matrixBusyId === pid;
              const matrixErr = matrixErrByPlatform[pid];
              return (
                <div key={pid} class="inset-box px-3 py-2.5 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span
                      class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 ${
                        info.ok ? "badge-success" : "badge-danger"
                      }`}
                    >
                      {info.ok ? "سالم" : "خطا"}
                    </span>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <CopyChip
                        value={`${pid}: ${info.ok ? "OK" : "FAIL"} | ${info.method || ""} | ${info.route || ""} | ${info.detail || ""}`}
                      />
                      <span dir="ltr" class="font-mono font-bold text-xs truncate">
                        {pid}
                      </span>
                    </div>
                  </div>
                  {info.method && (
                    <div class="text-[10px] text-[var(--text-secondary)] select-text">
                      <span class="font-bold text-[var(--text-primary)]">روش پشتیبانی: </span>
                      <span>{info.method}</span>
                    </div>
                  )}
                  {info.route && (
                    <div class="text-[10px] text-[var(--text-secondary)] select-text">
                      <span class="font-bold text-[var(--text-primary)]">مسیر قابل استفاده: </span>
                      <span class={info.ok ? "text-status-success font-bold" : "text-status-danger font-bold"}>
                        {info.route}
                      </span>
                    </div>
                  )}
                  {!info.ok && info.reason && (
                    <div class="text-[10px] text-status-warning font-bold select-text">
                      دلیل خطا: {info.reason}
                    </div>
                  )}
                  <div class="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void runProxyMatrix(pid)}
                      class="badge-accent px-2.5 py-1 rounded-xl text-[10px] font-bold inline-flex items-center gap-1.5 select-none touch-manipulation disabled:opacity-60"
                    >
                      <RefreshCw size={11} class={busy ? "animate-spin" : ""} />
                      <span>{busy ? "در حال تست پروکسی‌ها..." : matrix ? "تست مجدد با همه پروکسی‌ها" : "تست با همه پروکسی‌ها"}</span>
                    </button>
                    {info.detail && (
                      <div dir="ltr" class="text-[9.5px] font-mono text-[var(--text-secondary)] truncate text-left select-text">
                        {info.detail}
                      </div>
                    )}
                  </div>

                  {matrixErr && (
                    <div class="text-[10px] text-status-danger font-bold">{matrixErr}</div>
                  )}

                  {matrix && (
                    <div class="pt-2 border-t border-[var(--border-subtle)] space-y-1.5 text-[10px]">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-[var(--text-primary)]">نتیجه روی پروکسی‌های فعال:</span>
                        <span
                          class={`px-2 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums ${
                            matrix.total === 0
                              ? "badge-muted"
                              : matrix.ok_count === matrix.total
                                ? "badge-success"
                                : matrix.ok_count > 0
                                  ? "badge-warning"
                                  : "badge-danger"
                          }`}
                        >
                          {matrix.ok_count} از {matrix.total} موفق
                        </span>
                      </div>

                      <div class="flex items-center justify-between gap-2 py-1 border-b border-[var(--border-subtle)]">
                        <span
                          dir="ltr"
                          class={`px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                            matrix.direct.ok ? "badge-success" : "badge-danger"
                          }`}
                        >
                          {matrix.direct.ok ? `${matrix.direct.latency_ms}ms` : "خطا"}
                        </span>
                        <span class="font-bold truncate">مسیر مستقیم (Direct)</span>
                      </div>

                      {matrix.routes.length === 0 ? (
                        <div class="text-[var(--text-secondary)] py-1">
                          پروکسی فعالی در استخر ثبت نشده است.
                        </div>
                      ) : (
                        <div class="divide-y divide-[var(--border-subtle)]">
                          {matrix.routes.map((rt) => (
                            <div key={rt.id} class="py-1.5 last:pb-0 space-y-0.5">
                              <div class="flex items-center justify-between gap-2">
                                <span
                                  dir="ltr"
                                  class={`px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                                    rt.ok ? "badge-success" : "badge-danger"
                                  }`}
                                >
                                  {rt.ok ? `${rt.latency_ms}ms` : rt.detail}
                                </span>
                                <div class="min-w-0 text-end">
                                  <div class="font-bold truncate">{rt.label}</div>
                                  <div dir="ltr" class="font-mono text-[9.5px] text-[var(--text-secondary)] truncate">
                                    {rt.url}
                                  </div>
                                </div>
                              </div>
                              {!rt.ok && rt.reason && (
                                <div class="text-[9.5px] text-status-warning">{rt.reason}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </SheetModal>
  );
}

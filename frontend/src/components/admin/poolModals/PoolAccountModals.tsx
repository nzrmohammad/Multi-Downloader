import { useEffect, useState } from "preact/hooks";
import { Bot, Camera, Check, Globe, Plus, Trash2 } from "lucide-preact";
import { PickerField } from "../../PickerField";
import { SheetModal } from "../../SheetModal";
import { FieldLabel } from "../../FieldLabel";
import { SegmentedBar } from "../../settings/SettingControls";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { ProxyItem } from "../../../types";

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
          <button type="button" onClick={onClose} class="btn-secondary py-2.5">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !url.trim()}
            onClick={submit}
            class="btn-accent py-2.5"
          >
            <Check size={14} />
            <span>{busy ? "در حال ثبت..." : "افزودن پروکسی"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-2.5">
        <div class="space-y-1">
          <div class="text-meta font-bold text-secondary">افزودن سریع تونل‌های بومی:</div>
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
                class="inset-box px-2.5 py-1 rounded-full text-badge font-bold text-accent inline-flex items-center gap-1"
              >
                <Plus size={11} strokeWidth={2.5} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div class="inset-box p-3 space-y-2.5">
          <div>
            <FieldLabel label="آدرس پروکسی:" />
            <input
              type="text"
              dir="ltr"
              value={url}
              onInput={(e) => setUrl((e.target as HTMLInputElement).value)}
              placeholder="http://opera-proxy:18080 / socks5://psiphon:1080"
              class="input-base text-body py-2"
            />
          </div>
          <div>
            <FieldLabel label="برچسب نمایشی:" optional />
            <input
              type="text"
              value={label}
              onInput={(e) => setLabel((e.target as HTMLInputElement).value)}
              placeholder="مثلاً: Opera EU یا Psiphon"
              class="input-base text-body py-2"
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
            class="btn-secondary py-2.5"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            class="btn-teal-action py-2.5"
          >
            <Plus size={14} strokeWidth={2.6} />
            <span>{busy ? "در حال ذخیره..." : "ثبت در استخر"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3.5 text-body">
        {/* Kind Segment */}
        <SegmentedBar
          options={[
            { id: "ig" as const, label: "اکانت / کوکی", icon: Camera, iconClass: "text-brand-ig" },
            { id: "tg" as const, label: "یوزربات تلگرام", icon: Bot, iconClass: "text-brand-tg" },
          ]}
          value={kind}
          onChange={setKind}
        />

        {kind === "ig" ? (
          <div class="space-y-3">
            <div>
              <FieldLabel label="پلتفرم هدف (مخصوص کاربران سوپر VIP+)" />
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
                <FieldLabel label="برچسب اکانت" required />
                <input
                  type="text"
                  value={igLabel}
                  onInput={(e) => setIgLabel((e.target as HTMLInputElement).value)}
                  placeholder="مثلاً: yt-acc-1"
                  class="input-base py-2 text-body"
                />
              </div>
              <div>
                <FieldLabel label="یوزرنیم / شناسه اکانت" required />
                <input
                  type="text"
                  dir="ltr"
                  value={igUser}
                  onInput={(e) => setIgUser((e.target as HTMLInputElement).value)}
                  placeholder="@username"
                  class="input-base py-2 text-body font-mono text-start"
                />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <FieldLabel label="سقف روزانه ضدبن (0=نامحدود)" />
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={igMaxDaily}
                  onInput={(e) => setIgMaxDaily((e.target as HTMLInputElement).value)}
                  class="input-base py-2 text-body font-mono text-start"
                />
              </div>
              <div>
                <FieldLabel label="فاصله هر درخواست (ثانیه)" />
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={igMinInterval}
                  onInput={(e) => setIgMinInterval((e.target as HTMLInputElement).value)}
                  class="input-base py-2 text-body font-mono text-start"
                />
              </div>
            </div>
            <div>
              <FieldLabel label="پروکسی چسبان اختصاصی (Sticky)" optional optionalText="پیشنهادی" />
              <input
                type="text"
                dir="ltr"
                value={igProxy}
                onInput={(e) => setIgProxy((e.target as HTMLInputElement).value)}
                placeholder="socks5://host:port"
                class="input-base py-2 text-body font-mono text-start"
              />
            </div>
            <div>
              <FieldLabel label="کوکی نشست (sessionid / Netscape)" required />
              <textarea
                rows={4}
                dir="ltr"
                value={igCookie}
                onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                placeholder="sessionid=... یا محتوای کامل cookies.txt"
                class="input-base text-meta font-mono text-start leading-relaxed"
              />
              <div class="text-badge text-secondary mt-1">
                کوکی قبل از ذخیره رمزنگاری می‌شود و فقط در هر job به‌صورت ایزوله مصرف خواهد شد.
              </div>
            </div>
          </div>
        ) : (
          <div class="space-y-3">
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <FieldLabel label="نام نمایشی" required />
                <input
                  type="text"
                  value={ubLabel}
                  onInput={(e) => setUbLabel((e.target as HTMLInputElement).value)}
                  placeholder="مثلاً: bot-1"
                  class="input-base py-2 text-body"
                />
              </div>
              <div>
                <FieldLabel label="شماره تماس" optional />
                <input
                  type="text"
                  dir="ltr"
                  value={ubPhone}
                  onInput={(e) => setUbPhone((e.target as HTMLInputElement).value)}
                  placeholder="+98912..."
                  class="input-base py-2 text-body font-mono text-start"
                />
              </div>
            </div>
            <div>
              <FieldLabel label="رشته سشن MTProto" required />
              <textarea
                rows={4}
                dir="ltr"
                value={ubSession}
                onInput={(e) => setUbSession((e.target as HTMLTextAreaElement).value)}
                placeholder="Pyrogram / Kurigram String Session"
                class="input-base text-meta font-mono text-start leading-relaxed"
              />
              <div class="text-badge text-secondary mt-1">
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
            class="btn-secondary py-2.5"
          >
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !proxy}
            onClick={() => {
              if (proxy) void onConfirm(proxy);
            }}
            class="btn-danger py-2.5 rounded-2xl"
          >
            <Trash2 size={14} />
            <span>{busy ? "در حال حذف..." : "حذف نهایی"}</span>
          </button>
        </div>
      }
    >
      {proxy && (
        <div class="inset-box p-3 space-y-2">
          <div class="text-body font-bold text-primary">
            آیا از حذف «{proxy.label || "Proxy"}» مطمئن هستید؟
          </div>
          <div dir="ltr" class="text-meta font-mono text-secondary truncate text-left">
            {proxy.url}
          </div>
        </div>
      )}
    </SheetModal>
  );
}


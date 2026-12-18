import { useEffect, useState } from "preact/hooks";
import { Bot, Camera, Check, Globe, Plus } from "lucide-preact";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";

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
          <div class="text-[10.5px] font-bold text-[var(--text-secondary)]">افزودن سریع تونل‌های بومی / NeoExit:</div>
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
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">برچسب نمایشی (اختیاری):</label>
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

import { useEffect, useRef, useState } from "preact/hooks";
import { Image as ImageIcon, Megaphone, Plus, Send, Upload } from "lucide-preact";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";

interface Props {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type BroadcastSegment = "all" | "active" | "expired" | "buyers" | "wallet";

const SEGMENTS: { id: BroadcastSegment; label: string; summary: string }[] = [
  { id: "all", label: "همه کاربران", summary: "کل کاربران ربات" },
  { id: "active", label: "اشتراک فعال", summary: "دارندگان اشتراک فعال" },
  { id: "expired", label: "منقضی شده", summary: "کاربران بدون اشتراک فعال" },
  { id: "buyers", label: "خریداران", summary: "دارای سابقه خرید یا شارژ" },
  { id: "wallet", label: "دارای موجودی کیف پول", summary: "دارندگان موجودی کیف پول" },
];

export function BroadcastModal({ open, onClose, onNotify }: Props) {
  const [segment, setSegment] = useState<BroadcastSegment>("all");
  const [photoUrl, setPhotoUrl] = useState("");
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setSegment("all");
      setPhotoUrl("");
      setText("");
    }
  }, [open]);

  const activeSeg = SEGMENTS.find((s) => s.id === segment) || SEGMENTS[0];

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload<{ ok: boolean; url: string }>("/api/admin/settings/upload-media", fd);
      setPhotoUrl(res.url);
      hapticNotify("success");
      onNotify("✅ تصویر پیوست آپلود شد.");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setUploading(false);
    }
  }

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ sent: number; failed: number; queued?: boolean }>("/api/admin/broadcast", {
        text: text.trim(),
        segment,
        photo_url: photoUrl.trim() || undefined,
      });
      setText("");
      setPhotoUrl("");
      onClose();
      hapticNotify("success");
      if (res.queued) {
        onNotify(`📣 ارسال همگانی در پس‌زمینه برای ${res.sent} کاربر آغاز شد.`);
      } else {
        onNotify(`📣 ارسال همگانی تمام شد: ${res.sent} موفق، ${res.failed} ناموفق`);
      }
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
      title="ارسال پیام همگانی به کاربران"
      icon={Megaphone}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="space-y-2">
          <div class="inset-box px-3 py-2 flex items-center justify-between text-[11px]">
            <div>
              <span class="text-[var(--text-secondary)]">ارسال به: </span>
              <span class="font-bold">{activeSeg.summary}</span>
            </div>
            <span class="text-status-success font-bold">در پس‌زمینه</span>
          </div>
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={send}
            class="btn-primary rounded-2xl py-2.5 text-xs flex items-center justify-center gap-1.5"
          >
            <Send size={14} />
            <span>{busy ? "در حال ارسال..." : "شروع ارسال همگانی"}</span>
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        {/* Target Segment Selector */}
        <div class="space-y-1.5">
          <div class="text-[11px] font-bold text-[var(--text-secondary)]">گروه هدف دریافت‌کنندگان:</div>
          <div class="flex flex-wrap gap-1.5">
            {SEGMENTS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setSegment(s.id);
                }}
                class={`px-3 py-1.5 rounded-full text-[10.5px] font-bold transition ${
                  segment === s.id ? "btn-primary w-auto" : "inset-box text-[var(--text-secondary)]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Photo Attachment */}
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-1.5 text-[11px] font-bold">
              <ImageIcon size={13} class="text-[var(--accent)]" />
              <span>پیوست تصویر به پیام:</span>
            </div>
            <span class="inset-box px-2 py-0.5 rounded-full text-[9.5px] text-[var(--text-secondary)]">اختیاری</span>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              class="inset-box px-3 py-2 rounded-2xl text-[11px] font-bold shrink-0 inline-flex items-center gap-1"
            >
              {uploading ? <Upload size={12} class="animate-pulse" /> : <Plus size={12} />}
              <span>{uploading ? "آپلود..." : "آپلود"}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              class="hidden"
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                const f = input.files?.[0];
                input.value = "";
                handleFileUpload(f);
              }}
            />
            <input
              type="text"
              dir="ltr"
              value={photoUrl}
              onInput={(e) => setPhotoUrl((e.target as HTMLInputElement).value)}
              placeholder="آدرس تصویر (URL) یا فایل..."
              class="input-base py-2 text-xs flex-1"
            />
          </div>
        </div>

        {/* Message Text */}
        <textarea
          rows={4}
          value={text}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          placeholder="متن پیام همگانی خود را اینجا بنویسید (از ایموجی و متن فرمت‌شده تلگرام پشتیبانی می‌شود)..."
          class="input-base resize-y text-xs leading-relaxed"
        />
      </div>
    </SheetModal>
  );
}

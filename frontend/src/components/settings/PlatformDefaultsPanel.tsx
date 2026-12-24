import { useState } from "preact/hooks";
import { Sliders } from "lucide-preact";
import { api } from "../../lib/api";
import type { Lang } from "../../lib/i18n";
import { hapticNotify } from "../../lib/telegram";
import type { MePayload } from "../../types";
import { AccordionGroup } from "../AccordionGroup";

const DEFAULT_PLATFORMS = [
  { id: "youtube", label: "YouTube" },
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "spotify", label: "Spotify" },
  { id: "soundcloud", label: "SoundCloud" },
  { id: "open_science", label: "Open Science" },
] as const;

const FORMAT_OPTS = ["original", "mp4", "mp3", "m4a", "flac", "pdf"] as const;

interface Props {
  me: MePayload;
  lang: Lang;
  open: boolean;
  onToggle: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function PlatformDefaultsPanel({ me, lang, open, onToggle, onReloadMe, onNotify }: Props) {
  const isEn = lang === "en";
  const current = (me.user.presets?.platform_defaults || {}) as Record<string, string>;
  const [map, setMap] = useState<Record<string, string>>({ ...current });
  const [busy, setBusy] = useState(false);

  async function saveDefaults() {
    setBusy(true);
    try {
      const cleaned: Record<string, string> = {};
      for (const p of DEFAULT_PLATFORMS) {
        const val = map[p.id];
        if (val && val !== "original") cleaned[p.id] = val;
      }
      await api.post("/api/user/settings", {
        presets: { ...(me.user.presets || {}), platform_defaults: cleaned },
      });
      hapticNotify("success");
      onNotify(isEn ? "Default formats saved!" : "فرمت‌های پیش‌فرض ذخیره شدند!");
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccordionGroup
      title={isEn ? "Per-Platform Default Formats" : "فرمت پیش‌فرض هر پلتفرم"}
      subtitle={isEn ? "Auto-select output format per site" : "انتخاب خودکار فرمت خروجی برای هر سرویس"}
      icon={Sliders}
      color="cyan"
      open={open}
      onToggle={onToggle}
    >
      <div class="space-y-2.5 pt-1">
        <div class="grid grid-cols-2 gap-2">
          {DEFAULT_PLATFORMS.map((p) => (
            <label key={p.id} class="inset-box rounded-control p-2 space-y-1">
              <span class="text-badge font-bold text-secondary block">{p.label}</span>
              <select
                dir="ltr"
                value={map[p.id] || "original"}
                onChange={(e) =>
                  setMap((prev) => ({ ...prev, [p.id]: (e.currentTarget as HTMLSelectElement).value }))
                }
                class="input-base py-1 text-meta w-full"
              >
                {FORMAT_OPTS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={saveDefaults} class="btn-accent btn-sm w-full">
          {busy ? "..." : isEn ? "Save Defaults" : "ذخیره پیش‌فرض‌ها"}
        </button>
      </div>
    </AccordionGroup>
  );
}

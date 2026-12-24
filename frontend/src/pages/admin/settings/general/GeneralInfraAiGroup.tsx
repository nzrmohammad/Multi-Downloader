import { AlertTriangle, Globe, Sparkles } from "lucide-preact";
import { AccordionGroup } from "../../../../components/AccordionGroup";
import { IosTile } from "../../../../components/IosTile";
import { IosToggleRow } from "../../../../components/settings/SettingControls";
import type { AdminStoreSettings } from "../../../../types";

type ProxyFieldKey =
  | "warp_proxy_url"
  | "outbound_proxy_url"
  | "opera_proxy_url"
  | "psiphon_proxy_url"
  | "windscribe_proxy_url"
  | "nordvpn_proxy_url"
  | "hideme_proxy_url"
  | "hideme2_proxy_url"
  | "lantern_proxy_url"
  | "geph_proxy_url";

const PROXY_PAIR_ROWS: readonly [
  { key: ProxyFieldKey; label: string; placeholder: string },
  { key: ProxyFieldKey; label: string; placeholder: string },
][] = [
  [
    { key: "opera_proxy_url", label: "Opera Proxy URL", placeholder: "http://opera-proxy:18080" },
    { key: "psiphon_proxy_url", label: "Psiphon Proxy URL", placeholder: "socks5://psiphon:1080" },
  ],
  [
    { key: "windscribe_proxy_url", label: "Windscribe Proxy URL", placeholder: "http://windscribe:8888" },
    { key: "nordvpn_proxy_url", label: "NordVPN Proxy URL", placeholder: "http://nordvpn:8888" },
  ],
  [
    { key: "hideme_proxy_url", label: "Hide.me 1 Proxy URL", placeholder: "socks5://hideme:1080" },
    { key: "hideme2_proxy_url", label: "Hide.me 2 Proxy URL", placeholder: "socks5://hideme-2:1080" },
  ],
  [
    { key: "lantern_proxy_url", label: "Lantern Proxy URL", placeholder: "socks5://lantern:1080" },
    { key: "geph_proxy_url", label: "Geph5 Proxy URL", placeholder: "socks5://geph:9909" },
  ],
];

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  open: boolean;
  onToggle: () => void;
}

export function GeneralInfraAiGroup({ settings, onPatch, open, onToggle }: Props) {
  return (
    <AccordionGroup
      title="تونل‌های ضدتحریم و کلیدهای هوش مصنوعی"
      subtitle="پراکسی کمکی، هشدار و کلیدهای AI"
      color="cyan"
      icon={Globe}
      open={open}
      onToggle={onToggle}
    >
      <div class="space-y-4 text-body">
        <div class="space-y-2.5">
          <div class="flex items-center gap-2 font-extrabold text-meta text-accent">
            <IosTile color="cyan" icon={Globe} size={12} compact solid />
            <span>تونل‌های پشتیبان و ضدتحریم (Proxy Fallback)</span>
          </div>
          <div class="grid grid-cols-1 gap-2">
            <div>
              <label class="field-hint block mb-0.5">WARP Proxy URL</label>
              <input
                type="text"
                dir="ltr"
                value={settings.warp_proxy_url}
                onInput={(e) => onPatch({ warp_proxy_url: (e.target as HTMLInputElement).value })}
                placeholder="socks5://warp:1080"
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            <div>
              <label class="field-hint block mb-0.5">Gluetun / Outbound Proxy URL</label>
              <input
                type="text"
                dir="ltr"
                value={settings.outbound_proxy_url}
                onInput={(e) => onPatch({ outbound_proxy_url: (e.target as HTMLInputElement).value })}
                placeholder="http://gluetun:8888"
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            {PROXY_PAIR_ROWS.map(([left, right]) => (
              <div key={left.key} class="grid grid-cols-2 gap-2">
                {[left, right].map((field) => (
                  <div key={field.key}>
                    <label class="field-hint block mb-0.5">{field.label}</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={settings[field.key]}
                      onInput={(e) => onPatch({ [field.key]: (e.target as HTMLInputElement).value } as Partial<AdminStoreSettings>)}
                      placeholder={field.placeholder}
                      class="input-base py-1.5 text-meta font-mono text-start"
                    />
                  </div>
                ))}
              </div>
            ))}
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="field-hint block mb-0.5">تاخیر درخواست yt-dlp (ثانیه)</label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={5}
                  dir="ltr"
                  value={settings.ytdlp_sleep_requests}
                  onInput={(e) =>
                    onPatch({ ytdlp_sleep_requests: Math.min(5, Math.max(0, Number((e.target as HTMLInputElement).value) || 0)) })
                  }
                  class="input-base py-1.5 text-meta font-mono text-start"
                />
              </div>
              <div>
                <label class="field-hint block mb-0.5">قرنطینه پروکسی خطادار (ثانیه)</label>
                <input
                  type="number"
                  min={30}
                  max={7200}
                  dir="ltr"
                  value={settings.proxy_cooldown_seconds}
                  onInput={(e) => {
                    const val = (e.target as HTMLInputElement).value;
                    if (val === "") return;
                    const n = Number(val);
                    if (!Number.isNaN(n)) onPatch({ proxy_cooldown_seconds: n });
                  }}
                  onBlur={(e) => {
                    const n = Math.min(7200, Math.max(30, Number((e.target as HTMLInputElement).value) || 300));
                    onPatch({ proxy_cooldown_seconds: n });
                  }}
                  class="input-base py-1.5 text-meta font-mono text-start"
                />
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="field-hint block mb-0.5">Cobalt Fallback URL</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.cobalt_api_url}
                  onInput={(e) => onPatch({ cobalt_api_url: (e.target as HTMLInputElement).value })}
                  placeholder="https://..."
                  class="input-base py-1.5 text-meta font-mono text-start"
                />
              </div>
              <div>
                <label class="field-hint block mb-0.5">Piped API URL</label>
                <input
                  type="text"
                  dir="ltr"
                  value={settings.piped_api_url}
                  onInput={(e) => onPatch({ piped_api_url: (e.target as HTMLInputElement).value })}
                  placeholder="https://pipedapi.kavin.rocks"
                  class="input-base py-1.5 text-meta font-mono text-start"
                />
              </div>
            </div>
          </div>
          <div class="pt-1 border-t border-subtle">
            <IosToggleRow
              flat
              icon={AlertTriangle}
              color="amber"
              title="هشدار ساعتی خودکار Canary در تاپیک Alerts"
              checked={settings.canary_alerts_enabled}
              onToggle={() => onPatch({ canary_alerts_enabled: !settings.canary_alerts_enabled })}
            />
          </div>
        </div>

        <div class="pt-3 border-t border-subtle space-y-2.5">
          <div class="flex items-center gap-2 font-extrabold text-meta text-status-info">
            <IosTile color="violet" icon={Sparkles} size={12} compact solid />
            <span>کلیدهای ابزارهای هوشمند (Pro AI Suite)</span>
          </div>
          <div>
            <label class="field-hint block mb-0.5">AudD API Token (تشخیص آهنگ / Shazam)</label>
            <input
              type="password"
              dir="ltr"
              value={settings.audd_api_token}
              onInput={(e) => onPatch({ audd_api_token: (e.target as HTMLInputElement).value })}
              placeholder="AudD Token..."
              class="input-base py-1.5 text-meta font-mono text-start"
            />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="field-hint block mb-0.5">Whisper API Key</label>
              <input
                type="password"
                dir="ltr"
                value={settings.whisper_api_key}
                onInput={(e) => onPatch({ whisper_api_key: (e.target as HTMLInputElement).value })}
                placeholder="sk-..."
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            <div>
              <label class="field-hint block mb-0.5">Whisper Model</label>
              <input
                type="text"
                dir="ltr"
                value={settings.whisper_model}
                onInput={(e) => onPatch({ whisper_model: (e.target as HTMLInputElement).value })}
                placeholder="whisper-1"
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
          </div>
          <div>
            <label class="field-hint block mb-0.5">Whisper Endpoint URL</label>
            <input
              type="text"
              dir="ltr"
              value={settings.whisper_api_url}
              onInput={(e) => onPatch({ whisper_api_url: (e.target as HTMLInputElement).value })}
              class="input-base py-1.5 text-meta font-mono text-start"
            />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="field-hint block mb-0.5">LLM API Key (خلاصه‌سازی / ترجمه)</label>
              <input
                type="password"
                dir="ltr"
                value={settings.llm_api_key}
                onInput={(e) => onPatch({ llm_api_key: (e.target as HTMLInputElement).value })}
                placeholder="sk-..."
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
            <div>
              <label class="field-hint block mb-0.5">LLM Model</label>
              <input
                type="text"
                dir="ltr"
                value={settings.llm_model}
                onInput={(e) => onPatch({ llm_model: (e.target as HTMLInputElement).value })}
                placeholder="gpt-4o-mini"
                class="input-base py-1.5 text-meta font-mono text-start"
              />
            </div>
          </div>
          <div>
            <label class="field-hint block mb-0.5">LLM Endpoint URL</label>
            <input
              type="text"
              dir="ltr"
              value={settings.llm_api_url}
              onInput={(e) => onPatch({ llm_api_url: (e.target as HTMLInputElement).value })}
              class="input-base py-1.5 text-meta font-mono text-start"
            />
          </div>
        </div>

        <div class="pt-3 border-t border-subtle space-y-2.5">
          <div class="flex items-center gap-2 font-extrabold text-meta text-accent">
            <IosTile color="green" icon={Globe} size={12} compact solid />
            <span>کلیدهای جستجو و دانلود استوک رایگان (Stock API)</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            {(
              [
                ["pexels_api_key", "Pexels API Key"],
                ["unsplash_api_key", "Unsplash Access Key"],
                ["pixabay_api_key", "Pixabay API Key"],
                ["freesound_api_key", "Freesound API Token"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label class="field-hint block mb-0.5">{label}</label>
                <input
                  type="password"
                  dir="ltr"
                  value={settings[key] || ""}
                  onInput={(e) => onPatch({ [key]: (e.target as HTMLInputElement).value } as Partial<AdminStoreSettings>)}
                  placeholder="API Key..."
                  class="input-base py-1.5 text-meta font-mono text-start"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </AccordionGroup>
  );
}

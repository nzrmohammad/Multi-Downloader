import { Scissors } from "lucide-preact";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import { IosToggleRow } from "../settings/SettingControls";

interface Props {
  lang: Lang;
  showTools: boolean;
  onToggleShowTools: () => void;
  selectedFormat: string;
  trimStart: string;
  trimEnd: string;
  compressMb: string;
  liveDurationSec: string;
  privacyClean: boolean;
  autoSplit: boolean;
  gifCaption: string;
  burnSubtitles: boolean;
  subtitleLangs: string;
  audioFx: string;
  hasOverlayLogo: boolean;
  hasIntroOutro: boolean;
  useLogoOverlay: boolean;
  useIntroOutro: boolean;
  onTrimStart: (v: string) => void;
  onTrimEnd: (v: string) => void;
  onCompressMb: (v: string) => void;
  onLiveDurationSec: (v: string) => void;
  onTogglePrivacyClean: () => void;
  onToggleAutoSplit: () => void;
  onGifCaption: (v: string) => void;
  onToggleBurnSubtitles: () => void;
  onSubtitleLangs: (v: string) => void;
  onAudioFx: (v: string) => void;
  onToggleLogoOverlay: () => void;
  onToggleIntroOutro: () => void;
}

export function DashboardMediaOptions(props: Props) {
  const t = createT(props.lang);

  return (
    <div>
      <button
        type="button"
        onClick={props.onToggleShowTools}
        class="text-xs font-bold text-[var(--accent)] flex items-center gap-1.5"
      >
        <Scissors size={14} />
        <span>{props.showTools ? t("close_tools") : t("open_tools")}</span>
      </button>

      {props.showTools && (
        <div class="mt-2 bg-[var(--bg-surface)]/70 p-3 rounded-2xl space-y-2.5">
          <div class="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              value={props.trimStart}
              onInput={(e) => props.onTrimStart((e.target as HTMLInputElement).value)}
              placeholder={t("trim_start_ph")}
              class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
            />
            <input
              type="number"
              min={1}
              value={props.trimEnd}
              onInput={(e) => props.onTrimEnd((e.target as HTMLInputElement).value)}
              placeholder={t("trim_end_ph")}
              class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
            />
            <input
              type="number"
              min={1}
              value={props.compressMb}
              onInput={(e) => props.onCompressMb((e.target as HTMLInputElement).value)}
              placeholder={t("compress_ph")}
              class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
            />
            <input
              type="number"
              min={10}
              max={3600}
              value={props.liveDurationSec}
              onInput={(e) => props.onLiveDurationSec((e.target as HTMLInputElement).value)}
              placeholder={t("live_dvr_ph")}
              class="bg-[var(--bg-elevated)] rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
            />
          </div>

          <IosToggleRow
            title={t("privacy_clean_label")}
            checked={props.privacyClean}
            onToggle={props.onTogglePrivacyClean}
          />
          <IosToggleRow
            title={t("auto_split_label")}
            checked={props.autoSplit}
            onToggle={props.onToggleAutoSplit}
          />

          {props.selectedFormat === "gif" && (
            <input
              type="text"
              maxLength={60}
              value={props.gifCaption}
              onInput={(e) => props.onGifCaption((e.target as HTMLInputElement).value)}
              placeholder={t("gif_caption_ph")}
              class="input-base py-1.5"
            />
          )}

          <div class="space-y-2">
            <IosToggleRow
              title={t("burn_subs_label")}
              checked={props.burnSubtitles}
              onToggle={() => {
                hapticImpact("light");
                props.onToggleBurnSubtitles();
              }}
            />
            {props.burnSubtitles && (
              <div class="flex gap-1.5 px-1">
                {(
                  [
                    ["fa,en", t("sub_lang_dual")],
                    ["fa", t("sub_lang_fa")],
                    ["en", t("sub_lang_en")],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => props.onSubtitleLangs(code)}
                    class={`px-2.5 py-1 rounded-xl text-[10px] font-bold ${
                      props.subtitleLangs === code ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("audio_fx_label")}</div>
            <div class="flex flex-wrap gap-1.5">
              {(
                [
                  ["", t("fx_none")],
                  ["karaoke", t("fx_karaoke")],
                  ["vocal_extract", t("fx_vocal_extract")],
                  ["voice_enhance", t("fx_voice_enhance")],
                  ["nightcore", t("fx_nightcore")],
                  ["slowed_reverb", t("fx_slowed")],
                  ["bass_boost", t("fx_bass")],
                ] as const
              ).map(([fx, label]) => (
                <button
                  key={fx || "none"}
                  type="button"
                  onClick={() => props.onAudioFx(fx)}
                  class={`px-2.5 py-1 rounded-xl text-[10px] font-bold ${
                    props.audioFx === fx ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {props.hasOverlayLogo && (
            <IosToggleRow
              title={t("apply_logo_label")}
              checked={props.useLogoOverlay}
              onToggle={props.onToggleLogoOverlay}
            />
          )}
          {props.hasIntroOutro && (
            <IosToggleRow
              title={t("apply_stitch_label")}
              checked={props.useIntroOutro}
              onToggle={props.onToggleIntroOutro}
            />
          )}
        </div>
      )}
    </div>
  );
}

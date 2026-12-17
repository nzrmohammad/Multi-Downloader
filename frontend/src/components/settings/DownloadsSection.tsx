import { useEffect, useState } from "preact/hooks";
import { Film, Headphones, Instagram, Mic, Music2, PlaySquare, Radio, Sliders, Sparkles, Tag, Video, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { IosTile, type IosTileColor } from "../IosTile";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { MePayload } from "../../types";
import { IosToggleRow } from "./SettingControls";

const PLATFORM_DEFAULT_OPTIONS: {
  id: string;
  label: string;
  formats: string[];
  icon: typeof PlaySquare;
  color: IosTileColor;
}[] = [
  { id: "youtube", label: "YouTube", formats: ["original", "mp4", "mp3"], icon: PlaySquare, color: "pink" },
  { id: "instagram", label: "Instagram", formats: ["original", "mp4", "mp3"], icon: Instagram, color: "violet" },
  { id: "tiktok", label: "TikTok", formats: ["original", "mp4", "mp3"], icon: Video, color: "cyan" },
  { id: "twitter", label: "Twitter / X", formats: ["original", "mp4", "mp3"], icon: Radio, color: "indigo" },
  { id: "soundcloud", label: "SoundCloud", formats: ["mp3", "m4a", "original"], icon: Headphones, color: "amber" },
  { id: "spotify", label: "Spotify", formats: ["mp3", "flac", "original"], icon: Music2, color: "green" },
  { id: "clubhouse", label: "Clubhouse", formats: ["mp3", "m4a", "voice"], icon: Mic, color: "amber" },
];

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function DownloadsSection({ me, lang, openGroup, onToggleGroup, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

  const [captionTpl, setCaptionTpl] = useState(me.user.presets?.caption_template || "");
  const [stripLinks, setStripLinks] = useState(Boolean(me.user.presets?.strip_source_links));
  const [autoSplitPreset, setAutoSplitPreset] = useState(Boolean(me.user.presets?.auto_split));

  useEffect(() => {
    setCaptionTpl(me.user.presets?.caption_template || "");
    setStripLinks(Boolean(me.user.presets?.strip_source_links));
    setAutoSplitPreset(Boolean(me.user.presets?.auto_split));
  }, [me.user.presets?.caption_template, me.user.presets?.strip_source_links, me.user.presets?.auto_split]);

  const platformDefaults = me.user.presets?.platform_defaults || {};
  const presetKeys = ["auto_best", "strip_caption", "privacy_clean"] as const;
  const presetsOnCount = presetKeys.filter((k) => Boolean(me.user.presets?.[k])).length;

  async function savePlatformDefault(platformId: string, format: string) {
    hapticImpact("light");
    try {
      await api.post("/api/user/settings", {
        presets: { platform_defaults: { ...platformDefaults, [platformId]: format } },
      });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function togglePreset(key: (typeof presetKeys)[number]) {
    const nextVal = !me.user.presets?.[key];
    try {
      await api.post("/api/user/settings", { presets: { [key]: nextVal } });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-2.5">
      {/* 1. Platform Default Format: Icon & Name on Left, Selectable Format Pills on Right */}
      <AccordionGroup
        title={t("platform_defaults_title")}
        badge={`${PLATFORM_DEFAULT_OPTIONS.length}`}
        color="blue"
        icon={Film}
        open={openGroup === "defaults"}
        onToggle={() => onToggleGroup("defaults")}
      >
        <div class="space-y-2">
          {PLATFORM_DEFAULT_OPTIONS.map((plat) => {
            const current = platformDefaults[plat.id] || plat.formats[0];
            return (
              <div
                key={plat.id}
                dir="ltr"
                class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs rounded-2xl"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <IosTile color={plat.color} icon={plat.icon} size={13} />
                  <span class="font-bold truncate">{plat.label}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  {plat.formats.map((fmt) => {
                    const active = current === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => savePlatformDefault(plat.id, fmt)}
                        class={`min-w-[44px] py-1 px-2 rounded-full text-[10.5px] font-bold uppercase text-center transition ${
                          active
                            ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                            : "badge-muted"
                        }`}
                      >
                        {fmt === "original" ? "ORIG" : fmt}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </AccordionGroup>

      {/* 2. Quick Download Behavior Presets */}
      <AccordionGroup
        title={t("presets_title")}
        subtitle={t("presets_sub_short")}
        badge={`${presetsOnCount} / 3`}
        badgeTone={presetsOnCount > 0 ? "success" : "muted"}
        color="cyan"
        icon={Sliders}
        open={openGroup === "presets"}
        onToggle={() => onToggleGroup("presets")}
      >
        <IosToggleRow
          title={t("preset_auto_best")}
          checked={Boolean(me.user.presets?.auto_best)}
          onToggle={() => togglePreset("auto_best")}
          icon={Zap}
          color="green"
        />
        <IosToggleRow
          title={t("preset_strip_caption")}
          checked={Boolean(me.user.presets?.strip_caption)}
          onToggle={() => togglePreset("strip_caption")}
          icon={Sliders}
          color="amber"
        />
        <IosToggleRow
          title={t("preset_privacy_clean")}
          checked={Boolean(me.user.presets?.privacy_clean)}
          onToggle={() => togglePreset("privacy_clean")}
          icon={Sparkles}
          color="violet"
        />
      </AccordionGroup>

      {/* 3. Smart Caption Template & Auto-Split */}
      <AccordionGroup
        title={t("caption_engine_title")}
        badge={captionTpl.trim() ? t("on") : t("off")}
        badgeTone={captionTpl.trim() ? "success" : "muted"}
        color="indigo"
        icon={Tag}
        open={openGroup === "caption"}
        onToggle={() => onToggleGroup("caption")}
      >
        <textarea
          rows={2}
          value={captionTpl}
          onInput={(e) => setCaptionTpl((e.target as HTMLTextAreaElement).value)}
          placeholder={t("caption_template_ph")}
          class="input-base rounded-2xl"
        />
        <IosToggleRow
          title={t("strip_links_label")}
          checked={stripLinks}
          onToggle={() => setStripLinks((v) => !v)}
        />
        <IosToggleRow
          title={t("auto_split_preset_label")}
          checked={autoSplitPreset}
          onToggle={() => setAutoSplitPreset((v) => !v)}
        />
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await api.post("/api/user/settings", {
                presets: {
                  caption_template: captionTpl.trim(),
                  strip_source_links: stripLinks,
                  auto_split: autoSplitPreset,
                },
              });
              hapticNotify("success");
              onNotify(t("saved_toast"));
              onReloadMe();
            } catch (err) {
              onNotify((err as Error).message, true);
            } finally {
              setSaving(false);
            }
          }}
          class="btn-teal-action w-full py-2.5 rounded-full font-bold text-xs"
        >
          {t("save_btn")}
        </button>
      </AccordionGroup>
    </div>
  );
}

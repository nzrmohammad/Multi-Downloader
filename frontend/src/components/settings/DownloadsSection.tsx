import { useEffect, useState } from "preact/hooks";
import { Check, FileText, Film, Link2, Scissors, Sliders, Sparkles, Tag, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { PlatformBrandTile } from "../PlatformThumb";
import { api } from "../../lib/api";
import { cleanProviderName } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type { MePayload } from "../../types";
import { IosToggleRow } from "./SettingControls";

const PROVIDER_FORMATS_MAP: Record<string, string[]> = {
  youtube: ["mp4", "mp3", "m4a"],
  instagram: ["mp4", "mp3", "gif"],
  tiktok: ["mp4", "mp3", "gif"],
  twitter: ["mp4", "mp3", "gif"],
  soundcloud: ["mp3", "m4a", "flac"],
  spotify: ["mp3", "flac", "m4a"],
  clubhouse: ["mp3", "m4a", "voice"],
};

const AUDIO_PLATFORMS = new Set(["spotify", "apple_music", "soundcloud", "ytmusic", "podcasts", "radiojavan", "clubhouse"]);

function sanitizeFormats(formats: string[] | undefined, platformId?: string): string[] {
  const concrete = (formats || []).filter((f) => ["mp4", "mp3", "m4a", "flac", "voice", "gif", "pdf", "zip"].includes(f));
  if (concrete.length > 0) return Array.from(new Set(concrete)).slice(0, 3);
  return AUDIO_PLATFORMS.has(platformId || "") ? ["mp3", "m4a", "flac"] : ["mp4", "mp3"];
}

function formatPillLabel(fmt: string, lang: Lang): string {
  const low = fmt.toLowerCase();
  if (low === "original") return lang === "en" ? "Auto" : "خودکار";
  if (low === "voice") return lang === "en" ? "Voice" : "ویس";
  return fmt.toUpperCase();
}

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
  const [savingPlatformId, setSavingPlatformId] = useState<string | null>(null);
  const [localDefaults, setLocalDefaults] = useState<Record<string, string>>(me.user.presets?.platform_defaults || {});

  const [captionTpl, setCaptionTpl] = useState(me.user.presets?.caption_template || "");
  const [stripLinks, setStripLinks] = useState(Boolean(me.user.presets?.strip_source_links));
  const [autoSplitPreset, setAutoSplitPreset] = useState(Boolean(me.user.presets?.auto_split));

  useEffect(() => {
    setCaptionTpl(me.user.presets?.caption_template || "");
    setStripLinks(Boolean(me.user.presets?.strip_source_links));
    setAutoSplitPreset(Boolean(me.user.presets?.auto_split));
    setLocalDefaults(me.user.presets?.platform_defaults || {});
  }, [
    me.user.presets?.caption_template,
    me.user.presets?.strip_source_links,
    me.user.presets?.auto_split,
    me.user.presets?.platform_defaults,
  ]);

  const dynamicPlatformOptions = me.providers
    .filter((p) => p.is_enabled && (p.capabilities?.supported_formats?.length || PROVIDER_FORMATS_MAP[p.platform_id]))
    .map((p) => ({
      id: p.platform_id,
      label: cleanProviderName(p.display_name),
      formats: PROVIDER_FORMATS_MAP[p.platform_id] || sanitizeFormats(p.capabilities?.supported_formats, p.platform_id),
      accentColor: p.accent_color || undefined,
    }));

  const presetKeys = ["auto_best", "strip_caption", "privacy_clean", "data_saver"] as const;
  const presetsOnCount = presetKeys.filter((k) => Boolean(me.user.presets?.[k])).length;

  async function savePlatformDefault(platformId: string, format: string) {
    if (savingPlatformId) return;
    setSavingPlatformId(platformId);
    hapticImpact("light");
    const nextMap = { ...localDefaults, [platformId]: format };
    setLocalDefaults(nextMap);
    try {
      await api.post("/api/user/settings", {
        presets: { platform_defaults: nextMap },
      });
      onReloadMe();
    } catch (err) {
      setLocalDefaults(me.user.presets?.platform_defaults || {});
      onNotify((err as Error).message, true);
    } finally {
      setSavingPlatformId(null);
    }
  }

  async function togglePreset(key: (typeof presetKeys)[number]) {
    if (saving) return;
    setSaving(true);
    const nextVal = !me.user.presets?.[key];
    try {
      await api.post("/api/user/settings", { presets: { [key]: nextVal } });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="space-y-2.5">
      {/* 1. Platform Default Format: Icon & Name on Left, Selectable Format Pills on Right */}
      <AccordionGroup
        title={t("platform_defaults_title")}
        badge={`${dynamicPlatformOptions.length}`}
        color="blue"
        icon={Film}
        open={openGroup === "defaults"}
        onToggle={() => onToggleGroup("defaults")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          {dynamicPlatformOptions.map((plat) => {
            const current = localDefaults[plat.id] || plat.formats[0];
            return (
              <div
                key={plat.id}
                dir="ltr"
                class="px-0 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <PlatformBrandTile
                    platform={plat.id}
                    accentColor={plat.accentColor}
                    sizeClass="w-8 h-8"
                    radiusClass="rounded-[10px]"
                    iconSize={15}
                  />
                  <span class="font-bold truncate">{plat.label}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  {plat.formats.map((fmt) => {
                    const active = current === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        disabled={savingPlatformId !== null}
                        onClick={() => savePlatformDefault(plat.id, fmt)}
                        class={`min-w-[42px] py-1 px-2 rounded-full text-[10px] font-bold uppercase text-center transition disabled:opacity-60 ${
                          active
                            ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm"
                            : "badge-muted"
                        }`}
                      >
                        {formatPillLabel(fmt, lang)}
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
        <div class="divide-y divide-[var(--border-subtle)]">
          <IosToggleRow
            flat
            title={t("preset_auto_best")}
            checked={Boolean(me.user.presets?.auto_best)}
            onToggle={() => togglePreset("auto_best")}
            icon={Zap}
            color="green"
          />
          <IosToggleRow
            flat
            title={t("preset_strip_caption")}
            checked={Boolean(me.user.presets?.strip_caption)}
            onToggle={() => togglePreset("strip_caption")}
            icon={Sliders}
            color="amber"
          />
          <IosToggleRow
            flat
            title={t("preset_privacy_clean")}
            checked={Boolean(me.user.presets?.privacy_clean)}
            onToggle={() => togglePreset("privacy_clean")}
            icon={Sparkles}
            color="violet"
          />
          <IosToggleRow
            flat
            title={lang === "en" ? "Data Saver Mode (720p / MP3)" : "حالت صرفه‌جویی دیتا (720p / MP3)"}
            checked={Boolean(me.user.presets?.data_saver)}
            onToggle={() => togglePreset("data_saver")}
            icon={Zap}
            color="cyan"
          />
        </div>
      </AccordionGroup>

      {/* 3. Smart Caption Template & Auto-Split */}
      <AccordionGroup
        title={t("caption_engine_title")}
        subtitle={lang === "en" ? "Template, link cleanup & auto-split" : "قالب کپشن، پاکسازی لینک و تقسیم فایل"}
        badge={captionTpl.trim() ? t("on") : t("off")}
        badgeTone={captionTpl.trim() ? "success" : "muted"}
        color="indigo"
        icon={Tag}
        open={openGroup === "caption"}
        onToggle={() => onToggleGroup("caption")}
      >
        <div class="space-y-3">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold flex items-center gap-1.5 text-[var(--text-primary)]">
                <FileText size={13} class="text-[var(--accent)]" />
                <span>{lang === "en" ? "Default caption template" : "قالب کپشن پیش‌فرض"}</span>
              </span>
              <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold">
                {lang === "en" ? "Optional" : "اختیاری"}
              </span>
            </div>
            <textarea
              rows={3}
              value={captionTpl}
              onInput={(e) => setCaptionTpl((e.target as HTMLTextAreaElement).value)}
              placeholder={t("caption_template_ph")}
              class="input-base rounded-2xl p-3 text-xs leading-relaxed resize-none"
            />
            <div class="flex items-center flex-wrap gap-1.5">
              {["{title}", "{platform}", "{quality}", "{size}"].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setCaptionTpl((prev) => (prev ? `${prev} ${tok}` : tok));
                  }}
                  dir="ltr"
                  class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-mono font-bold transition active:scale-95"
                >
                  {tok}
                </button>
              ))}
            </div>
          </div>

          <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-1">
            <IosToggleRow
              flat
              icon={Link2}
              color="amber"
              title={lang === "en" ? "Strip source links" : "حذف لینک و منشن منبع"}
              subtitle={lang === "en" ? "Remove URLs & @usernames from captions" : "پاکسازی لینک‌ها و آیدی‌های منبع از کپشن"}
              checked={stripLinks}
              onToggle={() => setStripLinks((v) => !v)}
            />
            <IosToggleRow
              flat
              icon={Scissors}
              color="violet"
              title={lang === "en" ? "Auto-split large files" : "تقسیم خودکار فایل بزرگ"}
              subtitle={lang === "en" ? "Split files exceeding upload limit" : "برش فایل‌های بیش از سقف حجم به چند بخش"}
              checked={autoSplitPreset}
              onToggle={() => setAutoSplitPreset((v) => !v)}
            />
          </div>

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
            class="btn-teal-action w-full py-2.5 rounded-2xl font-bold text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Check size={14} />
            <span>{t("save_btn")}</span>
          </button>
        </div>
      </AccordionGroup>
    </div>
  );
}

import { Moon, Palette, RotateCcw, Settings2, Sliders, Sparkles, Sun, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import { ACCENT_SWATCHES } from "../../lib/themePresets";
import type { MePayload } from "../../types";
import { IosToggleRow, SegmentedBar } from "./SettingControls";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  theme: "dark" | "light";
  accent: string;
  font: "vazirmatn" | "handwriting" | "display";
  density: "normal" | "compact";
  skin: "default" | "aurora" | "amoled" | "sunset";
  cardStyle: "glass" | "solid" | "outline";
  textScale: "sm" | "md" | "lg";
  reduceMotion: boolean;
  onToggleTheme: () => void;
  onChangeAccent: (hex: string) => void;
  onChangeFont: (font: "vazirmatn" | "handwriting" | "display") => void;
  onChangeDensity: (density: "normal" | "compact") => void;
  onChangeSkin: (skin: "default" | "aurora" | "amoled" | "sunset") => void;
  onChangeCardStyle: (style: "glass" | "solid" | "outline") => void;
  onChangeTextScale: (scale: "sm" | "md" | "lg") => void;
  onToggleReduceMotion: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AppearanceSection(props: Props) {
  const {
    me,
    lang,
    openGroup,
    onToggleGroup,
    theme,
    accent,
    font,
    density,
    skin,
    cardStyle,
    textScale,
    reduceMotion,
    onToggleTheme,
    onChangeAccent,
    onChangeFont,
    onChangeDensity,
    onChangeSkin,
    onChangeCardStyle,
    onChangeTextScale,
    onToggleReduceMotion,
    onReloadMe,
    onNotify,
  } = props;

  const t = createT(lang);
  const currentSwatch = ACCENT_SWATCHES.find((s) => s.hex === accent) || ACCENT_SWATCHES[0];

  const presetKeys = ["auto_best", "strip_caption", "privacy_clean"] as const;
  const presetsOnCount = presetKeys.filter((k) => Boolean(me.user.presets?.[k])).length;

  async function setLanguage(next: Lang) {
    if (next === lang) return;
    try {
      await api.post("/api/user/settings", { language: next });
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

  function resetAppearance() {
    hapticImpact("medium");
    if (theme !== "dark") onToggleTheme();
    onChangeAccent(ACCENT_SWATCHES[0].hex);
    onChangeFont("vazirmatn");
    onChangeDensity("normal");
    onChangeSkin("default");
    onChangeCardStyle("glass");
    onChangeTextScale("md");
    if (reduceMotion) onToggleReduceMotion();
    onNotify(t("settings_reset_ok"));
  }

  return (
    <div class="space-y-2.5">
      {/* Remnabot Header Row: Personalization Title + Persian/English Pill */}
      <div class="flex items-center justify-between gap-2 px-1 pt-0.5">
        <div class="text-xs font-extrabold flex items-center gap-1.5">
          <Settings2 size={14} class="text-[var(--accent)]" />
          <span>{t("account_personalize_header")}</span>
        </div>
        <div class="w-40 shrink-0">
          <SegmentedBar<Lang>
            compact
            value={lang}
            onChange={setLanguage}
            options={[
              { id: "fa", label: "Persian" },
              { id: "en", label: "English" },
            ]}
          />
        </div>
      </div>

      {/* 1. Theme, Colors, Glass Style, Typography (Screenshot 8 exact layout) */}
      <AccordionGroup
        title={t("appearance_title")}
        subtitle={t("appearance_sub_short")}
        color="violet"
        icon={Sparkles}
        open={openGroup === "style"}
        onToggle={() => onToggleGroup("style")}
      >
        {/* Accent Color Circles + Active Name */}
        <div class="inset-box p-3 space-y-2.5 rounded-2xl">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold flex items-center gap-1.5">
              <Palette size={14} class="text-[var(--accent)]" />
              <span>{t("accent_label")}</span>
            </span>
            <span class="text-[11px] font-bold text-[var(--accent)]">
              {lang === "en" ? currentSwatch.label_en : currentSwatch.label_fa}
            </span>
          </div>
          <div class="flex items-center justify-between gap-2">
            {ACCENT_SWATCHES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onChangeAccent(s.hex);
                }}
                class={`w-8 h-8 rounded-full transition ${
                  accent === s.hex ? "ring-2 ring-offset-2 ring-[var(--accent)] scale-105" : "opacity-80"
                }`}
                style={{ backgroundColor: s.hex }}
              />
            ))}
          </div>
        </div>

        {/* Light / Dark Mode Switch */}
        <IosToggleRow
          title={t("dark_light_label")}
          subtitle={theme === "dark" ? t("theme_dark") : t("theme_light")}
          checked={theme === "dark"}
          onToggle={onToggleTheme}
          icon={theme === "dark" ? Moon : Sun}
          color="indigo"
        />

        {/* UI Style (Glass / Solid / Outline) */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("card_style_label")}</div>
          <SegmentedBar
            value={cardStyle}
            onChange={onChangeCardStyle}
            options={[
              { id: "glass", label: t("card_glass") },
              { id: "solid", label: t("card_solid") },
              { id: "outline", label: t("card_outline") },
            ]}
          />
        </div>

        {/* Skin / Transparency Preset */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("skin_label")}</div>
          <SegmentedBar
            value={skin}
            onChange={onChangeSkin}
            options={[
              { id: "default", label: t("skin_default") },
              { id: "aurora", label: t("skin_aurora") },
              { id: "amoled", label: t("skin_amoled") },
              { id: "sunset", label: t("skin_sunset") },
            ]}
          />
        </div>

        {/* Font & Density & Text Scale */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("font_label")}</div>
          <SegmentedBar
            value={font}
            onChange={onChangeFont}
            options={[
              { id: "vazirmatn", label: t("font_vazirmatn_label") },
              { id: "handwriting", label: t("font_handwriting_label") },
              { id: "display", label: t("font_display_label") },
            ]}
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="inset-box p-2.5 space-y-1.5 rounded-2xl">
            <div class="text-[11px] font-bold">{t("density_label")}</div>
            <SegmentedBar
              compact
              value={density}
              onChange={onChangeDensity}
              options={[
                { id: "normal", label: t("density_normal") },
                { id: "compact", label: t("density_compact") },
              ]}
            />
          </div>
          <div class="inset-box p-2.5 space-y-1.5 rounded-2xl">
            <div class="text-[11px] font-bold">{t("text_scale_label")}</div>
            <SegmentedBar
              compact
              value={textScale}
              onChange={onChangeTextScale}
              options={[
                { id: "sm", label: t("scale_sm") },
                { id: "md", label: t("scale_md") },
                { id: "lg", label: t("scale_lg") },
              ]}
            />
          </div>
        </div>

        <IosToggleRow
          title={t("reduce_motion_label")}
          checked={reduceMotion}
          onToggle={onToggleReduceMotion}
        />

        <div class="inset-box p-3 space-y-1.5 rounded-2xl border border-[var(--accent)]/30">
          <div class="text-[11px] font-bold text-[var(--accent)] flex items-center gap-1.5">
            <Sparkles size={13} />
            <span>{t("settings_preview_title")}</span>
          </div>
          <p class="text-xs leading-relaxed">{t("settings_preview_sample")}</p>
        </div>

        <button
          type="button"
          onClick={resetAppearance}
          class="w-full py-2.5 rounded-full badge-muted text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <RotateCcw size={13} />
          <span>{t("settings_reset_btn")}</span>
        </button>
      </AccordionGroup>

      {/* 2. Quick Download Behavior Presets (Screenshot 3/7 smooth iOS switches) */}
      <AccordionGroup
        title={t("presets_title")}
        subtitle={t("presets_sub_short")}
        badge={`${presetsOnCount} / 3`}
        badgeTone={presetsOnCount > 0 ? "success" : "muted"}
        color="blue"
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
    </div>
  );
}

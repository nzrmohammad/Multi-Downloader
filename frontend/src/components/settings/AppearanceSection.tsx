import { CreditCard, Moon, Palette, RotateCcw, Settings2, Sliders, Sparkles, Sun, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import {
  ACCENT_SWATCHES,
  CARD_STYLES,
  DENSITY_OPTIONS,
  FONT_OPTIONS,
  GLASS_LEVELS,
  TEXT_SCALES,
  THEME_SKINS,
  WALLET_CARD_COLORS,
  type CardStyleId,
  type DensityId,
  type FontId,
  type GlassLevelId,
  type SkinId,
  type TextScaleId,
  type WalletCardColorId,
} from "../../lib/themePresets";
import type { MePayload } from "../../types";
import { IosToggleRow, SegmentedBar } from "./SettingControls";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  theme: "dark" | "light";
  accent: string;
  font: FontId;
  density: DensityId;
  skin: SkinId;
  cardStyle: CardStyleId;
  glassLevel: GlassLevelId;
  textScale: TextScaleId;
  reduceMotion: boolean;
  walletCard3d: boolean;
  walletCardColor: WalletCardColorId;
  onToggleTheme: () => void;
  onChangeAccent: (hex: string) => void;
  onChangeFont: (font: FontId) => void;
  onChangeDensity: (density: DensityId) => void;
  onChangeSkin: (skin: SkinId) => void;
  onChangeCardStyle: (style: CardStyleId) => void;
  onChangeGlassLevel: (level: GlassLevelId) => void;
  onChangeTextScale: (scale: TextScaleId) => void;
  onToggleReduceMotion: () => void;
  onToggleWalletCard3d: () => void;
  onChangeWalletCardColor: (color: WalletCardColorId) => void;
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
    glassLevel,
    textScale,
    reduceMotion,
    walletCard3d,
    walletCardColor,
    onToggleTheme,
    onChangeAccent,
    onChangeFont,
    onChangeDensity,
    onChangeSkin,
    onChangeCardStyle,
    onChangeGlassLevel,
    onChangeTextScale,
    onToggleReduceMotion,
    onToggleWalletCard3d,
    onChangeWalletCardColor,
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
    onChangeGlassLevel("balanced");
    onChangeTextScale("md");
    if (reduceMotion) onToggleReduceMotion();
    onNotify(t("settings_reset_ok"));
  }

  const labelOf = <T extends string>(items: readonly { id: T; label_fa: string; label_en: string }[]) =>
    items.map((item) => ({ id: item.id, label: lang === "en" ? item.label_en : item.label_fa }));

  return (
    <div class="space-y-2.5">
      {/* Header Row: Personalization Title + Persian/English Switch */}
      <div class="flex items-center justify-between gap-2 px-1 pt-0.5">
        <div class="text-xs font-extrabold flex items-center gap-1.5 min-w-0">
          <Settings2 size={14} class="text-[var(--accent)] shrink-0" />
          <span class="truncate">{t("account_personalize_header")}</span>
        </div>
        <div class="w-36 shrink-0">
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

      {/* 1. Appearance, Theme, Skin, Typography */}
      <AccordionGroup
        title={t("appearance_title")}
        subtitle={t("appearance_sub_short")}
        color="violet"
        icon={Sparkles}
        open={openGroup === "style"}
        onToggle={() => onToggleGroup("style")}
      >
        {/* Accent Color Swatches */}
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
          <div class="flex items-center justify-between gap-1.5">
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

        {/* Card Surface */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("card_style_label")}</div>
          <SegmentedBar value={cardStyle} onChange={onChangeCardStyle} options={labelOf(CARD_STYLES)} />
        </div>

        {/* Liquid Glass Transparency Level */}
        {cardStyle !== "solid" && (
          <div class="inset-box p-3 space-y-2 rounded-2xl">
            <div class="text-xs font-bold">{t("glass_level_label")}</div>
            <SegmentedBar value={glassLevel} onChange={onChangeGlassLevel} options={labelOf(GLASS_LEVELS)} />
          </div>
        )}

        {/* Visual Skin Swatch Picker (2x3 real gradient previews) */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("skin_label")}</div>
          <div class="grid grid-cols-3 gap-1.5">
            {THEME_SKINS.map((s) => {
              const active = skin === s.id;
              const swatchCls = `skin-swatch-${s.id}`;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    onChangeSkin(s.id);
                  }}
                  class={`rounded-2xl p-1.5 space-y-1 text-center transition bg-[var(--bg-elevated)]/65 ${
                    active ? "ring-2 ring-[var(--accent)]" : "opacity-85 hover:opacity-100"
                  }`}
                >
                  <div class={`h-8 w-full rounded-xl ${swatchCls} border border-[var(--border-subtle)] flex items-end justify-end p-1`}>
                    <span class="w-4 h-1.5 rounded-full bg-[var(--accent)]" />
                  </div>
                  <div class="text-[10px] font-bold truncate px-0.5">
                    {lang === "en" ? s.label_en : s.label_fa}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* UI Font */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("font_label")}</div>
          <SegmentedBar value={font} onChange={onChangeFont} options={labelOf(FONT_OPTIONS)} />
        </div>

        {/* Full-width Density & Text Scale rows (fixes cramped 2-col clipping!) */}
        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("density_label")}</div>
          <SegmentedBar compact value={density} onChange={onChangeDensity} options={labelOf(DENSITY_OPTIONS)} />
        </div>

        <div class="inset-box p-3 space-y-2 rounded-2xl">
          <div class="text-xs font-bold">{t("text_scale_label")}</div>
          <SegmentedBar compact value={textScale} onChange={onChangeTextScale} options={labelOf(TEXT_SCALES)} />
        </div>

        <IosToggleRow title={t("reduce_motion_label")} checked={reduceMotion} onToggle={onToggleReduceMotion} />

        {/* 3D Metallic Wallet Card Display */}
        <IosToggleRow
          title={t("wallet_card_3d_title")}
          subtitle={t("wallet_card_3d_desc")}
          checked={walletCard3d}
          onToggle={onToggleWalletCard3d}
          icon={CreditCard}
          color="pink"
        />

        {walletCard3d && (
          <div class="inset-box p-3 space-y-2 rounded-2xl">
            <div class="text-xs font-bold">{t("wallet_card_color_title")}</div>
            <div class="flex items-center justify-between gap-1.5">
              {WALLET_CARD_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={lang === "en" ? c.label_en : c.label_fa}
                  onClick={() => {
                    hapticImpact("light");
                    onChangeWalletCardColor(c.id);
                  }}
                  class={`w-8 h-8 rounded-full transition ${
                    walletCardColor === c.id ? "ring-2 ring-offset-2 ring-[var(--accent)] scale-105" : "opacity-80"
                  }`}
                  style={{ background: c.swatchVar }}
                />
              ))}
            </div>
          </div>
        )}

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

      {/* 2. Quick Download Behavior Presets */}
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

import { Check, CreditCard, LayoutGrid, Moon, Palette, RotateCcw, Settings2, Sparkles, Sun, Type } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import {
  ACCENT_SWATCHES,
  BADGE_SIDES,
  CARD_STYLES,
  DENSITY_OPTIONS,
  FONT_OPTIONS,
  GLASS_LEVELS,
  QUOTA_MODES,
  QUOTA_STYLES,
  TEXT_SCALES,
  THEME_SKINS,
  WALLET_CARD_COLORS,
  type BadgeSideId,
  type CardStyleId,
  type DensityId,
  type FontId,
  type GlassLevelId,
  type QuotaModeId,
  type QuotaStyleId,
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
  quotaStyle: QuotaStyleId;
  quotaMode: QuotaModeId;
  badgeSide: BadgeSideId;
  onChangeLanguage: (next: Lang) => void;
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
  onChangeQuotaStyle: (style: QuotaStyleId) => void;
  onChangeQuotaMode: (mode: QuotaModeId) => void;
  onChangeBadgeSide: (side: BadgeSideId) => void;
  onResetAppearance?: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AppearanceSection(props: Props) {
  const {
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
    quotaStyle,
    quotaMode,
    badgeSide,
    onChangeLanguage,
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
    onChangeQuotaStyle,
    onChangeQuotaMode,
    onChangeBadgeSide,
    onResetAppearance,
    onNotify,
  } = props;

  const t = createT(lang);
  const currentSwatch = ACCENT_SWATCHES.find((s) => s.hex === accent) || ACCENT_SWATCHES[0];

  function resetAppearance() {
    hapticImpact("medium");
    if (onResetAppearance) {
      onResetAppearance();
    } else {
      if (theme !== "dark") onToggleTheme();
      onChangeAccent(ACCENT_SWATCHES[0].hex);
      onChangeFont("vazirmatn");
      onChangeDensity("normal");
      onChangeSkin("default");
      onChangeCardStyle("glass");
      onChangeGlassLevel("balanced");
      onChangeTextScale("md");
      if (reduceMotion) onToggleReduceMotion();
    }
    onNotify(t("settings_reset_ok"));
  }

  const labelOf = <T extends string>(items: readonly { id: T; label_fa: string; label_en: string }[]) =>
    items.map((item) => ({ id: item.id, label: lang === "en" ? item.label_en : item.label_fa }));

  return (
    <div class="space-y-2.5">
      {/* Header Row: Personalization Title + Instant Language Switch */}
      <div class="flex items-center justify-between gap-2 px-1 pt-0.5">
        <div class="text-xs font-bold flex items-center gap-1.5 min-w-0">
          <Settings2 size={14} class="text-[var(--accent)] shrink-0" />
          <span class="truncate">{t("account_personalize_header")}</span>
        </div>
        <div class="w-36 shrink-0">
          <SegmentedBar<Lang>
            compact
            value={lang}
            onChange={onChangeLanguage}
            options={[
              { id: "fa", label: "فارسی" },
              { id: "en", label: "English" },
            ]}
          />
        </div>
      </div>

      {/* Live Theme Preview Mini-Card */}
      <div class="glass-card rounded-3xl p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-7 h-7 rounded-xl bg-[var(--accent-solid)] text-[var(--text-on-accent)] inline-flex items-center justify-center shrink-0 shadow-sm">
              <Sparkles size={13} />
            </span>
            <div class="min-w-0">
              <div class="text-xs font-extrabold truncate">
                {lang === "en" ? "Live Theme Preview" : "پیش‌نمایش زنده ظاهر"}
              </div>
              <div class="text-[10px] text-[var(--text-secondary)] truncate">
                {theme === "dark" ? (lang === "en" ? "Dark" : "تاریک") : (lang === "en" ? "Light" : "روشن")}
                {" - "}
                {lang === "en" ? currentSwatch.label_en : currentSwatch.label_fa}
              </div>
            </div>
          </div>
          <span class="badge-success px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0">
            {lang === "en" ? "Active" : "فعال"}
          </span>
        </div>
        <div class="inset-box rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-[var(--text-secondary)] truncate">
            {lang === "en" ? "Sample media card" : "نمونه کارت مدیا و دکمه"}
          </span>
          <span class="px-3 py-1 rounded-full bg-[var(--accent-solid)] text-[var(--text-on-accent)] text-[10px] font-bold shrink-0 shadow-sm">
            {lang === "en" ? "Download" : "دانلود"}
          </span>
        </div>
      </div>

      {/* 1. Theme, Accent Color & Background Skins */}
      <AccordionGroup
        title={t("appear_grp_colors")}
        subtitle={t("appear_grp_colors_sub")}
        color="violet"
        icon={Palette}
        open={openGroup === "colors"}
        onToggle={() => onToggleGroup("colors")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          {/* Theme Accent Color Swatches */}
          <div class="pb-3 space-y-2.5">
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
              {ACCENT_SWATCHES.map((s) => {
                const selected = accent === s.hex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={lang === "en" ? s.label_en : s.label_fa}
                    onClick={() => {
                      hapticImpact("light");
                      onChangeAccent(s.hex);
                    }}
                    class={`w-8 h-8 rounded-full transition flex items-center justify-center ${
                      selected ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--accent)] scale-105" : "opacity-85 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: theme === "light" ? s.lightHex : s.darkHex }}
                  >
                    {selected && <Check size={13} strokeWidth={3} class="text-[var(--text-on-accent)]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dark / Light Mode */}
          <div class="py-1">
            <IosToggleRow
              flat
              title={t("dark_light_label")}
              subtitle={theme === "dark" ? t("theme_dark") : t("theme_light")}
              checked={theme === "dark"}
              onToggle={onToggleTheme}
              icon={theme === "dark" ? Moon : Sun}
              color="indigo"
            />
          </div>

          {/* Background Skin Swatch Picker */}
          <div class="pt-3 space-y-2">
            <div class="text-xs font-bold">{t("skin_label")}</div>
            <div class="grid grid-cols-3 gap-2">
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
                    class={`rounded-2xl p-1 space-y-1 text-center transition border ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] opacity-85 hover:opacity-100"
                    }`}
                  >
                    <div class={`h-8 w-full rounded-xl ${swatchCls} border border-[var(--border-subtle)] flex items-end justify-end p-1`}>
                      {active && (
                        <span class="w-4 h-4 rounded-full bg-[var(--accent-solid)] text-[var(--text-on-accent)] flex items-center justify-center">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div class="text-[10.5px] font-bold truncate px-0.5">
                      {lang === "en" ? s.label_en : s.label_fa}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </AccordionGroup>

      {/* 2. Surface Style, Glass & Dashboard Quota Meter */}
      <AccordionGroup
        title={t("appear_grp_layout")}
        subtitle={t("appear_grp_layout_sub")}
        color="cyan"
        icon={LayoutGrid}
        open={openGroup === "layout"}
        onToggle={() => onToggleGroup("layout")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <div class="pb-3 space-y-2">
            <div class="text-xs font-bold">{t("card_style_label")}</div>
            <SegmentedBar value={cardStyle} onChange={onChangeCardStyle} options={labelOf(CARD_STYLES)} />
          </div>

          {cardStyle !== "solid" && (
            <div class="py-3 space-y-2">
              <div class="text-xs font-bold">{t("glass_level_label")}</div>
              <SegmentedBar value={glassLevel} onChange={onChangeGlassLevel} options={labelOf(GLASS_LEVELS)} />
            </div>
          )}

          <div class="py-3 space-y-2">
            <div class="text-xs font-bold">{t("quota_style_label")}</div>
            <SegmentedBar value={quotaStyle} onChange={onChangeQuotaStyle} options={labelOf(QUOTA_STYLES)} />
          </div>

          <div class="pt-3 space-y-2">
            <div class="text-xs font-bold">{t("quota_mode_label")}</div>
            <SegmentedBar value={quotaMode} onChange={onChangeQuotaMode} options={labelOf(QUOTA_MODES)} />
          </div>

          <div class="pt-3 space-y-2">
            <div class="text-xs font-bold">{t("badge_side_label")}</div>
            <SegmentedBar value={badgeSide} onChange={onChangeBadgeSide} options={labelOf(BADGE_SIDES)} />
          </div>

          <div class="pt-3 space-y-2">
            <div class="text-xs font-bold">{t("density_label")}</div>
            <SegmentedBar value={density} onChange={onChangeDensity} options={labelOf(DENSITY_OPTIONS)} />
          </div>
        </div>
      </AccordionGroup>

      {/* 3. Typography, Accessibility & 3D Wallet Card */}
      <AccordionGroup
        title={t("appear_grp_typo")}
        subtitle={t("appear_grp_typo_sub")}
        color="pink"
        icon={Type}
        open={openGroup === "typography"}
        onToggle={() => onToggleGroup("typography")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <div class="pb-3 space-y-2">
            <div class="text-xs font-bold">{t("font_label")}</div>
            <SegmentedBar value={font} onChange={onChangeFont} options={labelOf(FONT_OPTIONS)} />
          </div>

          <div class="py-3 space-y-2">
            <div class="text-xs font-bold">{t("text_scale_label")}</div>
            <SegmentedBar compact value={textScale} onChange={onChangeTextScale} options={labelOf(TEXT_SCALES)} />
          </div>

          <div class="py-1">
            <IosToggleRow flat title={t("reduce_motion_label")} checked={reduceMotion} onToggle={onToggleReduceMotion} />
          </div>

          <div class="py-1">
            <IosToggleRow
              flat
              title={t("wallet_card_3d_title")}
              subtitle={t("wallet_card_3d_desc")}
              checked={walletCard3d}
              onToggle={onToggleWalletCard3d}
              icon={CreditCard}
              color="pink"
            />
          </div>

          {walletCard3d && (
            <div class="pt-3 space-y-2">
              <div class="text-xs font-bold">{t("wallet_card_color_title")}</div>
              <div class="flex items-center justify-between gap-1.5">
                {WALLET_CARD_COLORS.map((c) => {
                  const selected = walletCardColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={lang === "en" ? c.label_en : c.label_fa}
                      onClick={() => {
                        hapticImpact("light");
                        onChangeWalletCardColor(c.id);
                      }}
                      class={`w-8 h-8 rounded-full transition flex items-center justify-center ${
                        selected ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--accent)] scale-105" : "opacity-80 hover:opacity-100"
                      }`}
                      style={{ background: c.swatchVar }}
                    >
                      {selected && <Check size={13} strokeWidth={3} class="text-[var(--text-on-accent)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </AccordionGroup>

      {/* Live Interactive Appearance Preview + Reset Card */}
      <div class="glass-card rounded-3xl p-3.5 space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="text-[11px] font-bold text-[var(--accent)] flex items-center gap-1.5">
            <Sparkles size={13} />
            <span>{t("settings_preview_title")}</span>
          </div>
          <span class="px-2 py-0.5 rounded-full badge-success text-[10.5px] font-bold">
            {theme === "dark" ? t("theme_dark") : t("theme_light")}
          </span>
        </div>

        <div class="inset-box rounded-2xl p-3 space-y-2.5">
          <p class="text-xs leading-relaxed text-[var(--text-primary)]">{t("settings_preview_sample")}</p>
          <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-subtle)] text-[11px]">
            <span dir="ltr" class="font-bold text-[var(--text-secondary)] tabular-nums">128 / 200 GB</span>
            <span class="px-3 py-1 rounded-full bg-[var(--accent-solid)] text-[var(--text-on-accent)] font-bold text-[10.5px]">
              {lang === "en" ? currentSwatch.label_en : currentSwatch.label_fa}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={resetAppearance}
          class="w-full py-2.5 rounded-full badge-muted text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <RotateCcw size={13} />
          <span>{t("settings_reset_btn")}</span>
        </button>
      </div>
    </div>
  );
}

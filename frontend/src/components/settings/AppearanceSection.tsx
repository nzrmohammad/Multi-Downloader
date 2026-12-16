import { Check, CreditCard, Moon, Palette, RotateCcw, Settings2, Sparkles, Sun } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import {
  ACCENT_SWATCHES,
  CARD_STYLES,
  FONT_OPTIONS,
  GLASS_LEVELS,
  QUOTA_MODES,
  QUOTA_STYLES,
  TEXT_SCALES,
  THEME_SKINS,
  WALLET_CARD_COLORS,
  type CardStyleId,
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
  skin: SkinId;
  cardStyle: CardStyleId;
  glassLevel: GlassLevelId;
  textScale: TextScaleId;
  reduceMotion: boolean;
  walletCard3d: boolean;
  walletCardColor: WalletCardColorId;
  quotaStyle: QuotaStyleId;
  quotaMode: QuotaModeId;
  onChangeLanguage: (next: Lang) => void;
  onToggleTheme: () => void;
  onChangeAccent: (hex: string) => void;
  onChangeFont: (font: FontId) => void;
  onChangeSkin: (skin: SkinId) => void;
  onChangeCardStyle: (style: CardStyleId) => void;
  onChangeGlassLevel: (level: GlassLevelId) => void;
  onChangeTextScale: (scale: TextScaleId) => void;
  onToggleReduceMotion: () => void;
  onToggleWalletCard3d: () => void;
  onChangeWalletCardColor: (color: WalletCardColorId) => void;
  onChangeQuotaStyle: (style: QuotaStyleId) => void;
  onChangeQuotaMode: (mode: QuotaModeId) => void;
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
    skin,
    cardStyle,
    glassLevel,
    textScale,
    reduceMotion,
    walletCard3d,
    walletCardColor,
    quotaStyle,
    quotaMode,
    onChangeLanguage,
    onToggleTheme,
    onChangeAccent,
    onChangeFont,
    onChangeSkin,
    onChangeCardStyle,
    onChangeGlassLevel,
    onChangeTextScale,
    onToggleReduceMotion,
    onToggleWalletCard3d,
    onChangeWalletCardColor,
    onChangeQuotaStyle,
    onChangeQuotaMode,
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
        <div class="text-xs font-extrabold flex items-center gap-1.5 min-w-0">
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

      {/* Unified Settings Card with Clean Hairline Dividers (iOS / Remnabot Standard) */}
      <AccordionGroup
        title={t("appearance_title")}
        subtitle={t("appearance_sub_short")}
        color="violet"
        icon={Sparkles}
        open={openGroup === "style"}
        onToggle={() => onToggleGroup("style")}
      >
        <div class="inset-box divide-y divide-[var(--border-subtle)] rounded-2xl overflow-hidden">
          {/* 1. Theme Accent Color Swatches */}
          <div class="p-3 space-y-2.5">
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
                      selected ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--accent)] scale-105" : "opacity-80 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: s.hex }}
                  >
                    {selected && <Check size={13} strokeWidth={3} class="text-[var(--text-on-accent)]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Dark / Light Mode */}
          <IosToggleRow
            flat
            title={t("dark_light_label")}
            subtitle={theme === "dark" ? t("theme_dark") : t("theme_light")}
            checked={theme === "dark"}
            onToggle={onToggleTheme}
            icon={theme === "dark" ? Moon : Sun}
            color="indigo"
          />

          {/* 3. Surface Style (Glass vs Classic) */}
          <div class="p-3 space-y-2">
            <div class="text-xs font-bold">{t("card_style_label")}</div>
            <SegmentedBar value={cardStyle} onChange={onChangeCardStyle} options={labelOf(CARD_STYLES)} />
          </div>

          {/* 3b. Dashboard Quota Card Style (Full Ring vs Compact Bar) */}
          <div class="p-3 space-y-2">
            <div class="text-xs font-bold">{t("quota_style_label")}</div>
            <SegmentedBar value={quotaStyle} onChange={onChangeQuotaStyle} options={labelOf(QUOTA_STYLES)} />
          </div>

          {/* 3c. Quota Progress Mode (Remaining vs Used) */}
          <div class="p-3 space-y-2">
            <div class="text-xs font-bold">{t("quota_mode_label")}</div>
            <SegmentedBar value={quotaMode} onChange={onChangeQuotaMode} options={labelOf(QUOTA_MODES)} />
          </div>

          {/* 4. Glass Transparency */}
          {cardStyle !== "solid" && (
            <div class="p-3 space-y-2">
              <div class="text-xs font-bold">{t("glass_level_label")}</div>
              <SegmentedBar value={glassLevel} onChange={onChangeGlassLevel} options={labelOf(GLASS_LEVELS)} />
            </div>
          )}

          {/* 5. Background Skin Swatch Picker (2x3 previews without nested boxes) */}
          <div class="p-3 space-y-2">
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
                        <span class="w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--text-on-accent)] flex items-center justify-center">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <div class="text-[10px] font-bold truncate px-0.5">
                      {lang === "en" ? s.label_en : s.label_fa}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. UI Font (Vazirmatn vs Handwriting) */}
          <div class="p-3 space-y-2">
            <div class="text-xs font-bold">{t("font_label")}</div>
            <SegmentedBar value={font} onChange={onChangeFont} options={labelOf(FONT_OPTIONS)} />
          </div>

          {/* 7. Text Scale */}
          <div class="p-3 space-y-2">
            <div class="text-xs font-bold">{t("text_scale_label")}</div>
            <SegmentedBar compact value={textScale} onChange={onChangeTextScale} options={labelOf(TEXT_SCALES)} />
          </div>

          {/* 8. Reduce Motion */}
          <IosToggleRow flat title={t("reduce_motion_label")} checked={reduceMotion} onToggle={onToggleReduceMotion} />

          {/* 9. 3D Wallet Card & Tint */}
          <IosToggleRow
            flat
            title={t("wallet_card_3d_title")}
            subtitle={t("wallet_card_3d_desc")}
            checked={walletCard3d}
            onToggle={onToggleWalletCard3d}
            icon={CreditCard}
            color="pink"
          />

          {walletCard3d && (
            <div class="p-3 space-y-2">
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

          {/* 10. Live Typography Preview */}
          <div class="p-3 space-y-1.5">
            <div class="text-[11px] font-bold text-[var(--accent)] flex items-center gap-1.5">
              <Sparkles size={13} />
              <span>{t("settings_preview_title")}</span>
            </div>
            <p class="text-xs leading-relaxed text-[var(--text-secondary)]">{t("settings_preview_sample")}</p>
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
      </AccordionGroup>
    </div>
  );
}

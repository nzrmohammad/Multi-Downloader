import {
  AlignHorizontalJustifyStart,
  Check,
  CreditCard,
  Gauge,
  Layers,
  LayoutGrid,
  Moon,
  Palette,
  Percent,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  SunMedium,
  Type,
} from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact } from "../../lib/telegram";
import {
  ACCENT_SWATCHES,
  BADGE_SIDES,
  CARD_STYLES,
  FONT_OPTIONS,
  GLASS_LEVELS,
  QUOTA_MODES,
  QUOTA_STYLES,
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
    cardStyle,
    glassLevel,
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
                    class={`w-6 h-6 rounded-full transition flex items-center justify-center ${
                      selected ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--accent)] scale-105" : "opacity-85 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: theme === "light" ? s.lightHex : s.darkHex }}
                  >
                    {selected && <Check size={11} strokeWidth={3} class="text-[var(--text-on-accent)]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dark / Light Mode */}
          <div class="pt-1">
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
          <div class="pb-3.5 space-y-2">
            <div class="flex items-center gap-2 text-xs font-bold">
              <Layers size={14} class="text-[var(--accent)] shrink-0" />
              <span>{t("card_style_label")}</span>
            </div>
            <SegmentedBar value={cardStyle} onChange={onChangeCardStyle} options={labelOf(CARD_STYLES)} />
          </div>

          {cardStyle !== "solid" && (
            <div class="py-3.5 space-y-2">
              <div class="space-y-0.5">
                <div class="flex items-center gap-2 text-xs font-bold">
                  <SunMedium size={14} class="text-status-warning shrink-0" />
                  <span>{t("glass_level_label")}</span>
                </div>
                <p class="text-[10.5px] text-[var(--text-secondary)]">
                  {lang === "en"
                    ? "Crystal, balanced, or frosted for better readability"
                    : "کریستالی، متعادل یا مات برای خوانایی بیشتر"}
                </p>
              </div>
              <SegmentedBar value={glassLevel} onChange={onChangeGlassLevel} options={labelOf(GLASS_LEVELS)} />
            </div>
          )}

          <div class="py-3.5 space-y-2">
            <div class="flex items-center gap-2 text-xs font-bold">
              <Gauge size={14} class="text-[var(--accent)] shrink-0" />
              <span>{t("quota_style_label")}</span>
            </div>
            <SegmentedBar value={quotaStyle} onChange={onChangeQuotaStyle} options={labelOf(QUOTA_STYLES)} />
          </div>

          <div class="py-3.5 space-y-2">
            <div class="flex items-center gap-2 text-xs font-bold">
              <Percent size={14} class="text-status-success shrink-0" />
              <span>{t("quota_mode_label")}</span>
            </div>
            <SegmentedBar value={quotaMode} onChange={onChangeQuotaMode} options={labelOf(QUOTA_MODES)} />
          </div>

          <div class="pt-3.5 space-y-2">
            <div class="flex items-center gap-2 text-xs font-bold">
              <AlignHorizontalJustifyStart size={14} class="text-[var(--text-secondary)] shrink-0" />
              <span>{t("badge_side_label")}</span>
            </div>
            <SegmentedBar value={badgeSide} onChange={onChangeBadgeSide} options={labelOf(BADGE_SIDES)} />
          </div>
        </div>
      </AccordionGroup>

      {/* 3. Typography & Accessibility */}
      <AccordionGroup
        title={t("appear_grp_typo")}
        subtitle={t("appear_grp_typo_sub")}
        color="indigo"
        icon={Type}
        open={openGroup === "typography"}
        onToggle={() => onToggleGroup("typography")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <div class="pb-3.5 space-y-2">
            <div class="flex items-center gap-2 text-xs font-bold">
              <Type size={14} class="text-[var(--accent)] shrink-0" />
              <span>{t("font_label")}</span>
            </div>
            <SegmentedBar value={font} onChange={onChangeFont} options={labelOf(FONT_OPTIONS)} />
          </div>

          <div class="pt-1">
            <IosToggleRow
              flat
              title={t("reduce_motion_label")}
              checked={reduceMotion}
              onToggle={onToggleReduceMotion}
              icon={Sparkles}
              color="indigo"
            />
          </div>
        </div>
      </AccordionGroup>

      {/* 4. 3D Metallic Wallet Card Settings (Remna-style) */}
      <AccordionGroup
        title={lang === "en" ? "Wallet Settings" : "تنظیمات کیف پول"}
        subtitle={lang === "en" ? "Metallic 3D card, currency & color" : "کارت سه‌بعدی متالیک، واحد پول و رنگ کارت"}
        color="green"
        icon={CreditCard}
        open={openGroup === "wallet_card"}
        onToggle={() => onToggleGroup("wallet_card")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <IosToggleRow
            flat
            title={t("wallet_card_3d_title")}
            subtitle={t("wallet_card_3d_desc")}
            checked={walletCard3d}
            onToggle={onToggleWalletCard3d}
            icon={CreditCard}
            color="green"
          />

          <div class="py-2.5 flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-7 h-7 rounded-xl ios-tile-solid-amber inline-flex items-center justify-center shrink-0">
                <Gauge size={13} />
              </span>
              <div class="min-w-0">
                <div class="font-bold truncate">
                  {lang === "en" ? "Display Currency" : "واحد پول نمایش کیف پول"}
                </div>
                <div class="text-[10.5px] text-[var(--text-secondary)]">
                  {lang === "en" ? "Base unit: Toman (IRT)" : "واحد اصلی: تومان (IRT)"}
                </div>
              </div>
            </div>
            <span class="px-2.5 py-1 rounded-full badge-muted text-[11px] font-bold shrink-0">
              {t("toman")}
            </span>
          </div>

          {walletCard3d && (
            <div class="pt-3 space-y-2.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-bold">{t("wallet_card_color_title")}</span>
                <span class="text-[11px] font-bold text-[var(--accent)]">
                  {(() => {
                    const cur = WALLET_CARD_COLORS.find((c) => c.id === walletCardColor) || WALLET_CARD_COLORS[0];
                    return lang === "en" ? cur.label_en : cur.label_fa;
                  })()}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2">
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
                      class={`w-8 h-8 rounded-full transition flex items-center justify-center ${c.className || ""} ${
                        selected ? "ring-2 ring-offset-2 ring-offset-[var(--bg-card)] ring-[var(--accent)] scale-105" : "opacity-90 hover:opacity-100"
                      }`}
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

      {/* Reset Appearance Button */}
      <button
        type="button"
        onClick={resetAppearance}
        class="glass-card w-full py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
      >
        <RotateCcw size={13} />
        <span>{t("settings_reset_btn")}</span>
      </button>
    </div>
  );
}

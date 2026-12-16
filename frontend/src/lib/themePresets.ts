import { syncTelegramChrome } from "./telegram";

export interface AccentSwatch {
  id: string;
  hex: string;
  soft: string;
  label_fa: string;
  label_en: string;
}

export const ACCENT_SWATCHES: readonly AccentSwatch[] = [
  { id: "ocean", hex: "#0284c7", soft: "rgba(2, 132, 199, 0.14)", label_fa: "آبی اقیانوسی", label_en: "Ocean Blue" },
  { id: "emerald", hex: "#059669", soft: "rgba(5, 150, 105, 0.14)", label_fa: "سبز زمردی", label_en: "Emerald" },
  { id: "indigo", hex: "#6366f1", soft: "rgba(99, 102, 241, 0.14)", label_fa: "نیلی سلطنتی", label_en: "Royal Indigo" },
  { id: "rose", hex: "#e11d48", soft: "rgba(225, 29, 72, 0.14)", label_fa: "رز قرمز", label_en: "Rose" },
  { id: "amber", hex: "#d97706", soft: "rgba(217, 119, 6, 0.14)", label_fa: "کهربایی طلایی", label_en: "Amber Gold" },
  { id: "violet", hex: "#8b5cf6", soft: "rgba(139, 92, 246, 0.14)", label_fa: "یاسی بنفش", label_en: "Soft Violet" },
];

export type SkinId = "default" | "aurora" | "amoled" | "sunset" | "paper" | "midnight";
export type CardStyleId = "glass" | "solid";
export type GlassLevelId = "clear" | "balanced" | "frosted";
export type FontId = "vazirmatn" | "handwriting";
export type DensityId = "normal" | "compact";
export type TextScaleId = "sm" | "md" | "lg";
export type WalletCardColorId = "indigo" | "obsidian" | "emerald" | "ocean" | "amber" | "crimson";
export type QuotaStyleId = "ring" | "compact";
export type QuotaModeId = "remaining" | "used";

export interface PresetOption<T extends string> {
  id: T;
  className?: string;
  label_fa: string;
  label_en: string;
}

export interface WalletCardTint extends PresetOption<WalletCardColorId> {
  swatchVar: string;
}

export const WALLET_CARD_COLORS: readonly WalletCardTint[] = [
  { id: "indigo", className: "wallet-tint-indigo", swatchVar: "var(--accent)", label_fa: "بنفش متالیک", label_en: "Metallic Indigo" },
  { id: "obsidian", className: "wallet-tint-obsidian", swatchVar: "var(--text-secondary)", label_fa: "تیتانیوم تیره", label_en: "Dark Titanium" },
  { id: "ocean", className: "wallet-tint-ocean", swatchVar: "var(--tile-blue)", label_fa: "اقیانوسی", label_en: "Ocean Blue" },
  { id: "emerald", className: "wallet-tint-emerald", swatchVar: "var(--tile-green)", label_fa: "زمردی", label_en: "Emerald" },
  { id: "amber", className: "wallet-tint-amber", swatchVar: "var(--tile-amber)", label_fa: "طلایی کهربایی", label_en: "Amber Gold" },
  { id: "crimson", className: "wallet-tint-crimson", swatchVar: "var(--status-danger)", label_fa: "یاقوتی", label_en: "Crimson" },
];

/** Add new background theme skins here + corresponding `.skin-<id>` block in tokens.css */
export const THEME_SKINS: readonly PresetOption<SkinId>[] = [
  { id: "default", label_fa: "پیش‌فرض", label_en: "Default" },
  { id: "aurora", className: "skin-aurora", label_fa: "شفق (Aurora)", label_en: "Aurora Mesh" },
  { id: "paper", className: "skin-paper", label_fa: "کاغذی ملایم", label_en: "Warm Paper" },
  { id: "midnight", className: "skin-midnight", label_fa: "نیمه‌شب", label_en: "Midnight Slate" },
  { id: "amoled", className: "skin-amoled", label_fa: "AMOLED خالص", label_en: "Pure AMOLED" },
  { id: "sunset", className: "skin-sunset", label_fa: "غروب", label_en: "Warm Sunset" },
];

export const SKIN_SURFACE_HEX: Record<"dark" | "light", Record<SkinId, string>> = {
  dark: {
    default: "#0c1220",
    aurora: "#070918",
    amoled: "#000000",
    sunset: "#140b14",
    paper: "#171412",
    midnight: "#070b14",
  },
  light: {
    default: "#f1f5f9",
    aurora: "#eef2ff",
    amoled: "#ffffff",
    sunset: "#fdf3e7",
    paper: "#eee9de",
    midnight: "#dfe6f0",
  },
};

export const QUOTA_STYLES: readonly PresetOption<QuotaStyleId>[] = [
  { id: "ring", label_fa: "حلقه کامل", label_en: "Full Ring" },
  { id: "compact", label_fa: "نوار فشرده", label_en: "Compact Bar" },
];

export const QUOTA_MODES: readonly PresetOption<QuotaModeId>[] = [
  { id: "remaining", label_fa: "باقی‌مانده", label_en: "Remaining" },
  { id: "used", label_fa: "مصرف‌شده", label_en: "Used" },
];

export const CARD_STYLES: readonly PresetOption<CardStyleId>[] = [
  { id: "glass", label_fa: "شیشه‌ای", label_en: "Liquid Glass" },
  { id: "solid", className: "card-solid", label_fa: "کلاسیک", label_en: "Classic" },
];

export const GLASS_LEVELS: readonly PresetOption<GlassLevelId>[] = [
  { id: "clear", className: "glass-clear", label_fa: "شفاف", label_en: "Clear" },
  { id: "balanced", label_fa: "متعادل", label_en: "Balanced" },
  { id: "frosted", className: "glass-frosted", label_fa: "مات خوانا", label_en: "Frosted" },
];

export const FONT_OPTIONS: readonly PresetOption<FontId>[] = [
  { id: "vazirmatn", label_fa: "وزیرمتن", label_en: "Vazirmatn" },
  { id: "handwriting", className: "font-handwriting", label_fa: "دستخط", label_en: "Handwriting" },
];

export const DENSITY_OPTIONS: readonly PresetOption<DensityId>[] = [
  { id: "normal", label_fa: "استاندارد", label_en: "Standard" },
  { id: "compact", className: "compact", label_fa: "فشرده", label_en: "Compact" },
];

export const TEXT_SCALES: readonly PresetOption<TextScaleId>[] = [
  { id: "sm", className: "scale-sm", label_fa: "کوچک", label_en: "Small" },
  { id: "md", label_fa: "معمولی", label_en: "Medium" },
  { id: "lg", className: "scale-lg", label_fa: "بزرگ", label_en: "Large" },
];

const MANAGED_CLASSES = [
  "dark",
  "light",
  "reduce-motion",
  "font-display",
  ...THEME_SKINS.map((s) => s.className).filter(Boolean),
  ...CARD_STYLES.map((c) => c.className).filter(Boolean),
  ...GLASS_LEVELS.map((g) => g.className).filter(Boolean),
  ...FONT_OPTIONS.map((f) => f.className).filter(Boolean),
  ...DENSITY_OPTIONS.map((d) => d.className).filter(Boolean),
  ...TEXT_SCALES.map((t) => t.className).filter(Boolean),
] as string[];

export function applyDocumentTheme(opts: {
  theme: "dark" | "light";
  accent?: string;
  font?: FontId;
  density?: DensityId;
  skin?: SkinId;
  cardStyle?: CardStyleId;
  glassLevel?: GlassLevelId;
  textScale?: TextScaleId;
  reduceMotion?: boolean;
  lang: "fa" | "en";
}): void {
  const root = document.documentElement;
  root.dir = opts.lang === "en" ? "ltr" : "rtl";
  root.lang = opts.lang;
  root.classList.remove(...MANAGED_CLASSES);
  root.classList.add(opts.theme);

  const selected = [
    FONT_OPTIONS.find((x) => x.id === opts.font)?.className,
    DENSITY_OPTIONS.find((x) => x.id === opts.density)?.className,
    THEME_SKINS.find((x) => x.id === opts.skin)?.className,
    CARD_STYLES.find((x) => x.id === opts.cardStyle)?.className,
    GLASS_LEVELS.find((x) => x.id === opts.glassLevel)?.className,
    TEXT_SCALES.find((x) => x.id === opts.textScale)?.className,
  ];
  for (const cls of selected) {
    if (cls) root.classList.add(cls);
  }
  if (opts.reduceMotion) root.classList.add("reduce-motion");

  const skinKey: SkinId = opts.skin || "default";
  const swatch = ACCENT_SWATCHES.find((s) => s.hex === opts.accent) || ACCENT_SWATCHES[0];
  root.style.setProperty("--accent", swatch.hex);
  root.style.setProperty("--accent-soft", swatch.soft);
  const surfaceHex =
    opts.theme === "light" && opts.cardStyle === "solid" && skinKey === "default"
      ? "#f1f5f9"
      : SKIN_SURFACE_HEX[opts.theme][skinKey] || SKIN_SURFACE_HEX[opts.theme].default;
  syncTelegramChrome(opts.theme, skinKey, surfaceHex);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", surfaceHex);
  }
}

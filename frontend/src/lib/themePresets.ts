import { syncTelegramChrome } from "./telegram";

export interface AccentSwatch {
  id: string;
  hex: string;
  soft: string;
  solidHex: string;
  darkHex: string;
  darkSoft: string;
  darkBorder: string;
  lightHex: string;
  lightSoft: string;
  lightBorder: string;
  label_fa: string;
  label_en: string;
}

export const DEFAULT_ACCENT_HEX = "#0284c7";

export const ACCENT_SWATCHES: readonly AccentSwatch[] = [
  {
    id: "ocean",
    hex: "#0284c7",
    soft: "rgba(2, 132, 199, 0.14)",
    solidHex: "#0369a1",
    darkHex: "#38bdf8",
    darkSoft: "rgba(56, 189, 248, 0.12)",
    darkBorder: "rgba(56, 189, 248, 0.28)",
    lightHex: "#0369a1",
    lightSoft: "rgba(3, 105, 161, 0.08)",
    lightBorder: "rgba(3, 105, 161, 0.24)",
    label_fa: "آبی اقیانوسی",
    label_en: "Ocean Blue",
  },
  {
    id: "emerald",
    hex: "#059669",
    soft: "rgba(5, 150, 105, 0.14)",
    solidHex: "#047857",
    darkHex: "#34d399",
    darkSoft: "rgba(52, 211, 153, 0.12)",
    darkBorder: "rgba(52, 211, 153, 0.28)",
    lightHex: "#047857",
    lightSoft: "rgba(4, 120, 87, 0.08)",
    lightBorder: "rgba(4, 120, 87, 0.24)",
    label_fa: "سبز زمردی",
    label_en: "Emerald",
  },
  {
    id: "indigo",
    hex: "#6366f1",
    soft: "rgba(99, 102, 241, 0.14)",
    solidHex: "#4338ca",
    darkHex: "#818cf8",
    darkSoft: "rgba(129, 140, 248, 0.12)",
    darkBorder: "rgba(129, 140, 248, 0.28)",
    lightHex: "#4338ca",
    lightSoft: "rgba(67, 56, 202, 0.08)",
    lightBorder: "rgba(67, 56, 202, 0.24)",
    label_fa: "نیلی سلطنتی",
    label_en: "Royal Indigo",
  },
  {
    id: "rose",
    hex: "#e11d48",
    soft: "rgba(225, 29, 72, 0.14)",
    solidHex: "#be123c",
    darkHex: "#fb7185",
    darkSoft: "rgba(251, 113, 133, 0.12)",
    darkBorder: "rgba(251, 113, 133, 0.28)",
    lightHex: "#be123c",
    lightSoft: "rgba(190, 18, 60, 0.08)",
    lightBorder: "rgba(190, 18, 60, 0.24)",
    label_fa: "رز قرمز",
    label_en: "Rose",
  },
  {
    id: "amber",
    hex: "#d97706",
    soft: "rgba(217, 119, 6, 0.14)",
    solidHex: "#92400e",
    darkHex: "#fbbf24",
    darkSoft: "rgba(251, 191, 36, 0.12)",
    darkBorder: "rgba(251, 191, 36, 0.28)",
    lightHex: "#92400e",
    lightSoft: "rgba(146, 64, 14, 0.08)",
    lightBorder: "rgba(146, 64, 14, 0.24)",
    label_fa: "کهربایی طلایی",
    label_en: "Amber Gold",
  },
  {
    id: "violet",
    hex: "#8b5cf6",
    soft: "rgba(139, 92, 246, 0.14)",
    solidHex: "#6d28d9",
    darkHex: "#a78bfa",
    darkSoft: "rgba(167, 139, 250, 0.12)",
    darkBorder: "rgba(167, 139, 250, 0.28)",
    lightHex: "#6d28d9",
    lightSoft: "rgba(109, 40, 217, 0.08)",
    lightBorder: "rgba(109, 40, 217, 0.24)",
    label_fa: "یاسی بنفش",
    label_en: "Soft Violet",
  },
];

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

export function resolveAccentTokens(accentHex: string | undefined, theme: "dark" | "light") {
  const normalized = (accentHex || "").trim().toLowerCase();
  const swatch = ACCENT_SWATCHES.find((s) => s.hex.toLowerCase() === normalized);
  if (swatch) {
    return theme === "light"
      ? { hex: swatch.lightHex, soft: swatch.lightSoft, border: swatch.lightBorder, solid: swatch.solidHex }
      : { hex: swatch.darkHex, soft: swatch.darkSoft, border: swatch.darkBorder, solid: swatch.solidHex };
  }
  const rgb = hexToRgb(normalized);
  if (rgb) {
    const [r, g, b] = rgb;
    return theme === "light"
      ? {
          hex: normalized,
          soft: `rgba(${r}, ${g}, ${b}, 0.09)`,
          border: `rgba(${r}, ${g}, ${b}, 0.26)`,
          solid: normalized,
        }
      : {
          hex: normalized,
          soft: `rgba(${r}, ${g}, ${b}, 0.14)`,
          border: `rgba(${r}, ${g}, ${b}, 0.32)`,
          solid: normalized,
        };
  }
  const fallback = ACCENT_SWATCHES[0];
  return theme === "light"
    ? { hex: fallback.lightHex, soft: fallback.lightSoft, border: fallback.lightBorder, solid: fallback.solidHex }
    : { hex: fallback.darkHex, soft: fallback.darkSoft, border: fallback.darkBorder, solid: fallback.solidHex };
}

export type SkinId = "default" | "aurora" | "amoled" | "sunset" | "paper" | "midnight";
export type CardStyleId = "glass" | "solid";
export type GlassLevelId = "clear" | "balanced" | "frosted";
export type FontId = "vazirmatn" | "handwriting";
export type DensityId = "normal" | "compact";
export type TextScaleId = "sm" | "md" | "lg";
export type WalletCardColorId = "indigo" | "obsidian" | "emerald" | "ocean" | "amber" | "crimson";
export type QuotaStyleId = "ring" | "compact";
export type QuotaModeId = "remaining" | "used";
export type BadgeSideId = "auto" | "left" | "right";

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
    default: "#cfdcf0",
    aurora: "#dde5f4",
    amoled: "#e8edf4",
    sunset: "#efe2d7",
    paper: "#e4ddd0",
    midnight: "#d9e2ee",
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

export const BADGE_SIDES: readonly PresetOption<BadgeSideId>[] = [
  { id: "auto", label_fa: "استاندارد", label_en: "Auto" },
  { id: "right", label_fa: "راست", label_en: "Right" },
  { id: "left", label_fa: "چپ", label_en: "Left" },
];

export const CARD_STYLES: readonly PresetOption<CardStyleId>[] = [
  { id: "glass", label_fa: "شیشه‌ای", label_en: "Liquid Glass" },
  { id: "solid", className: "card-solid", label_fa: "کلاسیک", label_en: "Classic" },
];

export const GLASS_LEVELS: readonly PresetOption<GlassLevelId>[] = [
  { id: "clear", className: "glass-clear", label_fa: "کریستالی", label_en: "Crystal" },
  { id: "balanced", label_fa: "متعادل", label_en: "Balanced" },
  { id: "frosted", className: "glass-frosted", label_fa: "مات", label_en: "Frosted" },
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
  const themeChanged = !root.classList.contains(opts.theme);
  if (themeChanged) {
    root.classList.add("theme-switching");
  }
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
  const resolved = resolveAccentTokens(opts.accent, opts.theme);
  root.style.setProperty("--accent", resolved.hex);
  root.style.setProperty("--accent-soft", resolved.soft);
  root.style.setProperty("--accent-border", resolved.border);
  root.style.setProperty("--accent-solid", resolved.solid);
  const surfaceHex =
    opts.theme === "light" && opts.cardStyle === "solid" && skinKey === "default"
      ? "#eef2f7"
      : SKIN_SURFACE_HEX[opts.theme][skinKey] || SKIN_SURFACE_HEX[opts.theme].default;
  syncTelegramChrome(opts.theme, skinKey, surfaceHex);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", surfaceHex);
  }
  if (themeChanged) {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
      });
    });
  }
}

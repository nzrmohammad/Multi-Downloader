const RAW_URL_RESERVED_ROUTES = new Set([
  "watch",
  "shorts",
  "reel",
  "reels",
  "p",
  "tv",
  "status",
  "share",
  "video",
  "track",
  "album",
  "playlist",
  "embed",
  "clip",
  "s",
  "v",
]);

function summarizeRawUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^(www\.|m\.)/i, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return host;
    const first = parts[0].toLowerCase();
    if (!RAW_URL_RESERVED_ROUTES.has(first) && parts[0].length <= 32) {
      const handle = parts[0].startsWith("@") ? parts[0] : `@${parts[0]}`;
      return `${host} · ${handle}`;
    }
    const summaryPath = parts.slice(0, 2).join("/");
    return `${host}/${summaryPath.slice(0, 28)}`;
  } catch {
    return rawUrl.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 40);
  }
}

export function cleanMediaTitle(raw: string | null | undefined): string {
  const s = (raw || "").replace(/\s*\(نیازمند سشن لاگین\)\s*/g, "").trim();
  if (!s) return "";
  const cleaned = s.replace(/\s*-\s*https?:\/\/\S+$/i, "").trim();
  const candidate = (cleaned || s).replace(/\b18\+/g, "+18");
  if (/^https?:\/\//i.test(candidate)) {
    return summarizeRawUrl(candidate);
  }
  return candidate;
}

export function cleanProviderName(raw: string | null | undefined): string {
  const s = (raw || "")
    .replace(/\s*\(Age-Gated\)\s*/gi, "")
    .replace(/\s*\(نیازمند تایید سن\)\s*/g, "")
    .trim();
  if (s === "18+ Media" || s.startsWith("18+ ")) {
    return s.replace(/^18\+/, "+18");
  }
  return s;
}

export function fmtToman(amount: number, lang: "fa" | "en" = "fa"): string {
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "fa-IR-u-nu-latn").format(Math.round(amount));
}

export function fmtPresetToman(val: number, lang: "fa" | "en" = "fa"): string {
  const k = Math.round(val / 1000);
  return lang === "en" ? `${k}K` : `${k} هزار`;
}

export function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${i >= 2 ? val.toFixed(1) : Math.round(val)} ${units[i]}`;
}

export function fmtSizeMb(mb: number | null | undefined, compact = false): string {
  if (!mb || mb <= 0) return "";
  const sep = compact ? "" : " ";
  if (mb < 1) {
    const kb = Math.max(1, Math.round(mb * 1024));
    return `${kb}${sep}KB`;
  }
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)}${sep}GB`;
  }
  return `${mb >= 10 ? mb.toFixed(0) : Number(mb.toFixed(1))}${sep}MB`;
}

export function fmtMbLimit(mb: number): string {
  if (!mb || mb <= 0) return "—";
  if (mb >= 1000) {
    const gb = mb % 1024 === 0 ? mb / 1024 : mb / 1000;
    return `${Number(gb.toFixed(1))}GB`;
  }
  return `${mb}MB`;
}

export function fmtDuration(sec: number | null): string {
  if (!sec || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function fmtJalaliDate(iso: string | null | undefined, lang: "fa" | "en" = "fa"): string {
  if (!iso) return "—";
  try {
    const dt = new Date(iso);
    if (lang === "en") {
      return new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(dt);
    }
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return iso;
  }
}

export function fmtJalaliShortDate(iso: string | null | undefined, lang: "fa" | "en" = "fa"): string {
  if (!iso) return "—";
  try {
    const dt = new Date(iso);
    if (lang === "en") {
      return new Intl.DateTimeFormat("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(dt);
    }
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-latn", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dt);
  } catch {
    return "—";
  }
}

export function fmtChartDayLabel(
  isoDate: string | undefined,
  fallbackMmDd: string,
  lang: "fa" | "en" = "fa",
  mode: "day" | "short" = "day",
): string {
  if (!isoDate) {
    const parts = fallbackMmDd.split("/");
    return mode === "day" && parts.length === 2 ? parts[1] : fallbackMmDd;
  }
  try {
    const dt = new Date(`${isoDate}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return fallbackMmDd;
    if (lang === "en") {
      return new Intl.DateTimeFormat("en-US", mode === "day" ? { day: "numeric" } : { month: "short", day: "numeric" }).format(dt);
    }
    return new Intl.DateTimeFormat(
      "fa-IR-u-ca-persian-nu-latn",
      mode === "day" ? { day: "numeric" } : { month: "short", day: "numeric" },
    ).format(dt);
  } catch {
    return fallbackMmDd;
  }
}

export function daysSinceIso(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

export { matchPlatformByUrl as detectPlatformHint } from "./platforms";

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function fmtCompactToman(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(Math.round(v));
}

export function fmtCompactGb(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1).replace(/\.0$/, "")} GB`;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatExpiryLabel(iso: string): string {
  if (!iso) return "بدون محدودیت زمانی";
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms) || ms <= 0) return "منقضی شده";
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin < 60) return `${totalMin} دقیقه باقی‌مانده`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hrs} ساعت و ${mins} دقیقه باقی‌مانده` : `${hrs} ساعت باقی‌مانده`;
}

export const FORMAT_LABELS: Record<string, string> = {
  original: "فرمت اصلی",
  mp4: "ویدیو MP4",
  mp3: "صدا MP3 320k",
  m4a: "صدا M4A",
  flac: "FLAC Lossless",
  voice: "ویس تلگرام",
  video_note: "ویدیو دایره‌ای",
  webm_sticker: "استیکر ویدیویی",
  sticker_pack: "پک استیکر خودکار",
  gif: "گیف متحرک",
  ringtone: "رینگتون 30ث",
  vertical_9_16: "ریلز 9:16",
  storyboard: "خلاصه تصویری (3x3)",
  thumbnail: "فقط کاور / عکس",
  pdf: "فایل PDF",
  zip: "بسته ZIP",
};

export const COMPACT_FORMAT_LABELS: Record<string, string> = {
  original: "اصلی",
  mp4: "MP4",
  mp3: "MP3",
  m4a: "M4A",
  flac: "FLAC",
  voice: "ویس",
  video_note: "ویدیو دایره",
  webm_sticker: "استیکر",
  sticker_pack: "پک استیکر",
  gif: "GIF",
  ringtone: "رینگتون",
  vertical_9_16: "9:16",
  storyboard: "پوستر 3×3",
  thumbnail: "کاور/عکس",
  pdf: "PDF",
  zip: "ZIP",
};

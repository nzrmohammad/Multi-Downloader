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

export function detectPlatformHint(url: string): { id: string; label: string; color: string } | null {
  const u = url.toLowerCase();
  if (u.includes("instagram.com") || u.includes("instagr.am")) {
    return { id: "instagram", label: "Instagram", color: "#E1306C" };
  }
  if (u.includes("music.youtube.com")) {
    return { id: "ytmusic", label: "YT Music", color: "#FF0033" };
  }
  if (u.includes("castbox.fm") || u.includes("podcasts.apple.com") || u.includes("overcast.fm") || u.includes("pca.st")) {
    return { id: "podcasts", label: "Podcasts", color: "#F97316" };
  }
  if (u.includes("youtube.com") || u.includes("youtu.be")) {
    return { id: "youtube", label: "YouTube", color: "#FF0000" };
  }
  if (u.includes("tiktok.com")) {
    return { id: "tiktok", label: "TikTok", color: "#FE2C55" };
  }
  if (u.includes("soundcloud.com")) {
    return { id: "soundcloud", label: "SoundCloud", color: "#FF5500" };
  }
  if (u.includes("pinterest.") || u.includes("pin.it")) {
    return { id: "pinterest", label: "Pinterest", color: "#E60023" };
  }
  if (u.includes("aparat.com")) {
    return { id: "aparat", label: "Aparat", color: "#ED145B" };
  }
  if (u.includes("radiojavan.com") || u.includes("rj.app")) {
    return { id: "radiojavan", label: "RadioJavan", color: "#D946EF" };
  }
  if (u.includes("threads.net") || u.includes("threads.com")) {
    return { id: "threads", label: "Threads", color: "#8B5CF6" };
  }
  if (u.includes("reddit.com") || u.includes("redd.it")) {
    return { id: "reddit", label: "Reddit", color: "#FF4500" };
  }
  if (u.includes("facebook.com") || u.includes("fb.watch")) {
    return { id: "facebook", label: "Facebook", color: "#1877F2" };
  }
  if (u.includes("clubhouse.com") || u.includes("joinclubhouse.com")) {
    return { id: "clubhouse", label: "Clubhouse", color: "#F59E0B" };
  }
  if (u.includes("twitch.tv")) {
    return { id: "twitch", label: "Twitch", color: "#9146FF" };
  }
  if (u.includes("open.spotify.com")) {
    return { id: "spotify", label: "Spotify", color: "#1DB954" };
  }
  if (u.includes("music.apple.com")) {
    return { id: "apple_music", label: "Apple Music", color: "#FA243C" };
  }
  if (u.includes("twitter.com") || u.includes("x.com") || u.includes("t.co/")) {
    return { id: "twitter", label: "Twitter / X", color: "#1DA1F2" };
  }
  if (u.includes("t.me/") || u.includes("telegram.me/")) {
    return { id: "telegram", label: "Telegram", color: "#2AABEE" };
  }
  if (/^magnet:\?xt=urn:btih:/i.test(u)) {
    return { id: "torrent", label: "Torrent / Magnet", color: "#14B8A6" };
  }
  if (/^https?:\/\/[^\s]+\.(mp4|mkv|webm|mov|avi|mp3|m4a|flac|wav|ogg|aac|pdf|zip|rar|7z|apk|jpg|jpeg|png|webp)(\?.*)?$/i.test(u)) {
    return { id: "direct_file", label: "Direct Link", color: "#0EA5E9" };
  }
  return null;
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

export type PlatformCategory = "basic" | "social" | "audio" | "special";

export interface PlatformMeta {
  id: string;
  label: string;
  category: PlatformCategory;
  color: string;
}

export const PLATFORM_CATALOG: readonly PlatformMeta[] = [
  // Basic / Core
  { id: "aparat", label: "آپارات", category: "basic", color: "#ED145B" },
  { id: "instagram", label: "Instagram", category: "basic", color: "#E1306C" },
  { id: "tiktok", label: "TikTok", category: "basic", color: "#FE2C55" },
  { id: "youtube", label: "YouTube", category: "basic", color: "#FF0000" },
  { id: "direct_file", label: "لینک مستقیم", category: "basic", color: "#0EA5E9" },
  // Social
  { id: "twitter", label: "X / Twitter", category: "social", color: "#1DA1F2" },
  { id: "facebook", label: "Facebook", category: "social", color: "#1877F2" },
  { id: "threads", label: "Threads", category: "social", color: "#8B5CF6" },
  { id: "pinterest", label: "Pinterest", category: "social", color: "#E60023" },
  { id: "reddit", label: "Reddit", category: "social", color: "#FF4500" },
  { id: "twitch", label: "Twitch", category: "social", color: "#9146FF" },
  { id: "telegram", label: "Telegram", category: "social", color: "#2AABEE" },
  // Audio & Music
  { id: "ytmusic", label: "YouTube Music", category: "audio", color: "#FF0033" },
  { id: "spotify", label: "Spotify", category: "audio", color: "#1DB954" },
  { id: "apple_music", label: "Apple Music", category: "audio", color: "#FA243C" },
  { id: "soundcloud", label: "SoundCloud", category: "audio", color: "#FF5500" },
  { id: "radiojavan", label: "RadioJavan", category: "audio", color: "#D946EF" },
  { id: "podcasts", label: "پادکست‌ها", category: "audio", color: "#F97316" },
  { id: "clubhouse", label: "Clubhouse", category: "audio", color: "#F59E0B" },
  // Special / Tools
  { id: "academy_edu", label: "دوره‌های آموزشی", category: "special", color: "#6366F1" },
  { id: "documents", label: "اسناد و فایل‌ها", category: "special", color: "#64748B" },
  { id: "torrent", label: "تورنت", category: "special", color: "#14B8A6" },
  { id: "adult_18", label: "محتوای +18", category: "special", color: "#E11D48" },
];

const PLATFORM_MAP = new Map<string, PlatformMeta>(PLATFORM_CATALOG.map((p) => [p.id, p]));

export function getPlatformMeta(id: string): PlatformMeta | undefined {
  return PLATFORM_MAP.get((id || "").trim().toLowerCase());
}

const URL_MATCH_RULES: readonly { id: string; test: (u: string) => boolean }[] = [
  { id: "instagram", test: (u) => u.includes("instagram.com") || u.includes("instagr.am") },
  { id: "ytmusic", test: (u) => u.includes("music.youtube.com") },
  {
    id: "podcasts",
    test: (u) =>
      u.includes("castbox.fm") ||
      u.includes("podcasts.apple.com") ||
      u.includes("overcast.fm") ||
      u.includes("pca.st"),
  },
  { id: "youtube", test: (u) => u.includes("youtube.com") || u.includes("youtu.be") },
  { id: "tiktok", test: (u) => u.includes("tiktok.com") },
  { id: "soundcloud", test: (u) => u.includes("soundcloud.com") },
  { id: "pinterest", test: (u) => u.includes("pinterest.") || u.includes("pin.it") },
  { id: "aparat", test: (u) => u.includes("aparat.com") },
  { id: "radiojavan", test: (u) => u.includes("radiojavan.com") || u.includes("rj.app") },
  { id: "threads", test: (u) => u.includes("threads.net") || u.includes("threads.com") },
  { id: "reddit", test: (u) => u.includes("reddit.com") || u.includes("redd.it") },
  { id: "facebook", test: (u) => u.includes("facebook.com") || u.includes("fb.watch") },
  { id: "clubhouse", test: (u) => u.includes("clubhouse.com") || u.includes("joinclubhouse.com") },
  { id: "twitch", test: (u) => u.includes("twitch.tv") },
  { id: "spotify", test: (u) => u.includes("open.spotify.com") },
  { id: "apple_music", test: (u) => u.includes("music.apple.com") },
  { id: "twitter", test: (u) => u.includes("twitter.com") || u.includes("x.com") || u.includes("t.co/") },
  { id: "telegram", test: (u) => u.includes("t.me/") || u.includes("telegram.me/") },
  { id: "torrent", test: (u) => /^magnet:\?xt=urn:btih:/i.test(u) },
  {
    id: "direct_file",
    test: (u) =>
      /^https?:\/\/[^\s]+\.(mp4|mkv|webm|mov|avi|mp3|m4a|flac|wav|ogg|aac|pdf|zip|rar|7z|apk|jpg|jpeg|png|webp)(\?.*)?$/i.test(
        u,
      ),
  },
];

export function matchPlatformByUrl(url: string): { id: string; label: string; color: string } | null {
  const u = (url || "").trim().toLowerCase();
  if (!u) return null;
  for (const rule of URL_MATCH_RULES) {
    if (rule.test(u)) {
      const meta = PLATFORM_MAP.get(rule.id);
      if (meta) return { id: meta.id, label: meta.label, color: meta.color };
    }
  }
  return null;
}

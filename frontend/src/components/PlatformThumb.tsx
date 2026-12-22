import {
  Disc3,
  FileText,
  Film,
  GraduationCap,
  HardDrive,
  Instagram,
  Link2,
  Mic,
  Music2,
  PlaySquare,
  Radio,
  Send,
  ShieldAlert,
  Youtube,
} from "lucide-preact";

const PLATFORM_BRAND_COLOR: Record<string, string> = {
  youtube: "#ef4444",
  ytmusic: "#dc2626",
  tiktok: "#111827",
  twitter: "#0f172a",
  spotify: "#16a34a",
  soundcloud: "#f97316",
  apple_music: "#fa243c",
  telegram: "#0284c7",
  pinterest: "#e60023",
  aparat: "#ed145b",
  radiojavan: "#e11d48",
  threads: "#18181b",
  reddit: "#ff4500",
  facebook: "#1877f2",
  twitch: "#9146ff",
  clubhouse: "#f59e0b",
  podcasts: "#8b5cf6",
  academy_edu: "#0ea5e9",
  documents: "#059669",
  direct_file: "#0284c7",
  torrent: "#6366f1",
  adult: "#be123c",
  adult_18: "#be123c",
};

function BrandGlyph({ platform, size }: { platform: string; size: number }) {
  switch (platform) {
    case "instagram":
      return <Instagram size={size} strokeWidth={2.1} />;
    case "youtube":
      return <Youtube size={size} strokeWidth={2} />;
    case "ytmusic":
      return <Disc3 size={size} strokeWidth={2} />;
    case "telegram":
      return <Send size={Math.max(12, size - 2)} strokeWidth={2} />;
    case "tiktok":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z" />
        </svg>
      );
    case "twitter":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "spotify":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm4.59 14.42a.62.62 0 0 1-.86.21c-2.36-1.44-5.34-1.77-8.85-.97a.62.62 0 1 1-.28-1.22c3.84-.88 7.13-.5 9.78 1.12a.62.62 0 0 1 .21.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.7-1.66-6.81-2.14-10-1.17a.78.78 0 1 1-.45-1.5c3.65-1.1 8.19-.57 11.27 1.33a.78.78 0 0 1 .25 1.08zm.11-2.83C14.68 8.95 9.33 8.77 6.24 9.71a.94.94 0 1 1-.55-1.79c3.55-1.08 9.46-.87 13.19 1.34a.94.94 0 0 1-.96 1.61z" />
        </svg>
      );
    case "facebook":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.87.24-1.46 1.5-1.46h1.6V4.95A21.5 21.5 0 0 0 14.27 4.8c-2.3 0-3.87 1.4-3.87 3.98V11H7.7v3h2.7v8z" />
        </svg>
      );
    case "pinterest":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-3.65 19.31c-.05-.79-.1-2 .02-2.87.11-.78.71-4.96.71-4.96s-.18-.36-.18-.9c0-.85.49-1.48 1.1-1.48.52 0 .77.39.77.86 0 .52-.33 1.3-.51 2.02-.14.61.31 1.1.91 1.1 1.09 0 1.93-1.15 1.93-2.81 0-1.47-1.06-2.5-2.56-2.5-1.74 0-2.77 1.31-2.77 2.66 0 .53.2 1.09.46 1.4a.18.18 0 0 1 .04.18l-.17.7c-.03.11-.09.14-.21.08-.78-.36-1.27-1.5-1.27-2.42 0-1.97 1.43-3.78 4.13-3.78 2.17 0 3.85 1.54 3.85 3.61 0 2.15-1.36 3.88-3.24 3.88-.63 0-1.23-.33-1.43-.72l-.39 1.49c-.14.54-.52 1.22-.77 1.63A10 10 0 1 0 12 2z" />
        </svg>
      );
    case "reddit":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 12.1a1.7 1.7 0 0 0-2.9-1.2 8.4 8.4 0 0 0-4.4-1.4l.75-3.5 2.43.52a1.2 1.2 0 1 0 .25-1.18l-2.7-.57a.6.6 0 0 0-.71.46l-.84 3.93a8.4 8.4 0 0 0-4.45 1.41A1.7 1.7 0 1 0 5.5 13.4a2.8 2.8 0 0 0 0 .5c0 2.7 3.13 4.9 7 4.9s7-2.2 7-4.9a2.8 2.8 0 0 0 0-.5A1.7 1.7 0 0 0 20 12.1zM9.2 14.3a1 1 0 1 1 1-1 1 1 0 0 1-1 1zm5.6 0a1 1 0 1 1 1-1 1 1 0 0 1-1 1zm-.3 2.5a3.7 3.7 0 0 1-5 0 .45.45 0 0 1 .64-.64 2.8 2.8 0 0 0 3.72 0 .45.45 0 0 1 .64.64z" />
        </svg>
      );
    case "twitch":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4.3 3 3 6.3v12.8h4.5V21h2.4l2.2-1.9h3.4L21 13.7V3zm14.9 9.9-2.8 2.8h-4.4l-2.4 2.1v-2.1H5.8V4.8h13.4zm-3.2-5.1v4.7h-1.8V7.8zm-4.5 0v4.7H9.7V7.8z" />
        </svg>
      );
    case "threads":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12a7 7 0 1 0-2.6 5.45" />
          <path d="M16 12a4 4 0 1 1-4-4c2.2 0 4 1.35 4 4v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-9 9" />
        </svg>
      );
    case "soundcloud":
      return <Radio size={size} strokeWidth={2} />;
    case "apple_music":
    case "radiojavan":
      return <Music2 size={size} strokeWidth={2} />;
    case "aparat":
      return <PlaySquare size={size} strokeWidth={2} />;
    case "podcasts":
    case "clubhouse":
      return <Mic size={size} strokeWidth={2} />;
    case "academy_edu":
      return <GraduationCap size={size} strokeWidth={2} />;
    case "documents":
      return <FileText size={size} strokeWidth={2} />;
    case "direct_file":
      return <Link2 size={size} strokeWidth={2} />;
    case "torrent":
      return <HardDrive size={size} strokeWidth={2} />;
    case "adult":
    case "adult_18":
      return <ShieldAlert size={size} strokeWidth={2} />;
    default:
      return <Film size={size} strokeWidth={2} />;
  }
}

export function PlatformBrandTile({
  platform,
  accentColor,
  sizeClass = "w-7 h-7",
  radiusClass = "rounded-xl",
  iconSize = 15,
}: {
  platform: string;
  accentColor?: string;
  sizeClass?: string;
  radiusClass?: string;
  iconSize?: number;
}) {
  if (platform === "instagram") {
    return (
      <div class={`${sizeClass} ${radiusClass} ig-logo-tile shrink-0 flex items-center justify-center shadow-sm`}>
        <BrandGlyph platform={platform} size={iconSize} />
      </div>
    );
  }
  const bg = accentColor || PLATFORM_BRAND_COLOR[platform] || "var(--accent)";
  return (
    <div
      class={`${sizeClass} ${radiusClass} shrink-0 flex items-center justify-center text-[var(--text-on-accent)] shadow-sm`}
      style={{ backgroundColor: bg }}
    >
      <BrandGlyph platform={platform} size={iconSize} />
    </div>
  );
}

interface Props {
  platform: string;
  thumbnailUrl?: string | null;
  title: string;
  accentColor?: string;
  sizeClass?: string;
  iconSize?: number;
}

export function PlatformThumb({
  platform,
  thumbnailUrl,
  title,
  accentColor,
  sizeClass = "w-12 h-12",
  iconSize = 22,
}: Props) {
  if (thumbnailUrl) {
    return (
      <img
        src={thumbnailUrl}
        alt={title}
        loading="lazy"
        decoding="async"
        class={`${sizeClass} rounded-2xl object-cover shrink-0 bg-[var(--bg-inset)] shadow-sm`}
      />
    );
  }

  return (
    <PlatformBrandTile
      platform={platform}
      accentColor={accentColor}
      sizeClass={sizeClass}
      radiusClass="rounded-2xl"
      iconSize={iconSize}
    />
  );
}

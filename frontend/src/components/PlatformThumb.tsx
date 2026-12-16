import { Film, Instagram, Music2, Send, Youtube } from "lucide-preact";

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
  accentColor = "var(--accent)",
  sizeClass = "w-12 h-12",
  iconSize = 22,
}: Props) {
  if (thumbnailUrl) {
    return (
      <img
        src={thumbnailUrl}
        alt={title}
        class={`${sizeClass} rounded-2xl object-cover shrink-0 bg-[var(--bg-inset)] shadow-sm`}
      />
    );
  }

  if (platform === "instagram") {
    return (
      <div class={`${sizeClass} rounded-2xl ig-logo-tile shrink-0 flex items-center justify-center shadow-sm`}>
        <Instagram size={iconSize} strokeWidth={2.1} />
      </div>
    );
  }

  return (
    <div
      class={`${sizeClass} rounded-2xl shrink-0 flex items-center justify-center text-[var(--text-on-accent)] shadow-sm`}
      style={{ backgroundColor: accentColor }}
    >
      {platform === "youtube" || platform === "ytmusic" ? (
        <Youtube size={iconSize} />
      ) : platform === "telegram" ? (
        <Send size={Math.max(16, iconSize - 2)} />
      ) : ["spotify", "soundcloud", "apple_music", "radiojavan"].includes(platform) ? (
        <Music2 size={iconSize} />
      ) : (
        <Film size={iconSize} />
      )}
    </div>
  );
}

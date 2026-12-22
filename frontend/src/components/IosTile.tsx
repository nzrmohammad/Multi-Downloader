import type { LucideIcon } from "lucide-preact";

export type IosTileColor = "green" | "blue" | "pink" | "cyan" | "indigo" | "amber" | "violet";

const TILE_CLASSES: Record<IosTileColor, string> = {
  green: "ios-tile ios-tile-green",
  blue: "ios-tile ios-tile-blue",
  pink: "ios-tile ios-tile-pink",
  cyan: "ios-tile ios-tile-cyan",
  indigo: "ios-tile ios-tile-indigo",
  amber: "ios-tile ios-tile-amber",
  violet: "ios-tile ios-tile-violet",
};

const SOLID_TILE_CLASSES: Record<IosTileColor, string> = {
  green: "ios-tile ios-tile-solid-green",
  blue: "ios-tile ios-tile-solid-blue",
  pink: "ios-tile ios-tile-solid-pink",
  cyan: "ios-tile ios-tile-solid-cyan",
  indigo: "ios-tile ios-tile-solid-indigo",
  amber: "ios-tile ios-tile-solid-amber",
  violet: "ios-tile ios-tile-solid-violet",
};

interface Props {
  color: IosTileColor;
  icon: LucideIcon;
  size?: number;
  compact?: boolean;
  solid?: boolean;
}

export function IosTile({ color, icon: Icon, size = 16, compact = false, solid = false }: Props) {
  const cls = solid ? SOLID_TILE_CLASSES[color] : TILE_CLASSES[color];
  return (
    <span class={`${cls}${compact ? " ios-tile-sm" : ""}`}>
      <Icon size={size} strokeWidth={2.2} />
    </span>
  );
}

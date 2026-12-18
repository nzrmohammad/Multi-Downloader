import { useEffect, useState } from "preact/hooks";
import { api } from "../../lib/api";

const avatarCache = new Map<number, string | null>();
const pendingRequests = new Map<number, Promise<string | null>>();

async function loadAvatarUrl(tgId: number): Promise<string | null> {
  if (avatarCache.has(tgId)) {
    return avatarCache.get(tgId) ?? null;
  }
  const existing = pendingRequests.get(tgId);
  if (existing) return existing;

  const task = api
    .downloadBlob(`/api/admin/users/${tgId}/avatar`)
    .then((blob) => {
      if (!blob || blob.size === 0) {
        avatarCache.set(tgId, null);
        return null;
      }
      const url = URL.createObjectURL(blob);
      avatarCache.set(tgId, url);
      return url;
    })
    .catch(() => {
      avatarCache.set(tgId, null);
      return null;
    })
    .finally(() => {
      pendingRequests.delete(tgId);
    });

  pendingRequests.set(tgId, task);
  return task;
}

interface Props {
  tgId: number;
  name?: string | null;
  dotClass?: string;
  sizeClass?: string;
}

export function UserAvatar({ tgId, name, dotClass, sizeClass = "w-9 h-9" }: Props) {
  const [src, setSrc] = useState<string | null>(() => avatarCache.get(tgId) ?? null);

  useEffect(() => {
    let active = true;
    if (avatarCache.has(tgId)) {
      setSrc(avatarCache.get(tgId) ?? null);
      return () => {
        active = false;
      };
    }
    void loadAvatarUrl(tgId).then((url) => {
      if (active && url) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [tgId]);

  const initial = (name || "U").slice(0, 1).toUpperCase();

  return (
    <span
      class={`relative ${sizeClass} rounded-full ios-tile-indigo flex items-center justify-center font-extrabold text-xs text-[var(--text-on-accent)] shrink-0`}
    >
      {src ? (
        <img
          src={src}
          alt={name || String(tgId)}
          loading="lazy"
          onError={() => setSrc(null)}
          class="w-full h-full object-cover rounded-full"
        />
      ) : (
        initial
      )}
      {dotClass && (
        <span
          class={`w-2.5 h-2.5 rounded-full absolute -bottom-0.5 -start-0.5 border border-[var(--bg-surface)] ${dotClass}`}
        />
      )}
    </span>
  );
}

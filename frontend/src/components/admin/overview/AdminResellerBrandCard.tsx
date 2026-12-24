import { useEffect, useState } from "preact/hooks";
import { KeyRound } from "lucide-preact";
import { api } from "../../../lib/api";
import type { Lang } from "../../../lib/i18n";
import { hapticNotify } from "../../../lib/telegram";
import { IosTile } from "../../IosTile";

interface AdminResellerRow {
  id: number;
  user_telegram_id: number;
  name: string;
  key_prefix: string;
  is_active: boolean;
  requests_count: number;
  brand_name: string;
  brand_logo_url: string;
  brand_accent: string;
  custom_domain: string;
}

export function AdminResellerBrandCard({
  lang,
  onNotify,
}: {
  lang: Lang;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [keys, setKeys] = useState<AdminResellerRow[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const isEn = lang === "en";

  async function loadKeys() {
    try {
      const res = await api.get<{ ok: boolean; keys: AdminResellerRow[] }>("/api/admin/reseller/keys");
      setKeys(res.keys || []);
    } catch {
      setKeys([]);
    }
  }

  useEffect(() => {
    void loadKeys();
  }, []);

  if (keys.length === 0) return null;

  return (
    <div class="glass-card rounded-card p-3.5 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-body font-bold">
          <IosTile color="indigo" icon={KeyRound} size={13} />
          <span>{isEn ? "Reseller White-Label" : "برندینگ ریسلرها (White-Label)"}</span>
        </div>
        <span class="badge-muted badge-pill-md tabular-nums">{keys.length}</span>
      </div>
      <div class="divide-y divide-subtle">
        {keys.map((k) => (
          <details key={k.id} class="py-2 text-meta">
            <summary class="cursor-pointer flex items-center justify-between gap-2 font-bold">
              <span class="truncate">
                {k.name} · <code dir="ltr" class="text-secondary">{k.key_prefix}...</code>
              </span>
              <span class="text-badge text-accent truncate" dir="ltr">
                {k.custom_domain || k.brand_name || "—"}
              </span>
            </summary>
            <form
              key={`${k.id}-${k.brand_name}-${k.brand_accent}-${k.custom_domain}-${k.brand_logo_url}`}
              class="space-y-1.5 pt-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget as HTMLFormElement);
                setBusyId(k.id);
                try {
                  await api.post(`/api/admin/reseller/${k.id}/brand`, {
                    brand_name: String(fd.get("brand_name") || ""),
                    brand_logo_url: String(fd.get("brand_logo_url") || ""),
                    brand_accent: String(fd.get("brand_accent") || ""),
                    custom_domain: String(fd.get("custom_domain") || ""),
                  });
                  hapticNotify("success");
                  onNotify(isEn ? "Reseller brand updated." : "برند ریسلر ذخیره شد.");
                  await loadKeys();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setBusyId(null);
                }
              }}
            >
              <div class="grid grid-cols-2 gap-1.5">
                <input name="brand_name" defaultValue={k.brand_name} placeholder={isEn ? "Brand" : "نام برند"} class="input-base text-meta" />
                <input name="brand_accent" defaultValue={k.brand_accent} placeholder="#6366F1" dir="ltr" class="input-base text-meta" />
              </div>
              <input name="custom_domain" defaultValue={k.custom_domain} placeholder="dl.partner.com" dir="ltr" class="input-base text-meta w-full" />
              <input name="brand_logo_url" defaultValue={k.brand_logo_url} placeholder="https://partner.com/logo.png" dir="ltr" class="input-base text-meta w-full" />
              <button type="submit" disabled={busyId === k.id} class="btn-accent btn-sm w-full disabled:opacity-60">
                {busyId === k.id ? "..." : isEn ? "Save Brand" : "ذخیره برند"}
              </button>
            </form>
          </details>
        ))}
      </div>
    </div>
  );
}

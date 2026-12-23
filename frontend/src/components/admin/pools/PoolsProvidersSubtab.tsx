import { FlaskConical, Power, RotateCcw } from "lucide-preact";
import { IosTile } from "../../IosTile";
import { PlatformBrandTile } from "../../PlatformThumb";
import { SegmentedBar } from "../../settings/SettingControls";
import type { CanaryResultEntry, PoolResultModalState } from "../AdminPoolModals";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { ProviderItem } from "../../../types";

type ProviderFilter = "all" | "active" | "issues";

interface Props {
  effectiveProviders: ProviderItem[];
  filteredProviders: ProviderItem[];
  enabledProviders: number;
  providerFilter: ProviderFilter;
  onFilterChange: (f: ProviderFilter) => void;
  canaryBusy: boolean;
  onCanaryBusyChange: (b: boolean) => void;
  pendingToggleIds: Record<string, boolean>;
  actionBusyKey: string | null;
  onActionBusyKeyChange: (k: string | null) => void;
  onToggleProvider: (platformId: string) => void;
  onResultModal: (state: PoolResultModalState) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function PoolsProvidersSubtab({
  effectiveProviders,
  filteredProviders,
  enabledProviders,
  providerFilter,
  onFilterChange,
  canaryBusy,
  onCanaryBusyChange,
  pendingToggleIds,
  actionBusyKey,
  onActionBusyKeyChange,
  onToggleProvider,
  onResultModal,
  onReload,
  onNotify,
}: Props) {
  return (
    <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2 px-0.5">
        <div class="flex items-center gap-2">
          <IosTile color="violet" icon={Power} size={13} compact solid />
          <span class="font-extrabold text-body">پلتفرم‌های دانلود</span>
        </div>
        <button
          type="button"
          disabled={canaryBusy}
          onClick={async () => {
            onCanaryBusyChange(true);
            hapticImpact("medium");
            try {
              const res = await api.post<{ results: Record<string, CanaryResultEntry> }>("/api/admin/health/canary");
              hapticNotify("success");
              onResultModal({ kind: "canary", results: res.results || {} });
              await onReload();
            } catch (err) {
              hapticNotify("error");
              onNotify((err as Error).message, true);
            } finally {
              onCanaryBusyChange(false);
            }
          }}
          class="badge-accent px-3 py-1.5 rounded-full text-meta font-bold flex items-center gap-1"
        >
          <FlaskConical size={12} class={canaryBusy ? "animate-pulse" : ""} />
          <span>{canaryBusy ? "در حال بررسی..." : "تست سرویس‌ها"}</span>
        </button>
      </div>

      <SegmentedBar
        columns={3}
        compact
        options={[
          { id: "all" as const, label: `همه (${effectiveProviders.length})` },
          { id: "active" as const, label: `روشن (${enabledProviders})` },
          {
            id: "issues" as const,
            label: `خطا/خاموش (${effectiveProviders.filter((p) => !p.is_enabled || (p.health_status && p.health_status !== "healthy")).length})`,
          },
        ]}
        value={providerFilter}
        onChange={onFilterChange}
      />

      {filteredProviders.length === 0 ? (
        <div class="empty-state-dashed p-6 text-center text-body text-secondary">
          پلتفرمی با این فیلتر یافت نشد.
        </div>
      ) : (
        <div dir="ltr" class="grid grid-cols-2 gap-2">
          {filteredProviders.map((p) => (
            <div key={p.platform_id} dir="rtl" class="glass-card rounded-card p-2.5 flex flex-col justify-center gap-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(pendingToggleIds[p.platform_id])}
                    onClick={() => onToggleProvider(p.platform_id)}
                    title={p.is_enabled ? "فعال (کلیک برای غیرفعال کردن)" : "غیرفعال (کلیک برای فعال کردن)"}
                    aria-label={p.is_enabled ? `${p.display_name}: فعال` : `${p.display_name}: غیرفعال`}
                    class={`btn-icon-sm transition active:scale-90 ${p.is_enabled ? "badge-success" : "badge-danger"}`}
                  >
                    <Power size={13} />
                  </button>
                  {p.health_status && p.health_status !== "healthy" && (
                    <button
                      type="button"
                      disabled={actionBusyKey === `reset_prov_${p.platform_id}`}
                      onClick={async () => {
                        if (actionBusyKey) return;
                        onActionBusyKeyChange(`reset_prov_${p.platform_id}`);
                        try {
                          await api.post(`/api/admin/providers/${p.platform_id}/reset-health`);
                          onNotify("✅ وضعیت سلامت سرویس ریست شد.");
                          await onReload();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        } finally {
                          onActionBusyKeyChange(null);
                        }
                      }}
                      title="ریست سلامت سرویس"
                      class="btn-icon-xs badge-accent"
                    >
                      <RotateCcw size={11} />
                    </button>
                  )}
                </div>

                <div class="flex items-center justify-end gap-2 min-w-0 flex-1">
                  <span class="text-meta font-extrabold leading-tight break-words text-end min-w-0">
                    <bdi dir="ltr">{p.display_name}</bdi>
                  </span>
                  <PlatformBrandTile
                    platform={p.platform_id}
                    accentColor={p.accent_color}
                    sizeClass="w-7 h-7"
                    radiusClass="rounded-xl"
                    iconSize={14}
                  />
                </div>
              </div>

              {p.health_status && p.health_status !== "healthy" && (
                <div class="flex justify-end">
                  <span class={`text-badge px-1.5 py-0.5 rounded-md font-bold ${p.health_status === "down" ? "badge-danger" : "badge-warning"}`}>
                    {p.health_status === "down" ? "قطع" : "ناپایدار"}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

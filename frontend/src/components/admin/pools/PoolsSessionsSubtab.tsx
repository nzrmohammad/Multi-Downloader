import { Bot, Camera, Plus, RotateCcw, Trash2 } from "lucide-preact";
import { IosTile } from "../../IosTile";
import { SegmentedBar } from "../../settings/SettingControls";
import { hapticImpact } from "../../../lib/telegram";
import type { AdminOverview } from "../../../types";

type SessionFilter = "all" | "ig" | "tg";

interface Props {
  data: AdminOverview;
  sessionFilter: SessionFilter;
  onFilterChange: (f: SessionFilter) => void;
  actionBusyKey: string | null;
  deleteBusy: boolean;
  onOpenAdd: (kind: "ig" | "tg") => void;
  onResetIG: (id: number) => void;
  onConfirmDelete: (target: { kind: "ig" | "tg"; id: number; label: string }) => void;
}

export function PoolsSessionsSubtab({
  data,
  sessionFilter,
  onFilterChange,
  actionBusyKey,
  deleteBusy,
  onOpenAdd,
  onResetIG,
  onConfirmDelete,
}: Props) {
  return (
    <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2 px-0.5">
        <div class="flex items-center gap-2">
          <IosTile color="pink" icon={Camera} size={13} compact solid />
          <span class="font-extrabold text-body">سشن‌ها و یوزربات‌ها</span>
        </div>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            onOpenAdd(sessionFilter === "tg" ? "tg" : "ig");
          }}
          class="btn-teal-action px-3.5 py-1.5 btn-pill text-meta inline-flex items-center gap-1"
        >
          <Plus size={13} />
          <span>افزودن اکانت</span>
        </button>
      </div>

      <SegmentedBar
        columns={3}
        compact
        options={[
          { id: "all" as const, label: `همه (${data.ig_sessions.length + data.tg_userbots.length})` },
          { id: "ig" as const, label: `اینستا (${data.ig_sessions.length})` },
          { id: "tg" as const, label: `تلگرام (${data.tg_userbots.length})` },
        ]}
        value={sessionFilter}
        onChange={onFilterChange}
      />

      {(sessionFilter === "all" || sessionFilter === "ig") && (
        <div class="space-y-2">
          {data.ig_sessions.length === 0 ? (
            sessionFilter === "ig" && (
              <div class="empty-state-dashed p-6 text-center text-body text-secondary">
                اکانت اینستاگرامی ثبت نشده است.
              </div>
            )
          ) : (
            data.ig_sessions.map((s) => (
              <div key={`ig-${s.id}`} class="glass-card rounded-card p-3 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <IosTile color="pink" icon={Camera} size={14} />
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5 min-w-0">
                        <span class="font-extrabold text-body truncate">{s.label}</span>
                        <span dir="ltr" class="badge-accent px-1.5 py-0.5 rounded-md text-badge font-mono font-bold shrink-0">
                          {s.platform || "instagram"}
                        </span>
                      </div>
                      <div dir="ltr" class="text-badge text-secondary truncate text-start tabular-nums">
                        @{s.username} · {s.used_today ?? 0}/{s.max_daily_requests ?? 25} امروز
                      </div>
                    </div>
                  </div>
                  <span class={`px-2.5 py-0.5 rounded-full text-badge font-bold shrink-0 ${s.status === "healthy" ? "badge-success" : "badge-warning"}`}>
                    {s.status === "healthy" ? "سالم" : s.status}
                  </span>
                </div>

                <div class="inset-box p-2 grid grid-cols-2 gap-2 text-center">
                  <div>
                    <div class="text-badge text-secondary">تعداد درخواست</div>
                    <div class="text-meta font-bold tabular-nums">{s.request_count}</div>
                  </div>
                  <div>
                    <div class="text-badge text-secondary">خطاهای ثبت‌شده</div>
                    <div class={`text-meta font-bold tabular-nums ${(s.failure_count || 0) > 0 ? "text-status-danger" : ""}`}>
                      {s.failure_count || 0}
                    </div>
                  </div>
                </div>

                {s.last_error && (
                  <div class="text-badge text-status-warning truncate px-1" dir="ltr">
                    {s.last_error}
                  </div>
                )}

                <div class="grid grid-cols-2 gap-1.5 text-meta font-bold">
                  <button
                    type="button"
                    disabled={actionBusyKey === `reset_ig_${s.id}`}
                    onClick={() => onResetIG(s.id)}
                    class="inset-box py-1.5 flex items-center justify-center gap-1 text-accent"
                  >
                    <RotateCcw size={11} />
                    <span>ریست سلامت</span>
                  </button>
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => onConfirmDelete({ kind: "ig", id: s.id, label: s.label || s.username })}
                    class="inset-box py-1.5 flex items-center justify-center gap-1 text-status-danger"
                  >
                    <Trash2 size={11} />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {(sessionFilter === "all" || sessionFilter === "tg") && (
        <div class="space-y-2">
          {data.tg_userbots.length === 0 ? (
            sessionFilter === "tg" && (
              <div class="empty-state-dashed p-6 text-center text-body text-secondary">
                یوزربات MTProto ثبت نشده است.
              </div>
            )
          ) : (
            data.tg_userbots.map((b) => (
              <div key={`tg-${b.id}`} class="glass-card rounded-card p-3 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <IosTile color="blue" icon={Bot} size={14} />
                    <div class="min-w-0">
                      <div class="font-extrabold text-body truncate">{b.label}</div>
                      {b.phone_hint && (
                        <div dir="ltr" class="text-badge text-secondary text-start tabular-nums">
                          {b.phone_hint}
                        </div>
                      )}
                    </div>
                  </div>
                  <span class="badge-success px-2.5 py-0.5 rounded-full text-badge font-bold">
                    {b.status || "متصل"}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => onConfirmDelete({ kind: "tg", id: b.id, label: b.label })}
                  class="w-full inset-box py-1.5 flex items-center justify-center gap-1 text-meta font-bold text-status-danger"
                >
                  <Trash2 size={11} />
                  <span>حذف یوزربات</span>
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {sessionFilter === "all" && data.ig_sessions.length === 0 && data.tg_userbots.length === 0 && (
        <div class="empty-state-dashed p-6 text-center text-body text-secondary">
          هنوز هیچ اکانت یا یوزرباتی در استخر ثبت نشده است.
        </div>
      )}
    </div>
  );
}

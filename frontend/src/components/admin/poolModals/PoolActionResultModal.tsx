import { useState } from "preact/hooks";
import { Check, Copy, FlaskConical, Globe, RefreshCw, Shield, Zap } from "lucide-preact";
import { SheetModal } from "../../SheetModal";
import { useCopyState } from "../../../hooks/useCopyState";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { PoolResultModalState } from "./PoolAccountModals";

function CopyChip({ value, label }: { value: string; label?: string }) {
  const { isCopied, copy } = useCopyState(1400);
  const done = isCopied(value);

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        void copy(value, value);
        hapticImpact("light");
      }}
      title="کپی"
      class="inset-box px-2 py-1 rounded-lg text-badge font-bold inline-flex items-center gap-1 text-secondary hover:text-accent shrink-0 select-none touch-manipulation"
    >
      {done ? <Check size={11} class="text-status-success" /> : <Copy size={11} />}
      {label && <span>{done ? "کپی شد" : label}</span>}
    </button>
  );
}

function buildReportText(state: PoolResultModalState): string {
  if (state.kind === "tunnels") {
    return state.tunnels
      .map(
        (t) =>
          `${t.label} (${t.url || t.default_url}): ${t.active ? `${t.latency_ms ?? 0}ms IP=${t.ip || "-"}` : `ERROR: ${t.error || "unreachable"}`}`,
      )
      .join("\n");
  }
  if (state.kind === "speedtest") {
    const lines = [`Direct: ${state.direct_healthy ? `${state.direct_latency_ms}ms` : "ERROR"}`];
    for (const p of state.proxies) {
      lines.push(`${p.label || p.id} (${p.url}): ${p.healthy ? `${p.latency_ms ?? 0}ms` : p.last_error || `failures=${p.failures}`}`);
    }
    return lines.join("\n");
  }
  if (state.kind === "auto_fetch") {
    const autoList = state.proxies.filter((p) => p.source === "auto");
    return [
      `Auto-Fetch: ${state.verified_count}/${state.fetched_candidates} verified (total pool: ${state.total_pool})`,
      ...(state.sources || []).map((s) => `Feed: ${s}`),
      ...autoList.map((p) => `${p.url} -> ${p.latency_ms ?? 0}ms`),
    ].join("\n");
  }
  return Object.entries(state.results)
    .map(
      ([pid, info]) =>
        `${pid}: ${info.ok ? "OK" : "FAIL"} | method=${info.method || "-"} | route=${info.route || "-"} | ${info.detail || ""}${info.reason ? ` | reason=${info.reason}` : ""}`,
    )
    .join("\n");
}

interface PoolActionResultModalProps {
  state: PoolResultModalState | null;
  onClose: () => void;
}

interface ProxyMatrixRoute {
  id: string;
  label: string;
  url: string;
  ok: boolean;
  detail: string;
  latency_ms: number;
  reason?: string;
}

interface ProxyMatrixReport {
  platform_id: string;
  ok_count: number;
  total: number;
  direct: { ok: boolean; detail: string; latency_ms: number; reason?: string };
  routes: ProxyMatrixRoute[];
}

export function PoolActionResultModal({ state, onClose }: PoolActionResultModalProps) {
  const { copied: copiedAll, copy } = useCopyState(1500);
  const [matrixByPlatform, setMatrixByPlatform] = useState<Record<string, ProxyMatrixReport>>({});
  const [matrixBusyId, setMatrixBusyId] = useState<string | null>(null);
  const [matrixErrByPlatform, setMatrixErrByPlatform] = useState<Record<string, string>>({});

  async function runProxyMatrix(pid: string) {
    setMatrixBusyId(pid);
    setMatrixErrByPlatform((prev) => ({ ...prev, [pid]: "" }));
    hapticImpact("light");
    try {
      const res = await api.post<{ ok: boolean } & ProxyMatrixReport>(
        `/api/admin/health/canary/${encodeURIComponent(pid)}/proxies`,
      );
      setMatrixByPlatform((prev) => ({
        ...prev,
        [pid]: {
          platform_id: res.platform_id,
          ok_count: res.ok_count,
          total: res.total,
          direct: res.direct,
          routes: res.routes || [],
        },
      }));
      hapticNotify(res.ok_count > 0 || res.direct.ok ? "success" : "warning");
    } catch (err) {
      hapticNotify("error");
      setMatrixErrByPlatform((prev) => ({ ...prev, [pid]: (err as Error).message }));
    } finally {
      setMatrixBusyId(null);
    }
  }

  if (!state) return null;

  let title = "";
  let subtitle: string | undefined;
  let icon = Globe;
  let iconColor: "green" | "amber" | "blue" | "violet" = "blue";

  if (state.kind === "auto_fetch") {
    title = "نتیجه دریافت خودکار پروکسی‌ها";
    subtitle = `${state.verified_count} سالم از ${state.fetched_candidates} کاندیدا (کل استخر: ${state.total_pool})`;
    icon = RefreshCw;
    iconColor = "green";
  } else if (state.kind === "tunnels") {
    title = "وضعیت تونل‌های بومی سرور";
    icon = Shield;
    iconColor = "amber";
  } else if (state.kind === "speedtest") {
    title = "نتیجه تست سرعت استخر";
    icon = Zap;
    iconColor = "blue";
  } else {
    title = "نتایج تست سلامت Canary";
    icon = FlaskConical;
    iconColor = "violet";
  }

  return (
    <SheetModal
      open
      tall
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      iconColor={iconColor}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              void copy(buildReportText(state));
              hapticImpact("light");
            }}
            class="btn-secondary py-2.5 select-none touch-manipulation"
          >
            {copiedAll ? <Check size={14} class="text-status-success" /> : <Copy size={14} />}
            <span>{copiedAll ? "گزارش کپی شد" : "کپی کل گزارش"}</span>
          </button>
          <button type="button" onClick={onClose} class="btn-accent py-2.5">
            بستن
          </button>
        </div>
      }
    >
      {state.kind === "auto_fetch" && (
        <div class="space-y-2.5 select-text">
          <div class="inset-box p-3 space-y-1.5 text-meta leading-relaxed text-secondary">
            <div class="font-bold text-primary">این عملیات چه کاری انجام داد؟</div>
            <div>
              1. از فیدهای عمومی پروکسی لیست کاندیداها را دریافت کرد ({state.fetched_candidates} مورد).
            </div>
            <div>
              2. اتصال هم‌زمان آن‌ها را به <span dir="ltr" class="font-mono">api.telegram.org</span> تست کرد ({state.verified_count} مورد سالم).
            </div>
            <div>
              3. پروکسی‌های سالم و سریع با برچسب <span dir="ltr" class="font-mono">Auto-</span> جایگزین شدند (پروکسی‌های دستی و تونل‌های بومی دست‌نخورده می‌مانند؛ پینگ 400 تا 2500ms برای پروکسی عمومی رایگان طبیعی است).
            </div>
          </div>

          {state.sources && state.sources.length > 0 && (
            <div class="inset-box p-2.5 space-y-1">
              <div class="text-badge font-bold text-secondary">منابع فید بررسی‌شده:</div>
              {state.sources.map((src) => (
                <div key={src} class="flex items-center justify-between gap-2">
                  <CopyChip value={src} />
                  <div dir="ltr" class="text-badge font-mono text-secondary break-all text-left flex-1 select-text">
                    {src}
                  </div>
                </div>
              ))}
            </div>
          )}

          {state.proxies.filter((p) => p.source === "auto").length === 0 ? (
            <div class="inset-box p-4 text-center text-body text-secondary">
              پروکسی عمومی سالمی در این نوبت یافت نشد (ممکن است لیست منبع موقتاً کند یا محدود شده باشد).
            </div>
          ) : (
            <div class="space-y-1.5">
              {state.proxies
                .filter((p) => p.source === "auto")
                .map((p) => (
                  <div key={p.id} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2">
                    <span dir="ltr" class="px-2 py-0.5 rounded-full text-badge font-bold badge-success tabular-nums shrink-0">
                      {p.latency_ms ?? 0}ms
                    </span>
                    <div dir="ltr" class="text-badge font-mono text-secondary break-all text-left flex-1 select-text">
                      {p.url}
                    </div>
                    <CopyChip value={p.url} />
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {state.kind === "tunnels" && (
        <div class="space-y-2 select-text">
          {state.tunnels.map((tun) => {
            const copyTarget = `${tun.url || tun.default_url}${tun.ip ? ` | IP: ${tun.ip}` : ""}${!tun.active && tun.error ? ` | ${tun.error}` : ""}`;
            const notStarted =
              !tun.active &&
              /name or service not known|nodename nor servname|temporary failure in name resolution/i.test(
                tun.error || "",
              );
            return (
              <div key={tun.id} class="inset-box p-3 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span
                    dir="ltr"
                    class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums shrink-0 ${
                      tun.active ? "badge-success" : "badge-danger"
                    }`}
                  >
                    {tun.active
                      ? tun.latency_ms != null
                        ? `${tun.latency_ms}ms`
                        : "فعال"
                      : notStarted
                        ? "غیرفعال"
                        : "قطع / خطا"}
                  </span>
                  <div class="flex items-center gap-1.5 min-w-0">
                    <CopyChip value={copyTarget} />
                    <span dir="ltr" class="font-bold text-body truncate">{tun.label}</span>
                    <span
                      class={`w-2 h-2 rounded-full shrink-0 ${
                        tun.active ? "bg-status-success" : "bg-status-danger"
                      }`}
                    />
                  </div>
                </div>
                <div dir="ltr" class="text-badge font-mono text-secondary flex items-center justify-between gap-2 select-text">
                  <span class="break-all">{tun.url || tun.default_url}</span>
                  {tun.ip && <span class="shrink-0 font-bold text-primary">IP: {tun.ip}</span>}
                </div>
                {!tun.active && tun.error && (
                  <div class="space-y-0.5">
                    <div dir="ltr" class="text-badge font-mono text-status-danger break-all text-left select-text">
                      {tun.error}
                    </div>
                    {notStarted && (
                      <div class="text-badge text-secondary">
                        کانتینر این سرویس با پروفایل Docker مربوطه بالا نیامده است.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {state.kind === "speedtest" && (
        <div class="space-y-2 select-text">
          <div class="inset-box px-3 py-2.5 flex items-center justify-between gap-2">
            <span
              dir="ltr"
              class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums ${
                state.direct_healthy ? "badge-success" : "badge-danger"
              }`}
            >
              {state.direct_healthy ? `${state.direct_latency_ms}ms` : "خطا"}
            </span>
            <span class="text-body font-extrabold">مسیر مستقیم سرور (Direct)</span>
          </div>
          {state.proxies.map((p) => (
            <div key={p.id} class="inset-box p-3 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span
                  dir="ltr"
                  class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums shrink-0 ${
                    p.healthy ? "badge-success" : "badge-danger"
                  }`}
                >
                  {p.healthy && p.latency_ms != null ? `${p.latency_ms}ms` : `خطا (${p.failures})`}
                </span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <CopyChip value={`${p.url}${p.last_error ? ` | ${p.last_error}` : ""}`} />
                  <span dir="ltr" class="text-body font-bold truncate">{p.label || "Proxy"}</span>
                </div>
              </div>
              <div dir="ltr" class="text-badge font-mono text-secondary break-all text-left select-text">
                {p.url}
              </div>
              {!p.healthy && p.last_error && (
                <div dir="ltr" class="text-badge font-mono text-status-danger break-all text-left select-text">
                  {p.last_error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.kind === "canary" && (
        <div class="space-y-2 select-text">
          {Object.entries(state.results)
            .sort(([, a], [, b]) => Number(a.ok) - Number(b.ok))
            .map(([pid, info]) => {
              const matrix = matrixByPlatform[pid];
              const busy = matrixBusyId === pid;
              const matrixErr = matrixErrByPlatform[pid];
              return (
                <div key={pid} class="inset-box px-3 py-2.5 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span
                      class={`px-2 py-0.5 rounded-full text-badge font-bold shrink-0 ${
                        info.ok ? "badge-success" : "badge-danger"
                      }`}
                    >
                      {info.ok ? "سالم" : "خطا"}
                    </span>
                    <div class="flex items-center gap-1.5 min-w-0">
                      <CopyChip
                        value={`${pid}: ${info.ok ? "OK" : "FAIL"} | ${info.method || ""} | ${info.route || ""} | ${info.detail || ""}`}
                      />
                      <span dir="ltr" class="font-mono font-bold text-body truncate">
                        {pid}
                      </span>
                    </div>
                  </div>
                  {info.method && (
                    <div class="text-badge text-secondary select-text">
                      <span class="font-bold text-primary">روش پشتیبانی: </span>
                      <span>{info.method}</span>
                    </div>
                  )}
                  {info.route && (
                    <div class="text-badge text-secondary select-text">
                      <span class="font-bold text-primary">مسیر قابل استفاده: </span>
                      <span class={info.ok ? "text-status-success font-bold" : "text-status-danger font-bold"}>
                        {info.route}
                      </span>
                    </div>
                  )}
                  {!info.ok && info.reason && (
                    <div class="text-badge text-status-warning font-bold select-text">
                      دلیل خطا: {info.reason}
                    </div>
                  )}
                  <div class="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void runProxyMatrix(pid)}
                      class="badge-accent px-2.5 py-1 rounded-xl text-badge font-bold inline-flex items-center gap-1.5 select-none touch-manipulation disabled:opacity-60"
                    >
                      <RefreshCw size={11} class={busy ? "animate-spin" : ""} />
                      <span>{busy ? "در حال تست پروکسی‌ها..." : matrix ? "تست مجدد با همه پروکسی‌ها" : "تست با همه پروکسی‌ها"}</span>
                    </button>
                    {info.detail && (
                      <div dir="ltr" class="text-badge font-mono text-secondary truncate text-left select-text">
                        {info.detail}
                      </div>
                    )}
                  </div>

                  {matrixErr && (
                    <div class="text-badge text-status-danger font-bold">{matrixErr}</div>
                  )}

                  {matrix && (
                    <div class="pt-2 border-t border-subtle space-y-1.5 text-badge">
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-primary">نتیجه روی پروکسی‌های فعال:</span>
                        <span
                          class={`px-2 py-0.5 rounded-full text-badge font-bold tabular-nums ${
                            matrix.total === 0
                              ? "badge-muted"
                              : matrix.ok_count === matrix.total
                                ? "badge-success"
                                : matrix.ok_count > 0
                                  ? "badge-warning"
                                  : "badge-danger"
                          }`}
                        >
                          {matrix.ok_count} از {matrix.total} موفق
                        </span>
                      </div>

                      <div class="flex items-center justify-between gap-2 py-1 border-b border-subtle">
                        <span
                          dir="ltr"
                          class={`px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                            matrix.direct.ok ? "badge-success" : "badge-danger"
                          }`}
                        >
                          {matrix.direct.ok ? `${matrix.direct.latency_ms}ms` : "خطا"}
                        </span>
                        <span class="font-bold truncate">مسیر مستقیم (Direct)</span>
                      </div>

                      {matrix.routes.length === 0 ? (
                        <div class="text-secondary py-1">
                          پروکسی فعالی در استخر ثبت نشده است.
                        </div>
                      ) : (
                        <div class="divide-y divide-subtle">
                          {matrix.routes.map((rt) => (
                            <div key={rt.id} class="py-1.5 last:pb-0 space-y-0.5">
                              <div class="flex items-center justify-between gap-2">
                                <span
                                  dir="ltr"
                                  class={`px-1.5 py-0.5 rounded-md font-bold tabular-nums shrink-0 ${
                                    rt.ok ? "badge-success" : "badge-danger"
                                  }`}
                                >
                                  {rt.ok ? `${rt.latency_ms}ms` : rt.detail}
                                </span>
                                <div class="min-w-0 text-end">
                                  <div class="font-bold truncate">{rt.label}</div>
                                  <div dir="ltr" class="font-mono text-badge text-secondary truncate">
                                    {rt.url}
                                  </div>
                                </div>
                              </div>
                              {!rt.ok && rt.reason && (
                                <div class="text-badge text-status-warning">{rt.reason}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </SheetModal>
  );
}

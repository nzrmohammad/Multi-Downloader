import { useEffect, useState } from "preact/hooks";
import { Sparkles } from "lucide-preact";
import { api } from "../../../lib/api";
import { fmtToman } from "../../../lib/format";
import type { Lang } from "../../../lib/i18n";
import { IosTile } from "../../IosTile";

interface AiCostSummary {
  days: number;
  total_calls: number;
  total_cost_toman: number;
  by_provider: { provider: string; calls: number; cost_toman: number }[];
  top_users: { telegram_id: number; calls: number; cost_toman: number }[];
}

export function AdminAiCostCard({ lang, refreshKey = 0 }: { lang: Lang; refreshKey?: number }) {
  const [data, setData] = useState<AiCostSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const isEn = lang === "en";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrMsg(null);
    api
      .get<{ ok: boolean } & AiCostSummary>("/api/admin/ai/costs?days=30")
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setErrMsg((err as Error).message || (isEn ? "Failed to load AI costs" : "خطا در دریافت هزینه AI"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, retryTick]);

  if (loading && !data) return null;
  if (errMsg && !data) {
    return (
      <div class="glass-card rounded-card p-3 flex items-center justify-between gap-2 text-meta">
        <span class="text-status-danger truncate">{errMsg}</span>
        <button type="button" onClick={() => setRetryTick((v) => v + 1)} class="btn-secondary btn-sm shrink-0">
          {isEn ? "Retry" : "تلاش مجدد"}
        </button>
      </div>
    );
  }
  if (!data) return null;

  return (
    <div class="glass-card rounded-card p-3.5 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-body font-bold">
          <IosTile color="violet" icon={Sparkles} size={13} />
          <span>{isEn ? "AI Cost (30d)" : "هزینه تقریبی AI (۳۰ روز)"}</span>
        </div>
        <span class="badge-accent badge-pill-md tabular-nums">
          {fmtToman(data.total_cost_toman)} {isEn ? "T" : "ت"}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2 text-meta">
        <div class="inset-box rounded-control p-2">
          <div class="text-badge text-secondary">{isEn ? "Total Calls" : "تعداد درخواست"}</div>
          <div class="font-extrabold tabular-nums">{data.total_calls}</div>
        </div>
        <div class="inset-box rounded-control p-2">
          <div class="text-badge text-secondary">{isEn ? "Providers" : "سرویس‌ها"}</div>
          <div class="font-bold truncate" dir="ltr">
            {data.by_provider.length > 0
              ? data.by_provider.map((p) => `${p.provider}:${p.calls}`).join(" · ")
              : "—"}
          </div>
        </div>
      </div>
      {data.top_users.length > 0 && (
        <div class="divide-y divide-subtle text-badge">
          {data.top_users.slice(0, 3).map((u) => (
            <div key={u.telegram_id} class="py-1.5 flex items-center justify-between gap-2 tabular-nums">
              <span class="font-mono text-secondary">{u.telegram_id}</span>
              <span>
                {u.calls}× · {fmtToman(u.cost_toman)} {isEn ? "T" : "ت"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

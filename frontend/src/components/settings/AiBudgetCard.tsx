import { useEffect, useState } from "preact/hooks";
import { Sparkles } from "lucide-preact";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { IosTile } from "../IosTile";
import { ProgressBar } from "../ProgressBar";

interface AiBudgetPayload {
  spent_toman: number;
  budget_toman: number;
  remaining_toman: number | null;
  calls_this_month: number;
  exceeded: boolean;
}

export function AiBudgetCard({ lang }: { lang: Lang }) {
  const [data, setData] = useState<AiBudgetPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const isEn = lang === "en";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrMsg(null);
    api
      .get<{ ok: boolean } & AiBudgetPayload>("/api/user/ai/budget")
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setErrMsg((err as Error).message || (isEn ? "Failed to load AI budget" : "خطا در دریافت بودجه AI"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [retryTick]);

  if (loading && !data) {
    return <div class="glass-card rounded-card h-16 animate-pulse opacity-60" />;
  }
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
  const unlimited = data.budget_toman <= 0;
  const pct = unlimited ? 0 : Math.min(100, Math.round((data.spent_toman / Math.max(1, data.budget_toman)) * 100));

  return (
    <div class="glass-card rounded-card p-3.5 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-body font-bold">
          <IosTile color="violet" icon={Sparkles} size={13} />
          <span>{isEn ? "Monthly AI Budget" : "بودجه ماهانه هوش مصنوعی"}</span>
        </div>
        <span class={`badge-pill-md tabular-nums ${data.exceeded ? "badge-danger" : "badge-accent"}`}>
          {unlimited
            ? isEn
              ? "Unlimited"
              : "نامحدود"
            : `${fmtToman(data.spent_toman)} / ${fmtToman(data.budget_toman)} ${isEn ? "T" : "ت"}`}
        </span>
      </div>
      {!unlimited && (
        <ProgressBar value={pct} size="sm" tone={data.exceeded ? "danger" : "accent"} durationClass="duration-300" />
      )}
      <div class="flex items-center justify-between text-badge text-secondary tabular-nums">
        <span>
          {isEn ? `Calls this month: ${data.calls_this_month}` : `درخواست‌های این ماه: ${data.calls_this_month}`}
        </span>
        {!unlimited && data.remaining_toman !== null && (
          <span>
            {isEn
              ? `Remaining: ${fmtToman(data.remaining_toman)} T`
              : `باقی‌مانده: ${fmtToman(data.remaining_toman)} تومان`}
          </span>
        )}
      </div>
    </div>
  );
}

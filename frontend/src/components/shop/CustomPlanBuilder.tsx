import { useEffect, useState } from "preact/hooks";
import { Sliders, Sparkles, Wallet } from "lucide-preact";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import type { Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import { IosTile } from "../IosTile";

interface QuoteResult {
  daily_quota: number;
  max_file_mb: number;
  max_quality: string;
  allow_ai_tools: boolean;
  duration_days: number;
  price_toman: number;
}

interface Props {
  lang: Lang;
  balance: number;
  activePaidPlanName?: string;
  onPurchased: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const DURATIONS = [7, 30, 90] as const;

export function CustomPlanBuilder({ lang, balance, activePaidPlanName, onPurchased, onNotify }: Props) {
  const [open, setOpen] = useState(false);
  const [dailyQuota, setDailyQuota] = useState(30);
  const [maxFileMb, setMaxFileMb] = useState(500);
  const [is4k, setIs4k] = useState(false);
  const [aiTools, setAiTools] = useState(false);
  const [durationDays, setDurationDays] = useState<number>(30);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);

  const isEn = lang === "en";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQuoting(true);
    setQuoteError(null);
    const id = window.setTimeout(async () => {
      try {
        const res = await api.post<{ ok: boolean; quote: QuoteResult }>("/api/user/plans/custom-quote", {
          daily_quota: dailyQuota,
          max_file_mb: maxFileMb,
          max_quality: is4k ? "4k" : "1080p",
          allow_ai_tools: aiTools,
          duration_days: durationDays,
        });
        if (!cancelled) {
          setQuote(res.quote);
          setQuoteError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          setQuoteError((err as Error).message || (isEn ? "Failed to calculate price" : "خطا در محاسبه قیمت"));
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [open, dailyQuota, maxFileMb, is4k, aiTools, durationDays, quoteRetry]);

  async function handleBuy() {
    if (busy || quoting || !quote) return;
    if (activePaidPlanName && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    if (balance < quote.price_toman) {
      onNotify(
        isEn ? "Insufficient wallet balance. Top up first." : "موجودی کیف پول کافی نیست. ابتدا شارژ کنید.",
        true,
      );
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/user/plans/custom-buy", {
        daily_quota: dailyQuota,
        max_file_mb: maxFileMb,
        max_quality: is4k ? "4k" : "1080p",
        allow_ai_tools: aiTools,
        duration_days: durationDays,
        expected_price_toman: quote.price_toman,
      });
      hapticNotify("success");
      onNotify(isEn ? "Custom plan activated!" : "پلن دلخواه شما فعال شد!");
      setConfirmOverwrite(false);
      setOpen(false);
      onPurchased();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="glass-card rounded-card p-3.5 space-y-3">
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          setOpen((v) => !v);
        }}
        class="w-full flex items-center justify-between gap-2 text-start"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <IosTile color="indigo" icon={Sliders} size={14} />
          <div class="min-w-0">
            <div class="text-body font-extrabold truncate">
              {isEn ? "Custom Plan Builder" : "سازنده پلن دلخواه"}
            </div>
            <div class="text-badge text-secondary truncate">
              {isEn ? "Pick quota, size, 4K & AI tools" : "انتخاب سهمیه، حجم، کیفیت 4K و ابزار AI"}
            </div>
          </div>
        </div>
        <span class="badge-accent badge-pill-md shrink-0">
          {open ? (isEn ? "Close" : "بستن") : isEn ? "Build" : "ساخت"}
        </span>
      </button>

      {open && (
        <div class="space-y-3 pt-1 border-t border-subtle">
          <label class="block space-y-1">
            <div class="flex justify-between text-meta font-bold">
              <span>{isEn ? "Daily Downloads" : "سهمیه روزانه"}</span>
              <span class="text-accent tabular-nums">{dailyQuota}</span>
            </div>
            <input
              type="range"
              min={10}
              max={200}
              step={10}
              value={dailyQuota}
              onInput={(e) => setDailyQuota(Number((e.currentTarget as HTMLInputElement).value))}
              class="w-full accent-[var(--accent)]"
            />
          </label>

          <label class="block space-y-1">
            <div class="flex justify-between text-meta font-bold">
              <span>{isEn ? "Max File Size" : "سقف حجم هر فایل"}</span>
              <span class="text-accent tabular-nums">{maxFileMb} MB</span>
            </div>
            <input
              type="range"
              min={100}
              max={2000}
              step={100}
              value={maxFileMb}
              onInput={(e) => setMaxFileMb(Number((e.currentTarget as HTMLInputElement).value))}
              class="w-full accent-[var(--accent)]"
            />
          </label>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIs4k((v) => !v)}
              class={`px-3 py-2 rounded-control text-meta font-bold border transition ${
                is4k ? "badge-accent border-[var(--accent)]" : "inset-box text-secondary"
              }`}
            >
              4K / FLAC {is4k ? "✓" : ""}
            </button>
            <button
              type="button"
              onClick={() => setAiTools((v) => !v)}
              class={`px-3 py-2 rounded-control text-meta font-bold border flex items-center justify-center gap-1 transition ${
                aiTools ? "badge-accent border-[var(--accent)]" : "inset-box text-secondary"
              }`}
            >
              <Sparkles size={12} />
              <span>AI Tools {aiTools ? "✓" : ""}</span>
            </button>
          </div>

          <div class="grid grid-cols-3 gap-1.5">
            {DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDurationDays(d)}
                class={`py-1.5 rounded-control text-badge font-bold border ${
                  durationDays === d ? "badge-accent border-[var(--accent)]" : "inset-box text-secondary"
                }`}
              >
                {d} {isEn ? "days" : "روز"}
              </button>
            ))}
          </div>

          {quoteError && (
            <div class="notice-warning-box rounded-control p-2 flex items-center justify-between gap-2 text-badge">
              <span class="truncate">{quoteError}</span>
              <button
                type="button"
                onClick={() => setQuoteRetry((v) => v + 1)}
                class="btn-secondary btn-sm shrink-0"
              >
                {isEn ? "Retry" : "تلاش مجدد"}
              </button>
            </div>
          )}

          {confirmOverwrite && activePaidPlanName && (
            <div class="notice-warning-box rounded-control p-2.5 text-badge space-y-2">
              <div>
                {isEn
                  ? `Activating a custom plan will replace your active plan "${activePaidPlanName}".`
                  : `فعال‌سازی پلن دلخواه جایگزین اشتراک فعال «${activePaidPlanName}» می‌شود.`}
              </div>
              <div class="flex gap-2 justify-end">
                <button type="button" onClick={() => setConfirmOverwrite(false)} class="btn-secondary btn-sm">
                  {isEn ? "Cancel" : "انصراف"}
                </button>
                <button type="button" disabled={busy || quoting || !quote} onClick={handleBuy} class="btn-danger btn-sm">
                  {isEn ? "Confirm Replace" : "تایید و جایگزینی"}
                </button>
              </div>
            </div>
          )}

          <div class="inset-box rounded-control p-3 flex items-center justify-between gap-2">
            <div>
              <div class="text-badge text-secondary">{isEn ? "Calculated Price" : "قیمت محاسبه‌شده"}</div>
              <div class="text-body font-extrabold tabular-nums">
                {quoting ? "..." : quote ? `${fmtToman(quote.price_toman)} ${isEn ? "T" : "تومان"}` : "—"}
              </div>
            </div>
            <button
              type="button"
              disabled={busy || quoting || !quote}
              onClick={handleBuy}
              class="btn-accent btn-md px-4 flex items-center gap-1.5"
            >
              <Wallet size={14} />
              <span>{busy ? "..." : isEn ? "Activate" : "خرید و فعال‌سازی"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

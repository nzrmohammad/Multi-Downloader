import { useState } from "preact/hooks";
import { FileText, Loader2, Search, Sparkles } from "lucide-preact";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import type { Lang } from "../../lib/i18n";

interface StockHit {
  source: string;
  kind: string;
  title: string;
  page_url: string;
  preview_url: string;
  author: string;
}

interface Props {
  lang: Lang;
  embedded?: boolean;
  onSelectUrl: (url: string) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export function StockAndPdfPanel({ lang, embedded = false, onSelectUrl, onNotify }: Props) {
  const [stockQ, setStockQ] = useState("");
  const [stockKind, setStockKind] = useState<"all" | "photo" | "video" | "audio">("all");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<StockHit[]>([]);
  const [stockErr, setStockErr] = useState("");

  const [pdfInput, setPdfInput] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);

  const isEn = lang === "en";

  async function runStockSearch() {
    const q = stockQ.trim();
    if (!q || searching) return;
    setSearching(true);
    setStockErr("");
    try {
      const res = await api.get<{ ok: boolean; results: StockHit[]; error?: string }>(
        `/api/user/stock/search?q=${encodeURIComponent(q)}&kind=${stockKind}&limit=6`,
      );
      setHits(res.results || []);
      if ((res.results || []).length === 0) {
        setStockErr(isEn ? "No results found." : "نتیجه‌ای یافت نشد.");
      }
    } catch (err) {
      setHits([]);
      setStockErr((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  async function generateArticlePdf() {
    const raw = pdfInput.trim();
    if (!raw || pdfBusy) return;
    setPdfBusy(true);
    try {
      const blob = await api.postBlob("/api/user/studio/article-pdf", { input: raw });
      triggerBlobDownload(blob, "article_reader.pdf");
      onNotify(isEn ? "PDF generated!" : "فایل PDF تمیز مقاله آماده شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div class={embedded ? "pt-3 border-t border-subtle space-y-3 text-body" : "glass-card rounded-card p-3.5 space-y-3 text-body"}>
      {/* Free Stock Media Search */}
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-meta font-bold flex items-center gap-1.5 text-accent">
            <Sparkles size={13} />
            <span>{isEn ? "Free Stock Search" : "جستجوی استوک رایگان"}</span>
          </span>
          <span class="text-badge text-secondary truncate">Pexels · Unsplash · Pixabay · Freesound</span>
        </div>

        <div class="flex items-center gap-1.5 input-shell rounded-card p-1.5">
          <input
            type="text"
            dir="auto"
            aria-label={isEn ? "Stock search query" : "عبارت جستجوی استوک"}
            value={stockQ}
            onInput={(e) => setStockQ((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runStockSearch();
              }
            }}
            placeholder={isEn ? "Search photo, video or SFX..." : "جستجوی عکس، ویدیو یا افکت صوتی..."}
            class="input-shell-field px-2 py-1.5 flex-1 min-w-0"
          />
          <select
            aria-label={isEn ? "Stock media type" : "نوع رسانه استوک"}
            value={stockKind}
            onChange={(e) => setStockKind((e.target as HTMLSelectElement).value as typeof stockKind)}
            class="inset-box rounded-control px-2 py-1.5 text-badge font-bold text-primary shrink-0 border-0 outline-none"
          >
            <option value="all">{isEn ? "All" : "همه"}</option>
            <option value="photo">{isEn ? "Photo" : "عکس"}</option>
            <option value="video">{isEn ? "Video" : "ویدیو"}</option>
            <option value="audio">{isEn ? "SFX" : "صوت"}</option>
          </select>
          <button
            type="button"
            aria-label={isEn ? "Search stock" : "جستجو"}
            onClick={runStockSearch}
            disabled={searching || !stockQ.trim()}
            class="btn-icon bg-accent-solid text-on-accent shrink-0 disabled:opacity-50"
          >
            {searching ? <Loader2 size={14} class="animate-spin" /> : <Search size={14} />}
          </button>
        </div>

        {stockErr && <div class="text-badge text-status-warning px-1">{stockErr}</div>}

        {hits.length > 0 && (
          <div class="grid grid-cols-2 gap-1.5">
            {hits.slice(0, 6).map((h) => (
              <button
                key={h.page_url}
                type="button"
                onClick={() => onSelectUrl(h.page_url)}
                class="inset-box p-2 text-start rounded-control hover:opacity-90 transition min-w-0"
              >
                <div class="text-badge font-bold text-accent uppercase truncate">{h.source} · {h.kind}</div>
                <div class="text-meta font-semibold text-primary truncate">{h.title}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Article → Clean PDF */}
      <div class="pt-2.5 border-t border-subtle space-y-2">
        <div class="text-meta font-bold text-secondary flex items-center gap-1.5">
          <FileText size={13} class="text-accent shrink-0" />
          <span>{isEn ? "Article / Text → Clean Reader PDF" : "تبدیل لینک مقاله یا متن به PDF تمیز"}</span>
        </div>
        <div class="flex items-center gap-1.5 input-shell rounded-card p-1.5">
          <input
            type="text"
            dir="auto"
            aria-label={isEn ? "Article URL or raw text" : "لینک مقاله یا متن خام"}
            value={pdfInput}
            onInput={(e) => setPdfInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void generateArticlePdf();
              }
            }}
            placeholder={isEn ? "Paste article URL or text..." : "لینک مقاله یا متن خام را وارد کنید..."}
            class="input-shell-field px-2 py-1.5 flex-1 min-w-0"
          />
          <button
            type="button"
            onClick={generateArticlePdf}
            disabled={pdfBusy || !pdfInput.trim()}
            class="px-3 py-1.5 rounded-control bg-accent-solid text-on-accent text-badge font-extrabold shrink-0 transition active:scale-95 disabled:opacity-50 inline-flex items-center gap-1"
          >
            {pdfBusy ? <Loader2 size={13} class="animate-spin" /> : "PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}

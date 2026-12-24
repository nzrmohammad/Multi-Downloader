import { useState } from "preact/hooks";
import { FileText, Loader2, Search, Sparkles } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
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
  onSelectUrl: (url: string) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export function StockAndPdfPanel({ lang, onSelectUrl, onNotify }: Props) {
  const [open, setOpen] = useState(false);
  const [stockQ, setStockQ] = useState("");
  const [stockKind, setStockKind] = useState<"all" | "photo" | "video" | "audio">("all");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<StockHit[]>([]);
  const [stockErr, setStockErr] = useState("");

  const [pdfInput, setPdfInput] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);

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
        setStockErr(lang === "en" ? "No results found." : "نتیجه‌ای یافت نشد.");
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
      onNotify(lang === "en" ? "PDF generated!" : "فایل PDF تمیز مقاله آماده شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <AccordionGroup
      title={lang === "en" ? "Stock Search & Article → PDF" : "جستجوی استوک و تبدیل مقاله به PDF"}
      subtitle={lang === "en" ? "Pexels, Unsplash, Pixabay, Freesound & Reader PDF" : "Pexels / Unsplash / Pixabay / Freesound و Reader PDF"}
      color="cyan"
      icon={Sparkles}
      open={open}
      onToggle={() => setOpen((v) => !v)}
    >
      <div class="space-y-3 text-body">
        <div class="space-y-2">
          <div class="flex gap-2">
            <input
              type="text"
              aria-label={lang === "en" ? "Stock search query" : "عبارت جستجوی استوک"}
              value={stockQ}
              onInput={(e) => setStockQ((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") runStockSearch();
              }}
              placeholder={lang === "en" ? "Search stock (e.g. sunset)..." : "جستجوی استوک (مثلاً sunset)..."}
              class="input-base flex-1 py-1.5 text-meta"
            />
            <select
              aria-label={lang === "en" ? "Stock media type" : "نوع رسانه استوک"}
              value={stockKind}
              onChange={(e) => setStockKind((e.target as HTMLSelectElement).value as typeof stockKind)}
              class="input-base w-24 py-1.5 text-meta"
            >
              <option value="all">{lang === "en" ? "All" : "همه"}</option>
              <option value="photo">{lang === "en" ? "Photo" : "عکس"}</option>
              <option value="video">{lang === "en" ? "Video" : "ویدیو"}</option>
              <option value="audio">{lang === "en" ? "SFX" : "صوت"}</option>
            </select>
            <button
              type="button"
              aria-label={lang === "en" ? "Search stock" : "جستجو"}
              onClick={runStockSearch}
              disabled={searching || !stockQ.trim()}
              class="btn-accent px-3 rounded-control"
            >
              {searching ? <Loader2 size={14} class="animate-spin" /> : <Search size={14} />}
            </button>
          </div>
          {stockErr && <div class="text-meta text-status-warning">{stockErr}</div>}
          {hits.length > 0 && (
            <div class="grid grid-cols-2 gap-1.5">
              {hits.slice(0, 6).map((h) => (
                <button
                  key={h.page_url}
                  type="button"
                  onClick={() => onSelectUrl(h.page_url)}
                  class="inset-box p-2 text-start rounded-control hover:opacity-90 transition"
                >
                  <div class="text-badge font-bold text-accent uppercase">{h.source} · {h.kind}</div>
                  <div class="text-meta font-semibold text-primary truncate">{h.title}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div class="pt-2.5 border-t border-subtle space-y-2">
          <div class="text-meta font-bold text-secondary flex items-center gap-1.5">
            <FileText size={13} />
            <span>{lang === "en" ? "Article / Webpage → Clean PDF" : "تبدیل لینک مقاله یا متن به PDF تمیز"}</span>
          </div>
          <div class="flex gap-2">
            <input
              type="text"
              aria-label={lang === "en" ? "Article URL or raw text" : "لینک مقاله یا متن خام"}
              value={pdfInput}
              onInput={(e) => setPdfInput((e.target as HTMLInputElement).value)}
              placeholder={lang === "en" ? "Article URL or raw text..." : "لینک مقاله یا متن خام..."}
              class="input-base flex-1 py-1.5 text-meta"
            />
            <button type="button" onClick={generateArticlePdf} disabled={pdfBusy || !pdfInput.trim()} class="btn-accent px-3 rounded-control text-meta font-bold">
              {pdfBusy ? <Loader2 size={14} class="animate-spin" /> : "PDF"}
            </button>
          </div>
        </div>
      </div>
    </AccordionGroup>
  );
}

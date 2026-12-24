import { useEffect, useState } from "preact/hooks";
import { BookOpen, Plus, Trash2, Zap } from "lucide-preact";
import { api } from "../../../lib/api";
import type { Lang } from "../../../lib/i18n";
import { hapticImpact } from "../../../lib/telegram";
import { AccordionGroup } from "../../AccordionGroup";

interface AutoRule {
  id: string;
  name: string;
  enabled: boolean;
  platform: string;
  url_contains: string;
  min_duration_sec: number;
  max_duration_sec: number;
  target_format: string;
  quality: string;
  forward_chat_id?: string;
  hashtag: string;
  auto_subtitle: boolean;
}

interface Props {
  lang: Lang;
  open: boolean;
  onToggle: () => void;
  onReloadWatchers: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AutoRulesPanel({ lang, open, onToggle, onReloadWatchers, onNotify }: Props) {
  const [rules, setRules] = useState<AutoRule[]>([]);
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("");
  const [minMin, setMinMin] = useState("");
  const [targetFormat, setTargetFormat] = useState("mp3");
  const [forwardChatId, setForwardChatId] = useState("");
  const [hashtag, setHashtag] = useState("");
  const [autoSub, setAutoSub] = useState(false);
  const [arxivTopic, setArxivTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isEn = lang === "en";

  async function loadRules() {
    try {
      const res = await api.get<{ ok: boolean; rules: AutoRule[] }>("/api/user/auto-rules");
      setRules(res.rules || []);
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  useEffect(() => {
    if (open) void loadRules();
  }, [open]);

  async function handleAddRule() {
    if (!name.trim()) {
      onNotify(isEn ? "Rule name is required." : "نام قانون الزامی است.", true);
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ ok: boolean; rules: AutoRule[] }>("/api/user/auto-rules", {
        name: name.trim(),
        platform: platform.trim().toLowerCase(),
        min_duration_sec: Math.max(0, Number(minMin || 0) * 60),
        target_format: targetFormat,
        forward_chat_id: forwardChatId.trim(),
        hashtag: hashtag.trim(),
        auto_subtitle: autoSub,
      });
      setRules(res.rules || []);
      setName("");
      setPlatform("");
      setMinMin("");
      setTargetFormat("mp3");
      setForwardChatId("");
      setHashtag("");
      setAutoSub(false);
      hapticImpact("light");
      onNotify(isEn ? "Rule saved." : "قانون خودکار ثبت شد.");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRule(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await api.del<{ ok: boolean; rules: AutoRule[] }>(`/api/user/auto-rules/${id}`);
      setRules(res.rules || []);
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAddArxivAlert() {
    const q = arxivTopic.trim();
    if (!q) return;
    setBusy(true);
    try {
      await api.post("/api/user/watchers", {
        source_url: `arxiv:topic:${q}`,
        label: `arXiv: ${q}`,
        interval_hours: 12,
      });
      setArxivTopic("");
      onReloadWatchers();
      onNotify(isEn ? "arXiv keyword alert added!" : "هشدار کلیدواژه arXiv فعال شد!");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccordionGroup
      title={isEn ? "Auto-Rules (IFTTT) & arXiv Alerts" : "قوانین خودکار و هشدار مقالات arXiv"}
      subtitle={isEn ? "Conditional format rules & topic monitors" : "تبدیل شرطی لینک‌ها و پایش کلیدواژه"}
      icon={Zap}
      color="amber"
      open={open}
      onToggle={onToggle}
      badge={rules.length > 0 ? String(rules.length) : undefined}
    >
      <div class="space-y-3 pt-1">
        <div class="inset-box rounded-control p-2.5 space-y-2">
          <div class="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={name}
              onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
              placeholder={isEn ? "Rule name" : "نام قانون (مثلاً ویدیوی بلند)"}
              class="input-base text-meta"
            />
            <input
              type="text"
              value={platform}
              onInput={(e) => setPlatform((e.currentTarget as HTMLInputElement).value)}
              placeholder={isEn ? "Platform (youtube)" : "پلتفرم (youtube)"}
              class="input-base text-meta"
              dir="ltr"
            />
          </div>
          <div class="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={0}
              value={minMin}
              onInput={(e) => setMinMin((e.currentTarget as HTMLInputElement).value)}
              placeholder={isEn ? "Min min." : "حداقل دقیقه"}
              class="input-base text-meta"
            />
            <select
              value={targetFormat}
              onChange={(e) => setTargetFormat((e.currentTarget as HTMLSelectElement).value)}
              class="input-base text-meta"
              dir="ltr"
            >
              <option value="original">original</option>
              <option value="mp4">mp4</option>
              <option value="mp3">mp3</option>
              <option value="m4a">m4a</option>
              <option value="flac">flac</option>
              <option value="pdf">pdf</option>
              <option value="zip">zip</option>
            </select>
            <input
              type="text"
              value={hashtag}
              onInput={(e) => setHashtag((e.currentTarget as HTMLInputElement).value)}
              placeholder={isEn ? "#tag" : "#هشتگ"}
              class="input-base text-meta"
            />
          </div>
          <input
            type="text"
            value={forwardChatId}
            onInput={(e) => setForwardChatId((e.currentTarget as HTMLInputElement).value)}
            placeholder={isEn ? "Forward channel (@mychannel)" : "کانال فوروارد خودکار (اختیاری: @mychannel)"}
            class="input-base text-meta w-full"
            dir="ltr"
          />
          <div class="flex items-center justify-between gap-2">
            <label class="flex items-center gap-1.5 text-badge text-secondary cursor-pointer">
              <input type="checkbox" checked={autoSub} onChange={(e) => setAutoSub(e.currentTarget.checked)} />
              <span>{isEn ? "Burn subtitle" : "زیرنویس چسبان"}</span>
            </label>
            <button type="button" disabled={busy} onClick={handleAddRule} class="btn-accent btn-sm px-3 flex items-center gap-1">
              <Plus size={12} />
              <span>{isEn ? "Add Rule" : "ثبت قانون"}</span>
            </button>
          </div>
        </div>

        {rules.length > 0 && (
          <div class="divide-y divide-subtle">
            {rules.map((r) => (
              <div key={r.id} class="py-2 flex items-center justify-between gap-2 text-meta">
                <div class="min-w-0">
                  <div class="font-bold truncate">{r.name}</div>
                  <div class="text-badge text-secondary truncate" dir="ltr">
                    {r.platform || "any"}
                    {r.min_duration_sec > 0 ? ` · >=${Math.round(r.min_duration_sec / 60)}m` : ""}
                    {` -> ${r.target_format}`}
                    {r.forward_chat_id ? ` -> ${r.forward_chat_id}` : ""}
                    {r.hashtag ? ` #${r.hashtag}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={deletingId === r.id}
                  onClick={() => handleDeleteRule(r.id)}
                  class="btn-icon-sm badge-danger shrink-0 disabled:opacity-50"
                  aria-label="Delete rule"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div class="inset-box rounded-control p-2.5 space-y-2">
          <div class="flex items-center gap-1.5 text-meta font-bold">
            <BookOpen size={13} class="text-accent" />
            <span>{isEn ? "arXiv Topic Alert" : "هشدار کلیدواژه روی arXiv"}</span>
          </div>
          <div class="flex gap-2">
            <input
              type="text"
              value={arxivTopic}
              onInput={(e) => setArxivTopic((e.currentTarget as HTMLInputElement).value)}
              placeholder={isEn ? "e.g. diffusion transformer" : "مثلاً LLM security یا diffusion"}
              class="input-base text-meta flex-1"
              dir="ltr"
            />
            <button type="button" disabled={busy || !arxivTopic.trim()} onClick={handleAddArxivAlert} class="btn-secondary btn-sm px-3">
              {isEn ? "Watch" : "پایش"}
            </button>
          </div>
        </div>
      </div>
    </AccordionGroup>
  );
}

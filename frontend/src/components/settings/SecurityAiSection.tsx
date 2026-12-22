import { useEffect, useState } from "preact/hooks";
import { Copy, Download, Film, Image, Key, KeyRound, Loader2, Mic, Scissors, Sparkles, Trash2, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, getWebSessionToken, setWebSessionToken } from "../../lib/telegram";
import type { MePayload } from "../../types";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SecurityAiSection({ me, lang, openGroup, onToggleGroup, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [studioTab, setStudioTab] = useState<"podcast" | "cover" | null>(null);
  const [podcastInput, setPodcastInput] = useState("");
  const [coverTitle, setCoverTitle] = useState("");
  const [studioBusy, setStudioBusy] = useState(false);

  const [igCookie, setIgCookie] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [keyName, setKeyName] = useState("");
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);

  const [ocrText, setOcrText] = useState<string | null>(null);
  const [cutoutUrl, setCutoutUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (cutoutUrl) URL.revokeObjectURL(cutoutUrl);
    };
  }, [cutoutUrl]);

  async function savePersonalCookie() {
    if (!igCookie.trim()) return;
    setSaving(true);
    try {
      await api.post("/api/user/ig-cookie", { cookies: igCookie.trim() });
      setIgCookie("");
      hapticNotify("success");
      onNotify(t("ig_cookie_ok"));
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function runImageTool(tool: "removebg" | "ocr", file: File | undefined) {
    if (!file || imageBusy) return;
    setImageBusy(true);
    setOcrText(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (tool === "removebg") {
        const blob = await api.uploadBlob("/api/user/tools/removebg", fd);
        if (cutoutUrl) URL.revokeObjectURL(cutoutUrl);
        setCutoutUrl(URL.createObjectURL(blob));
      } else {
        const res = await api.upload<{ text: string }>("/api/user/tools/ocr", fd);
        setOcrText(res.text);
      }
      hapticNotify("success");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setImageBusy(false);
    }
  }

  async function generateKey() {
    setSaving(true);
    try {
      const res = await api.post<{ api_key: string }>("/api/user/reseller-keys", { name: keyName.trim() || "Partner Key" });
      setNewApiKey(res.api_key);
      setKeyName("");
      hapticNotify("success");
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="space-y-2.5">
      {/* 1. Creative Studio */}
      <AccordionGroup
        title={t("studio_title")}
        subtitle={`${t("studio_podcast_short")} · ${t("studio_cover_short")} · ${t("studio_reel_short")}`}
        color="violet"
        icon={Sparkles}
        open={openGroup === "studio"}
        onToggle={() => onToggleGroup("studio")}
      >
        <div class="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setStudioTab(studioTab === "podcast" ? null : "podcast");
            }}
            class={`rounded-2xl py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
              studioTab === "podcast" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-info"
            }`}
          >
            <Mic size={15} />
            <span class="truncate max-w-full">{t("studio_podcast_short")}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setStudioTab(studioTab === "cover" ? null : "cover");
            }}
            class={`rounded-2xl py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
              studioTab === "cover" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "badge-accent"
            }`}
          >
            <Image size={15} />
            <span class="truncate max-w-full">{t("studio_cover_short")}</span>
          </button>

          <label class="badge-music rounded-2xl py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer">
            <Film size={15} />
            <span class="truncate max-w-full">{t("studio_reel_short")}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={studioBusy}
              class="hidden"
              onChange={async (e) => {
                const input = e.target as HTMLInputElement;
                const files = input.files;
                if (!files || !files.length) return;
                const selected = Array.from(files).slice(0, 12);
                input.value = "";
                setStudioBusy(true);
                try {
                  const fd = new FormData();
                  selected.forEach((f) => fd.append("images", f));
                  const blob = await api.uploadBlob("/api/user/studio/reel", fd);
                  triggerBlobDownload(blob, "reel_slideshow.mp4");
                  hapticNotify("success");
                  onNotify(lang === "en" ? "🎬 Reel slideshow ready!" : "🎬 ریلز اسلایدشو آماده و دانلود شد!");
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setStudioBusy(false);
                }
              }}
            />
          </label>
        </div>

        {studioBusy && (
          <div class="inset-box px-3 py-2 rounded-2xl flex items-center gap-2 text-xs font-bold text-[var(--accent)]">
            <Loader2 size={14} class="animate-spin shrink-0" />
            <span>{t("ai_processing_label")}</span>
          </div>
        )}

        {studioTab === "podcast" && (
          <div class="flex gap-1.5 pt-1">
            <input
              type="text"
              value={podcastInput}
              onInput={(e) => setPodcastInput((e.target as HTMLInputElement).value)}
              placeholder={t("studio_podcast_ph")}
              class="input-base rounded-2xl flex-1 py-2 text-[11px]"
            />
            <button
              type="button"
              disabled={studioBusy || !podcastInput.trim()}
              onClick={async () => {
                setStudioBusy(true);
                try {
                  await api.post("/api/user/studio/article-podcast", { input: podcastInput.trim() });
                  setPodcastInput("");
                  hapticNotify("success");
                  onNotify(lang === "en" ? "✅ Podcast sent to your Telegram!" : "✅ پادکست در تلگرام برایتان ارسال شد!");
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setStudioBusy(false);
                }
              }}
              class="btn-teal-action px-4 py-2 rounded-full text-[11px] font-bold shrink-0"
            >
              {t("submit_btn")}
            </button>
          </div>
        )}

        {studioTab === "cover" && (
          <div class="flex gap-1.5 pt-1">
            <input
              type="text"
              value={coverTitle}
              onInput={(e) => setCoverTitle((e.target as HTMLInputElement).value)}
              placeholder={lang === "en" ? "Cover title (optional)" : "تیتر کاور (اختیاری)"}
              class="input-base rounded-2xl flex-1 py-2 text-[11px]"
            />
            <label class="btn-teal-action px-4 py-2 rounded-full text-[11px] font-bold shrink-0 cursor-pointer flex items-center">
              <span>{t("studio_cover_short")}</span>
              <input
                type="file"
                accept="image/*"
                disabled={studioBusy}
                class="hidden"
                onChange={async (e) => {
                  const input = e.target as HTMLInputElement;
                  const file = input.files?.[0];
                  input.value = "";
                  if (!file) return;
                  setStudioBusy(true);
                  try {
                    const fd = new FormData();
                    fd.append("file", file);
                    fd.append("title", coverTitle.trim() || me.app_name || "");
                    const blob = await api.uploadBlob("/api/user/studio/cover", fd);
                    triggerBlobDownload(blob, "cover_card.jpg");
                    onNotify(lang === "en" ? "✅ Cover card downloaded!" : "✅ کاور با موفقیت دانلود شد!");
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setStudioBusy(false);
                  }
                }}
              />
            </label>
          </div>
        )}
      </AccordionGroup>

      {/* 2. Pro AI Bot Commands */}
      <AccordionGroup
        title={t("ai_tools_title")}
        badge={me.entitlements.allow_ai_tools ? t("ai_active") : "VIP Pro"}
        badgeTone={me.entitlements.allow_ai_tools ? "success" : "warning"}
        color="amber"
        icon={Zap}
        open={openGroup === "aiguide"}
        onToggle={() => onToggleGroup("aiguide")}
      >
        <div dir="ltr" class="grid grid-cols-2 gap-2 text-xs font-mono font-bold">
          {["/shazam", "/transcript", "/summary", "/watermark"].map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(cmd).catch(() => {});
                hapticNotify("success");
                onNotify(t("ai_cmd_copied", { cmd }));
              }}
              class="inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-1.5 hover:opacity-85 active:scale-[0.97] transition"
            >
              <span>{cmd}</span>
              <Copy size={12} class="text-[var(--text-secondary)] shrink-0" />
            </button>
          ))}
        </div>
      </AccordionGroup>

      {/* 3. Smart Image Tools (PNG Cutout & OCR) */}
      <AccordionGroup
        title={t("image_tools_title")}
        subtitle="PNG Cutout · OCR"
        color="green"
        icon={Scissors}
        open={openGroup === "imagetools"}
        onToggle={() => onToggleGroup("imagetools")}
      >
        <p class="text-[11px] text-[var(--text-secondary)]">{t("image_tools_desc")}</p>
        <div class="grid grid-cols-2 gap-2">
          <label class="btn-secondary rounded-full py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Scissors size={13} class="shrink-0" />
            <span class="truncate">{t("tool_removebg_btn")}</span>
            <input
              type="file"
              accept="image/*"
              disabled={imageBusy}
              class="hidden"
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                const f = input.files?.[0];
                input.value = "";
                runImageTool("removebg", f);
              }}
            />
          </label>
          <label class="btn-teal-action rounded-full py-2.5 px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Image size={13} class="shrink-0" />
            <span class="truncate">{t("tool_ocr_btn")}</span>
            <input
              type="file"
              accept="image/*"
              disabled={imageBusy}
              class="hidden"
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                const f = input.files?.[0];
                input.value = "";
                runImageTool("ocr", f);
              }}
            />
          </label>
        </div>

        {imageBusy && (
          <div class="inset-box px-3 py-2 rounded-2xl flex items-center gap-2 text-xs font-bold text-[var(--accent)]">
            <Loader2 size={14} class="animate-spin shrink-0" />
            <span>{t("ai_processing_label")}</span>
          </div>
        )}
        {cutoutUrl && (
          <div class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2">
            <img src={cutoutUrl} alt="PNG Cutout" class="w-14 h-14 object-contain rounded-2xl checkerboard-bg border border-[var(--border-subtle)]" />
            <a href={cutoutUrl} download="transparent.png" class="btn-secondary rounded-full text-xs inline-flex items-center gap-1.5">
              <Download size={13} />
              <span>{t("ai_cutout_download")}</span>
            </a>
          </div>
        )}
        {ocrText !== null && (
          <div class="inset-box p-2.5 rounded-2xl space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10.5px] font-bold text-[var(--text-secondary)]">OCR</span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(ocrText).catch(() => {});
                  hapticNotify("success");
                  onNotify(t("copied_toast"));
                }}
                class="px-2.5 py-1 rounded-full badge-accent text-[10.5px] font-bold flex items-center gap-1"
              >
                <Copy size={11} />
                <span>{t("ocr_copy_btn")}</span>
              </button>
            </div>
            <pre class="text-[11px] whitespace-pre-wrap break-words font-sans">{ocrText}</pre>
          </div>
        )}
      </AccordionGroup>

      {/* 4. Private Instagram Cookie & 18+ Verification (Screenshot 2 action button look) */}
      {(me.entitlements.allow_private_ig || me.adult_enabled) && (
        <AccordionGroup
          title={`${t("ig_cookie_title")}${me.adult_enabled ? ` · ${t("age_verify_title")}` : ""}`}
          badge={me.user.is_age_verified ? t("age_verified") : t("security_badge")}
          badgeTone={me.user.is_age_verified ? "success" : "muted"}
          color="pink"
          icon={KeyRound}
          open={openGroup === "privacy"}
          onToggle={() => onToggleGroup("privacy")}
        >
          {me.entitlements.allow_private_ig && (
            <div class="space-y-2">
              <p class="text-[11px] text-[var(--text-secondary)]">{t("ig_cookie_desc")}</p>
              <textarea
                rows={3}
                dir="ltr"
                value={igCookie}
                onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                placeholder={t("ig_cookie_ph")}
                class="input-base rounded-2xl"
              />
              <button
                type="button"
                disabled={saving}
                onClick={savePersonalCookie}
                class="w-full py-2.5 rounded-full btn-gift-pink font-bold text-xs"
              >
                {t("ig_cookie_save")}
              </button>
            </div>
          )}

          {me.adult_enabled && (
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <div class="flex items-center justify-between">
                <div class="font-bold text-xs">{t("age_verify_title")}</div>
                <span class={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${me.user.is_age_verified ? "badge-success" : "badge-warning"}`}>
                  {me.user.is_age_verified ? t("age_verified") : t("age_unverified")}
                </span>
              </div>
              {!me.user.is_age_verified && (
                <div class="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={birthDate}
                    onInput={(e) => setBirthDate((e.target as HTMLInputElement).value)}
                    placeholder="1380/04/15"
                    class="input-base rounded-2xl flex-1"
                  />
                  <button
                    type="button"
                    disabled={saving || !birthDate.trim()}
                    onClick={async () => {
                      if (!birthDate.trim()) return;
                      setSaving(true);
                      hapticImpact("medium");
                      try {
                        const res = await api.post<{ message: string }>("/api/user/verify-age", { birth_date: birthDate.trim() });
                        setBirthDate("");
                        hapticNotify("success");
                        onNotify(`✅ ${res.message}`);
                        onReloadMe();
                      } catch (err) {
                        hapticNotify("error");
                        onNotify((err as Error).message, true);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0 disabled:opacity-50"
                  >
                    {t("submit_btn")}
                  </button>
                </div>
              )}
            </div>
          )}
        </AccordionGroup>
      )}

      {/* 5. Reseller API Keys (Screenshot 1 clean inline save row) */}
      <AccordionGroup
        title={t("reseller_title")}
        badge={`${(me.reseller_keys || []).length} ${lang === "en" ? "keys" : "کلید"}`}
        color="indigo"
        icon={Key}
        open={openGroup === "reseller"}
        onToggle={() => onToggleGroup("reseller")}
      >
        {newApiKey && (
          <div class="inset-box p-3 rounded-2xl space-y-1">
            <div class="text-[11px] text-status-success font-bold">{t("reseller_new_key")}</div>
            <div class="flex items-center justify-between gap-2">
              <code dir="ltr" class="text-[11px] break-all">{newApiKey}</code>
              <button
                type="button"
                aria-label={t("copied_toast")}
                onClick={async () => {
                  await navigator.clipboard.writeText(newApiKey).catch(() => {});
                  onNotify(t("copied_toast"));
                }}
                class="p-1.5 rounded-full badge-accent"
              >
                <Copy size={13} />
              </button>
            </div>
          </div>
        )}
        <div class="flex gap-2">
          <input
            type="text"
            value={keyName}
            onInput={(e) => setKeyName((e.target as HTMLInputElement).value)}
            placeholder={t("reseller_name_ph")}
            class="input-base rounded-2xl flex-1"
          />
          <button
            type="button"
            disabled={saving}
            onClick={generateKey}
            class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0"
          >
            {t("reseller_create")}
          </button>
        </div>
        {me.reseller_keys && me.reseller_keys.length > 0 && (
          <div class="space-y-1.5">
            {me.reseller_keys.map((k) => (
              <div key={k.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between text-xs">
                <div>
                  <span class="font-bold">{k.name}</span> · <code dir="ltr">{k.key_prefix}...</code> (
                  {k.requests_count} {lang === "en" ? "req" : "درخواست"})
                </div>
                <button
                  type="button"
                  aria-label={lang === "en" ? "Revoke API key" : "حذف کلید API"}
                  onClick={async () => {
                    try {
                      await api.del(`/api/user/reseller-keys/${k.id}`);
                      onReloadMe();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="p-1.5 rounded-full badge-danger"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </AccordionGroup>

      {/* Active Session & Web Login Accordion */}
      <AccordionGroup
        title={lang === "en" ? "Active Session" : "دستگاه و سشن فعال"}
        subtitle={getWebSessionToken() ? (lang === "en" ? "Browser web session" : "نسخه وب مرورگر") : "Telegram Mini App"}
        badge={lang === "en" ? "Active" : "فعال"}
        badgeTone="success"
        color="cyan"
        icon={KeyRound}
        open={openGroup === "session"}
        onToggle={() => onToggleGroup("session")}
      >
        <div class="space-y-2.5">
          <div class="inset-box rounded-2xl px-3 py-2.5 text-[10.5px] text-[var(--text-secondary)] truncate" dir="ltr">
            {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 72) : "Client"}
          </div>
          {getWebSessionToken() && (
            <button
              type="button"
              onClick={() => {
                setWebSessionToken("");
                hapticNotify("success");
                onNotify(lang === "en" ? "Web session cleared." : "سشن وب با موفقیت بسته شد.");
              }}
              class="w-full py-2.5 rounded-full badge-danger text-xs font-bold"
            >
              {lang === "en" ? "Log out web session" : "خروج از سشن وب"}
            </button>
          )}
        </div>
      </AccordionGroup>
    </div>
  );
}

import { useEffect, useState } from "preact/hooks";
import { Check, CheckCircle2, Copy, Download, Film, Image, Key, KeyRound, Loader2, Mic, Plus, Scissors, ShieldCheck, Sparkles, Trash2, Zap } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { FieldLabel } from "../FieldLabel";
import { api } from "../../lib/api";
import { triggerBlobDownload } from "../../lib/download";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, setWebSessionToken } from "../../lib/telegram";
import { AccountDataPanel } from "./AccountDataPanel";
import { AiBudgetCard } from "./AiBudgetCard";
import type { MePayload } from "../../types";
import { copyWithToast } from "../../lib/clipboard";

interface Props {
  me: MePayload;
  lang: Lang;
  mode?: "all" | "tools" | "security";
  openGroup: string;
  onToggleGroup: (id: string) => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SecurityAiSection({ me, lang, mode = "all", openGroup, onToggleGroup, onReloadMe, onNotify }: Props) {
  const showTools = mode === "all" || mode === "tools";
  const showSecurity = mode === "all" || mode === "security";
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
      {showTools && <AiBudgetCard lang={lang} />}
      {showSecurity && (
        <AccountDataPanel
          lang={lang}
          open={openGroup === "account_data"}
          onToggle={() => onToggleGroup("account_data")}
          onReloadMe={onReloadMe}
          onNotify={onNotify}
        />
      )}
      {showSecurity && (
        <div class="glass-card rounded-card p-3 flex items-center justify-between gap-2 text-meta">
          <div class="min-w-0">
            <div class="font-bold">{lang === "en" ? "Active Sessions" : "نشست‌های فعال وب"}</div>
            <div class="text-badge text-secondary truncate">
              {lang === "en" ? "Sign out all other web sessions immediately" : "لغو فوری همه‌ی نشست‌های وب‌توکن قدیمی"}
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await api.post<{ ok: boolean; web_token?: string }>("/api/user/sessions/revoke-all");
                if (res.web_token) setWebSessionToken(res.web_token);
                hapticNotify("success");
                onNotify(lang === "en" ? "Other sessions revoked!" : "همه‌ی نشست‌های دیگر لغو شدند!");
              } catch (err) {
                onNotify((err as Error).message, true);
              }
            }}
            class="btn-secondary btn-sm shrink-0"
          >
            {lang === "en" ? "Revoke Others" : "خروج از بقیه"}
          </button>
        </div>
      )}
      {/* 1. Creative Studio */}
      {showTools && (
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
            class={`rounded-card py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-meta font-bold transition ${
              studioTab === "podcast" ? "bg-accent-solid text-on-accent" : "badge-info"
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
            class={`rounded-card py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-meta font-bold transition ${
              studioTab === "cover" ? "bg-accent-solid text-on-accent" : "badge-accent"
            }`}
          >
            <Image size={15} />
            <span class="truncate max-w-full">{t("studio_cover_short")}</span>
          </button>

          <label class="badge-music rounded-card py-2.5 px-1.5 flex flex-col items-center justify-center gap-1 text-meta font-bold cursor-pointer">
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
          <div class="inset-box px-3 py-2 flex items-center gap-2 text-body font-bold text-accent">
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
              class="input-base flex-1 py-2 text-meta"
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
              class="btn-teal-action btn-sm btn-pill shrink-0"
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
              class="input-base flex-1 py-2 text-meta"
            />
            <label class="btn-teal-action btn-sm btn-pill shrink-0 cursor-pointer">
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
      )}

      {/* 2. Pro AI Bot Commands */}
      {showTools && (
      <AccordionGroup
        title={t("ai_tools_title")}
        badge={me.entitlements.allow_ai_tools ? t("ai_active") : "VIP Pro"}
        badgeTone={me.entitlements.allow_ai_tools ? "success" : "warning"}
        color="amber"
        icon={Zap}
        open={openGroup === "aiguide"}
        onToggle={() => onToggleGroup("aiguide")}
      >
        <div dir="ltr" class="grid grid-cols-2 gap-2 text-body font-mono font-bold">
          {["/shazam", "/transcript", "/summary", "/watermark"].map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={async () => {
                await copyWithToast(cmd, onNotify, t("ai_cmd_copied", { cmd }));
              }}
              class="inset-box px-3 py-2.5 flex items-center justify-between gap-1.5 hover:opacity-85 active:scale-95 transition"
            >
              <span>{cmd}</span>
              <Copy size={12} class="text-secondary shrink-0" />
            </button>
          ))}
        </div>
      </AccordionGroup>
      )}

      {/* 3. Smart Image Tools (PNG Cutout & OCR) */}
      {showTools && (
      <AccordionGroup
        title={t("image_tools_title")}
        subtitle="PNG Cutout · OCR"
        color="green"
        icon={Scissors}
        open={openGroup === "imagetools"}
        onToggle={() => onToggleGroup("imagetools")}
      >
        <p class="field-hint">{t("image_tools_desc")}</p>
        <div class="grid grid-cols-2 gap-2">
          <label class="btn-secondary btn-pill py-2.5 px-3 cursor-pointer">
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
          <label class="btn-teal-action btn-md btn-pill cursor-pointer">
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
          <div class="inset-box px-3 py-2 flex items-center gap-2 text-body font-bold text-accent">
            <Loader2 size={14} class="animate-spin shrink-0" />
            <span>{t("ai_processing_label")}</span>
          </div>
        )}
        {cutoutUrl && (
          <div class="inset-box p-2.5 flex items-center justify-between gap-2">
            <img src={cutoutUrl} alt="PNG Cutout" class="w-14 h-14 object-contain rounded-card checkerboard-bg border border-subtle" />
            <a href={cutoutUrl} download="transparent.png" class="btn-secondary btn-pill inline-flex items-center gap-1.5">
              <Download size={13} />
              <span>{t("ai_cutout_download")}</span>
            </a>
          </div>
        )}
        {ocrText !== null && (
          <div class="inset-box p-2.5 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-meta font-bold text-secondary">OCR</span>
              <button
                type="button"
                onClick={async () => {
                  await copyWithToast(ocrText, onNotify, t("copied_toast"));
                }}
                class="badge-accent badge-pill-md flex"
              >
                <Copy size={11} />
                <span>{t("ocr_copy_btn")}</span>
              </button>
            </div>
            <pre class="text-meta whitespace-pre-wrap break-words font-sans">{ocrText}</pre>
          </div>
        )}
      </AccordionGroup>
      )}

      {/* 4. Private Instagram Cookie & 18+ Verification */}
      {showSecurity && (me.entitlements.allow_private_ig || me.adult_enabled) && (
        <AccordionGroup
          title={`${t("ig_cookie_title")}${me.adult_enabled ? ` · ${t("age_verify_title")}` : ""}`}
          subtitle={lang === "en" ? "Private IG access & age gate" : "دسترسی پیج خصوصی و تایید سن"}
          badge={me.user.is_age_verified ? t("age_verified") : t("security_badge")}
          badgeTone={me.user.is_age_verified ? "success" : "muted"}
          color="pink"
          icon={KeyRound}
          open={openGroup === "privacy"}
          onToggle={() => onToggleGroup("privacy")}
        >
          <div class="divide-y divide-subtle">
            {me.entitlements.allow_private_ig && (
              <div class="pb-3 space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-body font-bold flex items-center gap-1.5">
                    <KeyRound size={13} class="text-accent shrink-0" />
                    <span>{t("ig_cookie_title")}</span>
                  </span>
                  <span class="pill-meta">
                    {lang === "en" ? "Optional" : "اختیاری"}
                  </span>
                </div>
                <p class="field-hint leading-relaxed">{t("ig_cookie_desc")}</p>
                <textarea
                  rows={3}
                  dir="ltr"
                  value={igCookie}
                  onInput={(e) => setIgCookie((e.target as HTMLTextAreaElement).value)}
                  placeholder={t("ig_cookie_ph")}
                  class="input-base text-body resize-none"
                />
                <button
                  type="button"
                  disabled={saving || !igCookie.trim()}
                  onClick={savePersonalCookie}
                  class="btn-gift-pink btn-pill w-full py-2.5 disabled:opacity-45"
                >
                  {saving ? <Loader2 size={14} class="animate-spin" /> : <Check size={14} />}
                  <span>{t("ig_cookie_save")}</span>
                </button>
              </div>
            )}

            {me.adult_enabled && (
              <div class={`${me.entitlements.allow_private_ig ? "pt-3" : ""} space-y-2.5`}>
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <ShieldCheck
                      size={16}
                      class={me.user.is_age_verified ? "text-status-success shrink-0" : "text-status-warning shrink-0"}
                    />
                    <div class="min-w-0">
                      <div class="font-bold text-body truncate">{t("age_verify_title")}</div>
                      <div class="field-hint truncate">
                        {me.user.is_age_verified
                          ? lang === "en"
                            ? "18+ services are unlocked on your account."
                            : "دسترسی سرویس‌های +18 برای حساب شما فعال است."
                          : lang === "en"
                            ? "Enter your Jalali birth date to unlock."
                            : "برای فعال‌سازی، تاریخ تولد شمسی را ثبت کنید."}
                      </div>
                    </div>
                  </div>
                  <span
                    class={`text-meta px-2.5 py-1 rounded-full font-bold shrink-0 inline-flex items-center gap-1 ${
                      me.user.is_age_verified ? "badge-success" : "badge-warning"
                    }`}
                  >
                    {me.user.is_age_verified && <CheckCircle2 size={11} />}
                    <span>{me.user.is_age_verified ? t("age_verified") : t("age_unverified")}</span>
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
                      class="input-base flex-1 text-body font-mono tabular-nums"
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
                      class="btn-teal-action px-4 btn-pill shrink-0"
                    >
                      {t("submit_btn")}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </AccordionGroup>
      )}

      {/* 5. Reseller API Keys */}
      {showSecurity && (
      <AccordionGroup
        title={t("reseller_title")}
        subtitle={lang === "en" ? "Connect external bots & apps" : "اتصال ربات‌ها و ابزارهای بیرونی"}
        badge={`${(me.reseller_keys || []).length} ${lang === "en" ? "keys" : "کلید"}`}
        badgeTone={(me.reseller_keys || []).length > 0 ? "success" : "muted"}
        color="indigo"
        icon={Key}
        open={openGroup === "reseller"}
        onToggle={() => onToggleGroup("reseller")}
      >
        <div class="space-y-3">
          <p class="field-hint leading-relaxed">
            {lang === "en"
              ? "Generate an API key to call MediaPulse downloads programmatically from your own bot, site, or automation scripts."
              : "برای اتصال ربات، سایت یا اسکریپت‌های خودتان به سرویس دانلودر، یک کلید API اختصاصی بسازید."}
          </p>

          {newApiKey && (
            <div class="inset-box p-3 space-y-1.5 border border-status-success">
              <div class="text-meta text-status-success font-bold flex items-center gap-1">
                <CheckCircle2 size={13} />
                <span>{t("reseller_new_key")}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <code dir="ltr" class="text-meta break-all flex-1 text-left">
                  {newApiKey}
                </code>
                <button
                  type="button"
                  aria-label={t("copied_toast")}
                  onClick={async () => {
                    await copyWithToast(newApiKey, onNotify, t("copied_toast"));
                  }}
                  class="p-1.5 rounded-lg badge-accent shrink-0"
                >
                  <Copy size={13} />
                </button>
              </div>
            </div>
          )}

          <div class="space-y-2">
            <FieldLabel
              label={lang === "en" ? "Key Name" : "نام سرویس / کلید"}
              optional
              optionalText={lang === "en" ? "Optional" : "اختیاری"}
            />
            <input
              type="text"
              value={keyName}
              onInput={(e) => setKeyName((e.target as HTMLInputElement).value)}
              placeholder={t("reseller_name_ph")}
              class="input-base text-body"
            />
            <button
              type="button"
              disabled={saving}
              onClick={generateKey}
              class="btn-teal-action btn-md w-full btn-pill"
            >
              {saving ? <Loader2 size={14} class="animate-spin" /> : <Plus size={15} strokeWidth={2.5} />}
              <span>{t("reseller_create")}</span>
            </button>
          </div>

          {me.reseller_keys && me.reseller_keys.length > 0 && (
            <div class="divide-y divide-subtle border-t border-subtle">
              {me.reseller_keys.map((k) => (
                <div key={k.id} class="py-2.5 space-y-2 text-body">
                  <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-bold truncate">{k.name}</div>
                      <div class="field-hint flex items-center gap-1.5 mt-0.5">
                        <code dir="ltr">{k.key_prefix}...</code>
                        <span>·</span>
                        <span class="tabular-nums">
                          {k.requests_count} {lang === "en" ? "req" : "درخواست"}
                        </span>
                        {k.custom_domain && (
                          <>
                            <span>·</span>
                            <span dir="ltr" class="text-accent truncate">{k.custom_domain}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={lang === "en" ? "Revoke API key" : "حذف کلید API"}
                      onClick={async () => {
                        try {
                          await api.del(`/api/user/reseller-keys/${k.id}`);
                          hapticNotify("success");
                          onReloadMe();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="btn-icon-sm badge-danger shrink-0"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <details class="inset-box rounded-control p-2">
                    <summary class="cursor-pointer text-badge font-bold text-secondary">
                      {lang === "en" ? "White-Label Brand" : "تنظیمات برند White-Label"}
                    </summary>
                    <form
                      key={`${k.id}-${k.brand_name || ""}-${k.brand_accent || ""}-${k.custom_domain || ""}-${k.brand_logo_url || ""}`}
                      class="space-y-2 pt-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const form = e.currentTarget as HTMLFormElement;
                        const btn = form.querySelector("button[type='submit']") as HTMLButtonElement | null;
                        const fd = new FormData(form);
                        if (btn) btn.disabled = true;
                        try {
                          await api.post(`/api/user/reseller-keys/${k.id}/brand`, {
                            brand_name: String(fd.get("brand_name") || ""),
                            brand_logo_url: String(fd.get("brand_logo_url") || ""),
                            brand_accent: String(fd.get("brand_accent") || ""),
                            custom_domain: String(fd.get("custom_domain") || ""),
                          });
                          hapticNotify("success");
                          onNotify(lang === "en" ? "Brand saved!" : "برند White-Label ذخیره شد!");
                          await onReloadMe();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        } finally {
                          if (btn) btn.disabled = false;
                        }
                      }}
                    >
                      <div class="grid grid-cols-2 gap-1.5">
                        <input
                          name="brand_name"
                          defaultValue={k.brand_name || ""}
                          placeholder={lang === "en" ? "Brand name" : "نام برند"}
                          class="input-base text-meta"
                        />
                        <input
                          name="brand_accent"
                          defaultValue={k.brand_accent || ""}
                          placeholder="#6366F1"
                          class="input-base text-meta"
                          dir="ltr"
                        />
                      </div>
                      <input
                        name="custom_domain"
                        defaultValue={k.custom_domain || ""}
                        placeholder="dl.yourdomain.com"
                        class="input-base text-meta w-full"
                        dir="ltr"
                      />
                      <input
                        name="brand_logo_url"
                        defaultValue={k.brand_logo_url || ""}
                        placeholder="https://example.com/logo.png"
                        class="input-base text-meta w-full"
                        dir="ltr"
                      />
                      <div class="grid grid-cols-2 gap-1.5">
                        <button type="submit" class="btn-accent btn-sm w-full disabled:opacity-60">
                          {lang === "en" ? "Save Brand" : "ذخیره برند"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.post(`/api/user/reseller-keys/${k.id}/brand`, {
                                brand_name: "",
                                brand_logo_url: "",
                                brand_accent: "",
                                custom_domain: "",
                              });
                              hapticNotify("success");
                              onNotify(lang === "en" ? "Brand reset." : "برند به پیش‌فرض برگشت.");
                              await onReloadMe();
                            } catch (err) {
                              onNotify((err as Error).message, true);
                            }
                          }}
                          class="btn-secondary btn-sm w-full"
                        >
                          {lang === "en" ? "Reset" : "پاک کردن"}
                        </button>
                      </div>
                      {(k.brand_name || k.brand_logo_url || k.brand_accent) && (
                        <div class="flex items-center gap-2 pt-1 text-badge text-secondary">
                          <span
                            class="w-3.5 h-3.5 rounded-full shrink-0 border border-subtle"
                            style={k.brand_accent ? { background: k.brand_accent } : undefined}
                          />
                          {k.brand_logo_url && k.brand_logo_url.startsWith("https://") && (
                            <img src={k.brand_logo_url} alt="" class="w-4 h-4 rounded object-cover shrink-0" />
                          )}
                          <span class="truncate font-bold">{k.brand_name || k.custom_domain || "Brand"}</span>
                        </div>
                      )}
                    </form>
                  </details>
                </div>
              ))}
            </div>
          )}
        </div>
      </AccordionGroup>
      )}
    </div>
  );
}

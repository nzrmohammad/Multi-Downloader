import { useEffect, useState } from "preact/hooks";
import {
  AtSign,
  Bookmark,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  Film,
  Image,
  Link2,
  Loader2,
  Play,
  Trash2,
  Upload,
  Webhook,
} from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { IosTile } from "../../IosTile";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { MePayload } from "../../../types";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BrandCaptionPanel({ me, lang, openGroup, onToggleGroup, onReloadMe, onNotify }: Props) {
  const tr = createT(lang);
  const [saving, setSaving] = useState(false);

  const [exportWebhook, setExportWebhook] = useState(me.user.presets?.export_webhook_url || "");
  const [cloudSyncUrl, setCloudSyncUrl] = useState(me.user.presets?.cloud_sync_url || "");
  const [watermark, setWatermark] = useState(me.user.presets?.watermark_text || "");

  useEffect(() => {
    setExportWebhook(me.user.presets?.export_webhook_url || "");
    setCloudSyncUrl(me.user.presets?.cloud_sync_url || "");
    setWatermark(me.user.presets?.watermark_text || "");
  }, [me.user.presets?.export_webhook_url, me.user.presets?.cloud_sync_url, me.user.presets?.watermark_text]);

  async function uploadBrandAsset(kind: "logo" | "intro" | "outro", file: File | undefined) {
    if (!file) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", file);
      await api.upload("/api/user/assets", fd);
      hapticNotify("success");
      onNotify(tr("asset_uploaded"));
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function copyBookmarklet(isShareUrl: boolean) {
    const botUser = (me.bot_username || "").replace(/^@/, "");
    if (!botUser) {
      onNotify(lang === "en" ? "Bot username is not configured yet." : "نام کاربری ربات هنوز تنظیم نشده است.", true);
      return;
    }
    const payload = isShareUrl
      ? `https://t.me/${botUser}?start=dl_`
      : `javascript:(function(){var u=btoa(unescape(encodeURIComponent(location.href))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');window.open('https://t.me/${botUser}?start=dl_'+u,'_blank');})();`;
    await navigator.clipboard.writeText(payload).catch(() => {});
    hapticImpact("light");
    hapticNotify("success");
    onNotify(tr("copied_toast"));
  }

  const brandAssets = [
    {
      kind: "logo" as const,
      label: lang === "en" ? "Transparent PNG Logo" : "لوگوی شفاف PNG",
      hint: lang === "en" ? "Max 2MB overlay" : "حداکثر 2MB · نمایش روی ویدیو",
      hasAsset: Boolean(me.user.presets?.overlay_logo_path),
      accept: ".png,image/png",
      icon: Image,
      color: "violet" as const,
    },
    {
      kind: "intro" as const,
      label: lang === "en" ? "Intro Video (MP4)" : "ویدیو اینترو MP4",
      hint: lang === "en" ? "Prepended to downloads" : "افزودن به ابتدای ویدیوها",
      hasAsset: Boolean(me.user.presets?.intro_clip_path),
      accept: "video/mp4,.mp4",
      icon: Play,
      color: "cyan" as const,
    },
    {
      kind: "outro" as const,
      label: lang === "en" ? "Outro Video (MP4)" : "ویدیو اوترو MP4",
      hint: lang === "en" ? "Appended to downloads" : "افزودن به انتهای ویدیوها",
      hasAsset: Boolean(me.user.presets?.outro_clip_path),
      accept: "video/mp4,.mp4",
      icon: Film,
      color: "amber" as const,
    },
  ];

  const activeCloudCount = [Boolean(exportWebhook.trim()), Boolean(cloudSyncUrl.trim())].filter(Boolean).length;
  const activeAssetsCount = brandAssets.filter((a) => a.hasAsset).length;

  return (
    <>
      {/* 1. Cloud Storage & Webhook */}
      <AccordionGroup
        title={tr("cloud_export_title")}
        subtitle={tr("bookmarklet_title")}
        badge={activeCloudCount > 0 ? `${activeCloudCount}` : undefined}
        badgeTone={activeCloudCount > 0 ? "success" : "muted"}
        color="blue"
        icon={CloudUpload}
        open={openGroup === "cloud"}
        onToggle={() => onToggleGroup("cloud")}
      >
        <div class="space-y-3">
          {/* Webhook URL */}
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 px-0.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <Webhook size={11} class="shrink-0" />
                <span>{lang === "en" ? "Export Webhook URL" : "آدرس وب‌هوک خروجی"}</span>
              </label>
              <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold shrink-0">
                {lang === "en" ? "Optional" : "اختیاری"}
              </span>
            </div>
            <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
              <Webhook size={14} class="text-[var(--accent)] shrink-0" />
              <input
                type="url"
                dir="ltr"
                value={exportWebhook}
                onInput={(e) => setExportWebhook((e.target as HTMLInputElement).value)}
                placeholder="https://hook.example.com/mediapulse"
                class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
              />
            </div>
          </div>

          {/* Cloud Sync URL */}
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 px-0.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <CloudUpload size={11} class="shrink-0" />
                <span>{lang === "en" ? "Cloud Storage (S3 / WebDAV)" : "لینک فضای ابری (S3 / WebDAV)"}</span>
              </label>
              <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold shrink-0">
                {lang === "en" ? "Optional" : "اختیاری"}
              </span>
            </div>
            <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
              <Link2 size={14} class="text-[var(--text-secondary)] shrink-0" />
              <input
                type="url"
                dir="ltr"
                value={cloudSyncUrl}
                onInput={(e) => setCloudSyncUrl((e.target as HTMLInputElement).value)}
                placeholder="https://s3.example.com/presigned-put"
                class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await api.post("/api/user/settings", {
                  presets: { export_webhook_url: exportWebhook.trim(), cloud_sync_url: cloudSyncUrl.trim() },
                });
                hapticNotify("success");
                onNotify(tr("cloud_webhook_saved"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} class="animate-spin" /> : <Check size={15} strokeWidth={2.6} />}
            <span>{tr("save_btn")}</span>
          </button>

          {/* Browser Shortcut / Bookmarklet */}
          <div class="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div class="space-y-0.5 px-0.5">
              <div class="text-xs font-bold flex items-center gap-1.5">
                <Bookmark size={14} class="text-[var(--accent)] shrink-0" />
                <span>{tr("bookmarklet_title")}</span>
              </div>
              <p class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">
                {lang === "en"
                  ? "Send any browser page directly to the bot with one tap."
                  : "هر صفحه مرورگر را با یک لمس مستقیم به ربات بفرستید."}
              </p>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => copyBookmarklet(false)}
                class="btn-secondary rounded-full py-2.5 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 min-w-0"
              >
                <Copy size={12} class="shrink-0" />
                <span class="truncate">{tr("copy_bookmarklet")}</span>
              </button>
              <button
                type="button"
                onClick={() => copyBookmarklet(true)}
                class="btn-teal-action rounded-full py-2.5 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 min-w-0"
              >
                <Link2 size={12} class="shrink-0" />
                <span class="truncate">{tr("copy_shortcut_url")}</span>
              </button>
            </div>
          </div>
        </div>
      </AccordionGroup>

      {/* 2. Watermark & Brand Assets */}
      <AccordionGroup
        title={tr("brand_assets_title")}
        subtitle={watermark.trim() || tr("watermark_title")}
        badge={activeAssetsCount > 0 ? `${activeAssetsCount}/3` : undefined}
        badgeTone={activeAssetsCount > 0 ? "success" : "muted"}
        color="amber"
        icon={Film}
        open={openGroup === "brand"}
        onToggle={() => onToggleGroup("brand")}
      >
        <div class="space-y-3">
          {/* Watermark Text */}
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 px-0.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <AtSign size={11} class="shrink-0" />
                <span>{lang === "en" ? "Video Watermark Text" : "متن واترمارک ویدیوها"}</span>
              </label>
              <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold shrink-0">
                {lang === "en" ? "Optional" : "اختیاری"}
              </span>
            </div>
            <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
              <AtSign size={14} class="text-[var(--accent)] shrink-0" />
              <input
                type="text"
                dir="ltr"
                value={watermark}
                onInput={(e) => setWatermark((e.target as HTMLInputElement).value)}
                placeholder="@MyChannel"
                class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await api.post("/api/user/settings", { presets: { watermark_text: watermark.trim() } });
                hapticNotify("success");
                onNotify(watermark.trim() ? tr("watermark_saved") : tr("watermark_cleared"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} class="animate-spin" /> : <Check size={15} strokeWidth={2.6} />}
            <span>{tr("save_btn")}</span>
          </button>

          {/* Clean Flat Brand Asset Rows */}
          <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
            {brandAssets.map(({ kind, label, hint, hasAsset, accept, icon, color }) => (
              <div key={kind} class="py-2.5 flex items-center justify-between gap-2.5 text-xs">
                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                  <IosTile color={color} icon={icon} size={15} />
                  <div class="min-w-0 flex-1">
                    <div class="font-bold text-xs truncate flex items-center gap-1.5">
                      <span class="truncate">{label}</span>
                      {hasAsset && (
                        <CheckCircle2 size={13} class="text-status-success shrink-0" />
                      )}
                    </div>
                    <div class="text-[10.5px] text-[var(--text-secondary)] truncate mt-0.5">
                      {hasAsset ? tr("asset_ready") : hint}
                    </div>
                  </div>
                </div>

                <div class="flex items-center gap-1.5 shrink-0">
                  <label class="px-3 py-1.5 rounded-full badge-accent text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1 transition active:scale-95">
                    <Upload size={11} />
                    <span>{lang === "en" ? "Upload" : "آپلود"}</span>
                    <input
                      type="file"
                      accept={accept}
                      disabled={saving}
                      class="hidden"
                      onChange={(e) => {
                        const input = e.target as HTMLInputElement;
                        const f = input.files?.[0];
                        input.value = "";
                        uploadBrandAsset(kind, f);
                      }}
                    />
                  </label>
                  {hasAsset && (
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={lang === "en" ? "Delete asset" : "حذف فایل"}
                      onClick={async () => {
                        if (saving) return;
                        setSaving(true);
                        try {
                          await api.del(`/api/user/assets/${kind}`);
                          hapticNotify("success");
                          onNotify(lang === "en" ? "Asset removed." : "فایل برند حذف شد.");
                          onReloadMe();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        } finally {
                          setSaving(false);
                        }
                      }}
                      class="w-7 h-7 rounded-full badge-danger flex items-center justify-center transition active:scale-90"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </AccordionGroup>
    </>
  );
}

import { useState } from "preact/hooks";
import { Bookmark, CloudUpload, Film, Sliders, Tag, Trash2 } from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { MePayload } from "../../../types";
import { IosToggleRow, SegmentedBar } from "../SettingControls";

const PLATFORM_DEFAULT_OPTIONS = [
  { id: "youtube", label: "YouTube", formats: ["original", "mp4", "mp3"] },
  { id: "instagram", label: "Instagram", formats: ["original", "mp4", "mp3"] },
  { id: "tiktok", label: "TikTok", formats: ["original", "mp4", "mp3"] },
  { id: "soundcloud", label: "SoundCloud", formats: ["mp3", "m4a", "original"] },
];

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function BrandCaptionPanel({ me, lang, openGroup, onToggleGroup, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

  const [captionTpl, setCaptionTpl] = useState(me.user.presets?.caption_template || "");
  const [stripLinks, setStripLinks] = useState(Boolean(me.user.presets?.strip_source_links));
  const [autoSplitPreset, setAutoSplitPreset] = useState(Boolean(me.user.presets?.auto_split));

  const [exportWebhook, setExportWebhook] = useState(me.user.presets?.export_webhook_url || "");
  const [cloudSyncUrl, setCloudSyncUrl] = useState(me.user.presets?.cloud_sync_url || "");
  const [watermark, setWatermark] = useState(me.user.presets?.watermark_text || "");

  const platformDefaults = me.user.presets?.platform_defaults || {};

  async function savePlatformDefault(platformId: string, format: string) {
    hapticImpact("light");
    try {
      await api.post("/api/user/settings", {
        presets: { platform_defaults: { ...platformDefaults, [platformId]: format } },
      });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function uploadBrandAsset(kind: "logo" | "intro" | "outro", file: File | undefined) {
    if (!file) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", file);
      await api.upload("/api/user/assets", fd);
      hapticNotify("success");
      onNotify(t("asset_uploaded"));
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function copyBookmarklet(isShareUrl: boolean) {
    const botUser = (me.bot_username || "MediaPulseBot").replace(/^@/, "");
    const payload = isShareUrl
      ? `https://t.me/${botUser}?start=dl_`
      : `javascript:(function(){var u=btoa(unescape(encodeURIComponent(location.href))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');window.open('https://t.me/${botUser}?start=dl_'+u,'_blank');})();`;
    await navigator.clipboard.writeText(payload).catch(() => {});
    hapticNotify("success");
    onNotify(t("copied_toast"));
  }

  return (
    <>
      <AccordionGroup
        title={t("platform_defaults_title")}
        badge={`${PLATFORM_DEFAULT_OPTIONS.length} ${lang === "en" ? "apps" : "پلتفرم"}`}
        color="blue"
        icon={Sliders}
        open={openGroup === "defaults"}
        onToggle={() => onToggleGroup("defaults")}
      >
        {PLATFORM_DEFAULT_OPTIONS.map((plat) => {
          const current = platformDefaults[plat.id] || plat.formats[0];
          return (
            <div key={plat.id} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs rounded-2xl">
              <span class="font-bold truncate">{plat.label}</span>
              <div class="w-36 shrink-0">
                <SegmentedBar
                  compact
                  value={current}
                  onChange={(fmt) => savePlatformDefault(plat.id, fmt)}
                  options={plat.formats.map((fmt) => ({ id: fmt, label: fmt.toUpperCase() }))}
                />
              </div>
            </div>
          );
        })}
      </AccordionGroup>

      <AccordionGroup
        title={t("caption_engine_title")}
        badge={captionTpl.trim() ? t("on") : t("off")}
        badgeTone={captionTpl.trim() ? "success" : "muted"}
        color="indigo"
        icon={Tag}
        open={openGroup === "caption"}
        onToggle={() => onToggleGroup("caption")}
      >
        <textarea
          rows={2}
          value={captionTpl}
          onInput={(e) => setCaptionTpl((e.target as HTMLTextAreaElement).value)}
          placeholder={t("caption_template_ph")}
          class="input-base rounded-2xl"
        />
        <IosToggleRow
          title={t("strip_links_label")}
          checked={stripLinks}
          onToggle={() => setStripLinks((v) => !v)}
        />
        <IosToggleRow
          title={t("auto_split_preset_label")}
          checked={autoSplitPreset}
          onToggle={() => setAutoSplitPreset((v) => !v)}
        />
        <button
          type="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await api.post("/api/user/settings", {
                presets: {
                  caption_template: captionTpl.trim(),
                  strip_source_links: stripLinks,
                  auto_split: autoSplitPreset,
                },
              });
              hapticNotify("success");
              onNotify(t("saved_toast"));
              onReloadMe();
            } catch (err) {
              onNotify((err as Error).message, true);
            } finally {
              setSaving(false);
            }
          }}
          class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs"
        >
          {t("save_btn")}
        </button>
      </AccordionGroup>

      <AccordionGroup
        title={t("cloud_export_title")}
        subtitle={t("bookmarklet_title")}
        color="blue"
        icon={CloudUpload}
        open={openGroup === "cloud"}
        onToggle={() => onToggleGroup("cloud")}
      >
        <div class="flex gap-2">
          <input
            type="url"
            dir="ltr"
            value={exportWebhook}
            onInput={(e) => setExportWebhook((e.target as HTMLInputElement).value)}
            placeholder={t("cloud_webhook_ph")}
            class="input-base rounded-2xl flex-1"
          />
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
                onNotify(t("cloud_webhook_saved"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0"
          >
            {t("save_btn")}
          </button>
        </div>
        <input
          type="url"
          dir="ltr"
          value={cloudSyncUrl}
          onInput={(e) => setCloudSyncUrl((e.target as HTMLInputElement).value)}
          placeholder={t("cloud_sync_ph")}
          class="input-base rounded-2xl"
        />
        <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <div class="text-xs font-bold flex items-center gap-1.5">
            <Bookmark size={14} class="text-[var(--accent)]" />
            <span>{t("bookmarklet_title")}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => copyBookmarklet(false)} class="btn-secondary rounded-full">
              {t("copy_bookmarklet")}
            </button>
            <button type="button" onClick={() => copyBookmarklet(true)} class="btn-primary rounded-full">
              {t("copy_shortcut_url")}
            </button>
          </div>
        </div>
      </AccordionGroup>

      <AccordionGroup
        title={t("brand_assets_title")}
        subtitle={watermark.trim() || t("watermark_title")}
        color="amber"
        icon={Film}
        open={openGroup === "brand"}
        onToggle={() => onToggleGroup("brand")}
      >
        <div class="flex gap-2">
          <input
            type="text"
            dir="ltr"
            value={watermark}
            onInput={(e) => setWatermark((e.target as HTMLInputElement).value)}
            placeholder="@MyChannel"
            class="input-base rounded-2xl flex-1"
          />
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await api.post("/api/user/settings", { presets: { watermark_text: watermark.trim() } });
                hapticNotify("success");
                onNotify(watermark.trim() ? t("watermark_saved") : t("watermark_cleared"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0"
          >
            {t("save_btn")}
          </button>
        </div>
        {(
          [
            ["logo", t("brand_logo_label"), Boolean(me.user.presets?.overlay_logo_path), ".png,image/png"],
            ["intro", t("brand_intro_label"), Boolean(me.user.presets?.intro_clip_path), "video/mp4,.mp4"],
            ["outro", t("brand_outro_label"), Boolean(me.user.presets?.outro_clip_path), "video/mp4,.mp4"],
          ] as const
        ).map(([kind, label, hasAsset, accept]) => (
          <div key={kind} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold truncate">{label}</div>
              {hasAsset && <span class="text-[10px] text-status-success font-bold">{t("asset_ready")}</span>}
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <label class="px-3 py-1 rounded-full badge-accent text-[11px] font-bold cursor-pointer">
                <span>Upload</span>
                <input
                  type="file"
                  accept={accept}
                  class="hidden"
                  onChange={(e) => uploadBrandAsset(kind, (e.target as HTMLInputElement).files?.[0])}
                />
              </label>
              {hasAsset && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.del(`/api/user/assets/${kind}`);
                      onReloadMe();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="w-8 h-8 rounded-full badge-danger flex items-center justify-center"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>
        ))}
      </AccordionGroup>
    </>
  );
}

import { useEffect, useState } from "preact/hooks";
import { Bookmark, CloudUpload, Film, Trash2 } from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticNotify } from "../../../lib/telegram";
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
    hapticNotify("success");
    onNotify(tr("copied_toast"));
  }

  return (
    <>
      <AccordionGroup
        title={tr("cloud_export_title")}
        subtitle={tr("bookmarklet_title")}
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
            placeholder={tr("cloud_webhook_ph")}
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
                onNotify(tr("cloud_webhook_saved"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0"
          >
            {tr("save_btn")}
          </button>
        </div>
        <input
          type="url"
          dir="ltr"
          value={cloudSyncUrl}
          onInput={(e) => setCloudSyncUrl((e.target as HTMLInputElement).value)}
          placeholder={tr("cloud_sync_ph")}
          class="input-base rounded-2xl"
        />
        <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
          <div class="text-xs font-bold flex items-center gap-1.5">
            <Bookmark size={14} class="text-[var(--accent)]" />
            <span>{tr("bookmarklet_title")}</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => copyBookmarklet(false)} class="btn-secondary rounded-full">
              {tr("copy_bookmarklet")}
            </button>
            <button type="button" onClick={() => copyBookmarklet(true)} class="btn-primary rounded-full">
              {tr("copy_shortcut_url")}
            </button>
          </div>
        </div>
      </AccordionGroup>

      <AccordionGroup
        title={tr("brand_assets_title")}
        subtitle={watermark.trim() || tr("watermark_title")}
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
                onNotify(watermark.trim() ? tr("watermark_saved") : tr("watermark_cleared"));
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action px-4 rounded-full font-bold text-xs shrink-0"
          >
            {tr("save_btn")}
          </button>
        </div>
        {(
          [
            ["logo", tr("brand_logo_label"), Boolean(me.user.presets?.overlay_logo_path), ".png,image/png"],
            ["intro", tr("brand_intro_label"), Boolean(me.user.presets?.intro_clip_path), "video/mp4,.mp4"],
            ["outro", tr("brand_outro_label"), Boolean(me.user.presets?.outro_clip_path), "video/mp4,.mp4"],
          ] as const
        ).map(([kind, label, hasAsset, accept]) => (
          <div key={kind} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0">
              <div class="font-bold truncate">{label}</div>
              {hasAsset && <span class="text-[10px] text-status-success font-bold">{tr("asset_ready")}</span>}
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <label class="px-3 py-1 rounded-full badge-accent text-[11px] font-bold cursor-pointer">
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

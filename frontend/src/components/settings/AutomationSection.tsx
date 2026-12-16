import { useState } from "preact/hooks";
import { Bookmark, Clock, CloudUpload, Film, Send, Sliders, Tag, Trash2, Users } from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { api } from "../../lib/api";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../lib/telegram";
import type {
  AccessInviteItem,
  ChannelBridgeItem,
  ChannelBundleItem,
  GroupConfigItem,
  MePayload,
  PendingModerationItem,
  WatchSubscriptionItem,
} from "../../types";
import { IosToggleRow, SegmentedBar } from "./SettingControls";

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
  watchers: WatchSubscriptionItem[];
  bridges: ChannelBridgeItem[];
  groups: GroupConfigItem[];
  bundles: ChannelBundleItem[];
  modItems: PendingModerationItem[];
  myInvites: AccessInviteItem[];
  onReloadWatchers: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AutomationSection({
  me,
  lang,
  openGroup,
  onToggleGroup,
  watchers,
  bridges,
  groups,
  bundles,
  modItems,
  myInvites,
  onReloadWatchers,
  onReloadMe,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

  const [captionTpl, setCaptionTpl] = useState(me.user.presets?.caption_template || "");
  const [stripLinks, setStripLinks] = useState(Boolean(me.user.presets?.strip_source_links));
  const [autoSplitPreset, setAutoSplitPreset] = useState(Boolean(me.user.presets?.auto_split));

  const [watchUrl, setWatchUrl] = useState("");
  const [watchLabel, setWatchLabel] = useState("");
  const [watchInterval, setWatchInterval] = useState(6);
  const [watchKeyword, setWatchKeyword] = useState("");
  const [watchMinSec, setWatchMinSec] = useState("");
  const [watchTargetChat, setWatchTargetChat] = useState("");
  const [watchModeration, setWatchModeration] = useState(false);
  const [watchTranslate, setWatchTranslate] = useState(false);
  const [watchDigest, setWatchDigest] = useState(false);
  const [watchMediaOnly, setWatchMediaOnly] = useState(false);
  const [watchIgLive, setWatchIgLive] = useState(true);
  const [watchIgStories, setWatchIgStories] = useState(true);
  const [watchIgNotifyOnly, setWatchIgNotifyOnly] = useState(false);
  const [watchCustomAlert, setWatchCustomAlert] = useState("");
  const [editingWatcherId, setEditingWatcherId] = useState<number | null>(null);
  const [redeemCode, setRedeemCode] = useState("");

  const [exportWebhook, setExportWebhook] = useState(me.user.presets?.export_webhook_url || "");
  const [cloudSyncUrl, setCloudSyncUrl] = useState(me.user.presets?.cloud_sync_url || "");
  const [watermark, setWatermark] = useState(me.user.presets?.watermark_text || "");

  const [brSrc, setBrSrc] = useState("");
  const [brDst, setBrDst] = useState("");
  const [brTpl, setBrTpl] = useState("");

  const [grpChatId, setGrpChatId] = useState("");
  const [grpAllowed, setGrpAllowed] = useState("");
  const [grpMaxMb, setGrpMaxMb] = useState("100");
  const [grpVipOnly, setGrpVipOnly] = useState(false);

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

  async function addWatcher() {
    if (!watchUrl.trim()) return;
    setSaving(true);
    try {
      await api.post("/api/user/watchers", {
        source_url: watchUrl.trim(),
        label: watchLabel.trim(),
        interval_hours: watchInterval,
        keyword_filter: watchKeyword.trim() || null,
        min_duration_sec: watchMinSec.trim() ? Number(watchMinSec) : null,
        target_chat_id: watchTargetChat.trim(),
        require_moderation: watchModeration,
        auto_translate: watchTranslate,
        digest_mode: watchDigest,
        media_only: watchMediaOnly,
        ig_notify_live: watchIgLive,
        ig_watch_stories: watchIgStories,
        ig_notify_only: watchIgNotifyOnly,
        ig_custom_alert: watchCustomAlert.trim(),
      });
      setWatchUrl("");
      setWatchLabel("");
      setWatchKeyword("");
      setWatchMinSec("");
      setWatchTargetChat("");
      setWatchCustomAlert("");
      hapticNotify("success");
      onNotify(t("watchers_added"));
      onReloadWatchers();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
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

  const watcherFlags: [string, boolean, (next: boolean) => void][] = [
    [lang === "en" ? "Moderation Queue" : "تایید قبل ارسال", watchModeration, setWatchModeration],
    [lang === "en" ? "AI Translate" : "ترجمه هوشمند", watchTranslate, setWatchTranslate],
    [lang === "en" ? "Daily Digest" : "خلاصه روزانه", watchDigest, setWatchDigest],
    [lang === "en" ? "Media Only" : "فقط رسانه", watchMediaOnly, setWatchMediaOnly],
    [lang === "en" ? "IG Stories" : "استوری اینستا", watchIgStories, setWatchIgStories],
    [lang === "en" ? "IG Live Alert" : "اعلان لایو", watchIgLive, setWatchIgLive],
  ];

  return (
    <div class="space-y-2.5">
      {/* 1. Platform Default Formats */}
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
              <span class="font-bold">{plat.label}</span>
              <div class="w-44 shrink-0">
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

      {/* 2. Caption Engine & Auto-Split */}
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

      {/* 3. Watchers & Subscriptions */}
      <AccordionGroup
        title={t("watchers_title")}
        badge={`${watchers.length} ${lang === "en" ? "active" : "فعال"}`}
        badgeTone={watchers.length > 0 ? "success" : "muted"}
        color="cyan"
        icon={Clock}
        open={openGroup === "watchers"}
        onToggle={() => onToggleGroup("watchers")}
      >
        <p class="text-[11px] text-[var(--text-secondary)]">{t("watchers_desc")}</p>
        <input
          type="url"
          dir="ltr"
          value={watchUrl}
          onInput={(e) => setWatchUrl((e.target as HTMLInputElement).value)}
          placeholder={t("watchers_url_ph")}
          class="input-base rounded-2xl"
        />
        <div class="flex gap-2">
          <input
            type="text"
            value={watchLabel}
            onInput={(e) => setWatchLabel((e.target as HTMLInputElement).value)}
            placeholder={t("watchers_label_ph")}
            class="input-base rounded-2xl flex-1"
          />
          <select
            value={watchInterval}
            onChange={(e) => setWatchInterval(Number((e.target as HTMLSelectElement).value))}
            class="input-base rounded-2xl w-24"
          >
            {[6, 12, 24].map((h) => (
              <option key={h} value={h}>
                {t("watchers_every_h", { h })}
              </option>
            ))}
          </select>
        </div>
        <div class="flex gap-2">
          <input
            type="text"
            value={watchKeyword}
            onInput={(e) => setWatchKeyword((e.target as HTMLInputElement).value)}
            placeholder={t("watcher_kw_ph")}
            class="input-base rounded-2xl flex-1"
          />
          <input
            type="number"
            min={0}
            value={watchMinSec}
            onInput={(e) => setWatchMinSec((e.target as HTMLInputElement).value)}
            placeholder={t("watcher_min_sec_ph")}
            class="input-base rounded-2xl w-28"
          />
        </div>
        <input
          type="text"
          dir="ltr"
          value={watchTargetChat}
          onInput={(e) => setWatchTargetChat((e.target as HTMLInputElement).value)}
          placeholder={lang === "en" ? "Target Channel (@mychannel) - optional" : "کانال مقصد (@mychannel) - اختیاری"}
          class="input-base rounded-2xl"
        />
        <div class="grid grid-cols-2 gap-1.5">
          {watcherFlags.map(([label, val, setter]) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setter(!val);
              }}
              class={`px-2.5 py-2 rounded-2xl text-[11px] font-bold flex items-center justify-between transition ${
                val ? "badge-accent border border-[var(--accent)]" : "inset-box text-[var(--text-secondary)]"
              }`}
            >
              <span class="truncate">{label}</span>
              <span>{val ? "✓" : "—"}</span>
            </button>
          ))}
        </div>
        <IosToggleRow
          title={lang === "en" ? "Notify Only (No auto-download)" : "🔔 فقط ارسال اعلان (بدون دانلود خودکار)"}
          checked={watchIgNotifyOnly}
          onToggle={() => setWatchIgNotifyOnly((v) => !v)}
        />
        <input
          type="text"
          value={watchCustomAlert}
          onInput={(e) => setWatchCustomAlert((e.target as HTMLInputElement).value)}
          placeholder={lang === "en" ? "Custom alert header per username..." : "متن اعلان اختصاصی (اختیاری)..."}
          class="input-base rounded-2xl text-xs"
        />
        <button
          type="button"
          disabled={saving || !watchUrl.trim()}
          onClick={addWatcher}
          class="btn-primary rounded-full"
        >
          {t("watchers_add_btn")}
        </button>

        {bundles.length > 0 && (
          <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">
              {lang === "en" ? "Ready Channel Bundles (1-Click)" : "پکیج‌های آماده اتصال به کانال (۱ کلیک)"}
            </div>
            {bundles.map((bn) => (
              <div key={bn.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
                <div class="min-w-0">
                  <div class="font-bold truncate">{lang === "en" ? bn.title_en : bn.title_fa}</div>
                  <div class="text-[10px] text-[var(--text-secondary)] truncate">{bn.desc_fa}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await api.post<{ installed_count: number }>(`/api/user/watchers/bundles/${bn.id}/install`, {
                        target_chat_id: watchTargetChat.trim(),
                        auto_translate: watchTranslate,
                        require_moderation: watchModeration,
                        digest_mode: watchDigest,
                      });
                      onNotify(`✅ ${r.installed_count} فید از پکیج نصب شد!`);
                      onReloadWatchers();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="badge-accent px-2.5 py-1 rounded-full font-bold text-[10px] shrink-0"
                >
                  {lang === "en" ? "+ Install" : "+ نصب"}
                </button>
              </div>
            ))}
          </div>
        )}

        {modItems.length > 0 && (
          <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">
              {lang === "en" ? "Pending Channel Moderation" : "صف تایید ارسال به کانال"}
            </div>
            {modItems.map((m) => (
              <div key={m.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{m.title}</div>
                  <div class="text-[10px] text-[var(--text-secondary)] truncate">{m.target_chat_id} · {m.platform}</div>
                </div>
                <div class="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/user/moderation/${m.id}/decide`, { approve: true });
                      onNotify("✅ در کانال منتشر شد.");
                      onReloadWatchers();
                    }}
                    class="badge-success px-2.5 py-1 rounded-full font-bold text-[10px]"
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.post(`/api/user/moderation/${m.id}/decide`, { approve: false });
                      onReloadWatchers();
                    }}
                    class="badge-danger px-2.5 py-1 rounded-full font-bold text-[10px]"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <div class="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
            <span>{lang === "en" ? "Invite Codes" : "کدهای دعوت دسترسی"}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await api.post<{ code: string }>("/api/user/invites");
                  onNotify(`🎟 کد دعوت ساخته شد: ${res.code}`);
                  onReloadWatchers();
                } catch (err) {
                  onNotify((err as Error).message, true);
                }
              }}
              class="badge-info px-2.5 py-0.5 rounded-full text-[10px]"
            >
              {lang === "en" ? "+ New" : "+ ساخت کد"}
            </button>
          </div>
          <div class="flex gap-1.5">
            <input
              type="text"
              dir="ltr"
              value={redeemCode}
              onInput={(e) => setRedeemCode((e.target as HTMLInputElement).value)}
              placeholder="INV-XXXXXX"
              class="input-base rounded-full flex-1 py-1.5 text-xs px-3.5"
            />
            <button
              type="button"
              onClick={async () => {
                if (!redeemCode.trim()) return;
                try {
                  await api.post("/api/user/invites/redeem", { code: redeemCode.trim() });
                  setRedeemCode("");
                  onNotify("✅ کد دعوت فعال شد.");
                  onReloadMe();
                } catch (err) {
                  onNotify((err as Error).message, true);
                }
              }}
              class="btn-secondary rounded-full px-3.5 py-1.5 text-xs"
            >
              {lang === "en" ? "Redeem" : "ثبت کد"}
            </button>
          </div>
          {myInvites.slice(0, 3).map((ic) => (
            <div key={ic.code} dir="ltr" class="inset-box px-3 py-1.5 rounded-2xl flex justify-between text-[10px] font-mono">
              <span>{ic.code}</span>
              <span class="text-[var(--text-secondary)]">{ic.used_count}/{ic.max_uses}</span>
            </div>
          ))}
        </div>

        {watchers.length === 0 ? (
          <div class="text-[11px] text-[var(--text-secondary)] text-center py-1">{t("watchers_empty")}</div>
        ) : (
          <div class="space-y-1.5 pt-1">
            {watchers.map((w) => (
              <div key={w.id} class="inset-box px-3 py-2 rounded-2xl space-y-2 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="font-bold truncate">
                      {w.label} · {w.platform} ({t("watchers_every_h", { h: w.interval_hours })})
                    </div>
                    <div dir="ltr" class="text-[10px] text-[var(--text-secondary)] truncate">
                      {w.source_url}
                    </div>
                  </div>
                  <div class="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingWatcherId(editingWatcherId === w.id ? null : w.id)}
                      class="p-1.5 rounded-full badge-info"
                    >
                      <Sliders size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.del(`/api/user/watchers/${w.id}`);
                          onReloadWatchers();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="p-1.5 rounded-full badge-danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                {editingWatcherId === w.id && (
                  <div class="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[var(--border-subtle)] text-[10px]">
                    {(
                      [
                        ["ig_watch_posts", lang === "en" ? "Posts/Reels" : "پست/ریلز"],
                        ["ig_watch_stories", lang === "en" ? "Stories" : "استوری"],
                        ["ig_notify_live", lang === "en" ? "Live Alert" : "اعلان لایو 🔴"],
                        ["ig_notify_bio", lang === "en" ? "Bio Changes" : "تغییر بیو ✏️"],
                        ["ig_notify_only", lang === "en" ? "Notify Only" : "فقط اعلان 🔔"],
                      ] as const
                    ).map(([flagKey, flagLabel]) => {
                      const enabled = Boolean(w.filters?.[flagKey] ?? (flagKey !== "ig_notify_bio" && flagKey !== "ig_notify_only"));
                      return (
                        <button
                          key={flagKey}
                          type="button"
                          onClick={async () => {
                            await api.post(`/api/user/watchers/${w.id}/config`, { [flagKey]: !enabled });
                            onReloadWatchers();
                          }}
                          class={`px-2.5 py-1.5 rounded-full font-bold ${enabled ? "badge-success" : "badge-muted"}`}
                        >
                          {enabled ? "✓ " : "✕ "}
                          {flagLabel}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </AccordionGroup>

      {/* 4. Cloud Webhook & Bookmarklet */}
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

      {/* 5. Brand Assets & Watermark */}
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
                  class="p-1.5 rounded-full badge-danger"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>
        ))}
      </AccordionGroup>

      {/* 6. Channel Bridges */}
      <AccordionGroup
        title={t("bridge_title")}
        badge={`${bridges.length}`}
        color="blue"
        icon={Send}
        open={openGroup === "bridge"}
        onToggle={() => onToggleGroup("bridge")}
      >
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            dir="ltr"
            value={brSrc}
            onInput={(e) => setBrSrc((e.target as HTMLInputElement).value)}
            placeholder="@source_channel"
            class="input-base rounded-2xl"
          />
          <input
            type="text"
            dir="ltr"
            value={brDst}
            onInput={(e) => setBrDst((e.target as HTMLInputElement).value)}
            placeholder="@target_channel"
            class="input-base rounded-2xl"
          />
        </div>
        <input
          type="text"
          value={brTpl}
          onInput={(e) => setBrTpl((e.target as HTMLInputElement).value)}
          placeholder="{title}\n📢 @target_channel"
          class="input-base rounded-2xl"
        />
        <button
          type="button"
          disabled={saving || !brSrc.trim() || !brDst.trim()}
          onClick={async () => {
            setSaving(true);
            try {
              await api.post("/api/user/bridges", {
                source_chat_id: brSrc.trim(),
                target_chat_id: brDst.trim(),
                caption_template: brTpl.trim(),
                strip_links: true,
              });
              setBrSrc("");
              setBrDst("");
              setBrTpl("");
              onNotify("✅ پل اتصال کانال ساخته شد!");
              onReloadWatchers();
            } catch (err) {
              onNotify((err as Error).message, true);
            } finally {
              setSaving(false);
            }
          }}
          class="btn-primary rounded-full"
        >
          + اتصال کانال مبدا به مقصد
        </button>
        {bridges.map((b) => (
          <div key={b.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-xs">
            <div class="min-w-0 flex-1">
              <div class="font-bold truncate" dir="ltr">
                {b.source_chat_id} → {b.target_chat_id}
              </div>
              <div class="text-[10px] text-[var(--text-secondary)]">
                {b.forwarded_count} فوروارد · {b.is_active ? "فعال" : "متوقف"}
              </div>
            </div>
            <div class="flex gap-1 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await api.post(`/api/user/bridges/${b.id}/toggle`);
                  onReloadWatchers();
                }}
                class={`px-2.5 py-1 rounded-full text-[10px] font-bold ${b.is_active ? "badge-success" : "badge-muted"}`}
              >
                {b.is_active ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.del(`/api/user/bridges/${b.id}`);
                  onReloadWatchers();
                }}
                class="p-1.5 rounded-full badge-danger"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}
      </AccordionGroup>

      {/* 7. Group Policies */}
      <AccordionGroup
        title={t("group_policy_title")}
        badge={`${groups.length}`}
        color="violet"
        icon={Users}
        open={openGroup === "groups"}
        onToggle={() => onToggleGroup("groups")}
      >
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            dir="ltr"
            value={grpChatId}
            onInput={(e) => setGrpChatId((e.target as HTMLInputElement).value)}
            placeholder="-100123456789"
            class="input-base rounded-2xl"
          />
          <input
            type="number"
            value={grpMaxMb}
            onInput={(e) => setGrpMaxMb((e.target as HTMLInputElement).value)}
            placeholder="Max MB"
            class="input-base rounded-2xl"
          />
        </div>
        <input
          type="text"
          dir="ltr"
          value={grpAllowed}
          onInput={(e) => setGrpAllowed((e.target as HTMLInputElement).value)}
          placeholder="instagram,youtube (خالی = همه)"
          class="input-base rounded-2xl"
        />
        <IosToggleRow
          title={lang === "en" ? "VIP members only in this group" : "فقط اعضای VIP اجازه دانلود در گروه داشته باشند"}
          checked={grpVipOnly}
          onToggle={() => setGrpVipOnly((v) => !v)}
        />
        <button
          type="button"
          disabled={saving || !grpChatId.trim()}
          onClick={async () => {
            setSaving(true);
            try {
              await api.post("/api/user/groups", {
                chat_id: grpChatId.trim(),
                allowed_platforms: grpAllowed
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
                max_file_mb: Number(grpMaxMb || 100),
                vip_only: grpVipOnly,
              });
              onNotify("✅ قوانین گروه ذخیره شد!");
              onReloadWatchers();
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
        {groups.map((g) => (
          <div key={g.chat_id} class="inset-box px-3 py-2 rounded-2xl text-xs flex items-center justify-between">
            <span class="font-bold" dir="ltr">{g.chat_id}</span>
            <span class="text-[10px] text-[var(--text-secondary)]">
              {g.vip_only ? "VIP Only · " : ""}
              {g.max_file_mb}MB · {g.allowed_platforms.length ? g.allowed_platforms.join(",") : "All"}
            </span>
          </div>
        ))}
      </AccordionGroup>
    </div>
  );
}

import { useState } from "preact/hooks";
import { Check, Clock, Minus, Sliders, Trash2 } from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type {
  AccessInviteItem,
  ChannelBundleItem,
  PendingModerationItem,
  WatchSubscriptionItem,
} from "../../../types";
import { IosToggleRow } from "../SettingControls";

interface Props {
  lang: Lang;
  open: boolean;
  onToggle: () => void;
  watchers: WatchSubscriptionItem[];
  bundles: ChannelBundleItem[];
  modItems: PendingModerationItem[];
  myInvites: AccessInviteItem[];
  onReloadWatchers: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function WatchersPanel({
  lang,
  open,
  onToggle,
  watchers,
  bundles,
  modItems,
  myInvites,
  onReloadWatchers,
  onReloadMe,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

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

  const watcherFlags: [string, boolean, (next: boolean) => void][] = [
    [lang === "en" ? "Moderation Queue" : "تایید قبل ارسال", watchModeration, setWatchModeration],
    [lang === "en" ? "AI Translate" : "ترجمه هوشمند", watchTranslate, setWatchTranslate],
    [lang === "en" ? "Daily Digest" : "خلاصه روزانه", watchDigest, setWatchDigest],
    [lang === "en" ? "Media Only" : "فقط رسانه", watchMediaOnly, setWatchMediaOnly],
    [lang === "en" ? "IG Stories" : "استوری اینستا", watchIgStories, setWatchIgStories],
    [lang === "en" ? "IG Live Alert" : "اعلان لایو", watchIgLive, setWatchIgLive],
  ];

  return (
    <AccordionGroup
      title={t("watchers_title")}
      badge={`${watchers.length} ${lang === "en" ? "active" : "فعال"}`}
      badgeTone={watchers.length > 0 ? "success" : "muted"}
      color="cyan"
      icon={Clock}
      open={open}
      onToggle={onToggle}
    >
      <p class="text-[11px] text-[var(--text-secondary)]">{t("watchers_desc")}</p>

      <div class="inset-box p-3 rounded-2xl space-y-2">
        <div class="text-[11px] font-bold text-[var(--accent)]">{t("automation_add_form")}</div>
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
          placeholder={t("watcher_target_ph")}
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
              class={`px-2.5 py-2 rounded-2xl text-[11px] font-bold flex items-center justify-between gap-1.5 transition ${
                val ? "badge-accent border border-[var(--accent)]" : "inset-box text-[var(--text-secondary)]"
              }`}
            >
              <span class="truncate">{label}</span>
              {val ? <Check size={12} class="shrink-0" /> : <Minus size={12} class="shrink-0 opacity-60" />}
            </button>
          ))}
        </div>
        <IosToggleRow
          title={t("watcher_notify_only")}
          checked={watchIgNotifyOnly}
          onToggle={() => setWatchIgNotifyOnly((v) => !v)}
        />
        <input
          type="text"
          value={watchCustomAlert}
          onInput={(e) => setWatchCustomAlert((e.target as HTMLInputElement).value)}
          placeholder={t("watcher_custom_alert_ph")}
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
      </div>

      {bundles.length > 0 && (
        <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
          <div class="text-[11px] font-bold text-[var(--text-secondary)]">
            {lang === "en" ? "Ready Channel Bundles (1-Click)" : "پکیج‌های آماده اتصال به کانال (1 کلیک)"}
          </div>
          {bundles.map((bn) => (
            <div key={bn.id} class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2 text-[11px]">
              <div class="min-w-0">
                <div class="font-bold truncate">{lang === "en" ? bn.title_en : bn.title_fa}</div>
                <div class="text-[10px] text-[var(--text-secondary)] truncate">{lang === "en" ? bn.title_en : bn.desc_fa}</div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    const r = await api.post<{ installed_count: number }>(`/api/user/watchers/bundles/${bn.id}/install`, {
                      target_chat_id: watchTargetChat.trim(),
                      auto_translate: watchTranslate,
                      require_moderation: watchModeration,
                      digest_mode: watchDigest,
                    });
                    onNotify(
                      lang === "en"
                        ? `✅ Installed ${r.installed_count} feeds!`
                        : `✅ ${r.installed_count} فید از پکیج نصب شد!`,
                    );
                    onReloadWatchers();
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setSaving(false);
                  }
                }}
                class="badge-accent px-2.5 py-1 rounded-full font-bold text-[10px] shrink-0 disabled:opacity-50"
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
                <div class="text-[10px] text-[var(--text-secondary)] truncate">
                  {m.target_chat_id} · {m.platform}
                </div>
              </div>
              <div class="flex gap-1 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  aria-label={lang === "en" ? "Approve" : "تایید"}
                  onClick={async () => {
                    if (saving) return;
                    setSaving(true);
                    try {
                      await api.post(`/api/user/moderation/${m.id}/decide`, { approve: true });
                      onNotify(lang === "en" ? "✅ Published to channel." : "✅ در کانال منتشر شد.");
                      onReloadWatchers();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  class="w-7 h-7 rounded-full badge-success font-bold text-[10px] flex items-center justify-center"
                >
                  ✓
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-label={lang === "en" ? "Reject" : "رد"}
                  onClick={async () => {
                    if (saving) return;
                    setSaving(true);
                    try {
                      await api.post(`/api/user/moderation/${m.id}/decide`, { approve: false });
                      onReloadWatchers();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  class="w-7 h-7 rounded-full badge-danger font-bold text-[10px] flex items-center justify-center"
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
            disabled={saving}
            onClick={async () => {
              if (saving) return;
              setSaving(true);
              try {
                const res = await api.post<{ code: string }>("/api/user/invites");
                onNotify(lang === "en" ? `🎟 Invite created: ${res.code}` : `🎟 کد دعوت ساخته شد: ${res.code}`);
                onReloadWatchers();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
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
            disabled={saving || !redeemCode.trim()}
            onClick={async () => {
              if (!redeemCode.trim() || saving) return;
              setSaving(true);
              try {
                await api.post("/api/user/invites/redeem", { code: redeemCode.trim() });
                setRedeemCode("");
                onNotify(lang === "en" ? "✅ Invite code activated." : "✅ کد دعوت فعال شد.");
                onReloadMe();
              } catch (err) {
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-secondary rounded-full px-3.5 py-1.5 text-xs"
          >
            {lang === "en" ? "Redeem" : "ثبت کد"}
          </button>
        </div>
        {myInvites.map((ic) => (
          <button
            key={ic.code}
            type="button"
            dir="ltr"
            onClick={async () => {
              await navigator.clipboard.writeText(ic.code).catch(() => {});
              hapticImpact("light");
              onNotify(t("copied_toast"));
            }}
            class="w-full inset-box px-3 py-1.5 rounded-2xl flex justify-between text-[10px] font-mono"
          >
            <span>{ic.code}</span>
            <span class="text-[var(--text-secondary)] tabular-nums">
              {ic.used_count}/{ic.max_uses}
            </span>
          </button>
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
                <div class="flex gap-1.5 shrink-0">
                  {w.platform === "instagram" && (
                    <button
                      type="button"
                      aria-label={lang === "en" ? "Watcher filters" : "فیلتر دیده‌بان"}
                      onClick={() => setEditingWatcherId(editingWatcherId === w.id ? null : w.id)}
                      class="w-8 h-8 rounded-full badge-info flex items-center justify-center"
                    >
                      <Sliders size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={lang === "en" ? "Delete watcher" : "حذف دیده‌بان"}
                    onClick={async () => {
                      if (saving) return;
                      setSaving(true);
                      try {
                        await api.del(`/api/user/watchers/${w.id}`);
                        onReloadWatchers();
                      } catch (err) {
                        onNotify((err as Error).message, true);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    class="w-8 h-8 rounded-full badge-danger flex items-center justify-center"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              {editingWatcherId === w.id && w.platform === "instagram" && (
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
                        disabled={saving}
                        onClick={async () => {
                          if (saving) return;
                          setSaving(true);
                          try {
                            await api.post(`/api/user/watchers/${w.id}/config`, { [flagKey]: !enabled });
                            onReloadWatchers();
                          } catch (err) {
                            onNotify((err as Error).message, true);
                          } finally {
                            setSaving(false);
                          }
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
  );
}

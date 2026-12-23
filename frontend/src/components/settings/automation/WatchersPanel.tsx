import { useState } from "preact/hooks";
import {
  BellRing,
  Check,
  ChevronDown,
  CircleDashed,
  ClipboardPaste,
  Clock,
  Filter,
  Image,
  Languages,
  Link2,
  Loader2,
  Newspaper,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { PlatformBrandTile } from "../../PlatformThumb";
import { FieldLabel } from "../../FieldLabel";
import { SegmentedBar } from "../SettingControls";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type {
  AccessInviteItem,
  PendingModerationItem,
  WatchSubscriptionItem,
} from "../../../types";
import { IosToggleRow } from "../SettingControls";
import { copyWithToast } from "../../../lib/clipboard";

interface Props {
  lang: Lang;
  open: boolean;
  onToggle: () => void;
  watchers: WatchSubscriptionItem[];
  modItems: PendingModerationItem[];
  myInvites: AccessInviteItem[];
  onReloadWatchers: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface FlagOption {
  key: string;
  label: string;
  icon: LucideIcon;
  value: boolean;
  onToggle: () => void;
}

export function WatchersPanel({
  lang,
  open,
  onToggle,
  watchers,
  modItems,
  myInvites,
  onReloadWatchers,
  onReloadMe,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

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

  const advancedCount = [
    Boolean(watchTargetChat.trim()),
    Boolean(watchKeyword.trim()),
    Boolean(watchMinSec.trim()),
    watchIgNotifyOnly,
    Boolean(watchCustomAlert.trim()),
  ].filter(Boolean).length;

  async function pasteUrl() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        setWatchUrl(text);
        hapticImpact("light");
      }
    } catch {
      onNotify(lang === "en" ? "Clipboard access blocked." : "دسترسی به کلیپ‌بورد مسدود است.", true);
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
      setWatchIgNotifyOnly(false);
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

  const flagOptions: FlagOption[] = [
    {
      key: "mod",
      label: lang === "en" ? "Moderation" : "تایید قبل ارسال",
      icon: ShieldCheck,
      value: watchModeration,
      onToggle: () => setWatchModeration((v) => !v),
    },
    {
      key: "translate",
      label: lang === "en" ? "AI Translate" : "ترجمه هوشمند",
      icon: Languages,
      value: watchTranslate,
      onToggle: () => setWatchTranslate((v) => !v),
    },
    {
      key: "digest",
      label: lang === "en" ? "Daily Digest" : "خلاصه روزانه",
      icon: Newspaper,
      value: watchDigest,
      onToggle: () => setWatchDigest((v) => !v),
    },
    {
      key: "media",
      label: lang === "en" ? "Media Only" : "فقط رسانه",
      icon: Image,
      value: watchMediaOnly,
      onToggle: () => setWatchMediaOnly((v) => !v),
    },
    {
      key: "stories",
      label: lang === "en" ? "IG Stories" : "استوری اینستا",
      icon: CircleDashed,
      value: watchIgStories,
      onToggle: () => setWatchIgStories((v) => !v),
    },
    {
      key: "live",
      label: lang === "en" ? "Live Alert" : "اعلان لایو",
      icon: Radio,
      value: watchIgLive,
      onToggle: () => setWatchIgLive((v) => !v),
    },
  ];

  const activeFlagsCount = flagOptions.filter((f) => f.value).length;

  return (
    <AccordionGroup
      title={t("watchers_title")}
      subtitle={lang === "en" ? "Auto-download & alerts" : "پایش، دانلود خودکار و اعلان لایو"}
      badge={`${watchers.length} ${lang === "en" ? "active" : "فعال"}`}
      badgeTone={watchers.length > 0 ? "success" : "muted"}
      color="cyan"
      icon={Clock}
      open={open}
      onToggle={onToggle}
    >
      <p class="text-meta leading-relaxed text-secondary px-0.5">
        {t("watchers_desc")}
      </p>

      {/* Modern Add Watcher Form */}
      <div class="space-y-3 pt-1">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-body font-extrabold text-primary">
            <Sparkles size={14} class="text-accent shrink-0" />
            <span>{t("automation_add_form")}</span>
          </div>
          {activeFlagsCount > 0 && (
            <span class="px-2 py-0.5 rounded-full badge-accent text-badge font-bold tabular-nums">
              {activeFlagsCount} {lang === "en" ? "enabled" : "گزینه فعال"}
            </span>
          )}
        </div>

        {/* Source URL with Paste Button */}
        <div class="space-y-1.5">
          <FieldLabel label={lang === "en" ? "Source Link" : "لینک منبع"} inline />
          <div class="input-shell px-2.5 py-2 flex items-center gap-2">
            <Link2 size={15} class="text-accent shrink-0" />
            <input
              type="url"
              dir={watchUrl ? "ltr" : undefined}
              value={watchUrl}
              onInput={(e) => setWatchUrl((e.target as HTMLInputElement).value)}
              placeholder={t("watchers_url_ph")}
              class="input-shell-field"
            />
            <button
              type="button"
              onClick={pasteUrl}
              aria-label={lang === "en" ? "Paste URL" : "چسباندن لینک"}
              class="p-1.5 rounded-xl badge-muted text-secondary hover:text-accent shrink-0 transition active:scale-90"
            >
              <ClipboardPaste size={13} />
            </button>
          </div>
        </div>

        {/* Optional Title */}
        <div class="space-y-1.5">
          <FieldLabel
            label={lang === "en" ? "Custom Title" : "عنوان دلخواه"}
            optional
            optionalText={lang === "en" ? "Optional" : "اختیاری"}
          />
          <div class="input-shell px-2.5 py-2 flex items-center gap-2">
            <Tag size={14} class="text-secondary shrink-0" />
            <input
              type="text"
              value={watchLabel}
              onInput={(e) => setWatchLabel((e.target as HTMLInputElement).value)}
              placeholder={lang === "en" ? "e.g. Tech News Page" : "مثلاً: پیج اخبار تکنولوژی"}
              class="input-shell-field"
            />
          </div>
        </div>

        {/* Interval Segmented Control (zero text truncation) */}
        <div class="space-y-1.5">
          <div class="flex items-center gap-1.5 text-meta font-bold text-secondary px-0.5">
            <Clock size={12} class="shrink-0" />
            <span>{lang === "en" ? "Check Interval" : "بازه بررسی خودکار"}</span>
          </div>
          <SegmentedBar
            options={[6, 12, 24].map((h) => ({ id: String(h), label: t("watchers_every_h", { h }) }))}
            value={String(watchInterval)}
            onChange={(next) => setWatchInterval(Number(next))}
          />
        </div>

        {/* Smart Behavior Chips */}
        <div class="space-y-1.5">
          <div class="text-meta font-bold text-secondary px-0.5">
            {lang === "en" ? "Smart Options" : "قابلیت‌های هوشمند"}
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            {flagOptions.map(({ key, label, icon: Icon, value, onToggle: toggleFlag }) => (
              <button
                key={key}
                type="button"
                aria-pressed={value}
                onClick={() => {
                  hapticImpact("light");
                  toggleFlag();
                }}
                class={`px-2.5 py-2.5 rounded-2xl text-meta font-bold flex items-center justify-between gap-1.5 transition active:scale-[0.98] ${
                  value
                    ? "badge-accent border border-accent"
                    : "inset-box text-secondary"
                }`}
              >
                <span class="flex items-center gap-1.5 min-w-0">
                  <Icon size={13} class="shrink-0" />
                  <span class="truncate">{label}</span>
                </span>
                <span
                  class={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition ${
                    value
                      ? "bg-accent-solid text-on-accent"
                      : "bg-gauge-track text-transparent"
                  }`}
                >
                  <Check size={10} strokeWidth={3} />
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Collapsible Advanced Filters & Target Channel */}
        <div class="border-t border-subtle pt-2">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => {
              hapticImpact("light");
              setAdvancedOpen((prev) => !prev);
            }}
            class="w-full flex items-center justify-between gap-2 px-1 py-1 text-meta font-bold text-secondary hover:text-primary transition"
          >
            <span class="flex items-center gap-1.5">
              <Filter size={12} class="text-accent shrink-0" />
              <span>{lang === "en" ? "Advanced Filters & Channel" : "تنظیمات پیشرفته، فیلتر و کانال مقصد"}</span>
              {advancedCount > 0 && (
                <span class="px-1.5 py-0.5 rounded-full badge-success text-badge font-bold tabular-nums">
                  {advancedCount}
                </span>
              )}
            </span>
            <ChevronDown
              size={14}
              class={`shrink-0 transition-transform duration-200 ${advancedOpen ? "rotate-180" : ""}`}
            />
          </button>

          {advancedOpen && (
            <div class="space-y-2.5 pt-2 anim-pop">
              {/* Target Channel */}
              <div class="space-y-1">
                <div class="flex items-center justify-between gap-2 px-0.5">
                  <label class="text-meta font-bold text-secondary flex items-center gap-1">
                    <Send size={11} class="shrink-0" />
                    <span>{lang === "en" ? "Target Channel" : "کانال مقصد"}</span>
                  </label>
                  <span class="pill-meta">
                    {lang === "en" ? "Optional" : "اختیاری"}
                  </span>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={watchTargetChat}
                  onInput={(e) => setWatchTargetChat((e.target as HTMLInputElement).value)}
                  placeholder="@mychannel"
                  class="input-base text-body text-left"
                />
              </div>

              {/* Keyword + Min Duration with proper labels */}
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1 min-w-0">
                  <label class="text-meta font-bold text-secondary px-0.5 block truncate">
                    {lang === "en" ? "Keyword Filter" : "کلمه کلیدی فیلتر"}
                  </label>
                  <input
                    type="text"
                    value={watchKeyword}
                    onInput={(e) => setWatchKeyword((e.target as HTMLInputElement).value)}
                    placeholder={lang === "en" ? "Optional" : "اختیاری"}
                    class="input-base text-body"
                  />
                </div>
                <div class="space-y-1 min-w-0">
                  <label class="text-meta font-bold text-secondary px-0.5 block truncate">
                    {lang === "en" ? "Min Duration (s)" : "حداقل مدت (ثانیه)"}
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={watchMinSec}
                    onInput={(e) => setWatchMinSec((e.target as HTMLInputElement).value)}
                    placeholder="0"
                    class="input-base text-body tabular-nums"
                  />
                </div>
              </div>

              {/* Notify Only + Custom Alert Message */}
              <div class="border-t border-subtle pt-1 space-y-2">
                <IosToggleRow
                  flat
                  title={t("watcher_notify_only")}
                  checked={watchIgNotifyOnly}
                  onToggle={() => setWatchIgNotifyOnly((v) => !v)}
                  icon={BellRing}
                  color="amber"
                />
                <div class="px-0.5 space-y-1.5">
                  <FieldLabel
                    label={lang === "en" ? "Custom Alert Text" : "متن اعلان اختصاصی"}
                    optional
                    optionalText={lang === "en" ? "Optional" : "اختیاری"}
                  />
                  <input
                    type="text"
                    value={watchCustomAlert}
                    onInput={(e) => setWatchCustomAlert((e.target as HTMLInputElement).value)}
                    placeholder={lang === "en" ? "Custom alert header..." : "متن اعلان دلخواه..."}
                    class="input-base text-body"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Primary Submit Button */}
        <button
          type="button"
          disabled={saving || !watchUrl.trim()}
          onClick={addWatcher}
          class="btn-teal-action w-full py-2.5"
        >
          {saving ? <Loader2 size={14} class="animate-spin" /> : <Plus size={15} strokeWidth={2.6} />}
          <span>{t("watchers_add_btn")}</span>
        </button>
      </div>

      {/* Pending Moderation Queue */}
      {modItems.length > 0 && (
        <div class="space-y-1.5 pt-2 border-t border-subtle">
          <div class="flex items-center gap-1.5 text-meta font-bold text-secondary px-0.5">
            <ShieldCheck size={13} class="text-status-warning shrink-0" />
            <span>{lang === "en" ? "Pending Channel Moderation" : "صف تایید ارسال به کانال"}</span>
          </div>
          {modItems.map((m) => (
            <div key={m.id} class="inset-box px-3 py-2.5 flex items-center justify-between gap-2 text-meta">
              <div class="flex items-center gap-2 min-w-0 flex-1">
                <PlatformBrandTile platform={m.platform} sizeClass="w-7 h-7" radiusClass="rounded-xl" iconSize={14} />
                <div class="min-w-0 flex-1">
                  <div class="font-bold truncate">{m.title}</div>
                  <div dir="ltr" class="text-badge text-secondary truncate text-start">
                    {m.target_chat_id} · {m.platform}
                  </div>
                </div>
              </div>
              <div class="flex gap-1.5 shrink-0">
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
                  class="btn-icon-sm badge-success"
                >
                  <Check size={13} strokeWidth={2.5} />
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
                  class="btn-icon-sm badge-danger"
                >
                  <X size={13} strokeWidth={2.5} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Invite Codes */}
      <div class="space-y-2 pt-2 border-t border-subtle">
        <div class="flex items-center justify-between text-meta font-bold text-secondary px-0.5">
          <span class="flex items-center gap-1.5">
            <Ticket size={13} class="text-accent shrink-0" />
            <span>{lang === "en" ? "Invite Codes" : "کدهای دعوت دسترسی"}</span>
          </span>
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
            class="badge-info px-2.5 py-1 rounded-full text-badge font-bold flex items-center gap-1"
          >
            <Plus size={11} />
            <span>{lang === "en" ? "New" : "ساخت کد"}</span>
          </button>
        </div>
        <div class="flex gap-1.5">
          <input
            type="text"
            dir="ltr"
            value={redeemCode}
            onInput={(e) => setRedeemCode((e.target as HTMLInputElement).value)}
            placeholder="INV-XXXXXX"
            class="input-base rounded-full flex-1 py-2 text-body px-3.5 font-mono"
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
            class="btn-secondary px-4 py-2 shrink-0"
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
              await copyWithToast(ic.code, onNotify, t("copied_toast"));
            }}
            class="w-full inset-box px-3 py-2 flex items-center justify-between text-meta font-mono"
          >
            <span class="font-bold">{ic.code}</span>
            <span class="badge-muted px-2 py-0.5 rounded-full text-badge font-bold tabular-nums">
              {ic.used_count}/{ic.max_uses}
            </span>
          </button>
        ))}
      </div>

      {/* Active Watchers List */}
      {watchers.length === 0 ? (
        <div class="inset-box px-3 py-4 text-center space-y-1">
          <Clock size={18} class="mx-auto text-secondary opacity-60" />
          <div class="text-meta font-bold text-secondary">{t("watchers_empty")}</div>
        </div>
      ) : (
        <div class="space-y-2 pt-1">
          {watchers.map((w) => (
            <div key={w.id} class="inset-box px-3 py-2.5 space-y-2 text-body">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                  <PlatformBrandTile platform={w.platform} sizeClass="w-8 h-8" radiusClass="rounded-xl" iconSize={16} />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="font-bold truncate">{w.label}</span>
                      <span class="px-1.5 py-0.5 rounded-full badge-muted text-badge font-bold shrink-0 tabular-nums">
                        {t("watchers_every_h", { h: w.interval_hours })}
                      </span>
                    </div>
                    <div dir="ltr" class="text-badge text-secondary truncate text-start mt-0.5">
                      {w.source_url}
                    </div>
                  </div>
                </div>
                <div class="flex gap-1.5 shrink-0">
                  {w.platform === "instagram" && (
                    <button
                      type="button"
                      aria-label={lang === "en" ? "Watcher filters" : "فیلتر دیده‌بان"}
                      onClick={() => setEditingWatcherId(editingWatcherId === w.id ? null : w.id)}
                      class="btn-icon badge-info"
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
                    class="btn-icon badge-danger"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              {editingWatcherId === w.id && w.platform === "instagram" && (
                <div class="grid grid-cols-2 gap-1.5 pt-2 border-t border-subtle text-meta">
                  {(
                    [
                      ["ig_watch_posts", lang === "en" ? "Posts/Reels" : "پست/ریلز"],
                      ["ig_watch_stories", lang === "en" ? "Stories" : "استوری"],
                      ["ig_notify_live", lang === "en" ? "Live Alert" : "اعلان لایو"],
                      ["ig_notify_bio", lang === "en" ? "Bio Changes" : "تغییر بیو"],
                      ["ig_notify_only", lang === "en" ? "Notify Only" : "فقط اعلان"],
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
                        class={`px-2.5 py-1.5 rounded-full font-bold flex items-center justify-center gap-1 ${
                          enabled ? "badge-success" : "badge-muted"
                        }`}
                      >
                        {enabled ? <Check size={11} strokeWidth={2.5} /> : <X size={11} strokeWidth={2.5} />}
                        <span>{flagLabel}</span>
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

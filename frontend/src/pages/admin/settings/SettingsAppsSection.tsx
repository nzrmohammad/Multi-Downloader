import { useState } from "preact/hooks";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Globe,
  Image,
  Plus,
  Trash2,
  Tv,
  Upload,
} from "lucide-preact";
import { AccordionGroup } from "../../../components/AccordionGroup";
import { IosToggleRow } from "../../../components/settings/SettingControls";
import { api } from "../../../lib/api";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { AdminStoreSettings, TelegramProxyItem, VisualTutorialItem } from "../../../types";

export type AppsBoxId = "channel" | "tutorials" | "proxies";

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  openBox: AppsBoxId | null;
  onToggleBox: (id: AppsBoxId) => void;
  matchesSearch: (keywords: string) => boolean;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SettingsAppsSection({
  settings,
  onPatch,
  openBox,
  onToggleBox,
  matchesSearch,
  onNotify,
}: Props) {
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [proxyTitle, setProxyTitle] = useState("");
  const [proxyUrl, setProxyUrl] = useState("");
  const [copiedProxyId, setCopiedProxyId] = useState<string | null>(null);

  const tutorials = settings.visual_tutorials || [];
  const proxies = settings.telegram_proxies || [];

  function addTutorial() {
    hapticImpact("light");
    const nextItem: VisualTutorialItem = {
      id: `tut_${Date.now().toString(36)}`,
      title: "",
      tag: "",
      description: "",
      image_url: "",
      active: true,
    };
    onPatch({ visual_tutorials: [...tutorials, nextItem] });
  }

  function updateTutorial(index: number, patch: Partial<VisualTutorialItem>) {
    const next = [...tutorials];
    next[index] = { ...next[index], ...patch };
    onPatch({ visual_tutorials: next });
  }

  function moveTutorial(index: number, delta: -1 | 1) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= tutorials.length) return;
    const next = [...tutorials];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);
    onPatch({ visual_tutorials: next });
  }

  async function removeTutorial(index: number) {
    const item = tutorials[index];
    if (item?.image_url) {
      await api.post("/api/admin/settings/delete-media", { url: item.image_url }).catch(() => {});
    }
    const next = tutorials.filter((_, idx) => idx !== index);
    onPatch({ visual_tutorials: next });
  }

  async function uploadTutorialImage(index: number, file: File) {
    const item = tutorials[index];
    if (!item) return;
    setUploadingId(item.id);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.upload<{ url: string }>("/api/admin/settings/upload-media", fd);
      if (item.image_url && item.image_url !== res.url) {
        await api.post("/api/admin/settings/delete-media", { url: item.image_url }).catch(() => {});
      }
      updateTutorial(index, { image_url: res.url });
      hapticNotify("success");
      onNotify("✅ تصویر آموزش به WebP تبدیل و آپلود شد.");
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setUploadingId(null);
    }
  }

  function addProxy() {
    const cleanUrl = proxyUrl.trim();
    if (!cleanUrl) return;
    if (!/^(https:\/\/t\.me\/proxy\?|tg:\/\/proxy\?)/i.test(cleanUrl)) {
      onNotify("لینک پروکسی باید با https://t.me/proxy? یا tg://proxy? شروع شود.", true);
      return;
    }
    hapticImpact("light");
    const nextItem: TelegramProxyItem = {
      id: `px_${Date.now().toString(36)}`,
      title: proxyTitle.trim() || `پروکسی ${proxies.length + 1}`,
      url: cleanUrl,
      active: true,
    };
    onPatch({ telegram_proxies: [...proxies, nextItem] });
    setProxyTitle("");
    setProxyUrl("");
  }

  function updateProxy(index: number, patch: Partial<TelegramProxyItem>) {
    const next = [...proxies];
    next[index] = { ...next[index], ...patch };
    onPatch({ telegram_proxies: next });
  }

  return (
    <div class="space-y-3">
      {/* 1. Tutorial & Video Guides Channel */}
      {matchesSearch("کانال آموزش ویدیو راهنما دانلود یوتیوب اینستاگرام tutorial channel") && (
        <AccordionGroup
          title="کانال آموزش استفاده از ربات"
          subtitle="لینک کانال رسمی ویدیوها و نکات دانلود برای نمایش به کاربران"
          badge={settings.tutorial_channel_url ? "متصل" : "اختیاری"}
          badgeTone={settings.tutorial_channel_url ? "success" : "muted"}
          color="cyan"
          icon={Tv}
          open={openBox === "channel"}
          onToggle={() => onToggleBox("channel")}
        >
          <div class="space-y-2.5 text-xs">
            <label class="text-[11px] font-semibold text-[var(--text-secondary)] block">
              لینک یا آیدی کانال آموزش:
            </label>
            <input
              type="text"
              dir="ltr"
              value={settings.tutorial_channel_url}
              onInput={(e) => onPatch({ tutorial_channel_url: (e.target as HTMLInputElement).value })}
              placeholder="https://t.me/MediaPulseGuides"
              class="input-base py-2 text-xs font-mono"
            />
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              در صورت تنظیم، دکمه «مشاهده کانال آموزش» در بخش راهنمای حساب کاربری مینی‌اپ نمایش داده می‌شود.
            </p>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Step-by-Step Visual Tutorials */}
      {matchesSearch("آموزش تصویری گام به گام webp آپلود راهنما عکس tutorial") && (
        <AccordionGroup
          title="آموزش‌های تصویری گام‌به‌گام"
          subtitle="کارت‌های راهنمای تصویری (دانلود خصوصی، کیفیت 4K، استوری و...)"
          badge={`${tutorials.length} آموزش`}
          badgeTone={tutorials.length > 0 ? "accent" : "muted"}
          color="blue"
          icon={BookOpen}
          open={openBox === "tutorials"}
          onToggle={() => onToggleBox("tutorials")}
        >
          <div class="space-y-3 text-xs">
            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              تصاویر آپلودشده به‌صورت خودکار به WebP کم‌حجم تبدیل و در بخش راهنمای مینی‌اپ نمایش داده می‌شوند.
            </p>

            <div class="flex justify-end">
              <button
                type="button"
                onClick={addTutorial}
                class="btn-primary w-auto px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5"
              >
                <Plus size={14} />
                <span>آموزش جدید</span>
              </button>
            </div>

            {tutorials.length === 0 ? (
              <div class="inset-box p-4 text-center text-[11px] text-[var(--text-secondary)]">
                هنوز آموزش تصویری ثبت نشده است. با دکمه «آموزش جدید» شروع کنید.
              </div>
            ) : (
              <div class="space-y-2.5">
                {tutorials.map((tut, idx) => (
                  <div key={tut.id} class="inset-box p-3 space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="badge-accent px-2 py-0.5 rounded-lg text-[10px] font-bold">
                        مرحله {idx + 1}
                      </span>
                      <div class="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveTutorial(idx, -1)}
                          disabled={idx === 0}
                          class="inset-box p-1.5 rounded-lg disabled:opacity-35"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveTutorial(idx, 1)}
                          disabled={idx === tutorials.length - 1}
                          class="inset-box p-1.5 rounded-lg disabled:opacity-35"
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeTutorial(idx)}
                          class="badge-danger p-1.5 rounded-lg"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div class="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={tut.title}
                        onInput={(e) => updateTutorial(idx, { title: (e.target as HTMLInputElement).value })}
                        placeholder="عنوان آموزش (مثلاً دانلود از یوتیوب)"
                        class="input-base py-1.5 text-xs col-span-2"
                      />
                      <input
                        type="text"
                        value={tut.tag}
                        onInput={(e) => updateTutorial(idx, { tag: (e.target as HTMLInputElement).value })}
                        placeholder="برچسب (YouTube)"
                        class="input-base py-1.5 text-xs"
                      />
                    </div>

                    <textarea
                      rows={2}
                      value={tut.description}
                      onInput={(e) => updateTutorial(idx, { description: (e.target as HTMLTextAreaElement).value })}
                      placeholder="توضیحات گام‌به‌گام..."
                      class="input-base py-1.5 text-xs resize-y"
                    />

                    <div class="flex items-center gap-3">
                      <div class="w-16 h-16 rounded-xl glass-card flex items-center justify-center overflow-hidden shrink-0">
                        {tut.image_url ? (
                          <img src={tut.image_url} alt={tut.title || "Tutorial"} class="w-full h-full object-cover" />
                        ) : (
                          <Image size={20} class="text-[var(--text-secondary)]" />
                        )}
                      </div>
                      <div class="flex-1 space-y-1.5">
                        <label class="btn-secondary w-auto px-3 py-1.5 rounded-xl text-[11px] cursor-pointer inline-flex items-center gap-1.5">
                          <Upload size={12} />
                          <span>{uploadingId === tut.id ? "در حال آپلود..." : "آپلود تصویر (WebP)"}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            class="hidden"
                            onChange={(e) => {
                              const f = (e.target as HTMLInputElement).files?.[0];
                              if (f) uploadTutorialImage(idx, f);
                            }}
                          />
                        </label>
                        {tut.image_url && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api
                                .post("/api/admin/settings/delete-media", { url: tut.image_url })
                                .catch(() => {});
                              updateTutorial(idx, { image_url: "" });
                            }}
                            class="badge-danger px-2.5 py-1 rounded-lg text-[10px] font-bold ms-2"
                          >
                            حذف تصویر
                          </button>
                        )}
                      </div>
                    </div>

                    <IosToggleRow
                      flat
                      title="نمایش به کاربران"
                      checked={tut.active}
                      onToggle={() => updateTutorial(idx, { active: !tut.active })}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </AccordionGroup>
      )}

      {/* 3. Telegram MTProto Proxies */}
      {matchesSearch("پروکسی تلگرام proxy mtproto تانل اتصال") && (
        <AccordionGroup
          title="پروکسی تلگرام"
          subtitle="افزودن لینک پروکسی تلگرام برای نمایش به تمام کاربران ربات و مینی‌اپ"
          badge={`${proxies.filter((p) => p.active).length} فعال`}
          badgeTone={proxies.some((p) => p.active) ? "success" : "muted"}
          color="violet"
          icon={Globe}
          open={openBox === "proxies"}
          onToggle={() => onToggleBox("proxies")}
        >
          <div class="space-y-3 text-xs">
            {proxies.length === 0 ? (
              <div class="inset-box p-3 text-center text-[11px] text-[var(--text-secondary)]">
                هنوز پروکسی تلگرامی ثبت نشده است.
              </div>
            ) : (
              <div class="space-y-2">
                {proxies.map((px, idx) => (
                  <div key={px.id} class="inset-box p-2.5 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-bold text-xs truncate">{px.title}</span>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(px.url).catch(() => {});
                            setCopiedProxyId(px.id);
                            setTimeout(() => setCopiedProxyId(null), 1500);
                          }}
                          class="inset-box p-1.5 rounded-lg"
                        >
                          {copiedProxyId === px.id ? (
                            <Check size={12} class="text-status-success" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateProxy(idx, { active: !px.active })}
                          class={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                            px.active ? "badge-success" : "badge-muted"
                          }`}
                        >
                          {px.active ? "فعال" : "خاموش"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPatch({ telegram_proxies: proxies.filter((_, i) => i !== idx) })}
                          class="badge-danger p-1.5 rounded-lg"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <div class="text-[10px] font-mono text-[var(--text-secondary)] truncate" dir="ltr">
                      {px.url}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div class="inset-box p-3 space-y-2">
              <div class="font-bold text-xs">افزودن پروکسی جدید</div>
              <input
                type="text"
                value={proxyTitle}
                onInput={(e) => setProxyTitle((e.target as HTMLInputElement).value)}
                placeholder="عنوان نمایشی (مثلاً: سرور آلمان 1)"
                class="input-base py-2 text-xs"
              />
              <input
                type="text"
                dir="ltr"
                value={proxyUrl}
                onInput={(e) => setProxyUrl((e.target as HTMLInputElement).value)}
                placeholder="https://t.me/proxy?server=...&port=443&secret=..."
                class="input-base py-2 text-[11px] font-mono"
              />
              <button
                type="button"
                onClick={addProxy}
                class="btn-secondary w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus size={14} />
                <span>افزودن به لیست پروکسی‌ها</span>
              </button>
            </div>

            <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              پروکسی‌های فعال به‌صورت خودکار در بخش راهنمای اتصال مینی‌اپ نمایش داده می‌شوند.
            </p>
          </div>
        </AccordionGroup>
      )}
    </div>
  );
}

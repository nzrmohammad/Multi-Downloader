import { useState } from "preact/hooks";
import {
  ArrowDown,
  AtSign,
  Check,
  Crown,
  FileText,
  Filter,
  HardDrive,
  Hash,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Users,
} from "lucide-preact";
import { AccordionGroup } from "../../AccordionGroup";
import { PlatformBrandTile } from "../../PlatformThumb";
import { api } from "../../../lib/api";
import { createT, type Lang } from "../../../lib/i18n";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { ChannelBridgeItem, GroupConfigItem } from "../../../types";
import { IosToggleRow } from "../SettingControls";

interface Props {
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  bridges: ChannelBridgeItem[];
  groups: GroupConfigItem[];
  onReloadWatchers: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const QUICK_PLATFORMS = [
  { id: "youtube", label: "YouTube" },
  { id: "instagram", label: "Insta" },
  { id: "tiktok", label: "TikTok" },
  { id: "twitter", label: "X" },
  { id: "spotify", label: "Spotify" },
  { id: "telegram", label: "TG" },
  { id: "soundcloud", label: "Sound" },
  { id: "facebook", label: "FB" },
  { id: "pinterest", label: "Pin" },
  { id: "threads", label: "Threads" },
] as const;

export function BridgeGroupsPanel({
  lang,
  openGroup,
  onToggleGroup,
  bridges,
  groups,
  onReloadWatchers,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [saving, setSaving] = useState(false);

  const [brSrc, setBrSrc] = useState("");
  const [brDst, setBrDst] = useState("");
  const [brTpl, setBrTpl] = useState("");

  const [grpChatId, setGrpChatId] = useState("");
  const [grpAllowed, setGrpAllowed] = useState("");
  const [grpMaxMb, setGrpMaxMb] = useState("100");
  const [grpVipOnly, setGrpVipOnly] = useState(false);

  const allowedList = grpAllowed
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

  function toggleQuickPlatform(pid: string) {
    hapticImpact("light");
    const set = new Set(allowedList);
    if (set.has(pid)) set.delete(pid);
    else set.add(pid);
    setGrpAllowed(Array.from(set).join(","));
  }

  function insertCaptionToken(token: string) {
    hapticImpact("light");
    setBrTpl((prev) => (prev ? `${prev} ${token}` : token));
  }

  return (
    <>
      {/* 1. Direct Channel Bridge */}
      <AccordionGroup
        title={t("bridge_title")}
        subtitle={lang === "en" ? "Auto-forward source to target" : "انتقال خودکار پست از مبدا به مقصد"}
        badge={`${bridges.length}`}
        badgeTone={bridges.length > 0 ? "success" : "muted"}
        color="blue"
        icon={Send}
        open={openGroup === "bridge"}
        onToggle={() => onToggleGroup("bridge")}
      >
        <div class="space-y-3">
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
            <Sparkles size={14} class="text-[var(--accent)] shrink-0" />
            <span>{t("automation_add_form")}</span>
          </div>

          {/* Visual Source -> Target Flow */}
          <div class="space-y-1.5">
            <div class="space-y-1">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1">
                <AtSign size={11} class="shrink-0" />
                <span>{lang === "en" ? "Source Channel" : "کانال مبدا"}</span>
              </label>
              <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
                <AtSign size={14} class="text-[var(--text-secondary)] shrink-0" />
                <input
                  type="text"
                  dir="ltr"
                  value={brSrc}
                  onInput={(e) => setBrSrc((e.target as HTMLInputElement).value)}
                  placeholder="@source_channel"
                  class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
                />
              </div>
            </div>

            <div class="flex justify-center py-0.5">
              <span class="w-6 h-6 rounded-full badge-accent flex items-center justify-center">
                <ArrowDown size={13} />
              </span>
            </div>

            <div class="space-y-1">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1">
                <Send size={11} class="shrink-0" />
                <span>{lang === "en" ? "Target Channel" : "کانال مقصد"}</span>
              </label>
              <div class="inset-box rounded-2xl px-2.5 py-2 flex items-center gap-2 transition focus-within:border-[var(--accent)]">
                <Send size={14} class="text-[var(--accent)] shrink-0" />
                <input
                  type="text"
                  dir="ltr"
                  value={brDst}
                  onInput={(e) => setBrDst((e.target as HTMLInputElement).value)}
                  placeholder="@target_channel"
                  class="flex-1 min-w-0 bg-transparent text-xs text-left text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Caption Template + Quick Variable Chips */}
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2 px-0.5">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <FileText size={11} class="shrink-0" />
                <span>{lang === "en" ? "Caption Template" : "قالب کپشن ارسالی"}</span>
              </label>
              <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold shrink-0">
                {lang === "en" ? "Optional" : "اختیاری"}
              </span>
            </div>
            <textarea
              rows={2}
              value={brTpl}
              onInput={(e) => setBrTpl((e.target as HTMLTextAreaElement).value)}
              placeholder={
                lang === "en"
                  ? "Custom caption for forwarded posts..."
                  : "متن دلخواه زیر پست‌های ارسالی..."
              }
              class="input-base rounded-2xl text-xs resize-none"
            />
            <div dir="ltr" class="flex flex-wrap items-center gap-1.5 px-0.5">
              {["{title}", "{source}", brDst.trim() || "@target_channel"].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => insertCaptionToken(tok)}
                  class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-mono font-bold hover:text-[var(--accent)] transition active:scale-95"
                >
                  +{tok}
                </button>
              ))}
            </div>
          </div>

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
                hapticNotify("success");
                onNotify(lang === "en" ? "✅ Channel bridge created!" : "✅ پل اتصال کانال ساخته شد!");
                onReloadWatchers();
              } catch (err) {
                hapticNotify("error");
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action w-full py-2.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            {saving ? <Loader2 size={14} class="animate-spin" /> : <Plus size={15} strokeWidth={2.6} />}
            <span>{lang === "en" ? "Connect Source to Target" : "اتصال کانال مبدا به مقصد"}</span>
          </button>
        </div>

        {bridges.length === 0 ? (
          <div class="inset-box rounded-2xl px-3 py-4 text-center space-y-1">
            <Send size={18} class="mx-auto text-[var(--text-secondary)] opacity-60" />
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">
              {lang === "en" ? "No active channel bridges yet." : "هنوز اتصال کانالی ثبت نکرده‌اید."}
            </div>
          </div>
        ) : (
          <div class="space-y-1.5">
            {bridges.map((b) => (
              <div key={b.id} class="inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0 flex-1 space-y-0.5">
                  <div class="font-bold truncate font-mono text-[11px]" dir="ltr">
                    {b.source_chat_id} → {b.target_chat_id}
                  </div>
                  <div class="flex items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                    <span class="tabular-nums">
                      {b.forwarded_count} {lang === "en" ? "forwarded" : "فوروارد"}
                    </span>
                    <span>·</span>
                    <span class={b.is_active ? "text-status-success font-bold" : ""}>
                      {b.is_active ? (lang === "en" ? "Active" : "فعال") : lang === "en" ? "Paused" : "متوقف"}
                    </span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      if (saving) return;
                      setSaving(true);
                      try {
                        await api.post(`/api/user/bridges/${b.id}/toggle`);
                        onReloadWatchers();
                      } catch (err) {
                        onNotify((err as Error).message, true);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    class={`px-2.5 py-1 rounded-full text-[10px] font-bold ${b.is_active ? "badge-success" : "badge-muted"}`}
                  >
                    {b.is_active ? (lang === "en" ? "ON" : "فعال") : lang === "en" ? "OFF" : "خاموش"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={lang === "en" ? "Delete bridge" : "حذف پل"}
                    onClick={async () => {
                      if (saving) return;
                      setSaving(true);
                      try {
                        await api.del(`/api/user/bridges/${b.id}`);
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
            ))}
          </div>
        )}
      </AccordionGroup>

      {/* 2. Group Rules */}
      <AccordionGroup
        title={t("group_policy_title")}
        subtitle={lang === "en" ? "Size caps, platforms & VIP lock" : "سقف حجم، پلتفرم‌های مجاز و قفل VIP"}
        badge={`${groups.length}`}
        badgeTone={groups.length > 0 ? "success" : "muted"}
        color="violet"
        icon={Users}
        open={openGroup === "groups"}
        onToggle={() => onToggleGroup("groups")}
      >
        <div class="space-y-3">
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
            <Sparkles size={14} class="text-[var(--accent)] shrink-0" />
            <span>{t("automation_add_form")}</span>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="space-y-1 min-w-0">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1 truncate">
                <Hash size={11} class="shrink-0" />
                <span class="truncate">{lang === "en" ? "Group ID" : "شناسه عددی گروه"}</span>
              </label>
              <input
                type="text"
                dir="ltr"
                value={grpChatId}
                onInput={(e) => setGrpChatId((e.target as HTMLInputElement).value)}
                placeholder="-100123456789"
                class="input-base rounded-2xl text-xs font-mono tabular-nums"
              />
            </div>

            <div class="space-y-1 min-w-0">
              <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1 truncate">
                <HardDrive size={11} class="shrink-0" />
                <span class="truncate">{lang === "en" ? "Max Size (MB)" : "حداکثر حجم (MB)"}</span>
              </label>
              <input
                type="number"
                min={1}
                dir="ltr"
                value={grpMaxMb}
                onInput={(e) => setGrpMaxMb((e.target as HTMLInputElement).value)}
                placeholder="100"
                class="input-base rounded-2xl text-xs tabular-nums"
              />
            </div>
          </div>

          <div class="space-y-1.5">
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] px-0.5 flex items-center gap-1">
              <Filter size={11} class="shrink-0" />
              <span>{lang === "en" ? "Allowed Platforms (empty = all)" : "پلتفرم‌های مجاز (خالی = همه)"}</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={grpAllowed}
              onInput={(e) => setGrpAllowed((e.target as HTMLInputElement).value)}
              placeholder="instagram,youtube"
              class="input-base rounded-2xl text-xs text-left"
            />
            <div dir="ltr" class="grid grid-cols-5 gap-1.5">
              {QUICK_PLATFORMS.map(({ id: pid, label }) => {
                const active = allowedList.includes(pid);
                return (
                  <button
                    key={pid}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleQuickPlatform(pid)}
                    class={`py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center gap-1 transition active:scale-95 ${
                      active ? "badge-accent border border-[var(--accent)]" : "inset-box text-[var(--text-secondary)]"
                    }`}
                  >
                    <PlatformBrandTile platform={pid} sizeClass="w-5 h-5" radiusClass="rounded-md" iconSize={11} />
                    <span class="text-[9.5px] font-bold leading-none truncate max-w-full">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div class="border-t border-[var(--border-subtle)] pt-1">
            <IosToggleRow
              flat
              title={lang === "en" ? "VIP members only" : "دانلود فقط برای اعضای VIP"}
              checked={grpVipOnly}
              onToggle={() => setGrpVipOnly((v) => !v)}
              icon={Crown}
              color="amber"
            />
          </div>

          <button
            type="button"
            disabled={saving || !grpChatId.trim()}
            onClick={async () => {
              const cleanChat = grpChatId.trim();
              if (!/^-?\d{5,20}$/.test(cleanChat)) {
                onNotify(
                  lang === "en"
                    ? "Enter a valid numeric Telegram group/channel ID."
                    : "شناسه عددی گروه تلگرام معتبر نیست.",
                  true,
                );
                return;
              }
              setSaving(true);
              try {
                await api.post("/api/user/groups", {
                  chat_id: cleanChat,
                  allowed_platforms: allowedList,
                  max_file_mb: Number(grpMaxMb || 100),
                  vip_only: grpVipOnly,
                });
                setGrpChatId("");
                setGrpAllowed("");
                hapticNotify("success");
                onNotify(lang === "en" ? "✅ Group rules saved!" : "✅ قوانین گروه ذخیره شد!");
                onReloadWatchers();
              } catch (err) {
                hapticNotify("error");
                onNotify((err as Error).message, true);
              } finally {
                setSaving(false);
              }
            }}
            class="btn-teal-action w-full py-2.5 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-45"
          >
            {saving ? <Loader2 size={14} class="animate-spin" /> : <Check size={15} strokeWidth={2.6} />}
            <span>{t("save_btn")}</span>
          </button>
        </div>

        {groups.length === 0 ? (
          <div class="inset-box rounded-2xl px-3 py-4 text-center space-y-1">
            <Users size={18} class="mx-auto text-[var(--text-secondary)] opacity-60" />
            <div class="text-[11px] font-bold text-[var(--text-secondary)]">
              {lang === "en" ? "No group rules configured yet." : "هنوز قانونی برای گروه‌ها ثبت نکرده‌اید."}
            </div>
          </div>
        ) : (
          <div class="space-y-1.5">
            {groups.map((g) => (
              <div key={g.chat_id} class="inset-box px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
                <span class="font-bold font-mono text-[11px] truncate" dir="ltr">
                  {g.chat_id}
                </span>
                <div class="flex flex-wrap items-center justify-end gap-1 shrink-0">
                  {g.vip_only && (
                    <span class="px-2 py-0.5 rounded-full badge-warning text-[9.5px] font-bold">VIP</span>
                  )}
                  <span dir="ltr" class="px-2 py-0.5 rounded-full badge-info text-[9.5px] font-bold tabular-nums">
                    {g.max_file_mb} MB
                  </span>
                  <span class="px-2 py-0.5 rounded-full badge-muted text-[9.5px] font-bold">
                    {g.allowed_platforms.length
                      ? g.allowed_platforms.join(", ")
                      : lang === "en"
                        ? "All"
                        : "همه"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </AccordionGroup>
    </>
  );
}

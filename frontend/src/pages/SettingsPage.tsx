import { useEffect, useState } from "preact/hooks";
import {
  Award,
  Bookmark,
  Check,
  Clock,
  CloudUpload,
  Copy,
  Film,
  Flame,
  Globe,
  Image,
  Key,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  Mic,
  Moon,
  Palette,
  RotateCcw,
  Scissors,
  Send,
  Share2,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Trophy,
  Type,
  User,
  UserCheck,
  Users,
  Zap,
} from "lucide-preact";
import { AccordionGroup } from "../components/AccordionGroup";
import { IosTile } from "../components/IosTile";
import { api } from "../lib/api";
import { fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getTelegramUserPhoto, hapticImpact, hapticNotify, openTelegramUrl } from "../lib/telegram";
import { ACCENT_SWATCHES } from "../lib/themePresets";
import type {
  AccessInviteItem,
  ChannelBridgeItem,
  ChannelBundleItem,
  GroupConfigItem,
  MePayload,
  PendingModerationItem,
  ReferralLeaderboardItem,
  ReferralSummary,
  UserReportPayload,
  WatchSubscriptionItem,
} from "../types";

export { ACCENT_SWATCHES };

const PLATFORM_DEFAULT_OPTIONS = [
  { id: "youtube", label: "YouTube", formats: ["original", "mp4", "mp3"] },
  { id: "instagram", label: "Instagram", formats: ["original", "mp4", "mp3"] },
  { id: "tiktok", label: "TikTok", formats: ["original", "mp4", "mp3"] },
  { id: "soundcloud", label: "SoundCloud", formats: ["mp3", "m4a", "original"] },
];

export type SettingsSection = "account" | "appearance" | "automation" | "security";

interface Props {
  me: MePayload;
  lang: Lang;
  initialSection?: SettingsSection;
  theme: "dark" | "light";
  accent: string;
  font: "vazirmatn" | "handwriting" | "display";
  density: "normal" | "compact";
  skin: "default" | "aurora" | "amoled" | "sunset";
  cardStyle: "glass" | "solid" | "outline";
  textScale: "sm" | "md" | "lg";
  reduceMotion: boolean;
  onToggleTheme: () => void;
  onChangeAccent: (hex: string) => void;
  onChangeFont: (font: "vazirmatn" | "handwriting" | "display") => void;
  onChangeDensity: (density: "normal" | "compact") => void;
  onChangeSkin: (skin: "default" | "aurora" | "amoled" | "sunset") => void;
  onChangeCardStyle: (style: "glass" | "solid" | "outline") => void;
  onChangeTextScale: (scale: "sm" | "md" | "lg") => void;
  onToggleReduceMotion: () => void;
  onOpenSupport: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SettingsPage({
  me,
  lang,
  initialSection = "account",
  theme,
  accent,
  font,
  density,
  skin,
  cardStyle,
  textScale,
  reduceMotion,
  onToggleTheme,
  onChangeAccent,
  onChangeFont,
  onChangeDensity,
  onChangeSkin,
  onChangeCardStyle,
  onChangeTextScale,
  onToggleReduceMotion,
  onOpenSupport,
  onReloadMe,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [openGroup, setOpenGroup] = useState<string>("");
  const [studioTab, setStudioTab] = useState<"podcast" | "cover" | null>(null);
  const [podcastInput, setPodcastInput] = useState("");
  const [coverTitle, setCoverTitle] = useState("");
  const [studioBusy, setStudioBusy] = useState(false);

  useEffect(() => {
    setSection(initialSection);
    setOpenGroup("");
  }, [initialSection]);
  const [referral, setReferral] = useState<ReferralSummary | null>(me.referral || null);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderboardItem[]>([]);
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);

  const [igCookie, setIgCookie] = useState("");
  const [watermark, setWatermark] = useState(me.user.presets?.watermark_text || "");
  const [birthDate, setBirthDate] = useState("");
  const [keyName, setKeyName] = useState("");
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [watchers, setWatchers] = useState<WatchSubscriptionItem[]>([]);
  const [bridges, setBridges] = useState<ChannelBridgeItem[]>([]);
  const [brSrc, setBrSrc] = useState("");
  const [brDst, setBrDst] = useState("");
  const [brTpl, setBrTpl] = useState("");
  const [groups, setGroups] = useState<GroupConfigItem[]>([]);
  const [grpChatId, setGrpChatId] = useState("");
  const [grpAllowed, setGrpAllowed] = useState("");
  const [grpMaxMb, setGrpMaxMb] = useState("100");
  const [grpVipOnly, setGrpVipOnly] = useState(false);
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
  const [bundles, setBundles] = useState<ChannelBundleItem[]>([]);
  const [modItems, setModItems] = useState<PendingModerationItem[]>([]);
  const [myInvites, setMyInvites] = useState<AccessInviteItem[]>([]);
  const [redeemCode, setRedeemCode] = useState("");

  const [captionTpl, setCaptionTpl] = useState(me.user.presets?.caption_template || "");
  const [stripLinks, setStripLinks] = useState(Boolean(me.user.presets?.strip_source_links));
  const [autoSplitPreset, setAutoSplitPreset] = useState(Boolean(me.user.presets?.auto_split));

  const [exportWebhook, setExportWebhook] = useState(me.user.presets?.export_webhook_url || "");
  const [cloudSyncUrl, setCloudSyncUrl] = useState(me.user.presets?.cloud_sync_url || "");
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [cutoutUrl, setCutoutUrl] = useState<string | null>(null);

  const platformDefaults = me.user.presets?.platform_defaults || {};

  function switchTab(next: SettingsSection) {
    hapticImpact("light");
    setSection(next);
    setOpenGroup("");
  }

  function toggleGroup(id: string) {
    setOpenGroup((prev) => (prev === id ? "" : id));
  }

  async function loadWatchers() {
    try {
      const [wRes, bRes, gRes, bnRes, mRes, invRes, refRes, repRes] = await Promise.all([
        api.get<{ ok: boolean; watchers: WatchSubscriptionItem[] }>("/api/user/watchers"),
        api.get<{ ok: boolean; bridges: ChannelBridgeItem[] }>("/api/user/bridges"),
        api.get<{ ok: boolean; groups: GroupConfigItem[] }>("/api/user/groups"),
        api.get<{ ok: boolean; bundles: ChannelBundleItem[] }>("/api/user/watchers/bundles"),
        api.get<{ ok: boolean; items: PendingModerationItem[] }>("/api/user/moderation"),
        api.get<{ ok: boolean; codes: AccessInviteItem[] }>("/api/user/invites"),
        api.get<{ ok: boolean; leaderboard: ReferralLeaderboardItem[] } & ReferralSummary>("/api/user/referral"),
        api.get<{ ok: boolean } & UserReportPayload>("/api/user/reports"),
      ]);
      setWatchers(wRes.watchers || []);
      setBridges(bRes.bridges || []);
      setGroups(gRes.groups || []);
      setBundles(bnRes.bundles || []);
      setModItems(mRes.items || []);
      setMyInvites(invRes.codes || []);
      setReferral(refRes);
      setLeaderboard(refRes.leaderboard || []);
      setUserReport(repRes);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadWatchers();
  }, []);

  async function togglePreset(key: "auto_best" | "strip_caption" | "privacy_clean") {
    hapticImpact("light");
    const nextVal = !me.user.presets?.[key];
    try {
      await api.post("/api/user/settings", { presets: { [key]: nextVal } });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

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
      await loadWatchers();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  async function removeWatcher(id: number) {
    try {
      await api.del(`/api/user/watchers/${id}`);
      await loadWatchers();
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

  async function removeBrandAsset(kind: "logo" | "intro" | "outro") {
    try {
      await api.del(`/api/user/assets/${kind}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function saveWebhook() {
    setSaving(true);
    try {
      await api.post("/api/user/settings", {
        presets: {
          export_webhook_url: exportWebhook.trim(),
          cloud_sync_url: cloudSyncUrl.trim(),
        },
      });
      hapticNotify("success");
      onNotify(t("cloud_webhook_saved"));
      onReloadMe();
    } catch (err) {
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
    await navigator.clipboard.writeText(payload);
    hapticNotify("success");
    onNotify(t("copied_toast"));
  }

  async function saveWatermark() {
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

  async function revokeKey(id: number) {
    try {
      await api.del(`/api/user/reseller-keys/${id}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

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
    if (!file) return;
    setSaving(true);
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
      setSaving(false);
    }
  }

  function resetAppearance() {
    hapticImpact("medium");
    if (theme !== "dark") onToggleTheme();
    onChangeAccent(ACCENT_SWATCHES[0].hex);
    onChangeFont("vazirmatn");
    onChangeDensity("normal");
    onChangeSkin("default");
    onChangeCardStyle("glass");
    onChangeTextScale("md");
    if (reduceMotion) onToggleReduceMotion();
    onNotify(t("settings_reset_ok"));
  }

  async function toggleLang() {
    const next = me.user.language === "fa" ? "en" : "fa";
    try {
      await api.post("/api/user/settings", { language: next });
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  const presetKeys = ["auto_best", "strip_caption", "privacy_clean"] as const;
  const presetsOnCount = presetKeys.filter((k) => Boolean(me.user.presets?.[k])).length;
  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const earnedBadgesCount = userReport ? userReport.badges.filter((b) => b.earned).length : 0;
  const totalBadgesCount = userReport ? userReport.badges.length : 6;

  async function copyReferralLink() {
    const link = referral?.invite_link || `ref_${me.user.telegram_id}`;
    await navigator.clipboard.writeText(link);
    hapticNotify("success");
    onNotify(t("referral_copied"));
  }

  function shareReferralLink() {
    const link = referral?.invite_link || `https://t.me/?start=ref_${me.user.telegram_id}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t("referral_share_text"))}`;
    openTelegramUrl(shareUrl);
  }

  return (
    <div class="space-y-3.5">
      {/* Centered Profile Hero Card (Screenshot 4 style) */}
      <div class="glass-card rounded-3xl p-4 text-center space-y-2.5">
        <div class="relative w-16 h-16 mx-auto">
          <div class="w-full h-full rounded-full p-0.5 bg-[var(--accent)] flex items-center justify-center overflow-hidden shadow-lg">
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
            ) : (
              <div class="w-full h-full rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-xl font-extrabold text-[var(--accent)]">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <span class="absolute -bottom-0.5 -end-0.5 w-5 h-5 rounded-full bg-status-success text-[var(--text-on-accent)] border-2 border-[var(--bg-surface)] flex items-center justify-center">
            <Check size={11} strokeWidth={3} />
          </span>
        </div>

        <div>
          <div class="font-extrabold text-sm flex items-center justify-center gap-1.5 flex-wrap">
            <span>{displayName}</span>
            {me.user.username && (
              <span dir="ltr" class="text-xs font-medium text-[var(--accent)]">
                @{me.user.username}
              </span>
            )}
          </div>
        </div>

        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="px-2.5 py-0.5 rounded-full inset-box text-[11px] font-bold text-status-success inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-status-success" />
            <span>{t("account_active_user")}</span>
          </span>
          <span class="px-2.5 py-0.5 rounded-full inset-box text-[11px] font-bold text-[var(--accent)] inline-flex items-center gap-1">
            <UserCheck size={12} />
            <span>{me.entitlements.plan_name}</span>
          </span>
        </div>
      </div>

      {/* iOS Liquid Glass 4-Tab Segmented Pill Control with Icons */}
      <div class="ios-segment-track">
        {(
          [
            ["account", t("account_tab_profile"), User],
            ["appearance", t("account_tab_appearance"), Sparkles],
            ["automation", t("account_tab_automation"), Sliders],
            ["security", t("settings_tab_security"), Shield],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => switchTab(id)}
            class={`ios-segment-btn text-[11px] flex items-center justify-center gap-1 whitespace-nowrap ${
              section === id ? "ios-segment-active" : ""
            }`}
          >
            <Icon size={12} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {section === "account" && (
        <div class="space-y-2.5">
          {/* Badges Accordion */}
          <AccordionGroup
            title={t("account_badges_title")}
            subtitle={`${earnedBadgesCount} / ${totalBadgesCount}`}
            color="amber"
            icon={Award}
            open={openGroup === "badges"}
            onToggle={() => toggleGroup("badges")}
          >
            {userReport ? (
              <div class="grid grid-cols-2 gap-1.5">
                {userReport.badges.map((b) => (
                  <div
                    key={b.id}
                    class={`inset-box p-2 flex items-center gap-2 text-[11px] ${b.earned ? "border border-[var(--accent)]" : "opacity-60"}`}
                  >
                    <span class="text-base">{b.icon}</span>
                    <div class="min-w-0 flex-1">
                      <div class="font-bold truncate">{lang === "en" ? b.title_en : b.title_fa}</div>
                      <div class="text-[10px] text-[var(--text-secondary)]">
                        {b.progress}/{b.target}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div class="h-16 rounded-2xl anim-shimmer" />
            )}
          </AccordionGroup>

          {/* Identity & Daily Streak Accordion */}
          <AccordionGroup
            title={t("account_identity_title")}
            subtitle={me.streak ? t("streak_badge", { days: me.streak.days }) : t("account_identity_sub")}
            color="blue"
            icon={Flame}
            open={openGroup === "identity"}
            onToggle={() => toggleGroup("identity")}
          >
            <div class="inset-box px-3 py-2 flex items-center justify-between text-xs">
              <span class="text-[var(--text-secondary)]">Telegram ID</span>
              <code dir="ltr" class="font-bold">#{me.user.telegram_id}</code>
            </div>
            <div class="inset-box px-3 py-2 flex items-center justify-between text-xs">
              <span class="text-[var(--text-secondary)]">{me.user.phone_verified ? t("phone_verified") : t("phone_needed")}</span>
              <span dir="ltr" class="font-bold">{me.user.phone_number || "—"}</span>
            </div>
            {me.streak && (
              <div class="space-y-2 pt-1">
                <p class="text-[11px] text-[var(--text-secondary)]">{t("streak_desc")}</p>
                <div class="grid grid-cols-3 gap-2">
                  {me.streak.milestones.map((m) => (
                    <div key={m.days} class={`inset-box p-2 text-center ${m.reached ? "border border-[var(--accent)]" : ""}`}>
                      <div class="text-[11px] font-bold">{m.days}d</div>
                      <div class={`text-[10px] font-bold ${m.reached ? "text-status-success" : "text-[var(--text-secondary)]"}`}>
                        +{m.downloads} {m.coupon_percent > 0 ? `+ ${m.coupon_percent}%` : ""}
                      </div>
                    </div>
                  ))}
                </div>
                {me.streak.latest_coupon && (
                  <div class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                    <span class="text-[var(--text-secondary)]">{t("streak_coupon_label")}</span>
                    <code class="font-bold text-status-success">{me.streak.latest_coupon}</code>
                  </div>
                )}
              </div>
            )}
          </AccordionGroup>

          {/* Loyalty Tier Accordion */}
          {me.loyalty && (
            <AccordionGroup
              title={`${t("loyalty_title")} ${lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa}`}
              subtitle={me.loyalty.discount_percent > 0 ? t("loyalty_discount", { pct: me.loyalty.discount_percent }) : t("account_no_discount")}
              color="amber"
              icon={Trophy}
              open={openGroup === "loyalty"}
              onToggle={() => toggleGroup("loyalty")}
            >
              <div class="inset-box px-3 py-2 flex items-center justify-between text-xs font-bold">
                <span>{t("account_loyalty_sub")}</span>
                <span class="px-2.5 py-0.5 rounded-full badge-accent">
                  {t("loyalty_points", { pts: me.loyalty.points })}
                </span>
              </div>
            </AccordionGroup>
          )}

          {/* Referral Hub Accordion */}
          {referral && (
            <AccordionGroup
              title={t("referral_title")}
              subtitle={t("referral_invites_count", { count: referral.invited_count })}
              color="cyan"
              icon={Users}
              open={openGroup === "referral"}
              onToggle={() => toggleGroup("referral")}
            >
              <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                {t("referral_desc", {
                  bonus: referral.bonus_downloads_per_invite,
                  pct: referral.commission_percent,
                })}
              </p>
              <div class="grid grid-cols-2 gap-2">
                <div class="inset-box p-2 text-center">
                  <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_invited")}</div>
                  <div class="font-extrabold text-sm">{fmtToman(referral.invited_count, lang)}</div>
                </div>
                <div class="inset-box p-2 text-center">
                  <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_earned")}</div>
                  <div class="font-extrabold text-sm text-status-success">
                    {fmtToman(referral.commission_earned_toman, lang)} {t("toman_short")}
                  </div>
                </div>
              </div>
              <div class="inset-box px-3 py-2 flex items-center justify-between gap-2">
                <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)]">
                  {referral.invite_link}
                </code>
                <button type="button" onClick={copyReferralLink} class="shrink-0 p-1.5 rounded-lg badge-accent">
                  <Copy size={13} />
                </button>
              </div>
              <div class="flex gap-2">
                <button type="button" onClick={copyReferralLink} class="btn-secondary flex-1 flex items-center justify-center gap-1.5">
                  <Copy size={14} />
                  <span>{t("referral_copy")}</span>
                </button>
                <button type="button" onClick={shareReferralLink} class="btn-primary flex-1 flex items-center justify-center gap-1.5">
                  <Share2 size={14} />
                  <span>{t("referral_share")}</span>
                </button>
              </div>
              {leaderboard.length > 0 && (
                <div class="pt-1.5 border-t border-[var(--border-subtle)] space-y-1">
                  <div class="text-[11px] font-bold text-status-warning flex items-center gap-1">
                    <Trophy size={12} />
                    <span>{t("referral_leaderboard")}</span>
                  </div>
                  {leaderboard.slice(0, 3).map((item, idx) => (
                    <div key={item.telegram_id} class="flex items-center justify-between text-[11px]">
                      <span class="truncate">#{idx + 1} {item.name}</span>
                      <span class="badge-muted px-2 py-0.5 rounded-full font-bold">
                        {t("referral_invites_count", { count: item.invited_count })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </AccordionGroup>
          )}

          {/* Support Button Card (Aligned cleanly with AccordionGroup rows) */}
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              onOpenSupport();
            }}
            class="w-full glass-card rounded-2xl p-3.5 flex items-center justify-between gap-2.5 text-start transition active:scale-[0.99]"
          >
            <div class="flex items-center gap-3 min-w-0">
              <IosTile color="green" icon={LifeBuoy} size={15} />
              <div class="min-w-0">
                <div class="font-bold text-xs truncate">{t("support_title")}</div>
                <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("account_support_sub")}</div>
              </div>
            </div>
            <span class="px-2.5 py-1 rounded-full badge-accent text-[10px] font-bold shrink-0 whitespace-nowrap">
              {t("ticket_submit")}
            </span>
          </button>
        </div>
      )}

      {section === "appearance" && (
        <div class="space-y-2.5">
          <AccordionGroup
            title={t("appearance_title")}
            subtitle={`${theme === "dark" ? t("theme_dark") : t("theme_light")} · ${skin}`}
            color="pink"
            icon={Palette}
            open={openGroup === "colors"}
            onToggle={() => toggleGroup("colors")}
          >
            <div class="flex items-center justify-between">
              <div class="text-xs font-bold flex items-center gap-2">
                {theme === "dark" ? <Moon size={15} /> : <Sun size={15} />}
                <span>{t("dark_light_label")}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onToggleTheme();
                }}
                class="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold"
              >
                {theme === "dark" ? t("theme_dark") : t("theme_light")}
              </button>
            </div>

            <div class="flex items-center justify-between">
              <span class="text-xs font-bold">{t("accent_label")}</span>
              <div class="flex gap-2">
                {ACCENT_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onChangeAccent(s.hex);
                    }}
                    class={`w-6 h-6 rounded-full transition ${accent === s.hex ? "ring-2 ring-[var(--text-primary)] scale-110" : "opacity-75"}`}
                    style={{ backgroundColor: s.hex }}
                  />
                ))}
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="text-xs font-bold">{t("skin_label")}</div>
              <div class="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ["default", t("skin_default")],
                    ["aurora", t("skin_aurora")],
                    ["amoled", t("skin_amoled")],
                    ["sunset", t("skin_sunset")],
                  ] as const
                ).map(([sId, sLabel]) => (
                  <button
                    key={sId}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onChangeSkin(sId);
                    }}
                    class={`px-2.5 py-2 rounded-xl text-[11px] font-bold transition ${
                      skin === sId
                        ? "bg-[var(--accent)] text-[var(--text-on-accent)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {sLabel}
                  </button>
                ))}
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="text-xs font-bold">{t("card_style_label")}</div>
              <div class="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["glass", t("card_glass")],
                    ["solid", t("card_solid")],
                    ["outline", t("card_outline")],
                  ] as const
                ).map(([cId, cLabel]) => (
                  <button
                    key={cId}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onChangeCardStyle(cId);
                    }}
                    class={`px-2 py-1.5 rounded-xl text-[11px] font-bold transition ${
                      cardStyle === cId
                        ? "bg-[var(--accent)] text-[var(--text-on-accent)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {cLabel}
                  </button>
                ))}
              </div>
            </div>
          </AccordionGroup>

          <AccordionGroup
            title={t("font_label")}
            subtitle={`${font} · ${textScale} · ${me.user.language.toUpperCase()}`}
            color="violet"
            icon={Type}
            open={openGroup === "typography"}
            onToggle={() => toggleGroup("typography")}
          >
            <div class="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["vazirmatn", t("font_vazirmatn_label")],
                  ["handwriting", t("font_handwriting_label")],
                  ["display", t("font_display_label")],
                ] as const
              ).map(([fId, fLabel]) => (
                <button
                  key={fId}
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    onChangeFont(fId);
                  }}
                  class={`px-2 py-2 rounded-xl text-[11px] font-bold transition ${
                    font === fId
                      ? "bg-[var(--accent)] text-[var(--text-on-accent)]"
                      : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {fLabel}
                </button>
              ))}
            </div>

            <div class="flex items-center justify-between">
              <div class="text-xs font-bold flex items-center gap-2">
                <LayoutGrid size={15} />
                <span>{t("density_label")}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  onChangeDensity(density === "normal" ? "compact" : "normal");
                }}
                class="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] text-xs font-bold"
              >
                {density === "compact" ? t("density_compact") : t("density_normal")}
              </button>
            </div>

            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold">{t("text_scale_label")}</span>
              <div class="flex gap-1">
                {(
                  [
                    ["sm", t("scale_sm")],
                    ["md", t("scale_md")],
                    ["lg", t("scale_lg")],
                  ] as const
                ).map(([tsId, tsLabel]) => (
                  <button
                    key={tsId}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      onChangeTextScale(tsId);
                    }}
                    class={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      textScale === tsId
                        ? "bg-[var(--accent)] text-[var(--text-on-accent)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {tsLabel}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onToggleReduceMotion();
              }}
              class="w-full inset-box flex items-center justify-between py-2 px-3 text-xs"
            >
              <span>{t("reduce_motion_label")}</span>
              <span class={`px-2 py-0.5 rounded-full font-bold ${reduceMotion ? "badge-success" : "badge-muted"}`}>
                {reduceMotion ? t("on") : t("off")}
              </span>
            </button>

            <div class="flex items-center justify-between">
              <div class="text-xs font-bold flex items-center gap-2">
                <Globe size={15} />
                <span>{t("language_label")}</span>
              </div>
              <button
                type="button"
                onClick={toggleLang}
                class="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] text-xs font-bold uppercase"
              >
                {me.user.language}
              </button>
            </div>

            <div class="inset-box p-3 space-y-2 border border-[var(--accent)]/30">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold flex items-center gap-1.5 text-[var(--accent)]">
                  <Sparkles size={13} />
                  <span>{t("settings_preview_title")}</span>
                </span>
                <span class="text-[10px] px-2 py-0.5 rounded-full badge-accent font-bold">
                  {skin} · {font}
                </span>
              </div>
              <p class="text-xs leading-relaxed">{t("settings_preview_sample")}</p>
            </div>

            <button
              type="button"
              onClick={resetAppearance}
              class="w-full py-2 rounded-xl badge-muted text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={13} />
              <span>{t("settings_reset_btn")}</span>
            </button>
          </AccordionGroup>
        </div>
      )}

      {section === "automation" && (
        <div class="space-y-2.5">
          {/* Quick Download Presets */}
          <AccordionGroup
            title={t("presets_title")}
            subtitle={`3 ${lang === "en" ? "settings" : "تنظیم"} · ${presetsOnCount} ${t("on")}`}
            color="green"
            icon={Zap}
            open={openGroup === "presets"}
            onToggle={() => toggleGroup("presets")}
          >
            {(
              [
                ["auto_best", t("preset_auto_best")],
                ["strip_caption", t("preset_strip_caption")],
                ["privacy_clean", t("preset_privacy_clean")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => togglePreset(k)}
                class="w-full inset-box flex items-center justify-between py-2.5 px-3 text-xs"
              >
                <span class="text-start">{label}</span>
                <span class={`px-2 py-0.5 rounded-full font-bold ${me.user.presets?.[k] ? "badge-success" : "badge-muted"}`}>
                  {me.user.presets?.[k] ? t("on") : t("off")}
                </span>
              </button>
            ))}
          </AccordionGroup>

          <AccordionGroup
            title={t("platform_defaults_title")}
            subtitle={`${PLATFORM_DEFAULT_OPTIONS.length} ${lang === "en" ? "platforms" : "پلتفرم"}`}
            color="blue"
            icon={Sliders}
            open={openGroup === "defaults"}
            onToggle={() => toggleGroup("defaults")}
          >
            {PLATFORM_DEFAULT_OPTIONS.map((plat) => {
              const current = platformDefaults[plat.id] || plat.formats[0];
              return (
                <div key={plat.id} class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                  <span class="font-bold">{plat.label}</span>
                  <div class="flex gap-1.5">
                    {plat.formats.map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => savePlatformDefault(plat.id, fmt)}
                        class={`px-2.5 py-1 rounded-lg uppercase text-[11px] font-bold ${
                          current === fmt ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-muted"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </AccordionGroup>

          <AccordionGroup
            title={t("caption_engine_title")}
            subtitle={captionTpl.trim() ? t("on") : t("off")}
            color="indigo"
            icon={Tag}
            open={openGroup === "caption"}
            onToggle={() => toggleGroup("caption")}
          >
            <textarea
              rows={2}
              value={captionTpl}
              onInput={(e) => setCaptionTpl((e.target as HTMLTextAreaElement).value)}
              placeholder={t("caption_template_ph")}
              class="input-base"
            />
            <div class="flex flex-col gap-1.5 text-xs">
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripLinks}
                  onChange={(e) => setStripLinks((e.target as HTMLInputElement).checked)}
                />
                <span>{t("strip_links_label")}</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSplitPreset}
                  onChange={(e) => setAutoSplitPreset((e.target as HTMLInputElement).checked)}
                />
                <span>{t("auto_split_preset_label")}</span>
              </label>
            </div>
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
              class="btn-secondary"
            >
              {t("save_btn")}
            </button>
          </AccordionGroup>

          <AccordionGroup
            title={t("watchers_title")}
            subtitle={`${watchers.length} ${lang === "en" ? "active" : "فعال"}`}
            color="cyan"
            icon={Clock}
            open={openGroup === "watchers"}
            onToggle={() => toggleGroup("watchers")}
          >
            <p class="text-[11px] text-[var(--text-secondary)]">{t("watchers_desc")}</p>
            <input
              type="url"
              dir="ltr"
              value={watchUrl}
              onInput={(e) => setWatchUrl((e.target as HTMLInputElement).value)}
              placeholder={t("watchers_url_ph")}
              class="input-base"
            />
            <div class="flex gap-2">
              <input
                type="text"
                value={watchLabel}
                onInput={(e) => setWatchLabel((e.target as HTMLInputElement).value)}
                placeholder={t("watchers_label_ph")}
                class="input-base flex-1"
              />
              <select
                value={watchInterval}
                onChange={(e) => setWatchInterval(Number((e.target as HTMLSelectElement).value))}
                class="input-base w-24"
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
                class="input-base flex-1"
              />
              <input
                type="number"
                min={0}
                value={watchMinSec}
                onInput={(e) => setWatchMinSec((e.target as HTMLInputElement).value)}
                placeholder={t("watcher_min_sec_ph")}
                class="input-base w-28"
              />
            </div>
            <input
              type="text"
              dir="ltr"
              value={watchTargetChat}
              onInput={(e) => setWatchTargetChat((e.target as HTMLInputElement).value)}
              placeholder={lang === "en" ? "Target Channel (@mychannel) - optional" : "کانال مقصد (@mychannel) - اختیاری"}
              class="input-base"
            />
            <div class="grid grid-cols-2 gap-1.5 text-[11px]">
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchModeration} onChange={(e) => setWatchModeration((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "Moderation Queue" : "تایید ادمین قبل ارسال"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchTranslate} onChange={(e) => setWatchTranslate((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "AI Auto-Translate" : "ترجمه هوشمند کپشن"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchDigest} onChange={(e) => setWatchDigest((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "Daily Digest" : "خلاصه روزانه (Digest)"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchMediaOnly} onChange={(e) => setWatchMediaOnly((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "Media Only" : "فقط دارای ویدیو/عکس"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchIgStories} onChange={(e) => setWatchIgStories((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "IG Stories" : "📸 رصد استوری اینستا"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={watchIgLive} onChange={(e) => setWatchIgLive((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "IG Live Alert" : "🔴 اعلان لایو اینستا"}</span>
              </label>
              <label class="inset-box px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer col-span-2">
                <input type="checkbox" checked={watchIgNotifyOnly} onChange={(e) => setWatchIgNotifyOnly((e.target as HTMLInputElement).checked)} />
                <span>{lang === "en" ? "Notify Only (No auto-download)" : "🔔 فقط ارسال اعلان (بدون دانلود خودکار فایل)"}</span>
              </label>
            </div>
            <input
              type="text"
              value={watchCustomAlert}
              onInput={(e) => setWatchCustomAlert((e.target as HTMLInputElement).value)}
              placeholder={lang === "en" ? "Custom alert header per username..." : "متن اعلان اختصاصی برای این یوزرنیم (اختیاری)..."}
              class="input-base text-xs"
            />
            <button type="button" disabled={saving || !watchUrl.trim()} onClick={addWatcher} class="btn-primary">
              {t("watchers_add_btn")}
            </button>
            {bundles.length > 0 && (
              <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                  {lang === "en" ? "Ready Channel Bundles (1-Click)" : "پکیج‌های آماده اتصال به کانال (۱ کلیک)"}
                </div>
                {bundles.map((bn) => (
                  <div key={bn.id} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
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
                          loadWatchers();
                        } catch (err) {
                          onNotify((err as Error).message, true);
                        }
                      }}
                      class="badge-accent px-2.5 py-1 rounded-lg font-bold text-[10px] shrink-0"
                    >
                      {lang === "en" ? "+ Install" : "+ نصب"}
                    </button>
                  </div>
                ))}
              </div>
            )}
            {modItems.length > 0 && (
              <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <div class="text-[11px] font-bold text-[var(--text-secondary)]">
                  {lang === "en" ? "Pending Channel Moderation" : "صف تایید ارسال به کانال"}
                </div>
                {modItems.map((m) => (
                  <div key={m.id} class="inset-box px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]">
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
                          loadWatchers();
                        }}
                        class="badge-success px-2 py-1 rounded-lg font-bold text-[10px]"
                      >
                        ✓
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post(`/api/user/moderation/${m.id}/decide`, { approve: false });
                          loadWatchers();
                        }}
                        class="badge-danger px-2 py-1 rounded-lg font-bold text-[10px]"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div class="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
              <div class="flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                <span>{lang === "en" ? "Invite Codes" : "کدهای دعوت دسترسی (Invite-Only)"}</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await api.post<{ code: string }>("/api/user/invites");
                      onNotify(`🎟 کد دعوت جدید ساخته شد: ${res.code}`);
                      loadWatchers();
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    }
                  }}
                  class="badge-info px-2 py-0.5 rounded-lg text-[10px]"
                >
                  {lang === "en" ? "+ New Invite" : "+ ساخت کد"}
                </button>
              </div>
              <div class="flex gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={redeemCode}
                  onInput={(e) => setRedeemCode((e.target as HTMLInputElement).value)}
                  placeholder="INV-XXXXXX"
                  class="input-base flex-1 py-1.5 text-xs"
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
                  class="btn-secondary px-3 py-1.5 text-xs"
                >
                  {lang === "en" ? "Redeem" : "ثبت کد"}
                </button>
              </div>
              {myInvites.slice(0, 3).map((ic) => (
                <div key={ic.code} dir="ltr" class="inset-box px-2.5 py-1 flex justify-between text-[10px] font-mono">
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
                  <div key={w.id} class="inset-box px-3 py-2 space-y-2 text-xs">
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
                          class="p-1.5 rounded-lg badge-info"
                          title="Customize"
                        >
                          <Sliders size={13} />
                        </button>
                        <button type="button" onClick={() => removeWatcher(w.id)} class="p-1.5 rounded-lg badge-danger">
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
                                loadWatchers();
                              }}
                              class={`px-2 py-1 rounded-lg font-bold ${enabled ? "badge-success" : "badge-muted"}`}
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

          <AccordionGroup
            title={t("cloud_export_title")}
            subtitle={t("bookmarklet_title")}
            color="blue"
            icon={CloudUpload}
            open={openGroup === "cloud"}
            onToggle={() => toggleGroup("cloud")}
          >
            <div class="flex gap-2">
              <input
                type="url"
                dir="ltr"
                value={exportWebhook}
                onInput={(e) => setExportWebhook((e.target as HTMLInputElement).value)}
                placeholder={t("cloud_webhook_ph")}
                class="input-base flex-1"
              />
              <button type="button" disabled={saving} onClick={saveWebhook} class="btn-secondary">
                {t("save_btn")}
              </button>
            </div>
            <input
              type="url"
              dir="ltr"
              value={cloudSyncUrl}
              onInput={(e) => setCloudSyncUrl((e.target as HTMLInputElement).value)}
              placeholder={t("cloud_sync_ph")}
              class="input-base"
            />
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <div class="text-xs font-bold flex items-center gap-1.5">
                <Bookmark size={14} class="text-[var(--accent)]" />
                <span>{t("bookmarklet_title")}</span>
              </div>
              <div class="flex gap-2">
                <button type="button" onClick={() => copyBookmarklet(false)} class="btn-secondary flex-1">
                  {t("copy_bookmarklet")}
                </button>
                <button type="button" onClick={() => copyBookmarklet(true)} class="btn-primary flex-1">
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
            onToggle={() => toggleGroup("brand")}
          >
            <div class="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={watermark}
                onInput={(e) => setWatermark((e.target as HTMLInputElement).value)}
                placeholder="@MyChannel"
                class="input-base flex-1"
              />
              <button type="button" disabled={saving} onClick={saveWatermark} class="btn-secondary">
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
              <div key={kind} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <div class="font-bold truncate">{label}</div>
                  {hasAsset && <span class="text-[10px] text-status-success font-bold">{t("asset_ready")}</span>}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <label class="px-2.5 py-1 rounded-xl badge-accent text-[11px] font-bold cursor-pointer">
                    <span>Upload</span>
                    <input
                      type="file"
                      accept={accept}
                      class="hidden"
                      onChange={(e) => uploadBrandAsset(kind, (e.target as HTMLInputElement).files?.[0])}
                    />
                  </label>
                  {hasAsset && (
                    <button type="button" onClick={() => removeBrandAsset(kind)} class="p-1.5 rounded-lg badge-danger">
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </AccordionGroup>

          <AccordionGroup
            title={t("bridge_title")}
            subtitle={`${bridges.length} ${lang === "en" ? "rules" : "قانون فعال"}`}
            color="blue"
            icon={Send}
            open={openGroup === "bridge"}
            onToggle={() => toggleGroup("bridge")}
          >
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                dir="ltr"
                value={brSrc}
                onInput={(e) => setBrSrc((e.target as HTMLInputElement).value)}
                placeholder="@source_channel"
                class="input-base"
              />
              <input
                type="text"
                dir="ltr"
                value={brDst}
                onInput={(e) => setBrDst((e.target as HTMLInputElement).value)}
                placeholder="@target_channel"
                class="input-base"
              />
            </div>
            <input
              type="text"
              value={brTpl}
              onInput={(e) => setBrTpl((e.target as HTMLInputElement).value)}
              placeholder="{title}\n📢 @target_channel"
              class="input-base"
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
                  loadWatchers();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setSaving(false);
                }
              }}
              class="btn-primary"
            >
              + اتصال کانال مبدا به مقصد
            </button>
            {bridges.map((b) => (
              <div key={b.id} class="inset-box px-3 py-2 flex items-center justify-between gap-2 text-xs">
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
                      loadWatchers();
                    }}
                    class={`px-2 py-1 rounded-lg text-[10px] font-bold ${b.is_active ? "badge-success" : "badge-muted"}`}
                  >
                    {b.is_active ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.del(`/api/user/bridges/${b.id}`);
                      loadWatchers();
                    }}
                    class="p-1.5 rounded-lg badge-danger"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </AccordionGroup>

          <AccordionGroup
            title={t("group_policy_title")}
            subtitle={`${groups.length} ${lang === "en" ? "groups" : "گروه"}`}
            color="violet"
            icon={Users}
            open={openGroup === "groups"}
            onToggle={() => toggleGroup("groups")}
          >
            <div class="grid grid-cols-2 gap-2">
              <input
                type="text"
                dir="ltr"
                value={grpChatId}
                onInput={(e) => setGrpChatId((e.target as HTMLInputElement).value)}
                placeholder="-100123456789"
                class="input-base"
              />
              <input
                type="number"
                value={grpMaxMb}
                onInput={(e) => setGrpMaxMb((e.target as HTMLInputElement).value)}
                placeholder="Max MB"
                class="input-base"
              />
            </div>
            <input
              type="text"
              dir="ltr"
              value={grpAllowed}
              onInput={(e) => setGrpAllowed((e.target as HTMLInputElement).value)}
              placeholder="instagram,youtube (خالی = همه)"
              class="input-base"
            />
            <label class="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={grpVipOnly}
                onChange={(e) => setGrpVipOnly((e.target as HTMLInputElement).checked)}
              />
              <span>فقط اعضای VIP اجازه دانلود در این گروه داشته باشند</span>
            </label>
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
                  loadWatchers();
                } catch (err) {
                  onNotify((err as Error).message, true);
                } finally {
                  setSaving(false);
                }
              }}
              class="btn-secondary"
            >
              ذخیره قانون گروه
            </button>
            {groups.map((g) => (
              <div key={g.chat_id} class="inset-box px-3 py-2 text-xs flex items-center justify-between">
                <span class="font-bold" dir="ltr">{g.chat_id}</span>
                <span class="text-[10px] text-[var(--text-secondary)]">
                  {g.vip_only ? "VIP Only · " : ""}
                  {g.max_file_mb}MB · {g.allowed_platforms.length ? g.allowed_platforms.join(",") : "All"}
                </span>
              </div>
            ))}
          </AccordionGroup>
        </div>
      )}

      {section === "security" && (
        <div class="space-y-2.5">
          {/* Creative Studio moved from Dashboard */}
          <AccordionGroup
            title={t("studio_title")}
            subtitle={`${t("studio_podcast_short")} · ${t("studio_cover_short")} · ${t("studio_reel_short")}`}
            color="violet"
            icon={Sparkles}
            open={openGroup === "studio"}
            onToggle={() => toggleGroup("studio")}
          >
            <div class="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  hapticImpact("light");
                  setStudioTab(studioTab === "podcast" ? null : "podcast");
                }}
                class={`rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
                  studioTab === "podcast" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-info"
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
                class={`rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold transition ${
                  studioTab === "cover" ? "bg-[var(--accent)] text-[var(--text-on-accent)]" : "badge-accent"
                }`}
              >
                <Image size={15} />
                <span class="truncate max-w-full">{t("studio_cover_short")}</span>
              </button>

              <label class="badge-music rounded-xl py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer">
                <Film size={15} />
                <span class="truncate max-w-full">{t("studio_reel_short")}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  class="hidden"
                  onChange={async (e) => {
                    const files = (e.target as HTMLInputElement).files;
                    if (!files || !files.length) return;
                    setStudioBusy(true);
                    try {
                      const fd = new FormData();
                      Array.from(files)
                        .slice(0, 12)
                        .forEach((f) => fd.append("images", f));
                      await api.uploadBlob("/api/user/studio/reel", fd);
                      onNotify("🎬 ریلز اسلایدشو آماده و ارسال شد!");
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setStudioBusy(false);
                    }
                  }}
                />
              </label>
            </div>

            {studioTab === "podcast" && (
              <div class="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={podcastInput}
                  onInput={(e) => setPodcastInput((e.target as HTMLInputElement).value)}
                  placeholder={t("studio_podcast_ph")}
                  class="input-base flex-1 py-1.5 text-[11px]"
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
                      onNotify("✅ پادکست در تلگرام برایتان ارسال شد!");
                    } catch (err) {
                      onNotify((err as Error).message, true);
                    } finally {
                      setStudioBusy(false);
                    }
                  }}
                  class="btn-primary w-auto px-3 py-1.5 text-[11px] shrink-0"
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
                  placeholder="تیتر کاور (اختیاری)"
                  class="input-base flex-1 py-1.5 text-[11px]"
                />
                <label class="btn-primary w-auto px-3 py-1.5 text-[11px] shrink-0 cursor-pointer flex items-center">
                  <span>{t("studio_cover_short")}</span>
                  <input
                    type="file"
                    accept="image/*"
                    class="hidden"
                    onChange={async (e) => {
                      const file = (e.target as HTMLInputElement).files?.[0];
                      if (!file) return;
                      setStudioBusy(true);
                      try {
                        const fd = new FormData();
                        fd.append("file", file);
                        fd.append("title", coverTitle.trim() || "MediaPulse Cover");
                        const blob = await api.uploadBlob("/api/user/studio/cover", fd);
                        const objUrl = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = objUrl;
                        a.download = "cover_card.jpg";
                        a.click();
                        URL.revokeObjectURL(objUrl);
                        onNotify("✅ کاور با موفقیت دانلود شد!");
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

          {/* Pro AI Bot Commands Guide moved from Dashboard */}
          <AccordionGroup
            title={t("ai_tools_title")}
            subtitle={me.entitlements.allow_ai_tools ? t("ai_active") : "VIP Pro"}
            color="amber"
            icon={Zap}
            open={openGroup === "aiguide"}
            onToggle={() => toggleGroup("aiguide")}
          >
            <div dir="ltr" class="grid grid-cols-2 gap-1.5 text-xs font-mono font-bold text-center">
              <div class="inset-box py-2">/shazam</div>
              <div class="inset-box py-2">/transcript</div>
              <div class="inset-box py-2">/summary</div>
              <div class="inset-box py-2">/watermark</div>
            </div>
          </AccordionGroup>

          <AccordionGroup
            title={t("image_tools_title")}
            subtitle="PNG Cutout · OCR"
            color="green"
            icon={Scissors}
            open={openGroup === "imagetools"}
            onToggle={() => toggleGroup("imagetools")}
          >
            <p class="text-[11px] text-[var(--text-secondary)]">{t("image_tools_desc")}</p>
            <div class="grid grid-cols-2 gap-2">
              <label class="btn-secondary text-center cursor-pointer">
                <span>{t("tool_removebg_btn")}</span>
                <input
                  type="file"
                  accept="image/*"
                  class="hidden"
                  onChange={(e) => runImageTool("removebg", (e.target as HTMLInputElement).files?.[0])}
                />
              </label>
              <label class="btn-primary text-center cursor-pointer">
                <span>{t("tool_ocr_btn")}</span>
                <input
                  type="file"
                  accept="image/*"
                  class="hidden"
                  onChange={(e) => runImageTool("ocr", (e.target as HTMLInputElement).files?.[0])}
                />
              </label>
            </div>
            {cutoutUrl && (
              <div class="inset-box p-2.5 flex items-center justify-between gap-2">
                <img src={cutoutUrl} alt="PNG Cutout" class="w-14 h-14 object-contain rounded-xl bg-[var(--bg-elevated)]" />
                <a href={cutoutUrl} download="transparent.png" class="btn-secondary text-xs">
                  Download PNG ⬇️
                </a>
              </div>
            )}
            {ocrText !== null && (
              <div class="inset-box p-2.5 space-y-1.5">
                <pre class="text-[11px] whitespace-pre-wrap break-words font-sans">{ocrText}</pre>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(ocrText);
                    onNotify(t("copied_toast"));
                  }}
                  class="px-2.5 py-1 rounded-lg badge-accent text-[11px] font-bold"
                >
                  {t("copied_toast")}
                </button>
              </div>
            )}
          </AccordionGroup>

          {(me.entitlements.allow_private_ig || me.adult_enabled) && (
            <AccordionGroup
              title={`${t("ig_cookie_title")}${me.adult_enabled ? ` · ${t("age_verify_title")}` : ""}`}
              subtitle={me.user.is_age_verified ? t("age_verified") : "Pro Cookie & 18+"}
              color="pink"
              icon={KeyRound}
              open={openGroup === "privacy"}
              onToggle={() => toggleGroup("privacy")}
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
                    class="input-base"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={savePersonalCookie}
                    class="w-full py-2.5 rounded-2xl bg-brand-ig text-[var(--text-on-accent)] font-bold text-xs"
                  >
                    {t("ig_cookie_save")}
                  </button>
                </div>
              )}

              {me.adult_enabled && (
                <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div class="flex items-center justify-between">
                    <div class="font-bold text-xs">{t("age_verify_title")}</div>
                    <span class={`text-[11px] px-2 py-0.5 rounded-full font-bold ${me.user.is_age_verified ? "badge-success" : "badge-warning"}`}>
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
                        class="input-base flex-1"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          try {
                            const res = await api.post<{ message: string }>("/api/user/verify-age", { birth_date: birthDate });
                            hapticNotify("success");
                            onNotify(`✅ ${res.message}`);
                            onReloadMe();
                          } catch (err) {
                            hapticNotify("error");
                            onNotify((err as Error).message, true);
                          }
                        }}
                        class="btn-secondary"
                      >
                        {t("submit_btn")}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </AccordionGroup>
          )}

          <AccordionGroup
            title={t("reseller_title")}
            subtitle={`${(me.reseller_keys || []).length} ${lang === "en" ? "keys" : "کلید"}`}
            color="indigo"
            icon={Key}
            open={openGroup === "reseller"}
            onToggle={() => toggleGroup("reseller")}
          >
            {newApiKey && (
              <div class="inset-box p-2.5 space-y-1">
                <div class="text-[11px] text-status-success font-bold">{t("reseller_new_key")}</div>
                <div class="flex items-center justify-between gap-2">
                  <code dir="ltr" class="text-[11px] break-all">{newApiKey}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(newApiKey);
                      onNotify(t("copied_toast"));
                    }}
                    class="p-1.5 rounded-lg badge-accent"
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
                class="input-base flex-1"
              />
              <button type="button" disabled={saving} onClick={generateKey} class="btn-secondary">
                {t("reseller_create")}
              </button>
            </div>
            {me.reseller_keys && me.reseller_keys.length > 0 && (
              <div class="space-y-1.5">
                {me.reseller_keys.map((k) => (
                  <div key={k.id} class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                    <div>
                      <span class="font-bold">{k.name}</span> · <code dir="ltr">{k.key_prefix}...</code> ({k.requests_count} req)
                    </div>
                    <button type="button" onClick={() => revokeKey(k.id)} class="p-1 text-status-danger">
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </AccordionGroup>
        </div>
      )}
    </div>
  );
}

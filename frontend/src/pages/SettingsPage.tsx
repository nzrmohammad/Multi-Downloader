import { useEffect, useState } from "preact/hooks";
import { Check, CheckCircle2, ChevronDown, Crown, Download, Maximize2, Search, Shield, Sliders, Sparkles, User, X, Zap } from "lucide-preact";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { loyaltyRingClass } from "../components/BadgeCard";
import { ProfileAvatarModal } from "../components/ProfileAvatarModal";
import { AccountSection } from "../components/settings/AccountSection";
import { AppearanceSection } from "../components/settings/AppearanceSection";
import { AutomationSection } from "../components/settings/AutomationSection";
import { DownloadsSection } from "../components/settings/DownloadsSection";
import { SecurityAiSection } from "../components/settings/SecurityAiSection";
import { api } from "../lib/api";
import { createT, type Lang } from "../lib/i18n";
import { getTelegramUserPhoto, hapticImpact } from "../lib/telegram";
import {
  ACCENT_SWATCHES,
  type BadgeSideId,
  type CardStyleId,
  type DensityId,
  type FontId,
  type GlassLevelId,
  type QuotaModeId,
  type QuotaStyleId,
  type SkinId,
  type TextScaleId,
  type WalletCardColorId,
} from "../lib/themePresets";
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

export type SettingsSection = "account" | "appearance" | "downloads" | "automation" | "security";

const SETTINGS_QUICK_INDEX: {
  section: SettingsSection;
  group: string;
  fa: string;
  en: string;
  kw: string;
}[] = [
  { section: "account", group: "badges", fa: "مدال‌ها و دستاوردها", en: "Badges & Awards", kw: "badge medal achievement جایزه مدال" },
  { section: "account", group: "referral", fa: "دعوت و QR کد", en: "Referral & QR Code", kw: "referral invite qr دعوت رفرال کد" },
  { section: "account", group: "loyalty", fa: "باشگاه وفاداری", en: "Loyalty Tier", kw: "loyalty points discount وفاداری امتیاز" },
  { section: "appearance", group: "colors", fa: "رنگ، پوسته و تم", en: "Theme, Accent & Skins", kw: "theme skin accent رنگ پوسته تم تاریک روشن" },
  { section: "appearance", group: "layout", fa: "سبک کارت‌ها و سهمیه", en: "Cards, Glass & Quota", kw: "glass solid card quota شیشه کارت سهمیه" },
  { section: "appearance", group: "typography", fa: "فونت و کارت کیف پول", en: "Font & 3D Wallet", kw: "font handwriting scale 3d فونت دستخط کارت" },
  { section: "downloads", group: "defaults", fa: "فرمت پیش‌فرض پلتفرم‌ها", en: "Platform Formats", kw: "format youtube instagram mp4 mp3 فرمت پیش‌فرض پلتفرم" },
  { section: "downloads", group: "presets", fa: "تنظیمات سریع دانلود", en: "Quick Presets", kw: "preset quality privacy متادیتا کیفیت" },
  { section: "downloads", group: "caption", fa: "موتور کپشن و برش فایل", en: "Caption & Auto-Split", kw: "caption strip split کپشن لینک" },
  { section: "automation", group: "watchers", fa: "دیده‌بان خودکار", en: "Auto Watcher", kw: "watch monitor rss دیده‌بان کانال" },
  { section: "automation", group: "cloud", fa: "اتصال ابری و وب‌هوک", en: "Cloud & Webhook", kw: "cloud webhook n8n ابر وب‌هوک" },
  { section: "automation", group: "brand", fa: "واترمارک و فایل برند", en: "Watermark & Brand", kw: "watermark logo intro outro واترمارک لوگو" },
  { section: "security", group: "studio", fa: "استودیو خلاقیت", en: "Creative Studio", kw: "podcast cover reel پادکست کاور ریلز" },
  { section: "security", group: "imagetools", fa: "ابزار سریع تصویر", en: "Quick Image Tools", kw: "ocr removebg ai متن حذف پس‌زمینه" },
  { section: "security", group: "privacy", fa: "کوکی اینستاگرام", en: "IG Cookie & 18+", kw: "cookie ig age verification کوکی اینستا" },
  { section: "security", group: "reseller", fa: "کلیدهای API", en: "API Keys", kw: "api key token کلید" },
];

interface Props {
  me: MePayload;
  lang: Lang;
  initialSection?: SettingsSection;
  theme: "dark" | "light";
  accent: string;
  font: FontId;
  density: DensityId;
  skin: SkinId;
  cardStyle: CardStyleId;
  glassLevel: GlassLevelId;
  textScale: TextScaleId;
  reduceMotion: boolean;
  walletCard3d: boolean;
  walletCardColor: WalletCardColorId;
  quotaStyle: QuotaStyleId;
  quotaMode: QuotaModeId;
  badgeSide: BadgeSideId;
  onChangeLanguage: (next: Lang) => void;
  onToggleTheme: () => void;
  onChangeAccent: (hex: string) => void;
  onChangeFont: (font: FontId) => void;
  onChangeDensity: (density: DensityId) => void;
  onChangeSkin: (skin: SkinId) => void;
  onChangeCardStyle: (style: CardStyleId) => void;
  onChangeGlassLevel: (level: GlassLevelId) => void;
  onChangeTextScale: (scale: TextScaleId) => void;
  onToggleReduceMotion: () => void;
  onToggleWalletCard3d: () => void;
  onChangeWalletCardColor: (color: WalletCardColorId) => void;
  onChangeQuotaStyle: (style: QuotaStyleId) => void;
  onChangeQuotaMode: (mode: QuotaModeId) => void;
  onChangeBadgeSide: (side: BadgeSideId) => void;
  onResetAppearance?: () => void;
  onReloadMe: () => void;
  onOpenShop?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SettingsPage(props: Props) {
  const { me, lang, initialSection = "account", onReloadMe, onOpenShop, onNotify } = props;
  const t = createT(lang);

  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [openGroup, setOpenGroup] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");

  const [referral, setReferral] = useState<ReferralSummary | null>(me.referral || null);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderboardItem[]>([]);
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [watchers, setWatchers] = useState<WatchSubscriptionItem[]>([]);
  const [bridges, setBridges] = useState<ChannelBridgeItem[]>([]);
  const [groups, setGroups] = useState<GroupConfigItem[]>([]);
  const [bundles, setBundles] = useState<ChannelBundleItem[]>([]);
  const [modItems, setModItems] = useState<PendingModerationItem[]>([]);
  const [myInvites, setMyInvites] = useState<AccessInviteItem[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [profileCheckOpen, setProfileCheckOpen] = useState(false);

  useEffect(() => {
    setSection(initialSection);
    setOpenGroup("");
  }, [initialSection]);

  async function loadAccountData() {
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
      // ignore transient offline error
    }
  }

  useEffect(() => {
    loadAccountData();
  }, []);

  function switchTab(next: SettingsSection) {
    hapticImpact("light");
    setSection(next);
    setOpenGroup("");
  }

  function toggleGroup(id: string) {
    setOpenGroup((prev) => (prev === id ? "" : id));
  }

  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;

  const tabs: { id: SettingsSection; label: string; icon: typeof User; tileClass: string }[] = [
    { id: "account", label: t("account_tab_profile"), icon: User, tileClass: "ios-tile-blue" },
    { id: "appearance", label: t("account_tab_appearance"), icon: Sparkles, tileClass: "ios-tile-violet" },
    { id: "downloads", label: t("account_tab_downloads"), icon: Download, tileClass: "ios-tile-cyan" },
    { id: "automation", label: t("account_tab_automation"), icon: Sliders, tileClass: "ios-tile-amber" },
    { id: "security", label: t("account_tab_security"), icon: Shield, tileClass: "ios-tile-green" },
  ];

  const trimmedQ = searchQuery.trim().toLowerCase();
  const matchedSettings = trimmedQ
    ? SETTINGS_QUICK_INDEX.filter(
        (item) =>
          item.fa.toLowerCase().includes(trimmedQ) ||
          item.en.toLowerCase().includes(trimmedQ) ||
          item.kw.toLowerCase().includes(trimmedQ),
      )
    : [];

  return (
    <div class="space-y-3.5">
      {/* Remnabot Profile Hero Card */}
      <div class="glass-card rounded-3xl p-4 text-center space-y-2.5 relative">
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setSearchOpen((prev) => {
              if (prev) setSearchQuery("");
              return !prev;
            });
          }}
          title={t("settings_search_ph")}
          aria-label={t("settings_search_ph")}
          class={`absolute top-3 end-3 w-8 h-8 rounded-full flex items-center justify-center transition ${
            searchOpen ? "badge-accent" : "badge-muted"
          }`}
        >
          {searchOpen ? <X size={14} /> : <Search size={14} />}
        </button>
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setAvatarOpen(true);
          }}
          aria-label="Zoom avatar"
          class="group relative w-16 h-16 mx-auto block rounded-full transition active:scale-95"
        >
          <div class={`w-full h-full rounded-full p-0.5 flex items-center justify-center overflow-hidden shadow-lg ${loyaltyRingClass(me.loyalty?.points || 0)}`}>
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
            ) : (
              <div class="w-full h-full rounded-full bg-[var(--accent-soft)] flex items-center justify-center text-xl font-bold text-[var(--accent)]">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <span class="avatar-check-pulse absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-status-success text-[var(--text-on-accent)] border-2 border-[var(--bg-surface)] flex items-center justify-center">
            <Check size={11} strokeWidth={3} />
          </span>
          <span class="absolute -top-0.5 -left-0.5 w-5 h-5 rounded-full glass-card border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center opacity-85 group-hover:opacity-100">
            <Maximize2 size={9} />
          </span>
        </button>

        <div dir="ltr" class="font-bold text-sm flex items-center justify-center gap-1.5 flex-wrap select-text">
          <span>{displayName}</span>
          {me.user.username && (
            <>
              <span class="text-[var(--text-secondary)]">-</span>
              <span dir="ltr" class="text-xs font-bold text-[var(--accent)]">
                @{me.user.username}
              </span>
            </>
          )}
        </div>

        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="px-3 py-1 rounded-full inset-box text-[11px] font-bold text-status-success inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-status-success" />
            <span>{t("account_active_user")}</span>
          </span>
          <span
            class={`px-3 py-1 rounded-full inset-box text-[11px] font-bold inline-flex items-center gap-1 ${
              me.user.phone_verified
                ? "text-status-success"
                : me.entitlements.is_paid
                  ? "text-[var(--accent)]"
                  : "text-[var(--text-secondary)]"
            }`}
          >
            {me.user.phone_verified ? (
              <CheckCircle2 size={12} />
            ) : me.entitlements.is_paid ? (
              <Crown size={12} />
            ) : (
              <Zap size={12} />
            )}
            <span>{me.user.phone_verified ? t("account_verified_badge") : me.entitlements.plan_name}</span>
          </span>
        </div>

        {/* Minimal 3-Column Profile KPI Strip */}
        <div class="grid grid-cols-3 gap-2 pt-2">
          <div class="inset-box rounded-2xl py-2 px-1.5 text-center">
            <div class="text-[10px] text-[var(--text-secondary)] truncate">{lang === "en" ? "Plan" : "اشتراک"}</div>
            <div class="text-xs font-extrabold text-[var(--accent)] truncate mt-0.5">
              {me.entitlements.plan_name}
            </div>
          </div>
          <div class="inset-box rounded-2xl py-2 px-1.5 text-center">
            <div class="text-[10px] text-[var(--text-secondary)] truncate">{lang === "en" ? "Loyalty" : "امتیاز"}</div>
            <div dir="ltr" class="text-xs font-extrabold text-status-warning tabular-nums mt-0.5">
              <AnimatedNumber value={me.loyalty?.points || 0} />
            </div>
          </div>
          <div class="inset-box rounded-2xl py-2 px-1.5 text-center">
            <div class="text-[10px] text-[var(--text-secondary)] truncate">{lang === "en" ? "Invites" : "دعوت‌ها"}</div>
            <div dir="ltr" class="text-xs font-extrabold text-status-success tabular-nums mt-0.5">
              <AnimatedNumber value={referral?.invited_count ?? me.referral?.invited_count ?? 0} />
            </div>
          </div>
        </div>

        {/* Compact Collapsible Profile Completion Row */}
        {(() => {
          const checks = [
            { id: "phone", ok: Boolean(me.user.phone_verified), label: lang === "en" ? "Phone" : "شماره" },
            { id: "email", ok: Boolean(me.user.email), label: lang === "en" ? "Email" : "ایمیل" },
            { id: "bday", ok: Boolean(me.birthday?.birth_date), label: lang === "en" ? "Birthday" : "تولد" },
            { id: "ref", ok: (referral?.invited_count ?? me.referral?.invited_count ?? 0) > 0, label: lang === "en" ? "Invite" : "دعوت" },
          ];
          const doneCount = checks.filter((c) => c.ok).length;
          const missingCount = checks.length - doneCount;
          const pct = Math.round((doneCount / checks.length) * 100);
          if (pct >= 100) return null;
          return (
            <div class="inset-box rounded-2xl overflow-hidden text-start">
              <button
                type="button"
                aria-expanded={profileCheckOpen}
                onClick={() => {
                  hapticImpact("light");
                  setProfileCheckOpen((v) => !v);
                }}
                class="w-full px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-[11.5px] font-bold truncate">
                    {lang === "en" ? "Profile completion" : "تکمیل پروفایل"}
                  </span>
                  <span class="badge-warning px-2 py-0.5 rounded-full text-[9.5px] font-bold shrink-0 tabular-nums">
                    {lang === "en" ? `${missingCount} left` : `${missingCount} مورد`}
                  </span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span dir="ltr" class="text-[11px] font-extrabold text-[var(--accent)] tabular-nums">
                    {pct}%
                  </span>
                  <ChevronDown
                    size={14}
                    class={`text-[var(--text-secondary)] transition-transform ${profileCheckOpen ? "rotate-180" : ""}`}
                  />
                </div>
              </button>
              {profileCheckOpen && (
                <div class="px-3 pb-3 pt-0.5 space-y-2 border-t border-[var(--border-subtle)] anim-pop">
                  <div class="h-1.5 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden mt-2">
                    <div
                      class="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }}
                    />
                  </div>
                  <div class="flex items-center gap-1.5 flex-wrap">
                    {checks.filter((c) => !c.ok).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSection("account");
                          setOpenGroup(c.id === "ref" ? "referral" : "identity");
                        }}
                        class="px-2.5 py-1 rounded-full badge-accent text-[10px] font-bold"
                      >
                        + {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Collapsible Quick Settings Jump Search */}
      {(searchOpen || trimmedQ) && (
        <div class="space-y-2 anim-pop">
          <div class="flex items-center gap-2 glass-card rounded-2xl px-3 py-1.5">
            <Search size={14} class="text-[var(--text-secondary)] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onInput={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
              placeholder={t("settings_search_ph")}
              class="w-full bg-transparent text-xs py-1 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                class="w-6 h-6 rounded-full badge-muted flex items-center justify-center shrink-0"
                aria-label="Clear"
              >
                <X size={12} />
              </button>
            )}
          </div>
          {trimmedQ && (
            <div class="glass-card rounded-2xl p-2 flex flex-wrap gap-1.5 anim-pop">
              {matchedSettings.length === 0 ? (
                <span class="text-[11px] text-[var(--text-secondary)] px-1">{t("settings_search_no_hit")}</span>
              ) : (
                matchedSettings.slice(0, 6).map((item) => (
                  <button
                    key={`${item.section}-${item.group}`}
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setSection(item.section);
                      setOpenGroup(item.group);
                      setSearchQuery("");
                      setSearchOpen(false);
                    }}
                    class="px-2.5 py-1 rounded-full badge-accent text-[11px] font-bold"
                  >
                    {lang === "en" ? item.en : item.fa}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Single-Row Horizontal Tab Bar */}
      <div class="glass-card rounded-2xl p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
        {tabs.map(({ id, label, icon: Icon, tileClass }) => (
          <button
            key={id}
            type="button"
            onClick={() => switchTab(id)}
            class={`shrink-0 flex-1 min-w-fit rounded-xl py-2 px-2.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-bold whitespace-nowrap transition ${
              section === id ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
            }`}
          >
            <span class={`mini-tab-icon shrink-0 ${tileClass}`}>
              <Icon size={11} />
            </span>
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Live Current-Configuration Summary Strip */}
      <div class="flex items-center justify-center gap-1.5 flex-wrap px-1 text-[10.5px]">
        <span class="inset-box px-2.5 py-1 rounded-full font-semibold text-[var(--text-secondary)]">
          {props.theme === "dark" ? (lang === "en" ? "Dark" : "تاریک") : (lang === "en" ? "Light" : "روشن")}
          {" - "}
          {lang === "en"
            ? (ACCENT_SWATCHES.find((s) => s.hex === props.accent) || ACCENT_SWATCHES[0]).label_en
            : (ACCENT_SWATCHES.find((s) => s.hex === props.accent) || ACCENT_SWATCHES[0]).label_fa}
        </span>
        {me.user.presets?.data_saver && (
          <span class="badge-info px-2.5 py-1 rounded-full font-bold">
            {lang === "en" ? "Data Saver" : "ذخیره حجم"}
          </span>
        )}
        {me.user.presets?.auto_renew_wallet && (
          <span class="badge-success px-2.5 py-1 rounded-full font-bold">
            {lang === "en" ? "Auto-Renew" : "تمدید خودکار"}
          </span>
        )}
        {me.user.presets?.quiet_hours?.enabled && (
          <span dir="ltr" class="badge-muted px-2.5 py-1 rounded-full font-bold tabular-nums">
            🔕 {String(me.user.presets.quiet_hours.start_hour).padStart(2, "0")}-{String(me.user.presets.quiet_hours.end_hour).padStart(2, "0")}
          </span>
        )}
      </div>

      {section === "account" && (
        <AccountSection
          me={me}
          lang={lang}
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
          userReport={userReport}
          referral={referral}
          leaderboard={leaderboard}
          onReloadMe={onReloadMe}
          onOpenShop={onOpenShop}
          onNotify={onNotify}
        />
      )}

      {section === "downloads" && (
        <DownloadsSection
          me={me}
          lang={lang}
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
          onReloadMe={onReloadMe}
          onNotify={onNotify}
        />
      )}

      {section === "appearance" && (
        <AppearanceSection
          {...props}
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
        />
      )}

      {section === "automation" && (
        <AutomationSection
          me={me}
          lang={lang}
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
          watchers={watchers}
          bridges={bridges}
          groups={groups}
          bundles={bundles}
          modItems={modItems}
          myInvites={myInvites}
          onReloadWatchers={loadAccountData}
          onReloadMe={onReloadMe}
          onNotify={onNotify}
        />
      )}

      {section === "security" && (
        <SecurityAiSection
          me={me}
          lang={lang}
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
          onReloadMe={onReloadMe}
          onNotify={onNotify}
        />
      )}
      <ProfileAvatarModal
        open={avatarOpen}
        me={me}
        lang={lang}
        photoUrl={photoUrl}
        onClose={() => setAvatarOpen(false)}
      />
    </div>
  );
}

import { useEffect, useRef, useState } from "preact/hooks";
import { Check, CheckCircle2, ChevronDown, Crown, Download, Maximize2, Search, Shield, Sparkles, User, Workflow, X, Zap } from "lucide-preact";
import { loyaltyRingClass } from "../components/BadgeCard";
import { ProfileAvatarModal } from "../components/ProfileAvatarModal";
import { SearchPillInput } from "../components/SearchPillInput";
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

export type SettingsSection = "account" | "appearance" | "downloads" | "automation" | "tools" | "security";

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
  { section: "tools", group: "studio", fa: "استودیو خلاقیت", en: "Creative Studio", kw: "podcast cover reel پادکست کاور ریلز" },
  { section: "tools", group: "aiguide", fa: "ابزارهای هوشمند AI", en: "AI Bot Tools", kw: "ai shazam transcript summary هوش مصنوعی" },
  { section: "tools", group: "imagetools", fa: "ابزار سریع تصویر", en: "Quick Image Tools", kw: "ocr removebg ai متن حذف پس‌زمینه" },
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
  const tabBtnRefs = useRef<Partial<Record<SettingsSection, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const el = tabBtnRefs.current[section];
    if (el) {
      window.requestAnimationFrame(() => {
        el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      });
    }
  }, [section]);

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
    { id: "automation", label: t("account_tab_automation"), icon: Workflow, tileClass: "ios-tile-amber" },
    { id: "tools", label: lang === "en" ? "Tools" : "ابزارها", icon: Sparkles, tileClass: "ios-tile-violet" },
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
    <div class="space-y-4">
      {/* Remnabot Profile Hero Card */}
      <div class="glass-card rounded-card p-4 text-center space-y-2.5 relative">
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
          class={`absolute top-3 end-3 btn-icon transition ${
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
              <div class="w-full h-full rounded-full bg-accent-soft flex items-center justify-center text-display font-bold text-accent">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <span class="avatar-check-pulse absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-status-success text-on-accent border-2 border-surface flex items-center justify-center">
            <Check size={11} strokeWidth={3} />
          </span>
          <span class="absolute -top-0.5 -left-0.5 w-5 h-5 rounded-full glass-card border border-subtle text-secondary flex items-center justify-center opacity-85 group-hover:opacity-100">
            <Maximize2 size={9} />
          </span>
        </button>

        <div dir="ltr" class="font-bold text-subhead flex items-center justify-center gap-1.5 flex-wrap select-text">
          <span>{displayName}</span>
          {me.user.username && (
            <>
              <span class="text-secondary">-</span>
              <span dir="ltr" class="text-body font-bold text-accent">
                @{me.user.username}
              </span>
            </>
          )}
        </div>

        <div class="flex items-center justify-center gap-2 flex-wrap">
          <span class="px-3 py-1 rounded-full inset-box text-meta font-bold text-status-success inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-status-success" />
            <span>{t("account_active_user")}</span>
          </span>
          <span
            class={`px-3 py-1 rounded-full inset-box text-meta font-bold inline-flex items-center gap-1 ${
              me.user.phone_verified
                ? "text-status-success"
                : me.entitlements.is_paid
                  ? "text-accent"
                  : "text-secondary"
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
            <div class="inset-box overflow-hidden text-start">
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
                  <span class="text-meta font-bold truncate">
                    {lang === "en" ? "Profile completion" : "تکمیل پروفایل"}
                  </span>
                  <span class="badge-warning px-2 py-0.5 rounded-full text-badge font-bold shrink-0 tabular-nums">
                    {lang === "en" ? `${missingCount} left` : `${missingCount} مورد`}
                  </span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span dir="ltr" class="text-meta font-extrabold text-accent tabular-nums">
                    {pct}%
                  </span>
                  <ChevronDown
                    size={14}
                    class={`text-secondary transition-transform ${profileCheckOpen ? "rotate-180" : ""}`}
                  />
                </div>
              </button>
              {profileCheckOpen && (
                <div class="px-3 pb-3 pt-0.5 space-y-2 border-t border-subtle anim-pop">
                  <div class="h-1.5 w-full rounded-full bg-gauge-track overflow-hidden mt-2">
                    <div
                      class="h-full rounded-full transition-all duration-500 progress-shimmer"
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
                        class="px-2.5 py-1 rounded-full badge-accent text-badge font-bold"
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
          <SearchPillInput
            value={searchQuery}
            onInput={setSearchQuery}
            placeholder={t("settings_search_ph")}
            surface="glass"
            autoFocus
            clearAriaLabel="Clear"
          />
          {trimmedQ && (
            <div class="glass-card rounded-card p-2 flex flex-wrap gap-1.5 anim-pop">
              {matchedSettings.length === 0 ? (
                <span class="field-hint px-1">{t("settings_search_no_hit")}</span>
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
                    class="px-2.5 py-1 rounded-full badge-accent text-meta font-bold"
                  >
                    {lang === "en" ? item.en : item.fa}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Horizontal Scrollable Tab Bar */}
      <div class="glass-card rounded-card p-1.5 overflow-hidden">
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar scroll-smooth snap-x">
          {tabs.map(({ id, label, icon: Icon, tileClass }) => (
            <button
              key={id}
              ref={(el) => {
                tabBtnRefs.current[id] = el;
              }}
              type="button"
              onClick={() => switchTab(id)}
              class={`shrink-0 flex-1 min-w-fit snap-center rounded-xl py-2.5 px-3 inline-flex items-center justify-center gap-1.5 text-body font-bold whitespace-nowrap transition ${
                section === id ? "ios-segment-active text-primary" : "text-secondary"
              }`}
            >
              <span class={`w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 ${tileClass}`}>
                <Icon size={12} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </div>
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

      {section === "tools" && (
        <SecurityAiSection
          me={me}
          lang={lang}
          mode="tools"
          openGroup={openGroup}
          onToggleGroup={toggleGroup}
          onReloadMe={onReloadMe}
          onNotify={onNotify}
        />
      )}

      {section === "security" && (
        <SecurityAiSection
          me={me}
          lang={lang}
          mode="security"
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

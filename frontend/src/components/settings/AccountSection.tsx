import { useEffect, useRef, useState } from "preact/hooks";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Gift,
  Globe,
  Mail,
  Phone,
  QrCode,
  Share2,
  Trophy,
  Tv,
  User,
  Users,
  X,
  Zap,
} from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { BadgeCard } from "../BadgeCard";
import { IosTile } from "../IosTile";
import { PickerField } from "../PickerField";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { daysSinceIso, fmtJalaliShortDate, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../lib/telegram";
import type { MePayload, ReferralLeaderboardItem, ReferralSummary, UserReportPayload } from "../../types";
import { InfoValueRow, IosToggleRow } from "./SettingControls";
import { BirthdayCountdownModal, MembershipJourneyModal } from "./AccountMilestoneModals";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  userReport: UserReportPayload | null;
  referral: ReferralSummary | null;
  leaderboard: ReferralLeaderboardItem[];
  onReloadMe: () => void;
  onOpenShop?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AccountSection({
  me,
  lang,
  openGroup,
  onToggleGroup,
  userReport,
  referral,
  leaderboard,
  onReloadMe,
  onOpenShop: _onOpenShop,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [bdayModalOpen, setBdayModalOpen] = useState(false);
  const [proxiesOpen, setProxiesOpen] = useState(false);
  const [copiedProxyId, setCopiedProxyId] = useState<string | null>(null);
  const proxyCopyTimerRef = useRef<number | null>(null);
  const [showQr, setShowQr] = useState(false);

  const activeTutorials = (me.visual_tutorials || []).filter((tItem) => tItem.active);
  const activeProxies = (me.telegram_proxies || []).filter((px) => px.active);
  const [qrUrl, setQrUrl] = useState("");
  const [qrFailed, setQrFailed] = useState(false);
  const [emailInput, setEmailInput] = useState(me.user.email || "");
  const [editingEmail, setEditingEmail] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [bdayInput, setBdayInput] = useState("");
  const [editingBday, setEditingBday] = useState(false);
  const [savingBday, setSavingBday] = useState(false);
  const earnedBadgesCount = userReport ? userReport.badges.filter((b) => b.earned).length : 0;

  useEffect(() => {
    setEmailInput(me.user.email || "");
  }, [me.user.email]);

  async function saveEmail() {
    setSavingEmail(true);
    try {
      await api.post("/api/user/settings", { email: emailInput.trim() });
      hapticNotify("success");
      setEditingEmail(false);
      onNotify(t("setting_email_saved"));
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSavingEmail(false);
    }
  }
  async function saveBirthday() {
    if (!bdayInput.trim()) return;
    setSavingBday(true);
    try {
      const res = await api.post<{ message: string }>("/api/user/birthday", { birth_date: bdayInput.trim() });
      setBdayInput("");
      setEditingBday(false);
      hapticNotify("success");
      onNotify(res.message);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setSavingBday(false);
    }
  }

  const totalBadgesCount = userReport ? userReport.badges.length : 6;
  const bday = me.birthday;

  useEffect(() => {
    return () => {
      if (proxyCopyTimerRef.current !== null) {
        window.clearTimeout(proxyCopyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showQr) {
      setQrUrl("");
      setQrFailed(false);
      return;
    }
    let objUrl = "";
    let cancelled = false;
    setQrFailed(false);
    api
      .downloadBlob("/api/user/referral/qr")
      .then((blob) => {
        if (cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setQrUrl(objUrl);
      })
      .catch(() => {
        if (!cancelled) setQrFailed(true);
      });
    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [showQr]);

  async function copyText(val: string, toastMsg?: string) {
    try {
      await navigator.clipboard.writeText(val);
      hapticNotify("success");
      onNotify(toastMsg || t("copied_toast"));
    } catch {
      hapticNotify("error");
      onNotify(lang === "en" ? "Clipboard access blocked." : "دسترسی به کلیپ‌بورد مسدود است.", true);
    }
  }

  function shareReferralLink() {
    const botSlug = (me.bot_username || "").replace(/^@/, "");
    const fallbackLink = botSlug ? `https://t.me/${botSlug}?start=ref_${me.user.telegram_id}` : "";
    const link = referral?.invite_link || fallbackLink;
    if (!link) return;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t("referral_share_text"))}`;
    openTelegramUrl(shareUrl);
  }

  const loyaltyPts = me.loyalty?.points ?? 0;
  const rawNextTierPts = me.loyalty?.next_target_points;
  const maxTierReached = rawNextTierPts === null || rawNextTierPts === undefined;
  const nextTierPts = rawNextTierPts || Math.max(100, loyaltyPts);
  const loyaltyPct = maxTierReached ? 100 : Math.min(100, Math.round((loyaltyPts / nextTierPts) * 100));

  return (
    <div class="space-y-2.5">
      {/* 1. Badges & Achievements */}
      <AccordionGroup
        title={t("account_badges_title")}
        badge={`${earnedBadgesCount} / ${totalBadgesCount}`}
        color="amber"
        icon={Award}
        open={openGroup === "badges"}
        onToggle={() => onToggleGroup("badges")}
      >
        {userReport ? (
          <div class="grid grid-cols-2 gap-1.5">
            {userReport.badges.map((b) => (
              <BadgeCard key={b.id} badge={b} lang={lang} />
            ))}
          </div>
        ) : (
          <div class="h-16 rounded-2xl anim-shimmer" />
        )}
      </AccordionGroup>

      {/* 2. Account Details (Remna Hub structured list) */}
      <AccordionGroup
        title={t("account_identity_title")}
        subtitle={t("account_identity_sub")}
        color="blue"
        icon={User}
        open={openGroup === "identity"}
        onToggle={() => onToggleGroup("identity")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <InfoValueRow
            label={t("setting_telegram_id")}
            value={String(me.user.telegram_id)}
            icon={User}
            color="blue"
            onCopy={() => copyText(String(me.user.telegram_id))}
          />
          <InfoValueRow
            label={t("setting_ref_code")}
            value={String(me.user.telegram_id)}
            icon={Users}
            color="blue"
            accentValue
            onCopy={() => copyText(String(me.user.telegram_id))}
          />
          <InfoValueRow
            label={t("setting_phone")}
            value={me.user.phone_number || t("email_not_set")}
            mutedValue={!me.user.phone_number}
            icon={Phone}
            color="cyan"
            verified={me.user.phone_verified}
          />
          <div>
            <InfoValueRow
              label={t("setting_email")}
              value={me.user.email || t("email_not_set")}
              mutedValue={!me.user.email}
              ltr={Boolean(me.user.email)}
              icon={Mail}
              color="blue"
              onEdit={() => setEditingEmail((prev) => !prev)}
            />
            {editingEmail && (
              <form
                class="px-3.5 pb-3 pt-1 space-y-1.5 anim-pop"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!savingEmail) saveEmail();
                }}
              >
                <div class="flex items-center gap-2">
                  <input
                    type="email"
                    dir="ltr"
                    value={emailInput}
                    onInput={(e) => setEmailInput((e.target as HTMLInputElement).value)}
                    placeholder={t("setting_email_ph")}
                    class="input-base rounded-2xl flex-1 py-1.5 px-3 text-left text-xs"
                  />
                  <button
                    type="submit"
                    disabled={savingEmail}
                    class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-bold shrink-0 disabled:opacity-50"
                  >
                    {t("save_btn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailInput(me.user.email || "");
                      setEditingEmail(false);
                    }}
                    aria-label="Cancel"
                    class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>
                <p class="text-[10.5px] text-[var(--text-secondary)]">{t("setting_email_hint")}</p>
              </form>
            )}
          </div>

          {me.user.created_at && (
            <InfoValueRow
              label={t("setting_joined_at")}
              value={fmtJalaliShortDate(me.user.created_at, lang)}
              icon={Clock}
              color="indigo"
              badge={(() => {
                const days = daysSinceIso(me.user.created_at);
                if (days === null) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      hapticImpact("light");
                      setJourneyOpen(true);
                    }}
                    dir={lang === "fa" ? "rtl" : "ltr"}
                    class="px-2 py-0.5 rounded-full badge-muted text-[11px] font-bold inline-flex items-center gap-1 tabular-nums transition active:scale-95"
                  >
                    <Clock size={11} class="text-[var(--text-secondary)] shrink-0" />
                    <span>{t("days_badge", { days })}</span>
                  </button>
                );
              })()}
            />
          )}

          {/* Jalali Birthday row + collapsible one-time input */}
          <div>
            <InfoValueRow
              label={t("bday_label")}
              value={bday?.birth_date || t("bday_not_set")}
              mutedValue={!bday?.birth_date}
              ltr={Boolean(bday?.birth_date)}
              icon={Gift}
              color="pink"
              badge={
                bday?.birth_date ? (
                  bday.is_today ? (
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setBdayModalOpen(true);
                      }}
                      dir="auto"
                      class="px-2 py-0.5 rounded-full badge-ig text-[10.5px] font-bold transition active:scale-95"
                    >
                      {t("bday_today_badge")}
                    </button>
                  ) : bday.days_until !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpact("light");
                        setBdayModalOpen(true);
                      }}
                      dir={lang === "fa" ? "rtl" : "ltr"}
                      class="px-2 py-0.5 rounded-full badge-muted text-[11px] font-bold inline-flex items-center gap-1 tabular-nums transition active:scale-95"
                    >
                      <Clock size={11} class="text-[var(--text-secondary)] shrink-0" />
                      <span>{t("days_badge", { days: bday.days_until })}</span>
                    </button>
                  ) : null
                ) : undefined
              }
              onEdit={!bday?.birth_date ? () => setEditingBday((prev) => !prev) : undefined}
            />
            {!bday?.birth_date && editingBday && (
              <form
                class="px-3.5 pb-3 pt-1 space-y-1.5 anim-pop"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!savingBday) saveBirthday();
                }}
              >
                <div class="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={bdayInput}
                    onInput={(e) => setBdayInput((e.target as HTMLInputElement).value)}
                    placeholder={t("bday_ph")}
                    class="input-base rounded-2xl flex-1 py-1.5 px-3 text-left text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={savingBday || !bdayInput.trim()}
                    class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-bold shrink-0 disabled:opacity-50"
                  >
                    {t("save_btn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBdayInput("");
                      setEditingBday(false);
                    }}
                    aria-label="Cancel"
                    class="w-7 h-7 rounded-full badge-muted flex items-center justify-center shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>
                <p class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">{t("bday_save_hint")}</p>
              </form>
            )}
          </div>

          <InfoValueRow
            label={t("setting_service_status")}
            value={me.entitlements.plan_name}
            icon={Zap}
            color="green"
            ltr={false}
            verified={Boolean(me.entitlements.is_paid)}
          />
          {me.streak && (
            <InfoValueRow
              label={t("setting_streak_days")}
              value={`${me.streak.days} ${lang === "fa" ? "روز 🔥" : "days 🔥"}`}
              icon={Flame}
              color="amber"
              ltr={false}
            />
          )}
        </div>

        {me.streak?.latest_coupon && (
          <div class="pt-1">
            <div class="flex items-center justify-between text-xs px-1">
              <span class="text-[var(--text-secondary)]">{t("streak_coupon_label")}</span>
              <button
                type="button"
                onClick={() => copyText(me.streak!.latest_coupon!)}
                class="font-bold text-status-success flex items-center gap-1"
              >
                <code>{me.streak.latest_coupon}</code>
                <Copy size={12} />
              </button>
            </div>
          </div>
        )}
      </AccordionGroup>

      {/* 3. Loyalty Tier Club (Screenshot 10 progress card) */}
      {me.loyalty && (
        <AccordionGroup
          title={`${t("loyalty_title")} ${lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa}`}
          subtitle={t("account_loyalty_sub")}
          badge={
            me.loyalty.discount_percent > 0
              ? t("loyalty_discount", { pct: me.loyalty.discount_percent })
              : t("account_no_discount")
          }
          badgeTone={me.loyalty.discount_percent > 0 ? "success" : "muted"}
          color="amber"
          icon={Trophy}
          open={openGroup === "loyalty"}
          onToggle={() => onToggleGroup("loyalty")}
        >
          <div class="space-y-2">
            <div class="flex items-center justify-between text-[11px] font-bold">
              <span class="text-[var(--text-secondary)]">{t("account_loyalty_sub")}</span>
              <span>{loyaltyPct}%</span>
            </div>
            <div class="h-2 w-full rounded-full bg-[var(--gauge-track)] overflow-hidden">
              <div class="h-full rounded-full bg-[var(--accent-solid)] transition-all" style={{ width: `${loyaltyPct}%` }} />
            </div>
            <div class="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>{t("loyalty_points", { pts: me.loyalty.points })}</span>
              <span>
                {maxTierReached
                  ? lang === "fa"
                    ? "بالاترین سطح وفاداری 🎉"
                    : "Max tier unlocked 🎉"
                  : lang === "fa"
                    ? `هدف بعدی: ${nextTierPts} امتیاز`
                    : `Next tier: ${nextTierPts} pts`}
              </span>
            </div>
            <div class="inset-box px-3 py-2.5 rounded-2xl flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <CheckCircle2 size={14} class="text-status-warning shrink-0" />
              <span>
                {lang === "fa"
                  ? "با تمدید اشتراک و فعالیت روزانه، امتیاز و درصد تخفیف وفاداری شما افزایش می‌یابد."
                  : "Renew plans & maintain daily streaks to unlock higher loyalty renewal discounts."}
              </span>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 4. Referral Hub (Screenshot 9: 3 KPIs, progress bar, URL + Promo Copy & Share) */}
      {referral && referral.referral_enabled !== false && (
        <AccordionGroup
          title={t("referral_title")}
          subtitle={t("referral_sub_clean", {
            bonus: referral.bonus_downloads_per_invite,
            pct: referral.commission_percent,
          })}
          color="cyan"
          icon={Users}
          open={openGroup === "referral"}
          onToggle={() => onToggleGroup("referral")}
        >
          {/* 3 KPI Boxes */}
          <div class="grid grid-cols-3 gap-2">
            <div class="inset-box p-2.5 text-center rounded-2xl">
              <div class="text-[10.5px] text-[var(--text-secondary)]">{t("referral_invited")}</div>
              <div class="font-bold text-sm mt-0.5 text-[var(--accent)]">{fmtToman(referral.invited_count, lang)}</div>
            </div>
            <div class="inset-box p-2.5 text-center rounded-2xl">
              <div class="text-[10.5px] text-[var(--text-secondary)]">
                {lang === "fa" ? "پاداش هر دعوت" : "Per Invite"}
              </div>
              <div class="font-bold text-sm mt-0.5 text-status-success inline-flex items-center justify-center gap-1 tabular-nums">
                <span dir="ltr">+{referral.bonus_downloads_per_invite}</span>
                <span>{lang === "fa" ? "دانلود" : "DL"}</span>
              </div>
            </div>
            <div class="inset-box p-2.5 text-center rounded-2xl">
              <div class="text-[10.5px] text-[var(--text-secondary)]">{t("referral_earned")}</div>
              <div class="font-bold text-xs mt-1 text-status-warning">
                {fmtToman(referral.commission_earned_toman, lang)} {t("toman_short")}
              </div>
            </div>
          </div>

          {/* Referral description */}
          <div class="text-xs font-bold pt-0.5 leading-relaxed text-justify">
            {t("referral_desc", { bonus: referral.bonus_downloads_per_invite, pct: referral.commission_percent })}
          </div>

          {/* Copyable Referral URL (URL left-to-right, QR + Copy icons on right) */}
          <div dir="ltr" class="inset-box px-3 py-2 flex items-center justify-between gap-2 rounded-2xl">
            <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)] text-left flex-1 min-w-0">
              {referral.invite_link}
            </code>
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={t("ref_qr_show")}
                onClick={() => {
                  hapticImpact("light");
                  setShowQr(true);
                }}
                class="p-1.5 rounded-lg inset-box text-[var(--accent)] transition active:scale-90"
              >
                <QrCode size={13} />
              </button>
              <button
                type="button"
                aria-label={t("referral_copy")}
                onClick={() => copyText(referral.invite_link, t("referral_copied"))}
                class="p-1.5 rounded-lg badge-accent transition active:scale-90"
              >
                <Copy size={13} />
              </button>
            </div>
          </div>

          {/* Action Pair */}
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => copyText(`${t("referral_share_text")}\n${referral.invite_link}`, t("referral_copied"))}
              class="btn-secondary rounded-full py-2.5 px-2 flex items-center justify-center gap-1 text-[10.5px] whitespace-nowrap min-w-0"
            >
              <Copy size={12} class="shrink-0" />
              <span class="truncate">{t("referral_ready_text")}</span>
            </button>
            <button
              type="button"
              onClick={shareReferralLink}
              class="btn-teal-action rounded-full py-2.5 px-2 font-bold flex items-center justify-center gap-1 text-[10.5px] whitespace-nowrap min-w-0"
            >
              <Share2 size={12} class="shrink-0" />
              <span class="truncate">{t("referral_share")}</span>
            </button>
          </div>

          <SheetModal
            open={showQr}
            onClose={() => setShowQr(false)}
            title={t("ref_qr_show")}
            subtitle={t("referral_title")}
            icon={QrCode}
            iconColor="cyan"
            maxWidthClass="max-w-[360px]"
          >
            <div class="inset-box p-4 rounded-2xl flex justify-center">
              {qrUrl ? (
                <img src={qrUrl} alt="Referral QR" class="w-48 h-48 rounded-2xl bg-[var(--text-on-accent)] p-2 shadow-sm" />
              ) : qrFailed ? (
                <div class="w-48 h-48 rounded-2xl flex items-center justify-center text-xs text-[var(--text-secondary)]">
                  {lang === "en" ? "QR unavailable" : "کد QR در دسترس نیست"}
                </div>
              ) : (
                <div class="w-48 h-48 rounded-2xl skeleton-pulse" />
              )}
            </div>
            <div dir="ltr" class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2">
              <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)] text-left flex-1 min-w-0">
                {referral.invite_link}
              </code>
              <button
                type="button"
                aria-label={t("referral_copy")}
                onClick={() => copyText(referral.invite_link, t("referral_copied"))}
                class="w-7 h-7 rounded-full badge-accent flex items-center justify-center shrink-0"
              >
                <Copy size={13} />
              </button>
            </div>
            <button
              type="button"
              onClick={shareReferralLink}
              class="btn-teal-action w-full py-2.5 rounded-full font-extrabold text-xs flex items-center justify-center gap-1.5"
            >
              <Share2 size={14} />
              <span>{t("referral_share")}</span>
            </button>
          </SheetModal>

          {/* Referral Milestones */}
          {referral.milestones && referral.milestones.length > 0 && (
            <div class="pt-1 border-t border-[var(--border-subtle)] space-y-1.5">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("milestones_title")}</div>
              <div class="flex flex-wrap gap-1.5">
                {referral.milestones.map((m) => (
                  <span
                    key={m.target}
                    class={`px-2.5 py-1 rounded-full text-[10.5px] font-bold tabular-nums inline-flex items-center gap-1 ${
                      m.reached || m.claimed ? "badge-success" : "badge-muted"
                    }`}
                  >
                    {m.reached || m.claimed ? <span>✓</span> : null}
                    <span>{m.target}</span>
                    <span>{lang === "fa" ? "←" : "→"}</span>
                    <span dir="ltr">+{m.bonus_downloads}</span>
                    <span>{lang === "fa" ? "دانلود" : "DL"}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Note banner */}
          <div class="notice-warning-box px-3 py-2 text-[11px] text-[var(--text-secondary)] leading-relaxed">
            💡 {t("referral_important_note")}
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

      {/* 5. Visual Tutorials & Tutorial Channel */}
      {(activeTutorials.length > 0 || Boolean(me.tutorial_channel_url)) && (
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setGuidesOpen(true);
          }}
          class="w-full glass-card rounded-3xl px-3.5 py-3 flex items-center justify-between gap-2.5 text-start transition active:scale-[0.99]"
        >
          <div class="flex items-center gap-3 min-w-0">
            <IosTile color="blue" icon={BookOpen} size={17} />
            <div class="min-w-0">
              <div class="font-bold text-[14px] leading-snug truncate">
                {lang === "en" ? "Guides & Visual Tutorials" : "آموزش استفاده و راهنمای تصویری"}
              </div>
              <div class="text-[11.5px] font-normal text-[var(--text-secondary)] mt-0.5 truncate">
                {activeTutorials.length > 0
                  ? lang === "en"
                    ? `${activeTutorials.length} step-by-step guides`
                    : `${activeTutorials.length} آموزش گام‌به‌گام دانلود`
                  : lang === "en"
                    ? "Open official tutorials channel"
                    : "مشاهده کانال رسمی آموزش و ترفندها"}
              </div>
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full badge-accent text-[10.5px] font-bold shrink-0 whitespace-nowrap">
            {activeTutorials.length > 0
              ? lang === "en"
                ? `${activeTutorials.length} guides`
                : `${activeTutorials.length} راهنما`
              : lang === "en"
                ? "Channel"
                : "کانال"}
          </span>
        </button>
      )}

      {/* 7. Smart Account Preferences: Auto-Renew & Quiet Hours */}
      <AccordionGroup
        title={lang === "en" ? "Smart Account Preferences" : "تنظیمات هوشمند حساب"}
        subtitle={lang === "en" ? "Auto-renew & quiet hours" : "تمدید خودکار و ساعت سکوت اعلان‌ها"}
        color="green"
        icon={Zap}
        open={openGroup === "preferences"}
        onToggle={() => onToggleGroup("preferences")}
      >
        <div class="divide-y divide-[var(--border-subtle)]">
          <IosToggleRow
            flat
            title={lang === "en" ? "Wallet Auto-Renew" : "تمدید خودکار از کیف پول"}
            subtitle={
              lang === "en"
                ? "Auto-renew active plan 24h before expiry if balance allows"
                : "تمدید خودکار اشتراک 24 ساعت قبل از انقضا در صورت کافی بودن موجودی"
            }
            checked={Boolean(me.user.presets?.auto_renew_wallet)}
            onToggle={async () => {
              const nextVal = !me.user.presets?.auto_renew_wallet;
              try {
                await api.post("/api/user/settings", { presets: { auto_renew_wallet: nextVal } });
                hapticNotify("success");
                onReloadMe();
              } catch (err) {
                hapticNotify("error");
                onNotify((err as Error).message, true);
              }
            }}
            icon={Zap}
            color="green"
          />
          <div>
            <IosToggleRow
              flat
              title={lang === "en" ? "Quiet Hours" : "ساعت سکوت اعلان‌ها"}
              subtitle={
                me.user.presets?.quiet_hours?.enabled
                  ? lang === "en"
                    ? `Muted ${me.user.presets.quiet_hours.start_hour}:00–${me.user.presets.quiet_hours.end_hour}:00`
                    : `بی‌صدا از ${me.user.presets.quiet_hours.start_hour}:00 تا ${me.user.presets.quiet_hours.end_hour}:00`
                  : lang === "en"
                    ? "Silence digest & bot alerts overnight"
                    : "عدم ارسال خلاصه هفتگی و اعلان‌های غیراضطراری در شب"
              }
              checked={Boolean(me.user.presets?.quiet_hours?.enabled)}
              onToggle={async () => {
                const curr = me.user.presets?.quiet_hours || { enabled: false, start_hour: 0, end_hour: 8 };
                try {
                  await api.post("/api/user/settings", {
                    presets: { quiet_hours: { ...curr, enabled: !curr.enabled } },
                  });
                  hapticNotify("success");
                  onReloadMe();
                } catch (err) {
                  hapticNotify("error");
                  onNotify((err as Error).message, true);
                }
              }}
              icon={Clock}
              color="indigo"
            />
            {me.user.presets?.quiet_hours?.enabled && (
              <div dir="ltr" class="flex items-center justify-center gap-2 pb-2 pt-1 text-[11px]">
                <PickerField
                  compact
                  ltr
                  title="ساعت شروع حالت سکوت"
                  icon={Clock}
                  iconColor="indigo"
                  value={String(me.user.presets.quiet_hours.start_hour)}
                  onChange={async (val) => {
                    const h = Number(val);
                    const curr = me.user.presets?.quiet_hours || { enabled: true, start_hour: 0, end_hour: 8 };
                    await api.post("/api/user/settings", {
                      presets: { quiet_hours: { ...curr, start_hour: h } },
                    });
                    onReloadMe();
                  }}
                  options={Array.from({ length: 24 }, (_, h) => ({
                    value: String(h),
                    label: `${String(h).padStart(2, "0")}:00`,
                    ltr: true,
                  }))}
                  class="min-w-[88px]"
                />
                <span class="text-[var(--text-secondary)]">→</span>
                <PickerField
                  compact
                  ltr
                  title="ساعت پایان حالت سکوت"
                  icon={Clock}
                  iconColor="indigo"
                  value={String(me.user.presets.quiet_hours.end_hour)}
                  onChange={async (val) => {
                    const h = Number(val);
                    const curr = me.user.presets?.quiet_hours || { enabled: true, start_hour: 0, end_hour: 8 };
                    await api.post("/api/user/settings", {
                      presets: { quiet_hours: { ...curr, end_hour: h } },
                    });
                    onReloadMe();
                  }}
                  options={Array.from({ length: 24 }, (_, h) => ({
                    value: String(h),
                    label: `${String(h).padStart(2, "0")}:00`,
                    ltr: true,
                  }))}
                  class="min-w-[88px]"
                />
              </div>
            )}
          </div>
        </div>
      </AccordionGroup>

      {/* 8. Telegram MTProto Proxies */}
      {activeProxies.length > 0 && (
        <button
          type="button"
          onClick={() => {
            hapticImpact("light");
            setProxiesOpen(true);
          }}
          class="w-full glass-card rounded-3xl px-3.5 py-3 flex items-center justify-between gap-2.5 text-start transition active:scale-[0.99]"
        >
          <div class="flex items-center gap-3 min-w-0">
            <IosTile color="violet" icon={Globe} size={17} />
            <div class="min-w-0">
              <div class="font-bold text-[14px] leading-snug truncate">
                {lang === "en" ? "Telegram MTProto Proxies" : "پروکسی‌های اختصاصی تلگرام"}
              </div>
              <div class="text-[11.5px] font-normal text-[var(--text-secondary)] mt-0.5 truncate">
                {lang === "en" ? "Fast fallback connection during network issues" : "اتصال سریع و رایگان در صورت اختلال اینترنت"}
              </div>
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-full badge-success text-[10.5px] font-bold shrink-0 whitespace-nowrap">
            {activeProxies.length} {lang === "en" ? "servers" : "سرور"}
          </span>
        </button>
      )}

      <SheetModal
        open={guidesOpen}
        onClose={() => setGuidesOpen(false)}
        title={lang === "en" ? "Step-by-step Guides" : "آموزش‌های گام‌به‌گام"}
        icon={BookOpen}
        iconColor="blue"
      >
        <div class="space-y-3 text-xs">
          {me.tutorial_channel_url && (
            <button
              type="button"
              onClick={() => {
                const raw = me.tutorial_channel_url || "";
                const href = raw.startsWith("@")
                  ? `https://t.me/${raw.slice(1)}`
                  : raw.startsWith("http")
                    ? raw
                    : `https://t.me/${raw}`;
                openTelegramUrl(href);
              }}
              class="btn-primary w-full py-2.5 rounded-2xl font-bold flex items-center justify-center gap-2"
            >
              <Tv size={14} />
              <span>{lang === "en" ? "Open Tutorials Channel" : "مشاهده کانال آموزش در تلگرام"}</span>
              <ExternalLink size={13} />
            </button>
          )}
          {activeTutorials.map((tut, idx) => (
            <div key={tut.id} class="inset-box p-3 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="font-bold text-xs">
                  {idx + 1}. {tut.title || (lang === "en" ? "Guide" : "راهنما")}
                </div>
                {tut.tag && <span class="badge-info px-2 py-0.5 rounded-lg text-[10px] font-bold">{tut.tag}</span>}
              </div>
              {tut.image_url && (
                <img
                  src={tut.image_url}
                  alt={tut.title}
                  class="w-full max-h-64 object-contain rounded-2xl bg-[var(--bg-surface)]"
                />
              )}
              {tut.description && (
                <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                  {tut.description}
                </p>
              )}
            </div>
          ))}
        </div>
      </SheetModal>

      <SheetModal
        open={proxiesOpen}
        onClose={() => setProxiesOpen(false)}
        title={lang === "en" ? "Telegram Proxies" : "پروکسی‌های تلگرام"}
        icon={Globe}
        iconColor="violet"
      >
        <div class="space-y-2.5 text-xs">
          {activeProxies.map((px) => (
            <div key={px.id} class="inset-box p-3 flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <div class="font-bold text-xs truncate">{px.title}</div>
                <div class="text-[10px] font-mono text-[var(--text-secondary)] truncate mt-0.5" dir="ltr">
                  {px.url}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={t("copied_toast")}
                  onClick={async () => {
                    await navigator.clipboard.writeText(px.url).catch(() => {});
                    setCopiedProxyId(px.id);
                    if (proxyCopyTimerRef.current !== null) {
                      window.clearTimeout(proxyCopyTimerRef.current);
                    }
                    proxyCopyTimerRef.current = window.setTimeout(() => {
                      proxyCopyTimerRef.current = null;
                      setCopiedProxyId(null);
                    }, 1500);
                  }}
                  class="glass-card p-2 rounded-xl"
                >
                  {copiedProxyId === px.id ? <CheckCircle2 size={14} class="text-status-success" /> : <Copy size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => openTelegramUrl(px.url)}
                  class="btn-primary px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1"
                >
                  <span>{lang === "en" ? "Connect" : "اتصال"}</span>
                  <ExternalLink size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </SheetModal>

      <MembershipJourneyModal
        open={journeyOpen}
        me={me}
        lang={lang}
        onClose={() => setJourneyOpen(false)}
      />

      {bday?.birth_date && (
        <BirthdayCountdownModal
          open={bdayModalOpen}
          birthDate={bday.birth_date}
          daysUntil={bday.days_until ?? 0}
          lang={lang}
          onClose={() => setBdayModalOpen(false)}
        />
      )}

    </div>
  );
}

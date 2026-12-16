import { useEffect, useState } from "preact/hooks";
import {
  Activity,
  Award,
  Cake,
  CheckCircle2,
  Copy,
  Flame,
  Hash,
  Mail,
  Phone,
  QrCode,
  Share2,
  Trophy,
  User,
  Users,
  Zap,
} from "lucide-preact";
import { AccordionGroup } from "../AccordionGroup";
import { BadgeCard } from "../BadgeCard";
import { IosTile } from "../IosTile";
import { ProviderHealthModal } from "../ProviderHealthModal";
import { SheetModal } from "../SheetModal";
import { StoryCardModal } from "../StoryCardModal";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../lib/telegram";
import type { MePayload, ReferralLeaderboardItem, ReferralSummary, UserReportPayload } from "../../types";
import { InfoValueRow } from "./SettingControls";

interface Props {
  me: MePayload;
  lang: Lang;
  openGroup: string;
  onToggleGroup: (id: string) => void;
  userReport: UserReportPayload | null;
  referral: ReferralSummary | null;
  leaderboard: ReferralLeaderboardItem[];
  onReloadMe: () => void;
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
  onNotify,
}: Props) {
  const t = createT(lang);
  const [storyOpen, setStoryOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const [emailInput, setEmailInput] = useState(me.user.email || "");
  const [savingEmail, setSavingEmail] = useState(false);
  const [bdayInput, setBdayInput] = useState("");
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
    if (!showQr) {
      setQrUrl("");
      return;
    }
    let objUrl = "";
    api
      .downloadBlob("/api/user/referral/qr")
      .then((blob) => {
        objUrl = URL.createObjectURL(blob);
        setQrUrl(objUrl);
      })
      .catch(() => {});
    return () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [showQr]);

  async function copyText(val: string, toastMsg?: string) {
    await navigator.clipboard.writeText(val).catch(() => {});
    hapticNotify("success");
    onNotify(toastMsg || t("copied_toast"));
  }

  function shareReferralLink() {
    const link = referral?.invite_link || `https://t.me/?start=ref_${me.user.telegram_id}`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t("referral_share_text"))}`;
    openTelegramUrl(shareUrl);
  }

  const loyaltyPts = me.loyalty?.points ?? 0;
  const nextTierPts = Math.max(100, Math.ceil((loyaltyPts + 1) / 100) * 100);
  const loyaltyPct = Math.min(100, Math.round((loyaltyPts / nextTierPts) * 100));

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

      {/* 2. Account Details & Daily Streak (Screenshot 11 structured list) */}
      <AccordionGroup
        title={t("account_identity_title")}
        subtitle={t("account_identity_sub")}
        color="blue"
        icon={User}
        open={openGroup === "identity"}
        onToggle={() => onToggleGroup("identity")}
      >
        <div class="inset-box divide-y divide-[var(--border-subtle)] rounded-2xl overflow-hidden">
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
            icon={Hash}
            color="amber"
            accentValue
            onCopy={() => copyText(String(me.user.telegram_id))}
          />
          <InfoValueRow
            label={t("setting_phone")}
            value={me.user.phone_number || "—"}
            icon={Phone}
            color="cyan"
            verified={me.user.phone_verified}
          />
          <InfoValueRow
            label={t("setting_streak_days")}
            value={me.streak ? `${me.streak.days} ${lang === "fa" ? "روز 🔥" : "days 🔥"}` : "0"}
            icon={Flame}
            color="amber"
            ltr={false}
          />
          <InfoValueRow
            label={t("setting_service_status")}
            value={me.entitlements.plan_name}
            icon={Zap}
            color="green"
            ltr={false}
            verified
          />
          <form
            class="px-3 py-2.5 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!savingEmail) saveEmail();
            }}
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="violet" icon={Mail} size={14} />
                <span class="font-bold truncate">{t("setting_email")}</span>
              </div>
              {me.user.email && <CheckCircle2 size={14} class="text-status-success shrink-0" />}
            </div>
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
                class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 disabled:opacity-50"
              >
                {t("save_btn")}
              </button>
            </div>
            <p class="text-[10.5px] text-[var(--text-secondary)]">{t("setting_email_hint")}</p>
          </form>

          {/* One-Time Jalali Birthday Registration & Countdown */}
          <div class="px-3 py-2.5 space-y-2">
            <div class="flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="pink" icon={Cake} size={14} />
                <span class="font-bold truncate">{t("bday_label")}</span>
              </div>
              {bday?.birth_date ? (
                <div class="flex items-center gap-1.5 shrink-0">
                  <span dir="ltr" class="font-mono font-bold text-[var(--text-primary)]">
                    {bday.birth_date}
                  </span>
                  {bday.is_today ? (
                    <span class="px-2 py-0.5 rounded-full badge-ig text-[10px] font-extrabold">
                      {t("bday_today_badge")}
                    </span>
                  ) : bday.days_until !== null ? (
                    <span class="px-2 py-0.5 rounded-full badge-muted text-[10px] font-bold">
                      {t("bday_days_left", { days: bday.days_until })}
                    </span>
                  ) : null}
                </div>
              ) : (
                <span class="text-[11px] text-[var(--text-secondary)]">{t("bday_not_set")}</span>
              )}
            </div>
            {!bday?.birth_date && (
              <form
                class="space-y-1.5"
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
                    class="btn-teal-action px-3.5 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 disabled:opacity-50"
                  >
                    {t("save_btn")}
                  </button>
                </div>
                <p class="text-[10.5px] text-[var(--text-secondary)] leading-relaxed">{t("bday_save_hint")}</p>
              </form>
            )}
          </div>
        </div>

        {me.streak && (
          <div class="space-y-2 pt-1">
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
                <button
                  type="button"
                  onClick={() => copyText(me.streak!.latest_coupon!)}
                  class="font-bold text-status-success flex items-center gap-1"
                >
                  <code>{me.streak.latest_coupon}</code>
                  <Copy size={12} />
                </button>
              </div>
            )}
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
            <div class="h-2 w-full rounded-full inset-box overflow-hidden">
              <div class="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${loyaltyPct}%` }} />
            </div>
            <div class="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>{t("loyalty_points", { pts: me.loyalty.points })}</span>
              <span>
                {lang === "fa" ? `هدف بعدی: ${nextTierPts} امتیاز` : `Next tier: ${nextTierPts} pts`}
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
      {referral && (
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
              <div class="font-extrabold text-sm mt-0.5 text-[var(--accent)]">{fmtToman(referral.invited_count, lang)}</div>
            </div>
            <div class="inset-box p-2.5 text-center rounded-2xl">
              <div class="text-[10.5px] text-[var(--text-secondary)]">
                {lang === "fa" ? "پاداش هر دعوت" : "Per Invite"}
              </div>
              <div class="font-extrabold text-sm mt-0.5 text-status-success">+{referral.bonus_downloads_per_invite} DL</div>
            </div>
            <div class="inset-box p-2.5 text-center rounded-2xl">
              <div class="text-[10.5px] text-[var(--text-secondary)]">{t("referral_earned")}</div>
              <div class="font-extrabold text-xs mt-1 text-status-warning">
                {fmtToman(referral.commission_earned_toman, lang)} {t("toman_short")}
              </div>
            </div>
          </div>

          {/* Commission Badge + Milestones */}
          <div class="flex items-center justify-between text-xs pt-0.5">
            <span class="font-bold">{t("referral_desc", { bonus: referral.bonus_downloads_per_invite, pct: referral.commission_percent })}</span>
            <span class="px-2 py-0.5 rounded-full badge-success text-[10.5px] font-extrabold shrink-0">
              {referral.commission_percent}%
            </span>
          </div>

          {/* Copyable Referral URL */}
          <div class="inset-box px-3 py-2 flex items-center justify-between gap-2 rounded-2xl">
            <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)]">
              {referral.invite_link}
            </code>
            <button
              type="button"
              onClick={() => copyText(referral.invite_link, t("referral_copied"))}
              class="shrink-0 p-1.5 rounded-lg badge-accent"
            >
              <Copy size={13} />
            </button>
          </div>

          {/* Action Pair + Story Card */}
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
              class="btn-teal-action rounded-full py-2.5 px-2 font-extrabold flex items-center justify-center gap-1 text-[10.5px] whitespace-nowrap min-w-0"
            >
              <Share2 size={12} class="shrink-0" />
              <span class="truncate">{t("referral_share")}</span>
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setStoryOpen(true);
              }}
              class="py-2 px-3 rounded-full badge-accent text-[11px] font-bold flex items-center justify-center gap-1.5"
            >
              <Award size={13} />
              <span>{t("story_card_title")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setShowQr(true);
              }}
              class="py-2 px-3 rounded-full inset-box text-[11px] font-bold flex items-center justify-center gap-1.5"
            >
              <QrCode size={13} class="text-[var(--accent)]" />
              <span>{t("ref_qr_show")}</span>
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
              ) : (
                <div class="w-48 h-48 rounded-2xl skeleton-pulse" />
              )}
            </div>
            <div class="inset-box px-3 py-2 rounded-2xl flex items-center justify-between gap-2">
              <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)]">
                {referral.invite_link}
              </code>
              <button
                type="button"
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

      {/* 5. Downloader & Proxy Live Health Status */}
      <button
        type="button"
        onClick={() => {
          hapticImpact("light");
          setHealthOpen(true);
        }}
        class="w-full glass-card rounded-3xl px-3.5 py-3 flex items-center justify-between gap-2.5 text-start transition active:scale-[0.99]"
      >
        <div class="flex items-center gap-3 min-w-0">
          <IosTile color="cyan" icon={Activity} size={17} />
          <div class="min-w-0">
            <div class="font-bold text-[13px] truncate">{t("provider_status_title")}</div>
            <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("provider_status_sub")}</div>
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-full badge-success text-[10.5px] font-bold shrink-0 whitespace-nowrap">
          {me.providers.filter((p) => p.is_enabled).length} ✓
        </span>
      </button>

      <StoryCardModal
        open={storyOpen}
        me={me}
        report={userReport}
        lang={lang}
        onClose={() => setStoryOpen(false)}
        onNotify={onNotify}
      />

      <ProviderHealthModal
        open={healthOpen}
        providers={me.providers}
        me={me}
        lang={lang}
        onClose={() => setHealthOpen(false)}
        onRefresh={onReloadMe}
        onNotify={onNotify}
      />
    </div>
  );
}

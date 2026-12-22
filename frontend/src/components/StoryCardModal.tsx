import { useEffect, useState } from "preact/hooks";
import { Award, CheckCircle2, Copy, Download, Flame, Share2, Sparkles, Zap } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { SegmentedBar } from "./settings/SettingControls";
import { api } from "../lib/api";
import { triggerBlobDownload } from "../lib/download";
import { fmtBytes } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getTelegramUserPhoto, hapticImpact, hapticNotify, openTelegramUrl } from "../lib/telegram";
import type { MePayload, UserReportPayload } from "../types";

type PosterTheme = "classic" | "indigo" | "gold" | "sunset";

interface Props {
  open: boolean;
  me: MePayload | null;
  report: UserReportPayload | null;
  lang: Lang;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function StoryCardModal({ open, me, report, lang, onClose, onNotify }: Props) {
  const t = createT(lang);
  const [qrUrl, setQrUrl] = useState<string>("");
  const [qrFailed, setQrFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [posterTheme, setPosterTheme] = useState<PosterTheme>("classic");
  const [statScope, setStatScope] = useState<"all" | "period">("all");

  useEffect(() => {
    if (!open) return;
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
      setQrUrl("");
    };
  }, [open]);

  if (!open || !me) return null;

  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const inviteLink =
    me.referral?.invite_link ||
    (me.bot_username ? `https://t.me/${me.bot_username}?start=ref_${me.user.telegram_id}` : "");

  async function downloadPosterPng() {
    setDownloading(true);
    hapticImpact("medium");
    try {
      const blob = await api.downloadBlob("/api/user/reports/card");
      triggerBlobDownload(blob, "mediapulse_wrapped.png");
      hapticNotify("success");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDownloading(false);
    }
  }

  async function sharePosterOrLink() {
    hapticImpact("light");
    if (navigator.share) {
      try {
        await navigator.share({
          title: me?.app_name || "MediaPulse",
          text: t("referral_share_text"),
          url: inviteLink,
        });
        return;
      } catch {
        // user cancelled or unsupported -> fall back to Telegram share
      }
    }
    openTelegramUrl(`https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(t("referral_share_text"))}`);
  }

  const posterClass =
    posterTheme === "indigo"
      ? "story-theme-indigo"
      : posterTheme === "gold"
        ? "story-theme-gold"
        : posterTheme === "sunset"
          ? "story-theme-sunset"
          : "story-poster-card";

  const periodDays = report?.days || 14;
  const shownBytes =
    statScope === "period" && report ? (report.period_bytes ?? report.total_bytes) : report?.total_bytes ?? 0;
  const shownCompleted =
    statScope === "period" && report ? (report.period_completed ?? report.completed_downloads) : report?.completed_downloads ?? 0;

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={t("story_card_title")}
      subtitle={t("story_card_sub")}
      icon={Award}
      iconColor="violet"
      maxWidthClass="max-w-[370px]"
    >
      <div class="space-y-2">
        <SegmentedBar<PosterTheme>
          compact
          value={posterTheme}
          onChange={setPosterTheme}
          options={[
            { id: "classic", label: t("story_theme_classic") },
            { id: "indigo", label: t("story_theme_indigo") },
            { id: "gold", label: t("story_theme_gold") },
            { id: "sunset", label: lang === "en" ? "Sunset" : "غروب" },
          ]}
        />
        {report && (
          <SegmentedBar<"all" | "period">
            compact
            value={statScope}
            onChange={setStatScope}
            options={[
              { id: "all", label: t("story_scope_all") },
              { id: "period", label: t("story_scope_period", { days: periodDays }) },
            ]}
          />
        )}
      </div>

      {/* Glassmorphic Story Poster */}
      <div class={`${posterClass} rounded-3xl p-4 text-center space-y-3 relative overflow-hidden`}>
        {/* Header Bar */}
        <div class="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <div class="flex items-center gap-1.5 font-bold text-xs">
            <Zap size={15} class="text-status-info" />
            <span>{me.app_name || "MediaPulse"}</span>
          </div>
          <span class="px-2.5 py-0.5 rounded-full badge-warning text-[10.5px] font-bold inline-flex items-center gap-1">
            <Sparkles size={10} />
            <span>{me.entitlements.plan_name}</span>
          </span>
        </div>

        {/* User Avatar + Verified */}
        <div class="space-y-1.5 py-1">
          <div class="w-14 h-14 rounded-full p-0.5 bg-[var(--accent-solid)] mx-auto overflow-hidden">
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
            ) : (
              <div class="w-full h-full rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center text-lg font-bold">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div class="font-bold text-sm flex items-center justify-center gap-1">
            <span>{displayName}</span>
            {me.user.phone_verified && <CheckCircle2 size={14} class="text-status-success" />}
          </div>
          {me.user.username && (
            <div dir="ltr" class="text-[11px] text-status-info font-mono">
              @{me.user.username}
            </div>
          )}
        </div>

        {/* Central Stats Card */}
        <div class="story-poster-inset p-3 space-y-1.5">
          <div class="text-[11px] opacity-75">{t("story_metric_label")}</div>
          <div dir="ltr" class="text-2xl font-bold text-status-success tracking-tight">
            {report ? fmtBytes(shownBytes) : "—"}
          </div>
          <div class="flex items-center justify-center gap-3 text-[11px] pt-1 border-t border-[var(--border-subtle)]">
            <span class="font-bold">
              {shownCompleted} {t("reports_total_success")}
            </span>
            <span class="opacity-40">•</span>
            <span class="text-status-warning font-bold inline-flex items-center gap-1">
              <Flame size={12} />
              <span>{t("streak_badge", { days: me.streak?.days || 0 })}</span>
            </span>
          </div>
        </div>

        {/* QR Referral Promo Strip */}
        <div class="story-poster-inset p-2.5 flex items-center gap-2.5 text-start">
          {qrUrl ? (
            <img src={qrUrl} alt="Referral QR" class="w-12 h-12 rounded-xl bg-[var(--text-on-accent)] p-0.5 shrink-0" />
          ) : qrFailed ? (
            <div class="w-12 h-12 rounded-xl inset-box flex items-center justify-center text-[10px] font-bold text-[var(--text-secondary)] shrink-0">
              QR
            </div>
          ) : (
            <div class="w-12 h-12 rounded-xl anim-shimmer shrink-0" />
          )}
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="font-bold text-[11px] truncate">{t("story_promo_title")}</div>
            <div class="text-[10.5px] font-bold text-status-success truncate">
              🎁 +{me.referral?.bonus_downloads_per_invite ?? 3} DL · {me.referral?.commission_percent ?? 10}%
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Buttons */}
      <div class="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={downloading}
          onClick={downloadPosterPng}
          class="bg-[var(--accent-solid)] text-[var(--text-on-accent)] shadow-sm py-2.5 px-2 rounded-full font-bold text-[10.5px] flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Download size={12} />
          <span class="truncate">{t("story_save_btn")}</span>
        </button>
        <button
          type="button"
          disabled={!inviteLink}
          onClick={sharePosterOrLink}
          class="badge-accent py-2.5 px-2 rounded-full font-bold text-[10.5px] flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
        >
          <Share2 size={12} />
          <span class="truncate">{t("story_share_btn")}</span>
        </button>
        <button
          type="button"
          disabled={!inviteLink}
          onClick={async () => {
            if (!inviteLink) return;
            await navigator.clipboard.writeText(inviteLink).catch(() => {});
            hapticNotify("success");
            onNotify(t("referral_copied"));
          }}
          class="btn-secondary py-2.5 px-2 rounded-full text-[10.5px] flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
        >
          <Copy size={12} />
          <span class="truncate">{t("story_copy_ref_btn")}</span>
        </button>
      </div>
    </SheetModal>
  );
}

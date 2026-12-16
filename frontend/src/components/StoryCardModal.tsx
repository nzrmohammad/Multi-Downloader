import { useEffect, useState } from "preact/hooks";
import { Award, CheckCircle2, Copy, Download, Flame, Sparkles, Zap } from "lucide-preact";
import { SheetModal } from "./SheetModal";
import { api } from "../lib/api";
import { fmtBytes } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { getTelegramUserPhoto, hapticImpact, hapticNotify } from "../lib/telegram";
import type { MePayload, UserReportPayload } from "../types";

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
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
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
      setQrUrl("");
    };
  }, [open]);

  if (!open || !me) return null;

  const photoUrl = getTelegramUserPhoto();
  const displayName = me.user.full_name || me.user.username || `ID ${me.user.telegram_id}`;
  const inviteLink = me.referral?.invite_link || `https://t.me/${me.bot_username || ""}?start=ref_${me.user.telegram_id}`;

  async function downloadPosterPng() {
    setDownloading(true);
    hapticImpact("medium");
    try {
      const blob = await api.downloadBlob("/api/user/reports/card");
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u;
      a.download = "mediapulse_wrapped.png";
      a.click();
      URL.revokeObjectURL(u);
      hapticNotify("success");
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setDownloading(false);
    }
  }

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
      {/* Glassmorphic Dark Story Poster */}
      <div class="story-poster-card rounded-3xl p-4 text-center space-y-3 relative overflow-hidden">
        {/* Header Bar */}
        <div class="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <div class="flex items-center gap-1.5 font-black text-xs">
            <Zap size={15} class="text-status-info" />
            <span>{me.app_name || "Media Hub"}</span>
          </div>
          <span class="px-2.5 py-0.5 rounded-full badge-warning text-[10px] font-extrabold inline-flex items-center gap-1">
            <Sparkles size={10} />
            <span>{me.entitlements.plan_name}</span>
          </span>
        </div>

        {/* User Avatar + Verified */}
        <div class="space-y-1.5 py-1">
          <div class="w-14 h-14 rounded-full p-0.5 bg-[var(--accent)] mx-auto overflow-hidden">
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} class="w-full h-full rounded-full object-cover" />
            ) : (
              <div class="w-full h-full rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-lg font-extrabold">
                {displayName.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div class="font-extrabold text-sm flex items-center justify-center gap-1">
            <span>{displayName}</span>
            <CheckCircle2 size={14} class="text-status-success" />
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
          <div dir="ltr" class="text-2xl font-black text-status-success tracking-tight">
            {report ? fmtBytes(report.total_bytes) : "—"}
          </div>
          <div class="flex items-center justify-center gap-3 text-[11px] pt-1 border-t border-[var(--border-subtle)]">
            <span class="font-bold">
              {report ? report.completed_downloads : 0} {t("reports_total_success")}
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
          ) : (
            <div class="w-12 h-12 rounded-xl anim-shimmer shrink-0" />
          )}
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="font-extrabold text-[11px] truncate">{t("story_promo_title")}</div>
            <div class="text-[10.5px] font-bold text-status-success truncate">
              🎁 +{me.referral?.bonus_downloads_per_invite ?? 3} DL · {me.referral?.commission_percent ?? 10}%
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Buttons */}
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={downloading}
          onClick={downloadPosterPng}
          class="btn-teal-action py-2.5 px-2.5 rounded-full font-extrabold text-[11px] flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Download size={13} />
          <span class="truncate">{t("story_save_btn")}</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(inviteLink).catch(() => {});
            hapticNotify("success");
            onNotify(t("referral_copied"));
          }}
          class="btn-secondary py-2.5 px-2.5 rounded-full text-[11px] flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Copy size={13} />
          <span class="truncate">{t("story_copy_ref_btn")}</span>
        </button>
      </div>
    </SheetModal>
  );
}

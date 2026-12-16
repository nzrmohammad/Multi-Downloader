import { useEffect, useState } from "preact/hooks";
import {
  Award,
  BarChart3,
  Clock,
  Copy,
  Download,
  Flame,
  Gift,
  LifeBuoy,
  Share2,
  Sparkles,
  Trophy,
  Users,
} from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { formatCountdown } from "../components/LuckyWheelModal";
import { api } from "../lib/api";
import { fmtBytes, fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../lib/telegram";
import type {
  GiftDropItem,
  MePayload,
  ReferralLeaderboardItem,
  ReferralSummary,
  SupportTicketItem,
  UserReportPayload,
  WheelStatusPayload,
} from "../types";

type RewardsSection = "club" | "stats" | "support";

interface Props {
  me: MePayload;
  lang: Lang;
  wheelStatus: WheelStatusPayload | null;
  onOpenWheel: () => void;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function RewardsPage({ me, lang, wheelStatus, onOpenWheel, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [section, setSection] = useState<RewardsSection>("club");
  const [busy, setBusy] = useState(false);

  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [tkSubject, setTkSubject] = useState("");
  const [tkMessage, setTkMessage] = useState("");

  const [referral, setReferral] = useState<ReferralSummary | null>(me.referral || null);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderboardItem[]>([]);
  const [userReport, setUserReport] = useState<UserReportPayload | null>(null);
  const [giftDrops, setGiftDrops] = useState<GiftDropItem[]>([]);
  const [dropDownloads, setDropDownloads] = useState("5");
  const [dropClaims, setDropClaims] = useState("3");

  async function loadExtras() {
    try {
      const [tRes, rRes, repRes, dropRes] = await Promise.all([
        api.get<{ ok: boolean; tickets: SupportTicketItem[] }>("/api/user/tickets"),
        api.get<{ ok: boolean; leaderboard: ReferralLeaderboardItem[] } & ReferralSummary>("/api/user/referral"),
        api.get<{ ok: boolean } & UserReportPayload>("/api/user/reports"),
        api.get<{ ok: boolean; drops: GiftDropItem[] }>("/api/user/gift-drops"),
      ]);
      setTickets(tRes.tickets || []);
      setReferral(rRes);
      setLeaderboard(rRes.leaderboard || []);
      setUserReport(repRes);
      setGiftDrops(dropRes.drops || []);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    loadExtras();
  }, []);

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

  async function submitTicket() {
    if (!tkSubject.trim() || !tkMessage.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/tickets", { subject: tkSubject.trim(), message: tkMessage.trim() });
      setTkSubject("");
      setTkMessage("");
      hapticNotify("success");
      onNotify(t("ticket_ok"));
      loadExtras();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  const canSpin = Boolean(wheelStatus?.can_spin);

  return (
    <div class="space-y-3.5">
      {/* Segmented Control */}
      <div class="ios-segment-track">
        {(
          [
            ["club", t("rewards_tab_club")],
            ["stats", t("rewards_tab_stats")],
            ["support", t("rewards_tab_support")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              hapticImpact("light");
              setSection(id);
            }}
            class={`ios-segment-btn ${section === id ? "ios-segment-active" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "club" && (
        <div class="space-y-3.5">
          {/* Daily Lucky Wheel Hero Entry */}
          <div class="glass-card rounded-3xl p-4 border border-[var(--accent)]/30 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color="amber" icon={Sparkles} size={17} />
                <div class="min-w-0">
                  <div class="font-extrabold text-sm truncate">{t("wheel_title")}</div>
                  <div class="text-[11px] text-[var(--text-secondary)] truncate">{t("wheel_desc")}</div>
                </div>
              </div>
              <span class={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${canSpin ? "badge-success" : "badge-muted"}`}>
                {canSpin ? t("wheel_ready_badge") : formatCountdown(wheelStatus?.next_spin_seconds || 0)}
              </span>
            </div>

            {wheelStatus?.today_win && !canSpin && (
              <div class="inset-box px-3 py-2 text-xs flex items-center justify-between">
                <span class="text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Clock size={12} class="text-status-warning" />
                  <span>{t("wheel_today_won")}</span>
                </span>
                <span class="font-bold text-[var(--accent)]">{wheelStatus.today_win.label}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                onOpenWheel();
              }}
              class="btn-primary flex items-center justify-center gap-1.5"
            >
              <Gift size={15} />
              <span>{t("wheel_open_btn")}</span>
            </button>
          </div>

          {/* Loyalty Club */}
          {me.loyalty && (
            <div class="glass-card rounded-3xl p-4 space-y-2">
              <div class="flex items-center justify-between text-xs font-bold">
                <span>
                  {t("loyalty_title")} {lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa}
                </span>
                <span class="px-2 py-0.5 rounded-full badge-accent">
                  {t("loyalty_points", { pts: me.loyalty.points })}
                </span>
              </div>
              {me.loyalty.discount_percent > 0 && (
                <div class="text-[11px] text-status-success font-bold">
                  {t("loyalty_discount", { pct: me.loyalty.discount_percent })}
                </div>
              )}
            </div>
          )}

          {/* Daily Streak */}
          {me.streak && (
            <div class="glass-card rounded-3xl p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="font-bold text-xs flex items-center gap-2">
                  <IosTile color="amber" icon={Flame} size={15} />
                  <span>{t("streak_title")}</span>
                </div>
                <span class="badge-warning px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                  {t("streak_badge", { days: me.streak.days })}
                </span>
              </div>
              <p class="text-[11px] text-[var(--text-secondary)]">{t("streak_desc")}</p>
              <div class="grid grid-cols-3 gap-2">
                {me.streak.milestones.map((m) => (
                  <div
                    key={m.days}
                    class={`inset-box p-2 text-center ${m.reached ? "border border-[var(--accent)]" : ""}`}
                  >
                    <div class="text-[11px] font-bold">{m.days}d</div>
                    <div class={`text-[10px] font-bold ${m.reached ? "text-status-success" : "text-[var(--text-secondary)]"}`}>
                      +{m.downloads} {m.coupon_percent > 0 ? `+ ${m.coupon_percent}%` : ""}
                    </div>
                  </div>
                ))}
              </div>
              <div class="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>{t("streak_best", { best: me.streak.best })}</span>
                <span>{t("streak_next", { days: me.streak.next_milestone, dl: me.streak.next_reward_downloads })}</span>
              </div>
              {me.streak.latest_coupon && (
                <div class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                  <span class="text-[var(--text-secondary)]">{t("streak_coupon_label")}</span>
                  <code class="font-bold text-status-success">{me.streak.latest_coupon}</code>
                </div>
              )}
            </div>
          )}

          {/* Referral Hub */}
          {referral && (
            <div class="glass-card rounded-3xl p-4 space-y-3 border border-[var(--accent)]/25">
              <div class="flex items-center justify-between">
                <div class="font-bold text-sm flex items-center gap-2">
                  <Users size={16} class="text-[var(--accent)]" />
                  <span>{t("referral_title")}</span>
                </div>
                <span class="text-[11px] px-2 py-0.5 rounded-full badge-accent font-bold">
                  ref_{referral.telegram_id}
                </span>
              </div>
              <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                {t("referral_desc", {
                  bonus: referral.bonus_downloads_per_invite,
                  pct: referral.commission_percent,
                })}
              </p>

              <div class="grid grid-cols-2 gap-2">
                <div class="inset-box p-2.5 text-center">
                  <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_invited")}</div>
                  <div class="font-extrabold text-sm mt-0.5">{fmtToman(referral.invited_count, lang)}</div>
                </div>
                <div class="inset-box p-2.5 text-center">
                  <div class="text-[11px] text-[var(--text-secondary)]">{t("referral_earned")}</div>
                  <div class="font-extrabold text-sm mt-0.5 text-status-success">
                    {fmtToman(referral.commission_earned_toman, lang)} {t("toman_short")}
                  </div>
                </div>
              </div>

              <div class="inset-box px-3 py-2 flex items-center justify-between gap-2">
                <code dir="ltr" class="text-[11px] truncate text-[var(--text-secondary)]">
                  {referral.invite_link}
                </code>
                <button type="button" onClick={copyReferralLink} class="shrink-0 p-1.5 rounded-lg badge-accent" title={t("referral_copy")}>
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
                <div class="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div class="text-[11px] font-bold flex items-center gap-1.5 text-status-warning">
                    <Trophy size={13} />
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

              {referral.milestones && referral.milestones.length > 0 && (
                <div class="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div class="text-[11px] font-bold text-[var(--accent)]">{t("milestones_title")}</div>
                  <div class="flex flex-wrap gap-1.5">
                    {referral.milestones.map((m) => (
                      <span
                        key={m.target}
                        class={`text-[10px] px-2 py-0.5 rounded-full font-bold ${m.reached ? "badge-success" : "badge-muted"}`}
                      >
                        {t("milestone_item", { target: m.target, bonus: m.bonus_downloads })}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Viral Gift Drop Creator */}
          <div class="glass-card rounded-3xl p-4 space-y-2.5">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="pink" icon={Gift} size={15} />
              <span>{t("gift_drop_title")}</span>
            </div>
            <div class="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={1}
                max={100}
                value={dropDownloads}
                onInput={(e) => setDropDownloads((e.target as HTMLInputElement).value)}
                placeholder="تعداد دانلود"
                class="input-base py-1.5"
              />
              <input
                type="number"
                min={1}
                max={50}
                value={dropClaims}
                onInput={(e) => setDropClaims((e.target as HTMLInputElement).value)}
                placeholder="ظرفیت نفر"
                class="input-base py-1.5"
              />
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await api.post<{ drop: GiftDropItem }>("/api/user/gift-drops", {
                      downloads_per_claim: Number(dropDownloads || 5),
                      max_claims: Number(dropClaims || 1),
                    });
                    await navigator.clipboard.writeText(res.drop.share_url).catch(() => {});
                    hapticNotify("success");
                    onNotify("🎁 لینک هدیه ساخته و کپی شد!");
                    loadExtras();
                    onReloadMe();
                  } catch (err) {
                    onNotify((err as Error).message, true);
                  } finally {
                    setBusy(false);
                  }
                }}
                class="btn-primary py-1.5"
              >
                {t("gift_drop_btn")}
              </button>
            </div>
            {giftDrops.slice(0, 3).map((d) => (
              <div key={d.id} class="inset-box px-3 py-1.5 flex items-center justify-between text-[11px]">
                <span class="truncate">
                  <code>{d.code}</code> · +{d.downloads_per_claim} DL ({d.claimed_count}/{d.max_claims})
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(d.share_url).catch(() => {});
                    onNotify(t("copied_toast"));
                  }}
                  class="badge-accent px-2 py-0.5 rounded-lg font-bold"
                >
                  Copy
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === "stats" && userReport && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="font-bold text-xs flex items-center gap-2">
              <IosTile color="indigo" icon={BarChart3} size={15} />
              <span>{t("report_title")}</span>
            </div>
            <div class="flex gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const blob = await api.downloadBlob("/api/user/reports/export.csv");
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "mediapulse_history.csv";
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                class="badge-info px-2 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1"
              >
                <Download size={11} />
                <span>{t("report_csv_btn")}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const blob = await api.downloadBlob("/api/user/reports/card");
                  const u = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = u;
                  a.download = "mediapulse_wrapped.png";
                  a.click();
                  URL.revokeObjectURL(u);
                }}
                class="badge-accent px-2 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1"
              >
                <Award size={11} />
                <span>{t("report_card_btn")}</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-2 text-center text-[11px]">
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">موفق</div>
              <div class="font-extrabold">{userReport.completed_downloads}</div>
            </div>
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">ترافیک</div>
              <div class="font-extrabold">{fmtBytes(userReport.total_bytes)}</div>
            </div>
            <div class="inset-box p-2">
              <div class="text-[var(--text-secondary)]">نرخ موفقیت</div>
              <div class="font-extrabold text-status-success">{userReport.success_rate_pct}%</div>
            </div>
          </div>

          <div class="flex items-end gap-1 h-16 pt-1">
            {userReport.daily_series.map((pt) => {
              const maxV = Math.max(1, ...userReport.daily_series.map((d) => d.count));
              const hPct = Math.max(12, Math.round((pt.count / maxV) * 100));
              return (
                <div
                  key={pt.date}
                  class="flex-1 rounded-t-md"
                  style={{ height: `${hPct}%`, backgroundColor: "var(--accent)" }}
                  title={`${pt.date}: ${pt.count}`}
                />
              );
            })}
          </div>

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
        </div>
      )}

      {section === "support" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="font-bold text-sm flex items-center gap-2">
            <LifeBuoy size={16} class="text-[var(--accent)]" />
            <span>{t("support_title")}</span>
          </div>
          <input
            type="text"
            value={tkSubject}
            onInput={(e) => setTkSubject((e.target as HTMLInputElement).value)}
            placeholder={t("ticket_subject_ph")}
            class="input-base"
          />
          <textarea
            rows={3}
            value={tkMessage}
            onInput={(e) => setTkMessage((e.target as HTMLTextAreaElement).value)}
            placeholder={t("ticket_msg_ph")}
            class="input-base"
          />
          <button type="button" disabled={busy} onClick={submitTicket} class="btn-primary">
            {t("ticket_submit")}
          </button>

          {tickets.length > 0 && (
            <div class="space-y-2 pt-1">
              {tickets.slice(0, 6).map((tk) => (
                <div key={tk.id} class="inset-box p-2.5 text-xs space-y-1">
                  <div class="flex justify-between font-bold">
                    <span>#{tk.id} · {tk.subject}</span>
                    <span class={tk.status === "answered" ? "text-status-success" : "text-status-warning"}>{tk.status}</span>
                  </div>
                  <div class="text-[var(--text-secondary)]">{tk.message}</div>
                  {tk.admin_reply && (
                    <div class="badge-success rounded-xl p-2 mt-1">
                      {t("ticket_reply")} {tk.admin_reply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

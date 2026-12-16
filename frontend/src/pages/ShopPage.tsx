import { useState } from "preact/hooks";
import { Crown, Share2, Sparkles, Store, Users, Zap } from "lucide-preact";
import { IosTile } from "../components/IosTile";
import { api } from "../lib/api";
import { fmtToman } from "../lib/format";
import { createT, type Lang } from "../lib/i18n";
import { hapticImpact, hapticNotify } from "../lib/telegram";
import type { MePayload } from "../types";

type ShopTab = "plans" | "addons" | "team";

interface Props {
  me: MePayload;
  lang: Lang;
  onReloadMe: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function ShopPage({ me, lang, onReloadMe, onNotify }: Props) {
  const t = createT(lang);
  const [tab, setTab] = useState<ShopTab>("plans");
  const [couponCode, setCouponCode] = useState("");
  const [teamMemberId, setTeamMemberId] = useState("");
  const [busy, setBusy] = useState(false);

  async function buyPlan(planId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/plans/buy", {
        plan_id: planId,
        coupon_code: couponCode.trim() || null,
      });
      hapticNotify("success");
      onNotify(`🎉 ${res.message}`);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function sharePaylink(planId: number) {
    hapticImpact("light");
    try {
      const res = await api.post<{ share_url: string }>("/api/user/paylinks", { plan_id: planId });
      await navigator.clipboard.writeText(res.share_url);
      hapticNotify("success");
      onNotify(t("paylink_copied"));
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function buyAddon(packId: number) {
    setBusy(true);
    hapticImpact("medium");
    try {
      const res = await api.post<{ message: string }>("/api/user/addons/buy", { pack_id: packId });
      hapticNotify("success");
      onNotify(`⚡ ${res.message}`);
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function addTeamMember() {
    if (!teamMemberId.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/user/team", { member_telegram_id: teamMemberId.trim() });
      setTeamMemberId("");
      hapticNotify("success");
      onReloadMe();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function removeTeamMember(memberId: number) {
    try {
      await api.del(`/api/user/team/${memberId}`);
      onReloadMe();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3.5">
      {/* Top Shop Header + Balance */}
      <div class="flex items-center justify-between gap-2 px-0.5">
        <div class="flex items-center gap-2 font-extrabold text-sm">
          <IosTile color="green" icon={Store} size={15} />
          <span>{t("shop_header_title")}</span>
        </div>
        <div class="text-xs font-bold text-[var(--text-secondary)]">
          {t("shop_balance_label")}{" "}
          <span class="text-status-success font-extrabold">
            {fmtToman(me.wallet.balance, lang)} {t("toman")}
          </span>
        </div>
      </div>

      {/* Category Segmented Track with Icons */}
      <div class="glass-card rounded-2xl p-1.5 grid grid-cols-3 gap-1">
        {(
          [
            ["plans", t("shop_tab_plans"), Crown, "cyan"],
            ["addons", t("shop_tab_addons"), Zap, "amber"],
            ["team", t("shop_tab_team"), Users, "violet"],
          ] as const
        ).map(([id, label, Icon, color]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                setTab(id);
              }}
              class={`rounded-xl py-2 px-2 flex flex-col items-center gap-1 transition text-[11px] font-bold ${
                active ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
              }`}
            >
              <IosTile color={color} icon={Icon} size={14} />
              <span class="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </div>

      {tab === "plans" && (
        <div class="space-y-3">
          {me.plans.map((p, idx) => {
            const ribbon = idx === 0 ? t("shop_badge_value") : idx === 1 ? t("shop_badge_popular") : null;
            return (
              <div key={p.id} class="relative overflow-hidden glass-card rounded-3xl p-4 space-y-3">
                {ribbon && (
                  <div class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold badge-accent mb-0.5">
                    <Sparkles size={10} />
                    <span>{ribbon}</span>
                  </div>
                )}

                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="font-extrabold text-sm flex items-center gap-1.5">
                      <span>{lang === "en" ? p.name_en || p.name_fa : p.name_fa}</span>
                    </div>
                    <p class="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {lang === "en" ? p.description_en || p.description_fa : p.description_fa}
                    </p>
                  </div>
                  <div class="text-end shrink-0">
                    <span class="font-extrabold text-base text-[var(--accent)]">
                      {fmtToman(p.price_toman, lang)}
                    </span>{" "}
                    <span class="text-[11px] text-[var(--text-secondary)]">{t("toman")}</span>
                  </div>
                </div>

                <div class="inset-box px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                  <span>{p.daily_quota === 0 ? t("unlimited") : t("daily_quota_badge", { count: p.daily_quota })}</span>
                  <span class="opacity-30">|</span>
                  <span>{p.duration_days} {lang === "en" ? "days" : "روز"}</span>
                  <span class="opacity-30">|</span>
                  <span>{t("max_quality_badge", { q: p.max_quality })}</span>
                  <span class="opacity-30">|</span>
                  <span>{t("max_file_badge", { mb: p.max_file_mb })}</span>
                </div>

                {(p.allow_private_ig || p.priority_queue) && (
                  <div class="flex flex-wrap gap-1.5 text-[10px] font-bold">
                    {p.allow_private_ig && <span class="px-2 py-0.5 rounded-full badge-ig">IG Private</span>}
                    {p.priority_queue && <span class="px-2 py-0.5 rounded-full badge-warning">VIP Queue</span>}
                  </div>
                )}

                <div class="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => buyPlan(p.id)}
                    class="btn-primary rounded-full flex-1 flex items-center justify-center gap-1.5"
                  >
                    <Store size={14} />
                    <span>{t("shop_buy_now")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => sharePaylink(p.id)}
                    title={t("pay_for_me_btn")}
                    class="btn-secondary rounded-full flex items-center gap-1"
                  >
                    <Share2 size={14} />
                    <span>{t("pay_for_me_btn")}</span>
                  </button>
                </div>
              </div>
            );
          })}

          {/* Coupon Box placed neatly at bottom of plans list */}
          <div class="glass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-[var(--text-secondary)]">{t("coupon_ph")}</span>
            <input
              type="text"
              dir="ltr"
              value={couponCode}
              onInput={(e) => setCouponCode((e.target as HTMLInputElement).value)}
              placeholder="OFF30"
              class="input-base w-36 py-1.5 text-center font-mono"
            />
          </div>
        </div>
      )}

      {tab === "addons" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="flex items-center justify-between">
            <div class="font-bold text-sm">{t("addons_title")}</div>
            <span class="text-[11px] px-2.5 py-0.5 rounded-full badge-accent font-bold">
              {t("addons_remaining", { count: me.entitlements.extra_quota_balance || 0 })}
            </span>
          </div>
          {!me.addon_packs?.length ? (
            <div class="text-xs text-[var(--text-secondary)] text-center py-4">—</div>
          ) : (
            <div class="grid grid-cols-2 gap-2.5">
              {me.addon_packs.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  disabled={busy}
                  onClick={() => buyAddon(pack.id)}
                  class="inset-box p-3 text-start space-y-1.5 hover:border-[var(--accent)] transition"
                >
                  <div class="font-bold text-xs">{lang === "en" ? pack.name_en || pack.name_fa : pack.name_fa}</div>
                  <div class="text-[11px] text-[var(--accent)] font-extrabold">
                    {fmtToman(pack.price_toman, lang)} {t("toman")}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "team" && (
        <div class="glass-card rounded-3xl p-4 space-y-3">
          <div class="font-bold text-sm flex items-center gap-2">
            <IosTile color="violet" icon={Users} size={15} />
            <span>{t("team_title")}</span>
          </div>
          <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{t("team_desc")}</p>
          {me.entitlements.is_paid && !me.entitlements.is_team_member ? (
            <>
              <div class="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={teamMemberId}
                  onInput={(e) => setTeamMemberId((e.target as HTMLInputElement).value)}
                  placeholder={t("team_add_ph")}
                  class="input-base flex-1"
                />
                <button type="button" disabled={busy || !teamMemberId.trim()} onClick={addTeamMember} class="btn-primary w-auto px-4 shrink-0">
                  {t("team_add_btn")}
                </button>
              </div>
              {me.team_members && me.team_members.length > 0 && (
                <div class="space-y-1.5">
                  {me.team_members.map((tm) => (
                    <div key={tm.id} class="inset-box px-3 py-2 flex items-center justify-between text-xs">
                      <span>{tm.name} ({tm.telegram_id})</span>
                      <button type="button" onClick={() => removeTeamMember(tm.telegram_id)} class="text-status-danger font-bold">
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div class="inset-box p-3 text-xs text-[var(--text-secondary)] text-center">
              {me.entitlements.is_team_member ? t("team_inherited") : t("plans_title")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

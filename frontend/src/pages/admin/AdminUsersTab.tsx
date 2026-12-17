import { useState } from "preact/hooks";
import { Ban, Gift, Megaphone, Plus, Search, ShieldCheck, Sparkles, Trash2, Users } from "lucide-preact";
import { AccordionGroup } from "../../components/AccordionGroup";
import { SearchPillInput } from "../../components/SearchPillInput";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticNotify } from "../../lib/telegram";
import type { SponsorItem } from "../../types";
import type { AdminPlan, AdminUser } from "./adminTypes";

interface Props {
  lang: Lang;
  sponsors: SponsorItem[];
  users: AdminUser[];
  plans: AdminPlan[];
  userSearch: string;
  onUserSearchChange: (q: string) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type UsersGroup = "directory" | "broadcast" | "sponsors";

export function AdminUsersTab({
  lang,
  sponsors,
  users,
  plans,
  userSearch,
  onUserSearchChange,
  onReload,
  onNotify,
}: Props) {
  const t = createT(lang);
  const [openGroup, setOpenGroup] = useState<UsersGroup | null>("directory");
  const toggleGroup = (g: UsersGroup) => setOpenGroup((prev) => (prev === g ? null : g));

  const [broadcastText, setBroadcastText] = useState("");
  const [sponsorTitle, setSponsorTitle] = useState("");
  const [sponsorChat, setSponsorChat] = useState("");
  const [sponsorLink, setSponsorLink] = useState("");

  async function toggleBan(tgId: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/ban`);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function giftWallet(tgId: number, delta: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/wallet`, { delta });
      hapticNotify("success");
      onNotify(`💰 ${fmtToman(delta)} تومان به کیف پول کاربر اضافه شد.`);
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function grantPlan(tgId: number, planId: number) {
    try {
      await api.post(`/api/admin/users/${tgId}/grant-plan`, { plan_id: planId });
      hapticNotify("success");
      onNotify("🎁 اشتراک هدیه فعال شد.");
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  async function sendBroadcast() {
    if (!broadcastText.trim()) return;
    try {
      const res = await api.post<{ sent: number; failed: number }>("/api/admin/broadcast", {
        text: broadcastText.trim(),
      });
      setBroadcastText("");
      hapticNotify("success");
      onNotify(`📣 ارسال همگانی تمام شد: ${res.sent} موفق، ${res.failed} ناموفق`);
    } catch (err) {
      onNotify((err as Error).message, true);
    }
  }

  return (
    <div class="space-y-3">
      {/* 1. Users Directory & Quick Actions */}
      <AccordionGroup
        title="مدیریت کاربران و جستجو"
        subtitle="شارژ هدیه کیف پول، فعال‌سازی پلن و مسدودسازی"
        badge={`${users.length}`}
        badgeTone="accent"
        color="blue"
        icon={Users}
        open={openGroup === "directory"}
        onToggle={() => toggleGroup("directory")}
      >
        <div class="space-y-2.5">
          <div class="flex items-center gap-2">
            <div class="flex-1 min-w-0">
              <SearchPillInput
                value={userSearch}
                onInput={onUserSearchChange}
                placeholder={t("admin_user_search_ph")}
              />
            </div>
            <button
              type="button"
              onClick={onReload}
              class="w-9 h-9 rounded-full badge-accent flex items-center justify-center shrink-0"
              aria-label="Search"
            >
              <Search size={15} />
            </button>
          </div>

          <div class="space-y-2">
            {users.map((u) => (
              <div key={u.telegram_id} class="inset-box p-3 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <div class="min-w-0 flex items-center gap-1.5">
                    <span class="font-bold truncate">{u.full_name || u.username || u.telegram_id}</span>
                    <span class="px-2 py-0.5 rounded-full badge-accent text-[10px] font-bold shrink-0">
                      {u.plan_name}
                    </span>
                  </div>
                  <div class="text-[var(--text-secondary)] font-bold tabular-nums shrink-0">
                    {fmtToman(u.balance)} ت
                  </div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => giftWallet(u.telegram_id, 50_000)}
                    class="px-2.5 py-1 rounded-full badge-success font-bold text-[11px]"
                  >
                    +۵۰ هزار ت
                  </button>
                  {plans[0] && (
                    <button
                      type="button"
                      onClick={() => grantPlan(u.telegram_id, plans[0].id)}
                      class="px-2.5 py-1 rounded-full badge-accent font-bold text-[11px] flex items-center gap-1"
                    >
                      <Gift size={12} />
                      <span>هدیه {plans[0].name_fa}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleBan(u.telegram_id)}
                    class={`px-2.5 py-1 rounded-full font-bold text-[11px] flex items-center gap-1 ${
                      u.is_banned ? "badge-success" : "badge-danger"
                    }`}
                  >
                    <Ban size={12} />
                    <span>{u.is_banned ? "رفع مسدودی" : "مسدود"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </AccordionGroup>

      {/* 2. Broadcast & Winback Retention */}
      <AccordionGroup
        title={t("admin_broadcast_title")}
        subtitle="ارسال پیام همگانی و کمپین بازگشت کاربران"
        color="amber"
        icon={Megaphone}
        open={openGroup === "broadcast"}
        onToggle={() => toggleGroup("broadcast")}
      >
        <div class="space-y-2.5">
          <textarea
            rows={3}
            value={broadcastText}
            onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
            placeholder={t("admin_broadcast_ph")}
            class="input-base rounded-2xl"
          />
          <button type="button" onClick={sendBroadcast} class="btn-primary rounded-2xl py-2.5 text-xs">
            {t("admin_broadcast_btn")}
          </button>
          <button
            type="button"
            onClick={async () => {
              const res = await api.post<{ sent: number }>("/api/admin/retention/run");
              onNotify(`💌 کمپین بازگشت کاربر اجرا شد (${res.sent} تخفیف ارسال شد).`);
            }}
            class="w-full py-2.5 rounded-2xl badge-warning font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Sparkles size={14} />
            <span>ارسال خودکار کد تخفیف به کاربران منقضی‌شده (Winback)</span>
          </button>
        </div>
      </AccordionGroup>

      {/* 3. Force-Join Sponsor Channels */}
      <AccordionGroup
        title={t("admin_sponsors_title")}
        subtitle="کانال‌های عضویت اجباری و اسپانسر"
        badge={`${sponsors.length}`}
        badgeTone="success"
        color="green"
        icon={ShieldCheck}
        open={openGroup === "sponsors"}
        onToggle={() => toggleGroup("sponsors")}
      >
        <div class="space-y-2.5">
          {sponsors.map((sp) => (
            <div key={sp.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between gap-2 text-xs">
              <div class="min-w-0 truncate">
                <span class="font-bold">{sp.title}</span> ·{" "}
                <code dir="ltr" class="text-[var(--text-secondary)]">{sp.chat_id}</code>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await api.del(`/api/admin/sponsors/${sp.id}`);
                  onReload();
                }}
                class="w-8 h-8 rounded-full badge-danger flex items-center justify-center shrink-0"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <div class="grid grid-cols-3 gap-1.5 pt-1">
            <input
              type="text"
              value={sponsorTitle}
              onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
              placeholder="عنوان"
              class="input-base py-2 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              value={sponsorChat}
              onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
              placeholder="@channel"
              class="input-base py-2 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              value={sponsorLink}
              onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
              placeholder="https://t.me/..."
              class="input-base py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!sponsorChat.trim()) return;
              await api.post("/api/admin/sponsors", {
                title: sponsorTitle.trim() || sponsorChat.trim(),
                chat_id: sponsorChat.trim(),
                invite_link: sponsorLink.trim(),
              });
              setSponsorTitle("");
              setSponsorChat("");
              setSponsorLink("");
              onReload();
            }}
            class="btn-secondary w-full py-2 rounded-2xl text-xs flex items-center justify-center gap-1"
          >
            <Plus size={14} />
            <span>افزودن کانال اسپانسر</span>
          </button>
        </div>
      </AccordionGroup>
    </div>
  );
}

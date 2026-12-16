import { useState } from "preact/hooks";
import { Ban, Gift, Megaphone, Search, Shield, Trash2 } from "lucide-preact";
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
      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-1.5">
          <Shield size={14} class="text-[var(--accent)]" />
          <span>{t("admin_sponsors_title")}</span>
        </div>
        {sponsors.map((sp) => (
          <div key={sp.id} class="inset-box p-2.5 rounded-2xl flex items-center justify-between text-xs">
            <div>
              <span class="font-bold">{sp.title}</span> · <code dir="ltr">{sp.chat_id}</code>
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
        <div class="grid grid-cols-3 gap-1.5">
          <input
            type="text"
            value={sponsorTitle}
            onInput={(e) => setSponsorTitle((e.target as HTMLInputElement).value)}
            placeholder="عنوان"
            class="input-base py-1.5"
          />
          <input
            type="text"
            dir="ltr"
            value={sponsorChat}
            onInput={(e) => setSponsorChat((e.target as HTMLInputElement).value)}
            placeholder="@channel"
            class="input-base py-1.5"
          />
          <input
            type="text"
            dir="ltr"
            value={sponsorLink}
            onInput={(e) => setSponsorLink((e.target as HTMLInputElement).value)}
            placeholder="https://t.me/..."
            class="input-base py-1.5"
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
          class="btn-secondary w-full py-2"
        >
          + افزودن کانال اسپانسر
        </button>
        <button
          type="button"
          onClick={async () => {
            const res = await api.post<{ sent: number }>("/api/admin/retention/run");
            onNotify(`💌 کمپین بازگشت کاربر اجرا شد (${res.sent} تخفیف ارسال شد).`);
          }}
          class="w-full py-2 rounded-xl badge-warning font-bold text-xs"
        >
          🚀 ارسال خودکار کد تخفیف به کاربران منقضی‌شده (Winback)
        </button>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="font-bold text-xs flex items-center gap-1.5">
          <Megaphone size={14} class="text-[var(--accent)]" />
          <span>{t("admin_broadcast_title")}</span>
        </div>
        <textarea
          rows={2}
          value={broadcastText}
          onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
          placeholder={t("admin_broadcast_ph")}
          class="input-base rounded-2xl"
        />
        <button type="button" onClick={sendBroadcast} class="btn-primary rounded-full py-2">
          {t("admin_broadcast_btn")}
        </button>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="flex items-center gap-2">
          <div class="flex-1 min-w-0">
            <SearchPillInput
              value={userSearch}
              onInput={onUserSearchChange}
              placeholder={t("admin_user_search_ph")}
            />
          </div>
          <button type="button" onClick={onReload} class="w-9 h-9 rounded-full badge-accent flex items-center justify-center shrink-0" aria-label="Search">
            <Search size={15} />
          </button>
        </div>
        {users.map((u) => (
          <div key={u.telegram_id} class="inset-box p-3 space-y-2 text-xs">
            <div class="flex items-center justify-between">
              <div class="font-bold">
                {u.full_name || u.username || u.telegram_id} · <span class="text-[var(--accent)]">{u.plan_name}</span>
              </div>
              <div class="text-[var(--text-secondary)]">{fmtToman(u.balance)} ت</div>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => giftWallet(u.telegram_id, 50_000)}
                class="px-2.5 py-1 rounded-xl badge-success font-bold"
              >
                +۵۰ هزار ت
              </button>
              {plans[0] && (
                <button
                  type="button"
                  onClick={() => grantPlan(u.telegram_id, plans[0].id)}
                  class="px-2.5 py-1 rounded-xl badge-accent font-bold flex items-center gap-1"
                >
                  <Gift size={12} />
                  <span>هدیه {plans[0].name_fa}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleBan(u.telegram_id)}
                class={`px-2.5 py-1 rounded-xl font-bold flex items-center gap-1 ${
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
  );
}

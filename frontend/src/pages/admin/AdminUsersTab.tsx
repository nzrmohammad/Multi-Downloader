import { useState } from "preact/hooks";
import { Ban, Gift, Megaphone, Search, Shield, Trash2 } from "lucide-preact";
import { api } from "../../lib/api";
import { fmtToman } from "../../lib/format";
import { hapticNotify } from "../../lib/telegram";
import type { SponsorItem } from "../../types";
import type { AdminPlan, AdminUser } from "./adminTypes";

interface Props {
  sponsors: SponsorItem[];
  users: AdminUser[];
  plans: AdminPlan[];
  userSearch: string;
  onUserSearchChange: (q: string) => void;
  onReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AdminUsersTab({
  sponsors,
  users,
  plans,
  userSearch,
  onUserSearchChange,
  onReload,
  onNotify,
}: Props) {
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
          <span>اسپانسری و عضویت اجباری چندکاناله</span>
        </div>
        {sponsors.map((sp) => (
          <div key={sp.id} class="inset-box p-2.5 flex items-center justify-between text-xs">
            <div>
              <span class="font-bold">{sp.title}</span> · <code dir="ltr">{sp.chat_id}</code>
            </div>
            <button
              type="button"
              onClick={async () => {
                await api.del(`/api/admin/sponsors/${sp.id}`);
                onReload();
              }}
              class="p-1.5 rounded-lg badge-danger"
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
          <span>ارسال پیام همگانی (Broadcast)</span>
        </div>
        <textarea
          rows={2}
          value={broadcastText}
          onInput={(e) => setBroadcastText((e.target as HTMLTextAreaElement).value)}
          placeholder="متن پیام همگانی (HTML پشتیبانی می‌شود)..."
          class="input-base"
        />
        <button type="button" onClick={sendBroadcast} class="btn-primary py-2">
          ارسال به تمام کاربران
        </button>
      </div>

      <div class="glass-card rounded-3xl p-4 space-y-2.5">
        <div class="flex gap-2">
          <input
            type="text"
            value={userSearch}
            onInput={(e) => onUserSearchChange((e.target as HTMLInputElement).value)}
            placeholder="جستجوی نام، یوزرنیم یا موبایل..."
            class="input-base flex-1 py-2"
          />
          <button type="button" onClick={onReload} class="px-3 py-2 rounded-xl badge-accent">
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

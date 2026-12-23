import { useEffect, useState } from "preact/hooks";
import { AlertTriangle, Check, Crown, ExternalLink, Send, SlidersHorizontal, UserPlus, Wallet, Zap } from "lucide-preact";
import { PickerField } from "../../PickerField";
import { SheetModal } from "../../SheetModal";
import { FieldLabel } from "../../FieldLabel";
import { SegmentedBar } from "../../settings/SettingControls";
import { api } from "../../../lib/api";
import { fmtToman } from "../../../lib/format";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../../lib/telegram";
import type { AdminPlan, AdminUser } from "../../../pages/admin/adminTypes";
import type { UserModalCommonProps as CommonProps } from "./types";

/* ------------------------------------------------------------------ */
/* 7. Create / Register User Modal                                    */
/* ------------------------------------------------------------------ */
export function UserCreateModal({
  open,
  plans,
  onClose,
  onReload,
  onNotify,
}: CommonProps & { open: boolean; plans: AdminPlan[]; onClose: () => void }) {
  const [tgId, setTgId] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [planId, setPlanId] = useState("");
  const [balance, setBalance] = useState("0");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!tgId.trim()) return;
    setBusy(true);
    try {
      await api.post("/api/admin/users", {
        telegram_id: Number(tgId.trim()),
        full_name: fullName.trim() || null,
        username: username.trim().replace(/^@/, "") || null,
        plan_id: planId ? Number(planId) : null,
        balance_toman: Number(balance || 0),
      });
      hapticNotify("success");
      onNotify("✅ کاربر با موفقیت ثبت شد.");
      setTgId("");
      setFullName("");
      setUsername("");
      setPlanId("");
      setBalance("0");
      onClose();
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="افزودن کاربر جدید"
      icon={UserPlus}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button type="button" disabled={busy || !tgId.trim()} onClick={submit} class="btn-accent flex-1">
            ثبت کاربر
          </button>
        </div>
      }
    >
      <div class="space-y-2.5 text-body">
        <input
          type="number"
          dir="ltr"
          value={tgId}
          onInput={(e) => setTgId((e.target as HTMLInputElement).value)}
          placeholder="شناسه عددی تلگرام (مثلاً 265455450)"
          class="input-base font-mono"
        />
        <div class="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={fullName}
            onInput={(e) => setFullName((e.target as HTMLInputElement).value)}
            placeholder="نام کامل"
            class="input-base"
          />
          <input
            type="text"
            dir="ltr"
            value={username}
            onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
            placeholder="@username"
            class="input-base"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <PickerField
            title="انتخاب اشتراک اولیه"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={[
              { value: "", label: "اشتراک رایگان", badgeTone: "muted" },
              ...plans.map((p) => ({
                value: String(p.id),
                label: p.name_fa,
                description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
              })),
            ]}
            class="w-full"
          />
          <input
            type="number"
            min={0}
            dir="ltr"
            value={balance}
            onInput={(e) => setBalance((e.target as HTMLInputElement).value)}
            placeholder="موجودی اولیه (تومان)"
            class="input-base font-mono"
          />
        </div>
      </div>
    </SheetModal>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Bulk Actions & Direct Message Modals                            */
/* ------------------------------------------------------------------ */
export function UserBulkModal({
  open,
  targetIds,
  plans,
  onClose,
  onDone,
  onReload,
  onNotify,
}: CommonProps & {
  open: boolean;
  targetIds: number[];
  plans: AdminPlan[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [action, setAction] = useState<"gift_wallet" | "grant_plan" | "broadcast" | "ban" | "unban">("gift_wallet");
  const [delta, setDelta] = useState("50000");
  const [planId, setPlanId] = useState(plans[0] ? String(plans[0].id) : "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setAction("gift_wallet");
      setDelta("50000");
      setMsg("");
      setPlanId(plans[0] ? String(plans[0].id) : "");
    }
  }, [open, plans]);

  async function submit() {
    setBusy(true);
    try {
      const res = await api.post<{ affected: number }>("/api/admin/users/bulk", {
        telegram_ids: targetIds,
        action,
        delta: Number(delta || 0),
        plan_id: planId ? Number(planId) : 0,
        message: msg,
      });
      hapticNotify("success");
      onNotify(`✅ عملیات گروهی روی ${res.affected} کاربر انجام شد.`);
      onDone();
      onClose();
      await onReload();
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={`عملیات گروهی (${targetIds.length} کاربر)`}
      icon={Zap}
      iconColor="amber"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button type="button" disabled={busy || targetIds.length === 0} onClick={submit} class="btn-accent flex-1">
            اجرای عملیات گروهی
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-body">
        <PickerField
          title="نوع عملیات گروهی"
          icon={SlidersHorizontal}
          iconColor="blue"
          value={action}
          onChange={setAction}
          options={[
            { value: "gift_wallet", label: "هدیه / تغییر موجودی کیف پول", icon: Wallet, color: "green" },
            { value: "grant_plan", label: "اعطای اشتراک هدیه", icon: Crown, color: "amber" },
            { value: "broadcast", label: "ارسال پیام همگانی", icon: Send, color: "cyan" },
            { value: "ban", label: "مسدود کردن انتخاب‌شده‌ها", icon: AlertTriangle, color: "pink" },
            { value: "unban", label: "رفع مسدودیت انتخاب‌شده‌ها", icon: Check, color: "blue" },
          ]}
          class="w-full"
        />

        {action === "gift_wallet" && (
          <input
            type="number"
            dir="ltr"
            value={delta}
            onInput={(e) => setDelta((e.target as HTMLInputElement).value)}
            placeholder="مبلغ به تومان"
            class="input-base font-mono"
          />
        )}

        {action === "grant_plan" && (
          <PickerField
            title="انتخاب پلن هدیه"
            icon={Crown}
            iconColor="amber"
            value={planId}
            onChange={setPlanId}
            options={plans.map((p) => ({
              value: String(p.id),
              label: p.name_fa,
              description: `${p.duration_days} روز · ${fmtToman(p.price_toman)} تومان`,
            }))}
            class="w-full"
          />
        )}

        {action === "broadcast" && (
          <textarea
            rows={3}
            value={msg}
            onInput={(e) => setMsg((e.target as HTMLTextAreaElement).value)}
            placeholder="متن پیام..."
            class="input-base resize-y"
          />
        )}
      </div>
    </SheetModal>
  );
}

export function UserDirectMessageModal({
  user,
  onClose,
  onNotify,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText("");
  }, [user]);

  async function send() {
    if (!user || !text.trim()) return;
    setBusy(true);
    try {
      const res = await api.post<{ affected: number }>("/api/admin/users/bulk", {
        telegram_ids: [user.telegram_id],
        action: "broadcast",
        message: text.trim(),
      });
      if (res.affected > 0) {
        hapticNotify("success");
        onNotify("✅ پیام برای کاربر ارسال شد.");
        setText("");
        onClose();
      } else {
        onNotify("امکان ارسال پیام به این کاربر در ربات وجود نداشت.", true);
      }
    } catch (err) {
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={Boolean(user)}
      onClose={onClose}
      title={`ارسال پیام به ${user?.full_name || user?.telegram_id || ""}`}
      icon={Send}
      iconColor="blue"
      busy={busy}
      footer={
        <div class="flex items-center gap-2">
          <button type="button" onClick={onClose} class="btn-secondary flex-1">
            انصراف
          </button>
          <button type="button" disabled={busy || !text.trim()} onClick={send} class="btn-accent flex-1">
            ارسال پیام
          </button>
        </div>
      }
    >
      <div class="space-y-2.5 text-body">
        <textarea
          rows={4}
          value={text}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          placeholder="متن پیام با پشتیبانی از HTML..."
          class="input-base resize-y"
        />
        {user?.username && (
          <button
            type="button"
            onClick={() => openTelegramUrl(`https://t.me/${user.username}`)}
            class="btn-secondary w-full text-meta"
          >
            <ExternalLink size={12} />
            <span>باز کردن چت تلگرام (@{user.username})</span>
          </button>
        )}
      </div>
    </SheetModal>
  );
}

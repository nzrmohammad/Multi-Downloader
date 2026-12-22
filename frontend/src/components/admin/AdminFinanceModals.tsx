import { useEffect, useState } from "preact/hooks";
import { Check, Gift, Globe, Plus, Sparkles } from "lucide-preact";
import { IosTile, type IosTileColor } from "../IosTile";
import { PickerField } from "../PickerField";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { hapticImpact, hapticNotify } from "../../lib/telegram";

export interface CampaignItem {
  id: string;
  title: string;
  source: string;
  slug: string;
  clicks: number;
  share_url?: string;
  created_at: string;
}

export interface RaffleItem {
  id: string;
  title: string;
  reward_type: "wallet_toman" | "extra_downloads" | "bonus_days";
  reward_amount: number;
  winners_count: number;
  duration_hours: number;
  ends_at: string;
  status: "open" | "drawn";
  winners: { telegram_id: number; label: string }[];
  created_at: string;
}

export type BlockchainNetworkId = "auto" | "ton" | "trx";

export const BLOCKCHAIN_NETWORKS: {
  id: BlockchainNetworkId;
  title: string;
  subtitle: string;
  color: IosTileColor;
}[] = [
  {
    id: "auto",
    title: "تشخیص خودکار (Auto)",
    subtitle: "تشخیص شبکه از روی الگوی آدرس یا TxID",
    color: "violet",
  },
  {
    id: "ton",
    title: "تون (TON)",
    subtitle: "Toncoin / TON Center شبکه",
    color: "cyan",
  },
  {
    id: "trx",
    title: "ترون (TRX)",
    subtitle: "TRON / TRC20 شبکه",
    color: "pink",
  },
];

interface CampaignModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function CreateCampaignModal({ open, onClose, onCreated, onNotify }: CampaignModalProps) {
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("کانال تلگرام");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setSource("کانال تلگرام");
      setSlug("");
    }
  }, [open]);

  async function submit() {
    if (!title.trim()) {
      onNotify("عنوان کمپین را وارد کنید.", true);
      return;
    }
    setBusy(true);
    hapticImpact("medium");
    try {
      await api.post("/api/admin/finance/campaigns", {
        title: title.trim(),
        source: source.trim(),
        slug: slug.trim() || undefined,
      });
      setTitle("");
      setSlug("");
      hapticNotify("success");
      onNotify("✅ لینک کمپین تبلیغاتی ساخته شد.");
      onClose();
      await onCreated();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="ساخت لینک کمپین تبلیغاتی"
      icon={Sparkles}
      iconColor="violet"
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} class="inset-box py-2.5 rounded-2xl text-xs font-bold">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !title.trim()}
            onClick={submit}
            class="btn-primary py-2.5 rounded-2xl text-xs flex items-center justify-center gap-1.5"
          >
            <Plus size={14} />
            <span>{busy ? "در حال ساخت..." : "ایجاد لینک"}</span>
          </button>
        </div>
      }
    >
      <div class="inset-box p-3 space-y-2.5 text-xs">
        <div>
          <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">عنوان کمپین:</label>
          <input
            type="text"
            value={title}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            placeholder="مثلاً: کمپین تابستانی کانال اصلی"
            class="input-base py-2 text-xs"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">منبع تبلیغ:</label>
            <input
              type="text"
              value={source}
              onInput={(e) => setSource((e.target as HTMLInputElement).value)}
              placeholder="تلگرام / اینستاگرام"
              class="input-base py-2 text-xs"
            />
          </div>
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">اسلاگ لینک (اختیاری):</label>
            <input
              type="text"
              dir="ltr"
              value={slug}
              onInput={(e) => setSlug((e.target as HTMLInputElement).value)}
              placeholder="summer26"
              class="input-base py-2 text-xs"
            />
          </div>
        </div>
      </div>
    </SheetModal>
  );
}

interface RaffleModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function CreateRaffleModal({ open, onClose, onCreated, onNotify }: RaffleModalProps) {
  const [title, setTitle] = useState("");
  const [rewardType, setRewardType] = useState<RaffleItem["reward_type"]>("extra_downloads");
  const [rewardAmount, setRewardAmount] = useState(5);
  const [winnersCount, setWinnersCount] = useState(3);
  const [durationHours, setDurationHours] = useState(24);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setRewardType("extra_downloads");
      setRewardAmount(5);
      setWinnersCount(3);
      setDurationHours(24);
    }
  }, [open]);

  async function submit() {
    if (!title.trim()) {
      onNotify("عنوان قرعه‌کشی را وارد کنید.", true);
      return;
    }
    setBusy(true);
    hapticImpact("medium");
    try {
      await api.post("/api/admin/finance/raffles", {
        title: title.trim(),
        reward_type: rewardType,
        reward_amount: rewardAmount,
        winners_count: winnersCount,
        duration_hours: durationHours,
      });
      setTitle("");
      hapticNotify("success");
      onNotify("🎁 قرعه‌کشی جدید ایجاد و منتشر شد.");
      onClose();
      await onCreated();
    } catch (err) {
      hapticNotify("error");
      onNotify((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title="ساخت قرعه‌کشی زمان‌دار"
      icon={Gift}
      iconColor="pink"
      busy={busy}
      footer={
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} class="inset-box py-2.5 rounded-2xl text-xs font-bold">
            انصراف
          </button>
          <button
            type="button"
            disabled={busy || !title.trim()}
            onClick={submit}
            class="btn-primary py-2.5 rounded-2xl text-xs"
          >
            {busy ? "در حال ثبت..." : "ایجاد و انتشار"}
          </button>
        </div>
      }
    >
      <div class="space-y-3 text-xs">
        <div>
          <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">عنوان قرعه‌کشی:</label>
          <input
            type="text"
            value={title}
            onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
            placeholder="مثلاً: قرعه‌کشی شبانه کانال"
            class="input-base py-2 text-xs"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">نوع جایزه:</label>
            <PickerField
              title="نوع جایزه قرعه‌کشی"
              icon={Gift}
              iconColor="amber"
              value={rewardType}
              onChange={setRewardType}
              options={[
                { value: "extra_downloads", label: "دانلود هدیه (اضافه)", description: "افزایش اعتبار دانلود یک‌باره" },
                { value: "wallet_toman", label: "شارژ کیف پول (تومان)", description: "واریز مستقیم مبلغ به کیف پول برنده" },
                { value: "bonus_days", label: "روز اشتراک هدیه", description: "تمدید خودکار اشتراک فعال کاربر" },
              ]}
              class="w-full"
            />
          </div>
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">مقدار جایزه هر نفر:</label>
            <input
              type="number"
              dir="ltr"
              min={1}
              value={rewardAmount}
              onInput={(e) => setRewardAmount(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))}
              class="input-base py-2 text-xs tabular-nums"
            />
          </div>
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">تعداد برندگان:</label>
            <input
              type="number"
              dir="ltr"
              min={1}
              max={50}
              value={winnersCount}
              onInput={(e) => setWinnersCount(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))}
              class="input-base py-2 text-xs tabular-nums"
            />
          </div>
          <div>
            <label class="text-[10.5px] font-bold text-[var(--text-secondary)] block mb-1">مهلت زمانی (ساعت):</label>
            <input
              type="number"
              dir="ltr"
              min={1}
              max={720}
              value={durationHours}
              onInput={(e) => setDurationHours(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))}
              class="input-base py-2 text-xs tabular-nums"
            />
          </div>
        </div>
      </div>
    </SheetModal>
  );
}

interface NetworkPickerModalProps {
  open: boolean;
  value: BlockchainNetworkId;
  onSelect: (id: BlockchainNetworkId) => void;
  onClose: () => void;
}

export function BlockchainNetworkPickerModal({ open, value, onSelect, onClose }: NetworkPickerModalProps) {
  return (
    <SheetModal open={open} onClose={onClose} title="انتخاب شبکه بلاک‌چین" icon={Globe} iconColor="violet">
      <div class="space-y-2">
        {BLOCKCHAIN_NETWORKS.map((net) => {
          const active = value === net.id;
          return (
            <button
              key={net.id}
              type="button"
              onClick={() => {
                hapticImpact("light");
                onSelect(net.id);
                onClose();
              }}
              class={`w-full rounded-2xl p-3 flex items-center justify-between gap-2 text-start transition ${
                active ? "glass-card border-[var(--accent)]" : "inset-box"
              }`}
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <IosTile color={net.color} icon={Globe} size={14} />
                <div class="min-w-0">
                  <div class="font-bold text-xs">{net.title}</div>
                  <div class="text-[10px] text-[var(--text-secondary)] mt-0.5">{net.subtitle}</div>
                </div>
              </div>
              {active && (
                <span class="w-5 h-5 rounded-full badge-success flex items-center justify-center shrink-0">
                  <Check size={12} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </SheetModal>
  );
}

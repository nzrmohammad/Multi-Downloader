import { useEffect, useState } from "preact/hooks";
import {
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Copy,
  FileText,
  Gift,
  Link2,
  Package,
  Share2,
  Sparkles,
  Users,
  Zap,
} from "lucide-preact";
import { SheetModal } from "../SheetModal";
import { api } from "../../lib/api";
import { fmtJalaliDate, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import { hapticImpact, hapticNotify, openTelegramUrl } from "../../lib/telegram";
import type { MePayload, UserGiftItem } from "../../types";

type GiftModalTab = "new" | "history";
type GiftType = "wallet_credit" | "plan" | "group_packet";
type DeliveryMode = "direct" | "link";
type SplitMode = "random" | "equal";

interface Props {
  open: boolean;
  me: MePayload;
  lang: Lang;
  onClose: () => void;
  onSuccess: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const WALLET_PRESETS = [20_000, 50_000, 100_000, 200_000];
const PACKET_PRESETS = [50_000, 100_000, 200_000, 500_000];

export function GiftModal({ open, me, lang, onClose, onSuccess, onNotify }: Props) {
  const t = createT(lang);
  const [tab, setTab] = useState<GiftModalTab>("new");
  const [giftType, setGiftType] = useState<GiftType>("wallet_credit");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("direct");
  const [walletAmount, setWalletAmount] = useState(50_000);
  const [selectedPlanId, setSelectedPlanId] = useState<number>(me.plans[0]?.id ?? 0);
  const [packetAmount, setPacketAmount] = useState(50_000);
  const [packetPeople, setPacketPeople] = useState(5);
  const [splitMode, setSplitMode] = useState<SplitMode>("random");
  const [recipient, setRecipient] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [createdLink, setCreatedLink] = useState("");
  const [history, setHistory] = useState<UserGiftItem[]>([]);

  useEffect(() => {
    if (!selectedPlanId && me.plans.length > 0) {
      setSelectedPlanId(me.plans[0].id);
    }
  }, [me.plans, selectedPlanId]);

  async function loadHistory() {
    try {
      const res = await api.get<{ ok: boolean; gifts: UserGiftItem[] }>("/api/user/gifts/sent");
      setHistory(res.gifts || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (open) {
      setTab("new");
      setCreatedLink("");
      setRecipient("");
      setNote("");
    }
  }, [open]);

  useEffect(() => {
    if (open && tab === "history") {
      loadHistory();
    }
  }, [open, tab]);

  if (!open) return null;

  const selectedPlan = me.plans.find((p) => p.id === selectedPlanId) || me.plans[0] || null;
  const totalCost =
    giftType === "wallet_credit"
      ? walletAmount
      : giftType === "plan"
        ? selectedPlan?.price_toman ?? 0
        : packetAmount;

  const presetLabel = (val: number) =>
    lang === "fa" ? `${Math.round(val / 1000)} هزار` : `${Math.round(val / 1000)}K`;

  const canSubmit =
    !busy &&
    totalCost <= me.wallet.balance &&
    (giftType === "group_packet"
      ? packetAmount >= packetPeople * 5_000 && packetPeople >= 2 && packetPeople <= 50
      : giftType === "plan"
        ? Boolean(selectedPlan) && (deliveryMode === "link" || Boolean(recipient.trim()))
        : walletAmount >= 5_000 && (deliveryMode === "link" || Boolean(recipient.trim())));

  async function submitGift() {
    if (!canSubmit) return;
    setBusy(true);
    setCreatedLink("");
    hapticImpact("medium");
    try {
      const res = await api.post<{
        ok: boolean;
        code: string;
        delivery_mode: string;
        share_url?: string;
        recipient_label?: string;
      }>("/api/user/gifts/send", {
        gift_type: giftType,
        delivery_mode: giftType === "group_packet" ? "packet" : deliveryMode,
        amount_toman:
          giftType === "group_packet"
            ? packetAmount
            : giftType === "plan"
              ? selectedPlan?.price_toman ?? 0
              : walletAmount,
        plan_id: giftType === "plan" ? selectedPlan?.id : null,
        recipient: recipient.trim(),
        max_claims: giftType === "group_packet" ? packetPeople : 1,
        split_mode: splitMode,
        note: note.trim(),
      });
      hapticNotify("success");
      if (res.share_url) {
        setCreatedLink(res.share_url);
        await navigator.clipboard.writeText(res.share_url).catch(() => {});
        onNotify(lang === "fa" ? "🎁 لینک هدیه ساخته و کپی شد!" : "🎁 Gift link created & copied!");
      } else {
        onNotify(
          lang === "fa"
            ? `🎁 هدیه با موفقیت برای ${res.recipient_label || recipient} ارسال شد!`
            : `🎁 Gift sent to ${res.recipient_label || recipient}!`,
        );
        setRecipient("");
      }
      setNote("");
      onSuccess();
      loadHistory();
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
      title={t("gift_modal_title")}
      subtitle={t("gift_modal_sub")}
      icon={Gift}
      iconColor="pink"
      busy={busy}
    >

        {/* New Gift / History 2-pill bar */}
        <div class="ios-segment-track p-1 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setTab("new");
            }}
            class={`py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === "new" ? "btn-gift-pink" : "text-[var(--text-secondary)]"
            }`}
          >
            <Gift size={14} />
            <span>{t("gift_tab_new")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              hapticImpact("light");
              setTab("history");
            }}
            class={`py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition ${
              tab === "history" ? "ios-segment-active text-[var(--text-primary)]" : "text-[var(--text-secondary)]"
            }`}
          >
            <FileText size={14} class="text-status-success" />
            <span>{t("gift_tab_history")}</span>
          </button>
        </div>

        {tab === "new" ? (
          <div class="space-y-3">
            {/* Gift Type 3-pill selector */}
            <div class="space-y-1.5">
              <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_type_label")}</div>
              <div class="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setGiftType("wallet_credit");
                    setCreatedLink("");
                  }}
                  class={`py-2 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    giftType === "wallet_credit" ? "btn-gift-pink" : "inset-box text-[var(--text-primary)]"
                  }`}
                >
                  <CircleDollarSign size={13} />
                  <span>{t("gift_type_wallet")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setGiftType("plan");
                    setCreatedLink("");
                  }}
                  class={`py-2 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    giftType === "plan" ? "btn-gift-pink" : "inset-box text-[var(--text-primary)]"
                  }`}
                >
                  <Package size={13} />
                  <span>{t("gift_type_plan")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hapticImpact("light");
                    setGiftType("group_packet");
                    setCreatedLink("");
                  }}
                  class={`py-2 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    giftType === "group_packet" ? "btn-gift-pink" : "inset-box text-[var(--text-primary)]"
                  }`}
                >
                  <Users size={13} />
                  <span>{t("gift_type_packet")}</span>
                </button>
              </div>
            </div>

            {/* Type 1: Wallet Credit */}
            {giftType === "wallet_credit" && (
              <div class="space-y-2">
                <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_amount_label")}</div>
                <input
                  type="number"
                  min={5000}
                  step={1000}
                  dir="ltr"
                  value={walletAmount || ""}
                  onInput={(e) => setWalletAmount(Number((e.target as HTMLInputElement).value) || 0)}
                  class="input-base rounded-2xl px-3.5 py-2.5 font-mono font-bold text-left"
                />
                <div class="grid grid-cols-4 gap-1.5">
                  {WALLET_PRESETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setWalletAmount(v)}
                      class={`py-1.5 rounded-full text-[11px] font-bold ${
                        walletAmount === v ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
                      }`}
                    >
                      {presetLabel(v)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Type 2: Subscription Plan */}
            {giftType === "plan" && (
              <div class="space-y-1.5">
                <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_plan_label")}</div>
                <div class="space-y-1.5 max-h-40 overflow-y-auto no-scrollbar">
                  {me.plans.map((p) => {
                    const active = selectedPlan?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          hapticImpact("light");
                          setSelectedPlanId(p.id);
                        }}
                        dir="ltr"
                        class={`w-full px-3.5 py-2.5 rounded-2xl inset-box flex items-center justify-between text-left transition ${
                          active ? "ring-2 ring-[var(--accent)]" : ""
                        }`}
                      >
                        <div>
                          <div class="text-xs font-bold flex items-center gap-1.5">
                            <Sparkles size={13} class="text-[var(--accent)]" />
                            <span>{p.name_en || p.name_fa}</span>
                          </div>
                          <div class="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 mt-0.5">
                            <Clock size={11} />
                            <span>{p.duration_days} {lang === "fa" ? "روز" : "days"}</span>
                          </div>
                        </div>
                        <span class="text-xs font-bold badge-gift-soft px-2.5 py-1 rounded-full">
                          {fmtToman(p.price_toman, lang)} {t("toman")}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Type 3: Group Lucky Packet */}
            {giftType === "group_packet" && (
              <div class="space-y-2.5">
                <div class="space-y-1.5">
                  <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_packet_amount_label")}</div>
                  <input
                    type="number"
                    min={10000}
                    step={5000}
                    dir="ltr"
                    value={packetAmount || ""}
                    onInput={(e) => setPacketAmount(Number((e.target as HTMLInputElement).value) || 0)}
                    placeholder={t("gift_packet_amount_ph")}
                    class="input-base rounded-2xl px-3.5 py-2.5 font-mono font-bold text-left"
                  />
                  <div class="grid grid-cols-4 gap-1.5">
                    {PACKET_PRESETS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setPacketAmount(v)}
                        class={`py-1.5 rounded-full text-[11px] font-bold ${
                          packetAmount === v ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
                        }`}
                      >
                        {presetLabel(v)}
                      </button>
                    ))}
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2.5 items-end">
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-secondary)] block">{t("gift_packet_people_label")}</label>
                    <input
                      type="number"
                      min={2}
                      max={50}
                      dir="ltr"
                      value={packetPeople || ""}
                      onInput={(e) => {
                        const raw = (e.target as HTMLInputElement).value;
                        if (raw === "") {
                          setPacketPeople(0);
                          return;
                        }
                        const n = Number(raw);
                        if (!Number.isNaN(n)) setPacketPeople(n);
                      }}
                      onBlur={() => setPacketPeople((p) => Math.max(2, Math.min(50, p || 2)))}
                      class="input-base rounded-2xl px-3 py-2 font-mono font-bold text-left"
                    />
                  </div>
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-secondary)] block">{t("gift_packet_split_label")}</label>
                    <div class="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSplitMode("random")}
                        class={`py-2 rounded-2xl text-[11px] font-bold ${
                          splitMode === "random" ? "bg-status-warning text-[var(--text-on-warning)]" : "inset-box text-[var(--text-secondary)]"
                        }`}
                      >
                        {t("gift_split_random")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSplitMode("equal")}
                        class={`py-2 rounded-2xl text-[11px] font-bold ${
                          splitMode === "equal" ? "bg-[var(--accent-solid)] text-[var(--text-on-accent)]" : "inset-box text-[var(--text-secondary)]"
                        }`}
                      >
                        {t("gift_split_equal")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Delivery mode for wallet_credit & plan */}
            {giftType !== "group_packet" && (
              <div class="space-y-2">
                <div class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_delivery_label")}</div>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode("direct")}
                    class={`py-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                      deliveryMode === "direct" ? "btn-gift-pink" : "inset-box text-[var(--text-primary)]"
                    }`}
                  >
                    <Zap size={13} />
                    <span>{t("gift_delivery_direct")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode("link")}
                    class={`py-2 rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                      deliveryMode === "link" ? "btn-gift-pink" : "inset-box text-[var(--text-primary)]"
                    }`}
                  >
                    <Link2 size={13} class="text-status-info" />
                    <span>{t("gift_delivery_link")}</span>
                  </button>
                </div>

                {deliveryMode === "direct" ? (
                  <div class="space-y-1">
                    <label class="text-[11px] font-bold text-[var(--text-secondary)] block">{t("recipient_label")}</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={recipient}
                      onInput={(e) => setRecipient((e.target as HTMLInputElement).value)}
                      placeholder={t("recipient_ph")}
                      class="input-base rounded-2xl px-3.5 py-2.5 text-left"
                    />
                    <p class="text-[10.5px] text-[var(--text-secondary)] pt-0.5">{t("gift_direct_hint")}</p>
                  </div>
                ) : (
                  <div class="inset-box px-3 py-2 rounded-2xl text-[11px] text-[var(--text-secondary)]">
                    {t("gift_link_hint")}
                  </div>
                )}
              </div>
            )}

            {/* Greeting Note */}
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label class="text-[11px] font-bold text-[var(--text-secondary)]">{t("gift_note_label")}</label>
                <span class="px-2 py-0.5 rounded-full inset-box text-[10.5px] font-bold text-[var(--text-secondary)]">
                  {t("optional_badge")}
                </span>
              </div>
              <input
                type="text"
                value={note}
                onInput={(e) => setNote((e.target as HTMLInputElement).value)}
                placeholder={t("gift_note_ph")}
                class="input-base rounded-2xl px-3.5 py-2.5"
              />
            </div>

            {/* Deduction & Wallet Balance Summary */}
            <div class="inset-box px-3.5 py-2.5 rounded-2xl space-y-1.5 text-xs">
              <div class="flex items-center justify-between">
                <span class="font-bold text-[var(--text-secondary)]">{t("gift_deduct_label")}</span>
                <span class="font-bold badge-gift-soft px-2 py-0.5 rounded-full">
                  {fmtToman(totalCost, lang)} {t("toman")}
                </span>
              </div>
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-bold text-[var(--text-secondary)]">{t("your_current_balance")}</span>
                <span class="font-bold tabular-nums">
                  {fmtToman(me.wallet.balance, lang)} {t("toman")}
                </span>
              </div>
              {totalCost > me.wallet.balance ? (
                <div class="text-[11px] font-bold text-status-danger pt-0.5">{t("balance_insufficient_hint")}</div>
              ) : totalCost > 0 ? (
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-[var(--text-secondary)]">{t("transfer_after_balance")}</span>
                  <span class="font-bold tabular-nums">
                    {fmtToman(me.wallet.balance - totalCost, lang)} {t("toman")}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Created Share Link Preview */}
            {createdLink && (
              <div class="inset-box p-3 rounded-2xl border border-status-success/40 space-y-2">
                <div class="text-[11px] font-bold text-status-success flex items-center gap-1">
                  <CheckCircle2 size={13} />
                  <span>{lang === "fa" ? "لینک هدیه آماده اشتراک‌گذاری:" : "Shareable Gift Link:"}</span>
                </div>
                <code dir="ltr" class="block text-[11px] truncate font-mono text-[var(--text-secondary)]">
                  {createdLink}
                </code>
                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(createdLink).catch(() => {});
                      onNotify(t("copied_toast"));
                    }}
                    class="badge-accent py-1.5 px-2.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <Copy size={11} />
                    <span>{t("copy_btn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openTelegramUrl(`https://t.me/share/url?url=${encodeURIComponent(createdLink)}`)
                    }
                    class="btn-teal-action py-1.5 px-2.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <Share2 size={11} />
                    <span>{t("gift_share_tg_btn")}</span>
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!canSubmit}
              onClick={submitGift}
              class={`w-full py-3 rounded-full font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                giftType === "group_packet" ? "btn-teal-action" : "btn-gift-pink"
              }`}
            >
              <Gift size={15} />
              <span>{t("gift_submit_btn")}</span>
            </button>
          </div>
        ) : (
          <div class="space-y-2 max-h-80 overflow-y-auto no-scrollbar">
            {history.length === 0 ? (
              <div class="inset-box p-5 text-center text-xs text-[var(--text-secondary)]">
                {t("gift_history_empty")}
              </div>
            ) : (
              history.map((g) => (
                <div key={g.id} class="inset-box p-3 rounded-2xl flex items-center justify-between gap-2 text-xs">
                  <div class="min-w-0 space-y-0.5">
                    <div class="font-bold flex items-center gap-1.5">
                      <code dir="ltr" class="text-[11px]">{g.code}</code>
                      <span class={`px-2 py-0.5 rounded-full text-[10px] font-bold ${g.status === "claimed" || g.status === "sent" ? "badge-success" : "badge-accent"}`}>
                        {g.claimed_count}/{g.max_claims}
                      </span>
                    </div>
                    <div class="text-[11px] text-[var(--text-secondary)]">
                      {fmtToman(g.amount_toman, lang)} {t("toman")} · {fmtJalaliDate(g.created_at, lang)}
                    </div>
                  </div>
                  {g.share_url && (
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(g.share_url).catch(() => {});
                        hapticImpact("light");
                        onNotify(t("copied_toast"));
                      }}
                      class="badge-accent px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 flex items-center gap-1"
                    >
                      <Copy size={11} />
                      <span>{t("copy_btn")}</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
    </SheetModal>
  );
}

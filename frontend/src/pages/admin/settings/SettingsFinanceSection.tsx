import { useState } from "preact/hooks";
import {
  Check,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Palette,
  RefreshCw,
  Smartphone,
  Sparkles,
} from "lucide-preact";
import { AccordionGroup } from "../../../components/AccordionGroup";
import { IosToggleRow } from "../../../components/settings/SettingControls";
import { SheetModal } from "../../../components/SheetModal";
import { api } from "../../../lib/api";
import { lookupBankNameFa } from "../../../lib/bankBins";
import { fmtToman } from "../../../lib/format";
import { hapticImpact, hapticNotify } from "../../../lib/telegram";
import type { AdminStoreSettings, CryptoLiveRatesPayload } from "../../../types";

export type FinanceBoxId = "card" | "crypto";

interface Props {
  settings: AdminStoreSettings;
  onPatch: (patch: Partial<AdminStoreSettings>) => void;
  openBox: FinanceBoxId | null;
  onToggleBox: (id: FinanceBoxId) => void;
  matchesSearch: (keywords: string) => boolean;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CARD_TEMPLATES: { id: "blubank" | "classic" | "minimal"; label: string; desc: string }[] = [
  { id: "blubank", label: "بلوبانک", desc: "طراحی سه‌بعدی کارت با چرخش و چیپ هوشمند" },
  { id: "classic", label: "کلاسیک", desc: "نمایش متنی و ساده شماره کارت و نام بانک" },
  { id: "minimal", label: "مینیمال", desc: "کارت جمع‌وجور شیشه‌ای با دکمه کپی سریع" },
];

const CARD_COLOR_OPTIONS: { id: string; label: string; tintClass: string }[] = [
  { id: "indigo", label: "نیلی سلطنتی", tintClass: "wallet-tint-indigo" },
  { id: "blue", label: "آبی کلاسیک", tintClass: "wallet-tint-blue" },
  { id: "green", label: "سبز چمنی", tintClass: "wallet-tint-green" },
  { id: "red", label: "قرمز گیلاسی", tintClass: "wallet-tint-red" },
  { id: "yellow", label: "زرد لیمویی", tintClass: "wallet-tint-yellow" },
  { id: "purple", label: "بنفش شاه‌توتی", tintClass: "wallet-tint-purple" },
  { id: "rose", label: "رز صورتی", tintClass: "wallet-tint-rose" },
  { id: "magenta", label: "سرخابی متالیک", tintClass: "wallet-tint-magenta" },
  { id: "black", label: "مشکی مات", tintClass: "wallet-tint-black" },
];

function randomSecret(len = 20): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

function isTonAddressValid(addr: string): boolean {
  const a = addr.trim();
  if (!a) return true;
  return /^[EUk0]Q[A-Za-z0-9_-]{46}$/.test(a);
}

function isTrxAddressValid(addr: string): boolean {
  const a = addr.trim();
  if (!a) return true;
  return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
}

export function SettingsFinanceSection({
  settings,
  onPatch,
  openBox,
  onToggleBox,
  matchesSearch,
  onNotify,
}: Props) {
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [colorModalOpen, setColorModalOpen] = useState(false);
  const [ratesModalOpen, setRatesModalOpen] = useState(false);
  const [ratesBusy, setRatesBusy] = useState(false);
  const [liveRates, setLiveRates] = useState<CryptoLiveRatesPayload | null>(null);
  const [ratesError, setRatesError] = useState<string | null>(null);

  const webhookUrl =
    typeof window !== "undefined" ? `${window.location.origin}/api/webhooks/bank-sms` : "/api/webhooks/bank-sms";

  const activeColor = CARD_COLOR_OPTIONS.find((c) => c.id === settings.card_blubank_color) || CARD_COLOR_OPTIONS[0];
  const activeTemplate = CARD_TEMPLATES.find((t) => t.id === settings.card_template) || CARD_TEMPLATES[0];

  const tonValid = isTonAddressValid(settings.ton_wallet_address);
  const trxValid = isTrxAddressValid(settings.trx_wallet_address);
  const liveBankName = lookupBankNameFa(settings.card_number);

  async function copyText(text: string, label: string) {
    await navigator.clipboard.writeText(text).catch(() => {});
    hapticImpact("light");
    onNotify(`📋 ${label} کپی شد.`);
  }

  async function openOnlineRates() {
    setRatesModalOpen(true);
    setLiveRates(null);
    setRatesError(null);
    setRatesBusy(true);
    try {
      const res = await api.get<CryptoLiveRatesPayload>("/api/admin/settings/crypto-rates?force=1");
      setLiveRates(res);
    } catch (err) {
      const msg = (err as Error).message;
      setRatesError(msg);
      onNotify(msg, true);
    } finally {
      setRatesBusy(false);
    }
  }

  function applyLiveRates() {
    if (!liveRates) return;
    const patch: Partial<AdminStoreSettings> = {};
    if (liveRates.usdt.price) patch.usdt_rate_toman = liveRates.usdt.price;
    if (liveRates.ton.price) patch.ton_rate_toman = liveRates.ton.price;
    if (liveRates.trx.price) patch.trx_rate_toman = liveRates.trx.price;
    if (liveRates.suggested_stars_toman) patch.stars_rate_toman = liveRates.suggested_stars_toman;
    onPatch(patch);
    hapticNotify("success");
    onNotify("✅ نرخ‌های لحظه‌ای در فرم قرار گرفتند (برای ثبت نهایی «ذخیره تنظیمات» را بزنید).");
    setRatesModalOpen(false);
  }

  return (
    <div class="space-y-3">
      {/* 1. Bank Card & SMS Auto-Approval */}
      {matchesSearch("کارت بانکی بلوبانک پیامک sms forapp forwarder وب هوک شارژ شماره تماس فیش دستی") && (
        <AccordionGroup
          title="کارت بانکی و قوانین شارژ"
          subtitle="شماره کارت، نام و سقف شارژ"
          color="green"
          icon={CreditCard}
          open={openBox === "card"}
          onToggle={() => onToggleBox("card")}
        >
          <div class="space-y-2.5 text-xs">
            <IosToggleRow
                flat
              title="درگاه کارت به کارت"
              subtitle="واریز و دریافت فیش دستی توسط کاربران"
              checked={settings.card_enabled}
              onToggle={() => onPatch({ card_enabled: !settings.card_enabled })}
            />

            <div>
              <label class="text-[11px] text-[var(--text-secondary)] block mb-1">نام صاحب حساب</label>
              <input
                type="text"
                value={settings.card_holder}
                onInput={(e) => onPatch({ card_holder: (e.target as HTMLInputElement).value })}
                placeholder="نام صاحب کارت..."
                class="input-base"
              />
            </div>

            <div>
              <div class="flex items-center justify-between gap-2 mb-1">
                <label class="text-[11px] text-[var(--text-secondary)]">شماره کارت</label>
                {liveBankName && (
                  <span class="px-2 py-0.5 rounded-full badge-info text-[10px] font-bold">
                    🏦 {liveBankName}
                  </span>
                )}
              </div>
              <input
                type="text"
                dir="ltr"
                value={settings.card_number}
                onInput={(e) =>
                  onPatch({
                    card_number: (e.target as HTMLInputElement).value.replace(/\D/g, "").slice(0, 16),
                  })
                }
                placeholder="6219..."
                class="input-base font-mono font-bold text-start"
              />
            </div>

            <IosToggleRow
                flat
              title="طراحی گرافیکی مدرن کارت"
              subtitle="نمایش کارت بانکی به شکل کارت اعتباری سه‌بعدی و مدرن با قابلیت چرخش"
              checked={settings.card_graphical_view_enabled}
              onToggle={() =>
                onPatch({ card_graphical_view_enabled: !settings.card_graphical_view_enabled })
              }
            />

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">قالب کارت بانکی:</label>
                <button
                  type="button"
                  onClick={() => setTplModalOpen(true)}
                  class="w-full border border-[var(--border-subtle)] px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 transition active:opacity-80"
                >
                  <span class="font-bold text-xs flex items-center gap-1.5 truncate">
                    <CreditCard size={13} class="text-status-success shrink-0" />
                    <span class="truncate">{activeTemplate.label}</span>
                  </span>
                  <span class="text-[var(--text-secondary)] text-xs">‹</span>
                </button>
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">رنگ کارت بلوبانک:</label>
                <button
                  type="button"
                  onClick={() => setColorModalOpen(true)}
                  class="w-full border border-[var(--border-subtle)] px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2 transition active:opacity-80"
                >
                  <span class="font-bold text-xs flex items-center gap-1.5 truncate">
                    <span class={`w-3.5 h-3.5 rounded-full shrink-0 ${activeColor.tintClass}`} />
                    <span class="truncate">{activeColor.label}</span>
                  </span>
                  <span class="text-[var(--text-secondary)] text-xs">‹</span>
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">حداقل افزایش موجودی (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.topup_min_amount}
                  onInput={(e) =>
                    onPatch({ topup_min_amount: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start text-status-warning"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">حداکثر افزایش موجودی (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.topup_max_amount}
                  onInput={(e) =>
                    onPatch({ topup_max_amount: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start"
                />
              </div>
            </div>

            <IosToggleRow
                flat
              title="احراز هویت شماره تماس"
              subtitle="فقط کاربرانی که شماره تلفن خود را به اشتراک گذاشته‌اند مجاز به پرداخت کارت‌به‌کارت باشند"
              checked={settings.card_require_phone_verification}
              onToggle={() =>
                onPatch({ card_require_phone_verification: !settings.card_require_phone_verification })
              }
            />

            <IosToggleRow
                flat
              title="محدودیت احراز فقط برای شماره ایران (+98)"
              subtitle="تنها شماره‌های معتبر ایران مجاز به تأیید هویت و شارژ کارت به کارت باشند"
              checked={settings.card_phone_iran_only}
              onToggle={() => onPatch({ card_phone_iran_only: !settings.card_phone_iran_only })}
            />

            <IosToggleRow
                flat
              title="کارت‌به‌کارت هوشمند و آنی (پیامکی)"
              subtitle="شارژ خودکار و لحظه‌ای کیف پول با پیامک واریز بانکی"
              checked={settings.card_auto_enabled}
              onToggle={() => onPatch({ card_auto_enabled: !settings.card_auto_enabled })}
            />

            <IosToggleRow
                flat
              title="ارسال دستی تصویر فیش واریزی"
              subtitle="امکان باز کردن جزئیات کارت و ارسال دستی رسید توسط کاربران"
              checked={settings.card_manual_receipt_enabled}
              onToggle={() =>
                onPatch({ card_manual_receipt_enabled: !settings.card_manual_receipt_enabled })
              }
            />

            {/* Bank SMS Forwarder / ForApp Config */}
            <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="font-bold text-xs flex items-center gap-1.5 text-[var(--accent)]">
                  <Smartphone size={14} />
                  <span>ثبت خودکار واریزی با پیامک بانکی</span>
                </span>
                <span class="px-2 py-0.5 rounded-full badge-info text-[10px] font-bold">WebHook</span>
              </div>

              <div>
                <div class="text-[11px] text-[var(--text-secondary)] mb-1.5">
                  انتخاب برنامه ارسال پیامک (SMS Forwarder):
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onPatch({ sms_forwarder_app: "forapp" })}
                    class={`p-2.5 rounded-2xl border text-start transition ${
                      settings.sms_forwarder_app !== "sms_forwarder"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-transparent"
                    }`}
                  >
                    <div class="flex items-center justify-between gap-1 mb-1">
                      <span class="font-bold text-xs text-[var(--accent)]">ForApp</span>
                      <span class="px-1.5 py-0.5 rounded-full badge-success text-[9.5px] font-bold">
                        پیشنهادی
                      </span>
                    </div>
                    <div class="text-[10px] text-[var(--text-secondary)]">سریع، ایرانی، بدون فیلتر</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatch({ sms_forwarder_app: "sms_forwarder" })}
                    class={`p-2.5 rounded-2xl border text-start transition ${
                      settings.sms_forwarder_app === "sms_forwarder"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-transparent"
                    }`}
                  >
                    <div class="flex items-center justify-between gap-1 mb-1">
                      <span class="font-bold text-xs">SMS Forwarder</span>
                      <span class="px-1.5 py-0.5 rounded-full badge-muted text-[9.5px] font-bold">
                        متن‌باز
                      </span>
                    </div>
                    <div class="text-[10px] text-[var(--text-secondary)]">پروژه گیت‌هاب pppscn</div>
                  </button>
                </div>
              </div>

              <div>
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">
                  آدرس اختصاصی وب‌هوک در سرور:
                </label>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="کپی آدرس وب‌هوک"
                    onClick={() => copyText(webhookUrl, "آدرس وب‌هوک")}
                    class="w-9 h-9 rounded-xl inset-box flex items-center justify-center shrink-0 text-[var(--accent)]"
                  >
                    <Copy size={14} />
                  </button>
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={webhookUrl}
                    class="input-base flex-1 font-mono text-[10.5px] text-start"
                  />
                </div>
              </div>

              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="text-[11px] text-[var(--text-secondary)]">
                    کلید امنیتی وب‌هوک (Secret Token):
                  </label>
                  <button
                    type="button"
                    onClick={() => onPatch({ sms_webhook_secret: randomSecret(24) })}
                    class="text-[var(--accent)] inline-flex items-center gap-1 text-[10.5px] font-bold"
                  >
                    <RefreshCw size={12} />
                    <span>تولید تصادفی</span>
                  </button>
                </div>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="کپی کلید امنیتی"
                    onClick={() =>
                      settings.sms_webhook_secret && copyText(settings.sms_webhook_secret, "کلید امنیتی")
                    }
                    class="w-9 h-9 rounded-xl inset-box flex items-center justify-center shrink-0 text-[var(--accent)]"
                  >
                    <Copy size={14} />
                  </button>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.sms_webhook_secret}
                    onInput={(e) => onPatch({ sms_webhook_secret: (e.target as HTMLInputElement).value })}
                    placeholder="Secret token..."
                    class="input-base flex-1 font-mono text-xs text-start"
                  />
                </div>
              </div>

              {/* Dynamic Setup Guide */}
              <div class="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11px] leading-relaxed">
                <div class="font-bold text-[var(--accent)] flex items-center justify-between">
                  <span>
                    {settings.sms_forwarder_app === "sms_forwarder"
                      ? "💡 راهنمای تنظیم در SMS Forwarder:"
                      : "💡 راهنمای تنظیم در برنامه ForApp:"}
                  </span>
                  <a
                    href={
                      settings.sms_forwarder_app === "sms_forwarder"
                        ? "https://github.com/pppscn/SmsForwarder/releases"
                        : "https://github.com/erfjab/forapp/releases/latest"
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 text-[10.5px] badge-accent px-2 py-0.5 rounded-full"
                  >
                    <span>گیت‌هاب</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
                {settings.sms_forwarder_app === "sms_forwarder" ? (
                  <ol class="list-decimal list-inside space-y-1 text-[var(--text-secondary)]">
                    <li>برنامه <b>SMS Forwarder</b> را روی گوشی متصل به سیم‌کارت بانکی نصب کنید.</li>
                    <li>یک فورواردر Webhook با متد <b>POST</b> و آدرس بالا بسازید.</li>
                    <li>
                      در Headers هدر <code dir="ltr">X-SMS-Token</code> را با مقدار کلید امنیتی بالا تنظیم کنید.
                    </li>
                  </ol>
                ) : (
                  <ol class="list-decimal list-inside space-y-1 text-[var(--text-secondary)]">
                    <li>برنامه <b>ForApp</b> را روی گوشی دارای سیم‌کارت حساب بانکی نصب کنید.</li>
                    <li>در بخش Destinations یک مقصد جدید از نوع <b>WebHook</b> بسازید.</li>
                    <li>آدرس وب‌هوک بالا را در URL قرار دهید و کلید امنیتی را در فیلد <b>کلید API</b> (<code dir="ltr">X-API-Key</code>) وارد کنید.</li>
                    <li>متد را <b>POST</b> بگذارید و ذخیره کنید.</li>
                  </ol>
                )}
              </div>
            </div>
          </div>
        </AccordionGroup>
      )}

      {/* 2. Crypto Rates, Wallets & Stars */}
      {matchesSearch("ارز دیجیتال کریپتو crypto تتر usdt تون ton ترون trx استارز stars کیف پول wallet نرخ نوبیتکس") && (
        <AccordionGroup
          title="قیمت ارزهای دیجیتال و کیف پول کریپتو"
          subtitle="قیمت تتر، قیمت تون، ترون، استارز و استعلام آنلاین"
          color="cyan"
          icon={Coins}
          open={openBox === "crypto"}
          onToggle={() => onToggleBox("crypto")}
        >
          <div class="space-y-3 text-xs">
            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">نرخ تتر USDT (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.usdt_rate_toman}
                  onInput={(e) =>
                    onPatch({ usdt_rate_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start text-status-success"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">نرخ TON (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.ton_rate_toman}
                  onInput={(e) =>
                    onPatch({ ton_rate_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start text-[var(--accent)]"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">نرخ ترون TRX (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.trx_rate_toman}
                  onInput={(e) =>
                    onPatch({ trx_rate_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start text-status-danger"
                />
              </div>
              <div>
                <label class="text-[10.5px] text-[var(--text-secondary)] block mb-1">نرخ هر استارز (تومان)</label>
                <input
                  type="number"
                  dir="ltr"
                  value={settings.stars_rate_toman}
                  onInput={(e) =>
                    onPatch({ stars_rate_toman: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })
                  }
                  class="input-base font-mono font-bold text-start text-status-warning"
                />
              </div>
            </div>

            <div>
              <label class="text-[11px] text-[var(--text-secondary)] block mb-1">آدرس کیف پول TON</label>
              <input
                type="text"
                dir="ltr"
                value={settings.ton_wallet_address}
                onInput={(e) => onPatch({ ton_wallet_address: (e.target as HTMLInputElement).value })}
                placeholder="UQ..."
                class="input-base font-mono text-[11px] text-start"
              />
              {settings.ton_wallet_address.trim() && (
                <div class={`text-[10.5px] mt-1 font-bold ${tonValid ? "text-status-success" : "text-status-danger"}`}>
                  {tonValid ? "✓ فرمت آدرس TON معتبر است" : "⚠️ فرمت آدرس TON نامعتبر است"}
                </div>
              )}
            </div>

            <div>
              <label class="text-[11px] text-[var(--text-secondary)] block mb-1">کلید Toncenter API (اختیاری — برای نرخ استعلام بالاتر)</label>
              <input
                type="password"
                dir="ltr"
                value={settings.toncenter_api_key}
                onInput={(e) => onPatch({ toncenter_api_key: (e.target as HTMLInputElement).value })}
                placeholder="اختیاری..."
                class="input-base font-mono text-[11px] text-start"
              />
            </div>

            <div>
              <label class="text-[11px] text-[var(--text-secondary)] block mb-1">
                آدرس کیف پول ترون (TRX - شبکه Tron)
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.trx_wallet_address}
                onInput={(e) => onPatch({ trx_wallet_address: (e.target as HTMLInputElement).value })}
                placeholder="T..."
                class="input-base font-mono text-[11px] text-start"
              />
              {settings.trx_wallet_address.trim() && (
                <div class={`text-[10.5px] mt-1 font-bold ${trxValid ? "text-status-success" : "text-status-danger"}`}>
                  {trxValid ? "✓ فرمت آدرس TRX معتبر است" : "⚠️ فرمت آدرس TRX نامعتبر است"}
                </div>
              )}
            </div>

            <div class="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
              <IosToggleRow
                flat
                title="درگاه TON"
                checked={settings.ton_enabled}
                onToggle={() => {
                  const next = !settings.ton_enabled;
                  onPatch({ ton_enabled: next, crypto_enabled: next || settings.trx_enabled });
                }}
              />
              <IosToggleRow
                flat
                title="درگاه ترون (TRX - شبکه Tron)"
                checked={settings.trx_enabled}
                onToggle={() => {
                  const next = !settings.trx_enabled;
                  onPatch({ trx_enabled: next, crypto_enabled: next || settings.ton_enabled });
                }}
              />
              <IosToggleRow
                flat
                title="درگاه استارز تلگرام (Stars)"
                checked={settings.stars_enabled}
                onToggle={() => onPatch({ stars_enabled: !settings.stars_enabled })}
              />
              <IosToggleRow
                flat
                title="همگام‌سازی خودکار نرخ ارزها با نوبیتکس"
                subtitle="بروزرسانی خودکار نرخ‌های کریپتو/تتر هر 30 دقیقه"
                checked={settings.crypto_auto_rate_sync_enabled}
                onToggle={() =>
                  onPatch({ crypto_auto_rate_sync_enabled: !settings.crypto_auto_rate_sync_enabled })
                }
              />
              <div class="pt-2.5">
                <label class="text-[11px] text-[var(--text-secondary)] block mb-1">
                  سقف تغییر مجاز در هر چرخه (%)
                </label>
                <input
                  type="number"
                  min={3}
                  max={50}
                  dir="ltr"
                  value={settings.crypto_auto_rate_max_delta_pct}
                  onInput={(e) => {
                    const val = (e.target as HTMLInputElement).value;
                    if (val === "") return;
                    const n = Number(val);
                    if (!Number.isNaN(n)) onPatch({ crypto_auto_rate_max_delta_pct: n });
                  }}
                  onBlur={(e) => {
                    const n = Math.min(50, Math.max(3, Number((e.target as HTMLInputElement).value) || 15));
                    onPatch({ crypto_auto_rate_max_delta_pct: n });
                  }}
                  class="input-base font-mono text-start"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={openOnlineRates}
              class="btn-teal-action w-full rounded-2xl py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <RefreshCw size={14} />
              <span>استعلام آنلاین</span>
            </button>
          </div>
        </AccordionGroup>
      )}

      {/* Modal: Card Template */}
      <SheetModal
        open={tplModalOpen}
        onClose={() => setTplModalOpen(false)}
        title="انتخاب قالب کارت بانکی"
        icon={CreditCard}
        iconColor="green"
      >
        <div class="space-y-2 text-xs">
          {CARD_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                onPatch({ card_template: tpl.id });
                setTplModalOpen(false);
              }}
              class="w-full p-3 rounded-2xl inset-box flex items-center justify-between gap-2 text-start"
            >
              <div>
                <div class="font-bold">{tpl.label}</div>
                <div class="text-[11px] text-[var(--text-secondary)] mt-0.5">{tpl.desc}</div>
              </div>
              {settings.card_template === tpl.id && <Check size={16} class="text-[var(--accent)] shrink-0" />}
            </button>
          ))}
        </div>
      </SheetModal>

      {/* Modal: BluBank Card Color */}
      <SheetModal
        open={colorModalOpen}
        onClose={() => setColorModalOpen(false)}
        title="انتخاب رنگ کارت بلوبانک"
        icon={Palette}
        iconColor="blue"
      >
        <div class="grid grid-cols-2 gap-2 text-xs">
          {CARD_COLOR_OPTIONS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onPatch({ card_blubank_color: c.id });
                setColorModalOpen(false);
              }}
              class="p-3 rounded-2xl inset-box flex items-center justify-between gap-2"
            >
              <span class="flex items-center gap-2 font-bold">
                <span class={`w-4 h-4 rounded-full shrink-0 ${c.tintClass}`} />
                <span>{c.label}</span>
              </span>
              {settings.card_blubank_color === c.id && <Check size={14} class="text-[var(--accent)]" />}
            </button>
          ))}
        </div>
      </SheetModal>

      {/* Modal: Live Crypto Rates */}
      <SheetModal
        open={ratesModalOpen}
        onClose={() => setRatesModalOpen(false)}
        title="استعلام آنلاین نرخ ارزهای دیجیتال"
        icon={Sparkles}
        iconColor="cyan"
      >
        <div class="space-y-3 text-xs">
          {ratesBusy ? (
            <div class="inset-box p-4 rounded-2xl text-center text-[var(--text-secondary)]">
              در حال دریافت نرخ لحظه‌ای از صرافی‌ها...
            </div>
          ) : liveRates && liveRates.ok ? (
            <>
              <div class="grid grid-cols-2 gap-2">
                <div class="inset-box p-3 rounded-2xl">
                  <div class="text-[10.5px] text-[var(--text-secondary)]">تتر (USDT)</div>
                  <div class="font-extrabold text-sm text-status-success tabular-nums mt-0.5">
                    {liveRates.usdt.price ? `${fmtToman(liveRates.usdt.price)} ت` : "—"}
                  </div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{liveRates.usdt.source}</div>
                </div>
                <div class="inset-box p-3 rounded-2xl">
                  <div class="text-[10.5px] text-[var(--text-secondary)]">تون‌کوین (TON)</div>
                  <div class="font-extrabold text-sm text-[var(--accent)] tabular-nums mt-0.5">
                    {liveRates.ton.price ? `${fmtToman(liveRates.ton.price)} ت` : "—"}
                  </div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{liveRates.ton.source}</div>
                </div>
                <div class="inset-box p-3 rounded-2xl">
                  <div class="text-[10.5px] text-[var(--text-secondary)]">ترون (TRX)</div>
                  <div class="font-extrabold text-sm text-status-danger tabular-nums mt-0.5">
                    {liveRates.trx.price ? `${fmtToman(liveRates.trx.price)} ت` : "—"}
                  </div>
                  <div class="text-[10px] text-[var(--text-secondary)]">{liveRates.trx.source}</div>
                </div>
                <div class="inset-box p-3 rounded-2xl">
                  <div class="text-[10.5px] text-[var(--text-secondary)]">پیشنهاد هر استارز</div>
                  <div class="font-extrabold text-sm text-status-warning tabular-nums mt-0.5">
                    {liveRates.suggested_stars_toman
                      ? `${fmtToman(liveRates.suggested_stars_toman)} ت`
                      : "—"}
                  </div>
                  <div class="text-[10px] text-[var(--text-secondary)]">بر مبنای $0.015</div>
                </div>
              </div>
              <button type="button" onClick={applyLiveRates} class="btn-teal-action w-full rounded-2xl py-2.5 text-xs font-bold">
                اعمال نرخ‌های بازار در فیلدها
              </button>
            </>
          ) : (
            <div class="inset-box p-4 rounded-2xl text-center text-status-danger">
              {ratesError || liveRates?.error || "خطا در استعلام نرخ لحظه‌ای"}
            </div>
          )}
        </div>
      </SheetModal>
    </div>
  );
}

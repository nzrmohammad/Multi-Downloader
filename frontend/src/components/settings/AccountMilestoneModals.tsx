import { useEffect, useState } from "preact/hooks";
import { Cake, Crown, Download, Gift, Sparkles, Wallet } from "lucide-preact";
import { IosTile } from "../IosTile";
import { SheetModal } from "../SheetModal";
import { daysSinceIso, fmtJalaliShortDate, fmtToman } from "../../lib/format";
import { createT, type Lang } from "../../lib/i18n";
import type { MePayload } from "../../types";

const JALALI_ZODIAC: { nameFa: string; nameEn: string; descFa: string; descEn: string }[] = [
  { nameFa: "فروردین (قوچ ♈)", nameEn: "Farvardin (Aries ♈)", descFa: "پرانرژی، پیشرو، شجاع و با اراده. همیشه آماده تجربه‌های تازه و هیجان‌انگیز هستید.", descEn: "Energetic, bold, and natural pioneers ready for fresh adventures." },
  { nameFa: "اردیبهشت (گاو ♉)", nameEn: "Ordibehesht (Taurus ♉)", descFa: "آرام، صبور، خوش‌سلیقه و قابل اعتماد. از زیبایی و نظم لذت می‌برید.", descEn: "Calm, patient, reliable, and appreciative of beauty and comfort." },
  { nameFa: "خرداد (دوقلو ♊)", nameEn: "Khordad (Gemini ♊)", descFa: "کنجکاو، خوش‌صحبت و خلاق. با ذهن سریع‌تان همیشه پر از ایده هستید.", descEn: "Curious, expressive, and full of fresh creative ideas." },
  { nameFa: "تیر (خرچنگ ♋)", nameEn: "Tir (Cancer ♋)", descFa: "مهربان، دلسوز و بااحساس. پیوند عمیقی با دوستان و خانواده دارید.", descEn: "Warm, empathetic, and deeply loyal to loved ones." },
  { nameFa: "مرداد (شیر ♌)", nameEn: "Mordad (Leo ♌)", descFa: "پرشور، بااعتمادبه‌نفس و سخاوتمند. حضورتان همیشه انرژی مثبت می‌آورد.", descEn: "Confident, warm-hearted, and naturally inspiring." },
  { nameFa: "شهریور (خوشه ♍)", nameEn: "Shahrivar (Virgo ♍)", descFa: "دقیق، منظم و تحلیل‌گر. به جزئیات اهمیت می‌دهید و کارها را عالی انجام می‌دهید.", descEn: "Thoughtful, organized, and attentive to every fine detail." },
  { nameFa: "مهر (ترازو ♎)", nameEn: "Mehr (Libra ♎)", descFa: "متعادل، اجتماعی و صلح‌جو. دنبال هماهنگی و انصاف در همه‌چیز هستید.", descEn: "Balanced, charming, and always seeking harmony." },
  { nameFa: "آبان (عقرب ♏)", nameEn: "Aban (Scorpio ♏)", descFa: "عمیق، مصمم و وفادار. با تمرکز بالا به هدف‌های بزرگ می‌رسید.", descEn: "Focused, passionate, and deeply determined." },
  { nameFa: "آذر (کماندار ♐)", nameEn: "Azar (Sagittarius ♐)", descFa: "ماجراجو، خوش‌بین و آزاداندیش. عاشق کشف دنیای جدید و یادگیری هستید.", descEn: "Optimistic, adventurous, and endlessly curious." },
  { nameFa: "دی (بز ♑)", nameEn: "Dey (Capricorn ♑)", descFa: "هدفمند، پرتلاش و پخته. قدم‌به‌قدم قله‌های بزرگ را فتح می‌کنید.", descEn: "Disciplined, steady, and focused on lasting goals." },
  { nameFa: "بهمن (دلو ♒)", nameEn: "Bahman (Aquarius ♒)", descFa: "نوآور، مستقل و متفاوت. همیشه چند قدم جلوتر از زمان فکر می‌کنید.", descEn: "Original, independent, and forward-thinking." },
  { nameFa: "اسفند (ماهی ♓)", nameEn: "Esfand (Pisces ♓)", descFa: "هنرمند، لطیف و رویاپرداز. قلب بزرگی دارید و الهام‌بخش اطرافیان‌اید.", descEn: "Creative, compassionate, and deeply intuitive." },
];

export function MembershipJourneyModal({
  open,
  me,
  lang,
  onClose,
}: {
  open: boolean;
  me: MePayload;
  lang: Lang;
  onClose: () => void;
}) {
  const t = createT(lang);
  const days = daysSinceIso(me.user.created_at) ?? 0;
  const displayName = me.user.full_name || me.user.username || `#${me.user.telegram_id}`;
  const totalSpent = me.wallet.ledger
    .filter((item) => item.delta < 0)
    .reduce((acc, item) => acc + Math.abs(item.delta), 0);
  const totalDownloads = me.loyalty?.downloads_count ?? 0;
  const loyaltyLabel = me.loyalty ? (lang === "en" ? me.loyalty.label_en : me.loyalty.label_fa) : (lang === "en" ? "Free" : "رایگان");

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={lang === "en" ? "Your journey with us" : "کارنامه همراهی با ما"}
      icon={Crown}
      iconColor="amber"
      maxWidthClass="max-w-[390px]"
    >
      <div class="text-center space-y-3.5 pb-1">
        <div class="flex justify-center pt-1">
          <div class="p-2.5 rounded-3xl inset-box">
            <IosTile color="amber" icon={Crown} size={26} solid />
          </div>
        </div>

        <div class="space-y-1">
          <div class="text-base font-extrabold">{displayName}</div>
          <div class="text-xs font-semibold text-[var(--text-secondary)]">
            {lang === "en" ? "Valued MediaPulse Member" : "همراه همیشگی MediaPulse"}
          </div>
        </div>

        <div class="inset-box rounded-3xl py-4 px-3 space-y-1">
          <div class="text-4xl font-black text-[var(--accent)] tabular-nums">{days}</div>
          <div class="text-xs font-extrabold">
            {lang === "en" ? "Proud days together" : "روز همراهی افتخارآمیز"}
          </div>
          {me.user.created_at && (
            <div class="text-[11px] text-[var(--text-secondary)] tabular-nums">
              {lang === "en" ? "Since " : "از تاریخ "}
              <span dir="ltr">{fmtJalaliShortDate(me.user.created_at, lang)}</span>
            </div>
          )}
        </div>

        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div class="inset-box rounded-2xl p-3 space-y-1.5">
            <div class="flex items-center justify-center gap-1.5 text-[10.5px] font-bold text-[var(--text-secondary)]">
              <IosTile color="green" icon={Wallet} size={11} compact solid />
              <span>{lang === "en" ? "Total Spent" : "مجموع پرداختی"}</span>
            </div>
            <div class="font-extrabold text-sm text-status-success tabular-nums">
              {fmtToman(totalSpent, lang)} {t("toman")}
            </div>
          </div>

          <div class="inset-box rounded-2xl p-3 space-y-1.5">
            <div class="flex items-center justify-center gap-1.5 text-[10.5px] font-bold text-[var(--text-secondary)]">
              <IosTile color="indigo" icon={Download} size={11} compact solid />
              <span>{lang === "en" ? "Total Downloads" : "مجموع دانلودها"}</span>
            </div>
            <div class="font-extrabold text-sm text-[var(--text-primary)] tabular-nums">
              {fmtToman(totalDownloads, lang)} {lang === "en" ? "files" : "فایل"}
            </div>
          </div>
        </div>

        <div class="inset-box rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
          <span class="flex items-center gap-2 font-bold text-[var(--text-secondary)]">
            <IosTile color="violet" icon={Sparkles} size={12} compact solid />
            <span>{lang === "en" ? "Current Loyalty Tier:" : "سطح وفاداری فعلی:"}</span>
          </span>
          <span class="font-extrabold text-[var(--accent)]">{loyaltyLabel}</span>
        </div>

        <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed pt-1 px-2">
          {lang === "en"
            ? "Thank you sincerely for choosing MediaPulse for your daily downloads!"
            : "از اینکه MediaPulse را برای دانلودهای خود انتخاب کرده‌اید صمیمانه سپاسگزاریم!"}
        </p>
      </div>
    </SheetModal>
  );
}

export function BirthdayCountdownModal({
  open,
  birthDate,
  daysUntil,
  lang,
  onClose,
}: {
  open: boolean;
  birthDate: string;
  daysUntil: number;
  lang: Lang;
  onClose: () => void;
}) {
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (!open) return;
    const calcInitial = () => {
      const now = new Date();
      const target = new Date(now);
      target.setHours(0, 0, 0, 0);
      target.setDate(target.getDate() + Math.max(0, daysUntil));
      const diff = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
      return diff;
    };
    setRemainingSec(calcInitial());
    const id = window.setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, daysUntil]);

  const monthNum = Math.max(1, Math.min(12, Number((birthDate.split("/")[1] || "1")) || 1));
  const zodiac = JALALI_ZODIAC[monthNum - 1];

  const d = Math.floor(remainingSec / 86400);
  const h = Math.floor((remainingSec % 86400) / 3600);
  const m = Math.floor((remainingSec % 3600) / 60);
  const s = remainingSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <SheetModal
      open={open}
      onClose={onClose}
      title={lang === "en" ? "Your Birthday Countdown" : "شمارش معکوس زادروز شما"}
      icon={Cake}
      iconColor="pink"
      maxWidthClass="max-w-[390px]"
    >
      <div class="text-center space-y-3.5 pb-1">
        <div class="flex justify-center pt-1">
          <div class="p-2.5 rounded-3xl inset-box">
            <IosTile color="pink" icon={Cake} size={26} solid />
          </div>
        </div>

        <div class="space-y-1">
          <div class="text-sm font-extrabold">
            {daysUntil === 0
              ? (lang === "en" ? "Happy Birthday!" : "تولدت مبارک! 🎉")
              : lang === "en"
                ? `Only ${daysUntil} days left until your birthday`
                : `تنها ${daysUntil} روز تا روز زادروز شما باقی است`}
          </div>
        </div>

        {daysUntil > 0 && (
          <div dir="rtl" class="grid grid-cols-4 gap-2">
            {[
              { val: String(d), lbl: lang === "en" ? "Days" : "روز", cls: "text-status-danger" },
              { val: pad(h), lbl: lang === "en" ? "Hours" : "ساعت", cls: "text-status-warning" },
              { val: pad(m), lbl: lang === "en" ? "Min" : "دقیقه", cls: "text-[var(--accent)]" },
              { val: pad(s), lbl: lang === "en" ? "Sec" : "ثانیه", cls: "text-status-info" },
            ].map((box) => (
              <div key={box.lbl} class="inset-box rounded-2xl py-2.5 px-1 space-y-0.5">
                <div class={`text-lg font-black tabular-nums ${box.cls}`}>{box.val}</div>
                <div class="text-[10px] font-bold text-[var(--text-secondary)]">{box.lbl}</div>
              </div>
            ))}
          </div>
        )}

        <div class="inset-box rounded-2xl p-3 text-start space-y-1.5">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="flex items-center gap-1.5 font-bold text-[var(--text-secondary)]">
              <IosTile color="violet" icon={Sparkles} size={11} compact solid />
              <span>{lang === "en" ? "Birth Month:" : "ماه تولد:"}</span>
            </span>
            <span class="font-extrabold text-[var(--accent)]">
              {lang === "en" ? zodiac.nameEn : zodiac.nameFa}
            </span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {lang === "en" ? zodiac.descEn : zodiac.descFa}
          </p>
        </div>

        <div class="inset-box rounded-2xl p-3 text-start space-y-1.5">
          <div class="flex items-center gap-1.5 text-xs font-extrabold text-status-danger">
            <IosTile color="pink" icon={Gift} size={11} compact solid />
            <span>{lang === "en" ? "Your Birthday Gifts:" : "هدایای روز زادروز شما:"}</span>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {lang === "en"
              ? "On your birthday, bonus download quota and a special VIP discount coupon are gifted to your account."
              : "در روز تولد، به پاس همراهی شما بسته دانلود هدیه و کوپن تخفیف اختصاصی به حساب کاربری‌تان اضافه خواهد شد."}
          </p>
        </div>
      </div>
    </SheetModal>
  );
}

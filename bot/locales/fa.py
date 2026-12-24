"""Persian localization strings."""
FA: dict[str, str] = {
    "welcome": (
        "✨ <b>به {app_name} خوش آمدید!</b>\n\n"
        "🚀 لینک پست، ریلز، استوری، توییت، پادکست یا آهنگ رو بفرستید "
        "تا با انتخاب کیفیت و تبدیل فرمت براتون آماده بشه.\n\n"
        "📱 برای مدیریت اشتراک، صف زنده دانلودها و آرشیو شخصی از <b>مینی‌اپ</b> استفاده کنید:"
    ),
    "btn_open_app": "🚀 باز کردن مینی‌اپ",
    "btn_plans": "💎 خرید / تمدید اشتراک",
    "btn_wallet": "👛 کیف پول و شارژ",
    "btn_profile": "👤 حساب کاربری",
    "btn_presets": "⚙️ تنظیمات سریع دانلود",
    "btn_referral": "🤝 دعوت دوستان",
    "btn_language": "🌐 English",
    "btn_admin": "🛡 پنل مدیریت",
    "btn_back": "🔙 بازگشت",
    "btn_cancel": "❌ انصراف",
    "btn_verify_phone": "📱 تایید شماره تماس",
    "btn_share_contact": "📲 ارسال شماره تلگرام من",
    "lang_switched": "✅ زبان ربات به <b>فارسی</b> تغییر یافت.",
    "join_gate_title": (
        "📢 <b>عضویت در کانال رسمی</b>\n\n"
        "برای استفاده از ربات و دانلود رایگان، لطفاً ابتدا در کانال زیر عضو شوید و سپس دکمه تأیید را بزنید:"
    ),
    "btn_join_channel": "📢 عضویت در کانال",
    "btn_check_join": "✅ عضو شدم، بررسی کن",
    "join_gate_not_joined": "⚠️ هنوز عضو کانال نشده‌اید. لطفاً ابتدا عضو شوید.",
    "phone_prompt": (
        "📱 <b>احراز هویت شماره تماس</b>\n\n"
        "برای فعال‌سازی درگاه پرداخت <b>کارت‌به‌کارت</b> و جلوگیری از سوءاستفاده، لطفاً از طریق دکمه زیر شماره حساب تلگرام خود را به اشتراک بگذارید:"
    ),
    "phone_mismatch": "⚠️ خطا: شماره ارسالی باید متعلق به همین حساب تلگرام باشد.",
    "phone_iran_only": "⚠️ بر اساس قوانین، درگاه کارت‌به‌کارت فقط برای شماره‌های ایران (<code>+98</code>) فعال است.",
    "phone_duplicate": "⚠️ این شماره تماس قبلاً روی حساب دیگری ثبت شده است.",
    "phone_verified": (
        "✅ <b>شماره تماس شما با موفقیت تأیید شد!</b>\n"
        "📱 شماره: <code>{phone}</code>\n\n"
        "اکنون امکان شارژ کیف پول با کارت‌به‌کارت برای شما فعال است."
    ),
    "unsupported_link": (
        "⚠️ این لینک در حال حاضر پشتیبانی نمی‌شود یا سرویس مربوطه غیرفعال است.\n"
        "پلتفرم‌های فعال: <b>Instagram · Telegram · YouTube · YT Music · Spotify · Apple Music · TikTok · X · Podcasts · SoundCloud · Aparat · RadioJavan · Pinterest · Reddit · Threads · Kick · Bandcamp · Pexels/Unsplash/Pixabay · Freesound · Google Fonts · Dribbble/Behance · Drive/Dropbox · GitHub/Archive/RSS</b>"
    ),
    "analyzing_link": "🔍 در حال بررسی لینک و استخراج کیفیت‌ها...",
    "quota_exceeded": (
        "⏳ <b>سقف دانلود روزانه شما تکمیل شد!</b>\n\n"
        "برای دانلود نامحدود، کیفیت 4K/FLAC و دسترسی به ابزارهای Pro، اشتراک یا بسته اضافه تهیه کنید:"
    ),
    "referral_card": (
        "🤝 <b>سیستم دعوت دوستان (با شناسه تلگرام شما)</b>\n"
        "━━━━━━━━━━━━━━━━━━\n"
        "🎁 پاداش هر دعوت موفق: <b>+{bonus_dl} دانلود رایگان</b>\n"
        "💰 پورسانت خرید دوستان: <b>{pct}% نقدی در کیف پول</b>\n\n"
        "👥 تعداد دعوت‌های شما: <b>{invited} نفر</b>\n"
        "💵 کل پورسانت کسب‌شده: <b>{earned} تومان</b>\n\n"
        "🔗 <b>لینک اختصاصی دعوت شما:</b>\n<code>{link}</code>"
    ),
    "queue_cap_reached": (
        "🚦 <b>سقف کار هم‌زمان در صف پر است ({active}/{cap}).</b>\n"
        "لطفاً تا پایان یکی از دانلودهای فعلی صبر کنید یا یکی را لغو کنید."
    ),
    "stars_disabled": "پرداخت با Telegram Stars غیرفعال است.",
    "stars_invalid_amount": "مقدار استارز نامعتبر یا خارج از بازه مجاز است.",
    "stars_menu_title": (
        "⭐ <b>شارژ آنی کیف پول با Telegram Stars</b>\n\n"
        "نرخ تبدیل فعلی: هر 1 استارز = <b>{rate} تومان</b>\n"
        "مقدار مورد نظر را انتخاب کنید:"
    ),
    "stars_option_btn": "⭐ {stars} استارز ({toman} ت)",
    "stars_invoice_title": "شارژ کیف پول {app_name}",
    "stars_invoice_desc": "افزایش موجودی به مبلغ {toman} تومان ({stars} استارز)",
    "stars_precheckout_err": "پرداخت Telegram Stars در حال حاضر غیرفعال یا نامعتبر است.",
    "stars_paid": (
        "⭐ <b>پرداخت با Telegram Stars موفق بود!</b>\n"
        "💰 مبلغ اضافه‌شده: <b>{toman} تومان</b>\n"
        "👛 موجودی جدید: <b>{balance} تومان</b>"
    ),
    "inline_stock_unconfigured_title": "جستجوی استوک فعال نیست",
    "inline_stock_unconfigured_msg": "برای جستجوی استوک، کلید Pexels/Unsplash/Pixabay باید در پنل ادمین تنظیم شود.",
    "inline_link_title": "دانلود از {provider}",
    "inline_link_msg": "⬇️ <b>آماده دانلود ({provider})</b>\n{url}",
    "inline_hint_title": "{app_name} — جستجو یا ارسال لینک",
    "inline_hint_desc": "نام فایل کش‌شده یا یک لینک پشتیبانی‌شده را بنویسید.",
    "inline_hint_msg": "برای دانلود سریع لینک خود را برای ربات ارسال کنید.",
    "plan_invalid_id": "شناسه پلن نامعتبر است.",
    "plan_activated_toast": "✅ اشتراک فعال شد!",
    "plan_activated_body": (
        "✅ <b>{message}</b>\n"
        "🧾 شماره سفارش: <code>#{order_id}</code>\n"
        "👛 موجودی جدید: <b>{balance} تومان</b>"
    ),
    "btn_view_profile": "👤 مشاهده اشتراک من",
    "btn_main_menu": "🏠 منوی اصلی",
    "expiry_reminder_24h": (
        "⏳ <b>یادآوری پایان اشتراک</b>\n"
        "کمتر از 24 ساعت تا پایان اشتراک <b>{plan_name}</b> باقی مانده است."
    ),
    "autorenew_success": "🔄 <b>اشتراک {plan_name} به‌صورت خودکار تمدید شد!</b>",
    "crypto_paid": (
        "💎 <b>واریز کریپتو ({coin}) تایید شد!</b>\n"
        "💰 شارژ کیف پول: <b>{toman} تومان</b>\n"
        "👛 موجودی جدید: <b>{balance} تومان</b>"
    ),
    "weekly_digest_body": (
        "📊 <b>خلاصه هفتگی {app_name} شما</b>\n"
        "━━━━━━━━━━━━━━━━━━\n"
        "⬇️ دانلودهای موفق: <b>{completed}</b>\n"
        "📦 حجم کل: <b>{bytes_fmt}</b>\n"
        "🔥 سرویس محبوب: <b>{top_plat}</b>\n"
        "{rank_line}"
        "⚡ تحویل آنی از کش: <b>{cached_count}</b> مورد"
    ),
    "weekly_digest_rank": "🏆 رتبه هفتگی شما: <b>#{rank}</b> از {total}\n",
}

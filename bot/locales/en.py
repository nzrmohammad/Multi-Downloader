"""English localization strings."""
EN: dict[str, str] = {
    "welcome": (
        "✨ <b>Welcome to {app_name}!</b>\n\n"
        "🚀 Send any link from <b>Instagram, Telegram, YouTube, YT Music, Spotify, Apple Music, TikTok, X, Podcasts, SoundCloud</b> "
        "to pick quality or convert between video & audio formats.\n\n"
        "📱 Open the <b>Mini App</b> for live download queues, personal library & subscriptions:"
    ),
    "btn_open_app": "🚀 Open Mini App",
    "btn_plans": "💎 Plans & Subscription",
    "btn_wallet": "👛 Wallet & Top-up",
    "btn_profile": "👤 Profile",
    "btn_presets": "⚙️ Quick Presets",
    "btn_referral": "🤝 Invite Friends",
    "btn_language": "🌐 فارسی",
    "btn_admin": "🛡 Admin Panel",
    "btn_back": "🔙 Back",
    "btn_cancel": "❌ Cancel",
    "btn_verify_phone": "📱 Verify Phone",
    "btn_share_contact": "📲 Share My Phone Number",
    "lang_switched": "✅ Bot language switched to <b>English</b>.",
    "join_gate_title": (
        "📢 <b>Channel Membership Required</b>\n\n"
        "Please join our official channel below and tap verify to continue:"
    ),
    "btn_join_channel": "📢 Join Channel",
    "btn_check_join": "✅ I Joined, Verify",
    "join_gate_not_joined": "⚠️ You haven't joined the channel yet.",
    "phone_prompt": (
        "📱 <b>Phone Verification</b>\n\n"
        "To unlock <b>Card-to-Card</b> payments, please share your own Telegram phone number using the button below:"
    ),
    "phone_mismatch": "⚠️ The shared contact must belong to your own Telegram account.",
    "phone_iran_only": "⚠️ Card-to-Card payments are restricted to Iranian phone numbers (<code>+98</code>).",
    "phone_duplicate": "⚠️ This phone number is already registered on another account.",
    "phone_verified": (
        "✅ <b>Phone number verified!</b>\n"
        "📱 Number: <code>{phone}</code>\n\n"
        "Card-to-Card wallet top-up is now unlocked."
    ),
    "unsupported_link": (
        "⚠️ This link is not supported or its provider is currently disabled.\n"
        "Supported: <b>Instagram · Telegram · YouTube · YT Music · Spotify · Apple Music · TikTok · X · Podcasts · SoundCloud · Aparat · RadioJavan · Pinterest · Reddit · Threads · Kick · Bandcamp · Pexels/Unsplash/Pixabay · Freesound · Google Fonts · Dribbble/Behance · Drive/Dropbox · GitHub/Archive/RSS</b>"
    ),
    "analyzing_link": "🔍 Analyzing link & extracting available qualities...",
    "quota_exceeded": (
        "⏳ <b>Daily download quota reached!</b>\n\n"
        "Upgrade your subscription or grab an extra download pack for unlimited access:"
    ),
    "referral_card": (
        "🤝 <b>Referral Program (Telegram ID Based)</b>\n"
        "━━━━━━━━━━━━━━━━━━\n"
        "🎁 Signup reward per invite: <b>+{bonus_dl} extra downloads</b>\n"
        "💰 Lifetime commission: <b>{pct}% wallet credit on purchases</b>\n\n"
        "👥 Friends invited: <b>{invited}</b>\n"
        "💵 Total commission earned: <b>{earned} Toman</b>\n\n"
        "🔗 <b>Your personal invite link:</b>\n<code>{link}</code>"
    ),
    "queue_cap_reached": (
        "🚦 <b>Concurrent queue cap reached ({active}/{cap}).</b>\n"
        "Please wait for one active download to finish or cancel one first."
    ),
    "stars_disabled": "Telegram Stars payments are currently disabled.",
    "stars_invalid_amount": "Invalid Stars amount or outside the allowed range.",
    "stars_menu_title": (
        "⭐ <b>Instant Wallet Top-Up with Telegram Stars</b>\n\n"
        "Current rate: 1 Star = <b>{rate} Toman</b>\n"
        "Choose an amount below:"
    ),
    "stars_option_btn": "⭐ {stars} Stars ({toman} T)",
    "stars_invoice_title": "{app_name} Wallet Top-Up",
    "stars_invoice_desc": "Add {toman} Toman credit ({stars} Stars)",
    "stars_precheckout_err": "Telegram Stars payment is currently disabled or invalid.",
    "stars_paid": (
        "⭐ <b>Telegram Stars payment succeeded!</b>\n"
        "💰 Credit added: <b>{toman} Toman</b>\n"
        "👛 New balance: <b>{balance} Toman</b>"
    ),
    "inline_stock_unconfigured_title": "Stock search is not configured",
    "inline_stock_unconfigured_msg": "Configure Pexels/Unsplash/Pixabay API keys in the admin panel to enable stock search.",
    "inline_link_title": "Download from {provider}",
    "inline_link_msg": "⬇️ <b>Ready to download ({provider})</b>\n{url}",
    "inline_hint_title": "{app_name} — Search or paste link",
    "inline_hint_desc": "Type a cached filename or paste a supported link.",
    "inline_hint_msg": "Send your link to the bot for a fast download.",
    "plan_invalid_id": "Invalid plan ID.",
    "plan_activated_toast": "✅ Subscription activated!",
    "plan_activated_body": (
        "✅ <b>{message}</b>\n"
        "🧾 Order ID: <code>#{order_id}</code>\n"
        "👛 New balance: <b>{balance} Toman</b>"
    ),
    "btn_view_profile": "👤 View My Subscription",
    "btn_main_menu": "🏠 Main Menu",
    "expiry_reminder_24h": (
        "⏳ <b>Subscription Expiry Reminder</b>\n"
        "Less than 24 hours remain on your <b>{plan_name}</b> plan."
    ),
    "autorenew_success": "🔄 <b>Your {plan_name} plan has been auto-renewed!</b>",
    "crypto_paid": (
        "💎 <b>Crypto deposit ({coin}) confirmed!</b>\n"
        "💰 Wallet credited: <b>{toman} Toman</b>\n"
        "👛 New balance: <b>{balance} Toman</b>"
    ),
    "weekly_digest_body": (
        "📊 <b>Your {app_name} Weekly Summary</b>\n"
        "━━━━━━━━━━━━━━━━━━\n"
        "⬇️ Completed downloads: <b>{completed}</b>\n"
        "📦 Total size: <b>{bytes_fmt}</b>\n"
        "🔥 Top platform: <b>{top_plat}</b>\n"
        "{rank_line}"
        "⚡ Instant cache hits: <b>{cached_count}</b>"
    ),
    "weekly_digest_rank": "🏆 Weekly rank: <b>#{rank}</b> of {total}\n",
}

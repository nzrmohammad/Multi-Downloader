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
        "Supported: <b>Instagram · Telegram · YouTube · YT Music · Spotify · Apple Music · TikTok · X · Podcasts · SoundCloud · Aparat · RadioJavan</b>"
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
}

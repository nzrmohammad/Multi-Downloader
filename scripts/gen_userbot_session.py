"""Interactive helper script to generate a Kurigram/Pyrogram MTProto Userbot session string."""
from __future__ import annotations

import asyncio

from pyrogram import Client


async def main() -> None:
    print("=== MediaPulse MTProto Userbot Session Generator ===")
    api_id = int(input("Enter TG_API_ID: ").strip())
    api_hash = input("Enter TG_API_HASH: ").strip()

    async with Client(
        name="mediapulse_userbot_gen",
        api_id=api_id,
        api_hash=api_hash,
        in_memory=True,
    ) as app:
        session_str = await app.export_session_string()
        me = await app.get_me()
        print("\n✅ Session generated successfully for:", me.first_name, f"(@{me.username})" if me.username else "")
        print("\nCopy this string into Admin Panel -> IG & Userbot:\n")
        print(session_str)
        print()


if __name__ == "__main__":
    asyncio.run(main())

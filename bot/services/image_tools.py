"""Image tools: Background Remover (transparent PNG) and OCR text extraction."""
from __future__ import annotations

import asyncio
import base64
import shutil
from pathlib import Path

import httpx
from PIL import Image


def _corner_color_key_cutout(src: Path, out_png: Path, tolerance: int = 36) -> Path:
    """Smart Pillow corner-sampled background removal producing clean RGBA transparent PNG."""
    with Image.open(src) as im:
        rgba = im.convert("RGBA")
        w, h = rgba.size
        px = rgba.load()
        if px is None or w == 0 or h == 0:
            rgba.save(out_png, "PNG")
            return out_png

        # Average the 4 corner pixels as background reference color
        corners = [px[0, 0][:3], px[w - 1, 0][:3], px[0, h - 1][:3], px[w - 1, h - 1][:3]]
        bg_r = sum(c[0] for c in corners) // 4
        bg_g = sum(c[1] for c in corners) // 4
        bg_b = sum(c[2] for c in corners) // 4

        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                dist = abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b)
                if dist <= tolerance * 2:
                    px[x, y] = (r, g, b, 0)
                elif dist <= tolerance * 3:
                    # Smooth edge alpha ramp
                    ratio = (dist - tolerance * 2) / max(1, tolerance)
                    px[x, y] = (r, g, b, int(a * min(1.0, max(0.0, ratio))))

        rgba.save(out_png, "PNG")
    return out_png


async def remove_image_background(src_path: Path, out_png: Path) -> Path:
    """Remove background using rembg if installed, falling back to Pillow corner-alpha cutout."""
    try:
        import rembg  # type: ignore[import-not-found]

        def _run_rembg() -> Path:
            out_png.write_bytes(rembg.remove(src_path.read_bytes()))
            return out_png

        return await asyncio.to_thread(_run_rembg)
    except ImportError:
        return await asyncio.to_thread(_corner_color_key_cutout, src_path, out_png)


async def extract_text_ocr(image_path: Path, lang: str = "fas+eng") -> str:
    """Extract text from an image via local Tesseract CLI or Vision LLM API."""
    tess = shutil.which("tesseract")
    if tess:
        proc = await asyncio.create_subprocess_exec(
            tess,
            str(image_path),
            "stdout",
            "-l",
            lang,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout=30)
        except TimeoutError:
            proc.kill()
            await proc.wait()
            out = b""
        txt = out.decode("utf-8", errors="replace").strip()
        if proc.returncode == 0 and txt:
            return txt

    from bot.services.app_settings_service import get_cached_store_settings

    store = get_cached_store_settings()
    if store.llm_api_key.strip():
        raw_bytes = await asyncio.to_thread(image_path.read_bytes)
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        mime = "image/png" if image_path.suffix.lower() == ".png" else "image/jpeg"
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                store.llm_api_url.strip(),
                headers={"Authorization": f"Bearer {store.llm_api_key.strip()}"},
                json={
                    "model": store.llm_model,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": "Extract all visible text verbatim from this image (preserve Persian/English). Return text only."},
                                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                            ],
                        }
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return str(data["choices"][0]["message"]["content"]).strip()

    raise RuntimeError("ابزار Tesseract یا کلید LLM در پنل ادمین برای استخراج متن (OCR) تنظیم نشده است.")

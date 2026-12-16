"""Minimal pure-Python ISO-18004 QR Code (Versions 1-5, ECC-L, Byte mode) PNG encoder using Pillow."""

from __future__ import annotations

import io

from PIL import Image, ImageDraw

# (version, size, data_codewords, ec_codewords, align_pos)
_VER_SPEC: tuple[tuple[int, int, int, int, tuple[int, ...]], ...] = (
    (1, 21, 19, 7, ()),
    (2, 25, 34, 10, (6, 18)),
    (3, 29, 55, 15, (6, 22)),
    (4, 33, 80, 20, (6, 26)),
    (5, 37, 108, 26, (6, 30)),
)

# Precomputed BCH(15,5) format strings for ECC-L (01) and masks 0..7 XOR 0x5412
_FORMAT_BITS_L: tuple[int, ...] = (
    0x77C4, 0x72F3, 0x7DAA, 0x789D, 0x662F, 0x6318, 0x6C41, 0x6976,
)

# GF(256) exp/log tables with primitive polynomial 0x11d
_EXP = [0] * 512
_LOG = [0] * 256
_v = 1
for _i in range(255):
    _EXP[_i] = _v
    _EXP[_i + 255] = _v
    _LOG[_v] = _i
    _v = (_v << 1) ^ (0x11D if (_v & 0x80) else 0)


def _gf_mul(a: int, b: int) -> int:
    return 0 if a == 0 or b == 0 else _EXP[_LOG[a] + _LOG[b]]


def _rs_gen_poly(deg: int) -> list[int]:
    poly = [1]
    for i in range(deg):
        nxt = [0] * (len(poly) + 1)
        g = _EXP[i]
        for j, coef in enumerate(poly):
            nxt[j] ^= coef
            nxt[j + 1] ^= _gf_mul(coef, g)
        poly = nxt
    return poly


def _rs_remainder(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_gen_poly(ec_len)
    buf = data + [0] * ec_len
    for i in range(len(data)):
        factor = buf[i]
        if factor != 0:
            for j in range(1, len(gen)):
                buf[i + j] ^= _gf_mul(gen[j], factor)
    return buf[len(data):]


def _encode_data_bits(payload: bytes, cap_cw: int) -> list[int]:
    bits: list[int] = []

    def push(val: int, width: int) -> None:
        for b in range(width - 1, -1, -1):
            bits.append((val >> b) & 1)

    push(0b0100, 4)  # Byte mode
    push(len(payload), 8)
    for byte in payload:
        push(byte, 8)
    max_bits = cap_cw * 8
    push(0, min(4, max_bits - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)
    codewords = [
        sum((bits[i + k] << (7 - k)) for k in range(8))
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    idx = 0
    while len(codewords) < cap_cw:
        codewords.append(pad_bytes[idx % 2])
        idx += 1
    return codewords


def _place_finder(grid: list[list[int | None]], r0: int, c0: int) -> None:
    size = len(grid)
    for dr in range(-1, 8):
        for dc in range(-1, 8):
            r, c = r0 + dr, c0 + dc
            if 0 <= r < size and 0 <= c < size:
                is_black = (
                    0 <= dr <= 6
                    and 0 <= dc <= 6
                    and (dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4))
                )
                grid[r][c] = 1 if is_black else 0


def _place_alignment(grid: list[list[int | None]], cr: int, cc: int) -> None:
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            is_black = max(abs(dr), abs(dc)) != 1
            grid[cr + dr][cc + dc] = 1 if is_black else 0


def _reserve_format(grid: list[list[int | None]]) -> None:
    size = len(grid)
    for i in range(9):
        if i != 6:
            if grid[8][i] is None:
                grid[8][i] = 0
            if grid[i][8] is None:
                grid[i][8] = 0
    for i in range(8):
        grid[8][size - 1 - i] = 0
        grid[size - 1 - i][8] = 0
    grid[size - 8][8] = 1  # Dark module


def _write_format_bits(grid: list[list[int]], mask: int) -> None:
    size = len(grid)
    bits = _FORMAT_BITS_L[mask]
    coords_tl = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    for i, (r, c) in enumerate(coords_tl):
        val = (bits >> (14 - i)) & 1
        grid[r][c] = val
    for i in range(7):
        grid[size - 1 - i][8] = (bits >> (14 - i)) & 1
    for i in range(8):
        grid[8][size - 8 + i] = (bits >> (7 - i)) & 1


def _build_qr_matrix(text: str) -> list[list[int]]:
    raw = text.encode("utf-8")
    spec = None
    for candidate in _VER_SPEC:
        if len(raw) <= candidate[2] - 2:
            spec = candidate
            break
    if spec is None:
        raw = raw[: _VER_SPEC[-1][2] - 2]
        spec = _VER_SPEC[-1]

    _ver, size, data_cw, ec_cw, align = spec
    data_words = _encode_data_bits(raw, data_cw)
    all_words = data_words + _rs_remainder(data_words, ec_cw)
    stream = [(w >> b) & 1 for w in all_words for b in range(7, -1, -1)]

    grid: list[list[int | None]] = [[None] * size for _ in range(size)]
    _place_finder(grid, 0, 0)
    _place_finder(grid, 0, size - 7)
    _place_finder(grid, size - 7, 0)
    if align:
        for ar in align:
            for ac in align:
                if grid[ar][ac] is None:
                    _place_alignment(grid, ar, ac)
    for i in range(8, size - 8):
        val = 1 if i % 2 == 0 else 0
        if grid[6][i] is None:
            grid[6][i] = val
        if grid[i][6] is None:
            grid[i][6] = val
    _reserve_format(grid)

    is_data = [[cell is None for cell in row] for row in grid]
    bit_idx = 0
    up = True
    col = size - 1
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for r in rows:
            for c in (col, col - 1):
                if is_data[r][c]:
                    grid[r][c] = stream[bit_idx] if bit_idx < len(stream) else 0
                    bit_idx += 1
        up = not up
        col -= 2

    # Mask 0: (r + c) % 2 == 0 gives uniform balanced density for short invite URLs
    mask = 0
    final: list[list[int]] = [
        [
            (grid[r][c] or 0) ^ (1 if is_data[r][c] and (r + c) % 2 == 0 else 0)
            for c in range(size)
        ]
        for r in range(size)
    ]
    _write_format_bits(final, mask)
    return final


def render_qr_png(text: str, box_size: int = 8, border: int = 2) -> bytes:
    """Render an ISO-18004 QR Code as PNG bytes."""
    matrix = _build_qr_matrix(text)
    size = len(matrix)
    dim = (size + border * 2) * box_size
    img = Image.new("RGB", (dim, dim), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    for r, row in enumerate(matrix):
        for c, val in enumerate(row):
            if val:
                x0 = (c + border) * box_size
                y0 = (r + border) * box_size
                draw.rectangle((x0, y0, x0 + box_size - 1, y0 + box_size - 1), fill=(15, 23, 42))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()

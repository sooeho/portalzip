"""Generate crisp anti-aliased PNG icons (16/32/48/128) and Chrome Web Store promo assets."""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "extension" / "icons"
STORE_DIR = ROOT / "store"


def draw_icon(size: int) -> Image.Image:
    # Supersample 4x for razor-sharp anti-aliasing
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Rounded indigo gradient-feel card
    pad = int(s * 0.06)
    rad = int(s * 0.22)
    d.rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, fill=(79, 70, 229, 255))
    # Subtle top highlight band
    d.rounded_rectangle([pad, pad, s - pad, int(s * 0.55)], radius=rad, fill=(99, 102, 241, 90))

    # Crisp white invoice document sheet
    doc_l = int(s * 0.24)
    doc_r = int(s * 0.76)
    doc_t = int(s * 0.18)
    doc_b = int(s * 0.82)
    d.rounded_rectangle([doc_l, doc_t, doc_r, doc_b], radius=int(s * 0.07), fill=(255, 255, 255, 255))

    # Invoice lines inside sheet
    line_h = max(2, int(s * 0.05))
    d.rounded_rectangle([int(s * 0.32), int(s * 0.30), int(s * 0.56), int(s * 0.30) + line_h],
                        radius=line_h // 2, fill=(79, 70, 229, 255))
    d.rounded_rectangle([int(s * 0.32), int(s * 0.42), int(s * 0.68), int(s * 0.42) + line_h],
                        radius=line_h // 2, fill=(148, 163, 184, 255))
    d.rounded_rectangle([int(s * 0.32), int(s * 0.53), int(s * 0.62), int(s * 0.53) + line_h],
                        radius=line_h // 2, fill=(148, 163, 184, 255))

    # Emerald download/zip badge in bottom-right corner
    cx, cy = int(s * 0.67), int(s * 0.68)
    br = int(s * 0.17)
    d.ellipse([cx - br, cy - br, cx + br, cy + br], fill=(16, 185, 129, 255), outline=(255, 255, 255, 255),
              width=max(2, int(s * 0.035)))
    # Down arrow inside badge
    aw = max(2, int(s * 0.04))
    d.rectangle([cx - aw // 2, cy - int(br * 0.45), cx + aw // 2, cy + int(br * 0.15)], fill=(255, 255, 255, 255))
    d.polygon([
        (cx - int(br * 0.42), cy + int(br * 0.02)),
        (cx + int(br * 0.42), cy + int(br * 0.02)),
        (cx, cy + int(br * 0.50)),
    ], fill=(255, 255, 255, 255))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def _font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if Path(path).is_file():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_store_screenshot() -> Image.Image:
    W, H = 1280, 800
    img = Image.new("RGB", (W, H), (15, 23, 42))
    d = ImageDraw.Draw(img)

    # Background accent glow blocks
    d.rounded_rectangle([40, 40, W - 40, H - 40], radius=28, fill=(248, 250, 252))

    # Left hero copy column
    icon = draw_icon(72)
    img.paste(icon, (96, 110), icon)
    d.text((186, 122), "PortalZip", font=_font(40, bold=True), fill=(15, 23, 42))

    d.text((96, 218), "Download ALL invoices\nfrom Stripe Billing Portals\nin one click.",
           font=_font(38, bold=True), fill=(15, 23, 42), spacing=12)
    d.text((96, 395), "Works on OpenAI, Claude, Cursor, Vercel,\nSupabase, Linear, Figma & 100,000+ SaaS portals.",
           font=_font(20), fill=(71, 85, 105), spacing=8)

    bullets = [
        "Auto-expands 'View more' invoice history",
        "Bundles every PDF into one cleanly named .ZIP",
        "Generates Excel / QuickBooks summary .CSV",
        "100% local in Chrome — zero servers, zero logins",
    ]
    y = 495
    for b in bullets:
        d.ellipse([98, y + 6, 114, y + 22], fill=(16, 185, 129))
        d.text((130, y), b, font=_font(19, bold=False), fill=(30, 41, 59))
        y += 46

    # Right mockup of the PortalZip popup card
    px, py, pw, ph = 740, 95, 445, 610
    d.rounded_rectangle([px + 8, py + 12, px + pw + 8, py + ph + 12], radius=20, fill=(203, 213, 225))
    d.rounded_rectangle([px, py, px + pw, py + ph], radius=20, fill=(255, 255, 255), outline=(226, 232, 240), width=2)

    ic_sm = draw_icon(36)
    img.paste(ic_sm, (px + 22, py + 22), ic_sm)
    d.text((px + 68, py + 22), "PortalZip", font=_font(20, bold=True), fill=(15, 23, 42))
    d.rounded_rectangle([px + 172, py + 24, px + 224, py + 46], radius=11, fill=(236, 253, 245))
    d.text((px + 183, py + 28), "PRO", font=_font(13, bold=True), fill=(5, 150, 105))
    d.text((px + 68, py + 46), "100% local invoice ZIP + CSV", font=_font(13), fill=(100, 116, 139))

    # Portal badge bar
    d.rounded_rectangle([px + 20, py + 76, px + pw - 20, py + 118], radius=10, fill=(248, 250, 252), outline=(226, 232, 240))
    d.rounded_rectangle([px + 30, py + 86, px + 185, py + 108], radius=6, fill=(238, 242, 255))
    d.text((px + 38, py + 90), "Stripe Billing Portal", font=_font(13, bold=True), fill=(79, 70, 229))
    d.text((px + 196, py + 90), "OpenAI", font=_font(14, bold=True), fill=(15, 23, 42))
    d.rounded_rectangle([px + pw - 115, py + 84, px + pw - 28, py + 110], radius=7, fill=(255, 255, 255), outline=(203, 213, 225))
    d.text((px + pw - 104, py + 90), "Load older", font=_font(12, bold=True), fill=(51, 65, 85))

    # Preset chips (centered text)
    chips = [("All", True), ("This Year", False), ("90 Days", False), ("12 Months", False)]
    cx = px + 20
    chip_font = _font(12, bold=True)
    for label, active in chips:
        cw = 95
        d.rounded_rectangle([cx, py + 132, cx + cw, py + 162], radius=8,
                            fill=(238, 242, 255) if active else (248, 250, 252),
                            outline=(79, 70, 229) if active else (226, 232, 240))
        bb = d.textbbox((0, 0), label, font=chip_font)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        d.text((cx + (cw - tw) / 2, py + 132 + (30 - th) / 2 - 1), label, font=chip_font,
               fill=(79, 70, 229) if active else (100, 116, 139))
        cx += cw + 8

    # Invoice rows
    d.text((px + 22, py + 180), "12 / 12 invoices selected", font=_font(14, bold=True), fill=(15, 23, 42))
    d.text((px + pw - 148, py + 180), "Total: USD 240.00", font=_font(13, bold=True), fill=(100, 116, 139))

    rows = [
        ("2026-11-01", "8F3A12C4-0012", "$20.00"),
        ("2026-10-01", "8F3A12C4-0011", "$20.00"),
        ("2026-09-01", "8F3A12C4-0010", "$20.00"),
        ("2026-08-01", "8F3A12C4-0009", "$20.00"),
        ("2026-07-01", "8F3A12C4-0008", "$20.00"),
    ]
    ry = py + 210
    d.rounded_rectangle([px + 20, ry, px + pw - 20, ry + 290], radius=12, fill=(255, 255, 255), outline=(226, 232, 240))
    for i, (dt, inv_id, amt) in enumerate(rows):
        y0 = ry + i * 58
        if i > 0:
            d.line([(px + 22, y0), (px + pw - 22, y0)], fill=(241, 245, 249), width=1)
        d.rounded_rectangle([px + 34, y0 + 18, px + 52, y0 + 36], radius=4, fill=(79, 70, 229))
        d.line([(px + 38, y0 + 27), (px + 42, y0 + 31), (px + 48, y0 + 23)], fill=(255, 255, 255), width=2)
        d.text((px + 66, y0 + 10), dt, font=_font(14, bold=True), fill=(15, 23, 42))
        d.text((px + 66, y0 + 32), inv_id, font=_font(12), fill=(100, 116, 139))
        d.text((px + pw - 92, y0 + 10), amt, font=_font(14, bold=True), fill=(15, 23, 42))
        d.rounded_rectangle([px + pw - 82, y0 + 31, px + pw - 34, y0 + 49], radius=9, fill=(236, 253, 245))
        d.text((px + pw - 72, y0 + 33), "Paid", font=_font(11, bold=True), fill=(5, 150, 105))

    # Footer buttons
    d.rounded_rectangle([px + 20, py + ph - 70, px + pw - 135, py + ph - 22], radius=10, fill=(79, 70, 229))
    d.text((px + 54, py + ph - 55), "Download ZIP + CSV (12)", font=_font(16, bold=True), fill=(255, 255, 255))
    d.rounded_rectangle([px + pw - 125, py + ph - 70, px + pw - 20, py + ph - 22], radius=10,
                        fill=(255, 255, 255), outline=(203, 213, 225))
    d.text((px + pw - 108, py + ph - 55), "CSV Only", font=_font(14, bold=True), fill=(15, 23, 42))
    return img


def draw_small_promo() -> Image.Image:
    W, H = 440, 280
    img = Image.new("RGB", (W, H), (79, 70, 229))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([14, 14, W - 14, H - 14], radius=18, fill=(248, 250, 252))
    ic = draw_icon(56)
    img.paste(ic, (34, 34), ic)
    d.text((104, 42), "PortalZip", font=_font(30, bold=True), fill=(15, 23, 42))
    d.text((34, 112), "Bulk download all Stripe\nBilling Portal invoices\nas one named ZIP + CSV",
           font=_font(22, bold=True), fill=(30, 41, 59), spacing=7)
    pill_font = _font(14, bold=True)
    pill_text = "100% Local • Zero Servers"
    bb = d.textbbox((0, 0), pill_text, font=pill_font)
    pw = (bb[2] - bb[0]) + 32
    d.rounded_rectangle([34, 214, 34 + pw, 248], radius=8, fill=(16, 185, 129))
    d.text((50, 223), pill_text, font=pill_font, fill=(255, 255, 255))
    return img


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    for sz in (16, 32, 48, 128):
        draw_icon(sz).save(ICONS_DIR / f"icon{sz}.png")
    draw_store_screenshot().save(STORE_DIR / "screenshot-1280x800.png")
    draw_small_promo().save(STORE_DIR / "promo-440x280.png")
    print("Generated icons (16/32/48/128) and Chrome Web Store promo assets.")


if __name__ == "__main__":
    main()

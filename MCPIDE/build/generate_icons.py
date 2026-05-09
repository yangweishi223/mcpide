"""
Generate application icons for MCP Task Bridge.
Creates icon.png (1024x1024), icon.ico (Windows), icon.icns (macOS placeholder).
"""

from PIL import Image, ImageDraw, ImageFont
import math
import os

SIZE = 1024
OUT_DIR = os.path.dirname(os.path.abspath(__file__))


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    cx, cy = size / 2, size / 2
    r = size * 0.46

    # Rounded rectangle background — dark gradient-like fill
    pad = int(size * 0.04)
    corner = int(size * 0.18)
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=corner,
        fill=(30, 30, 30, 255),
    )

    # Inner subtle border
    draw.rounded_rectangle(
        [pad + 2, pad + 2, size - pad - 2, size - pad - 2],
        radius=corner - 2,
        outline=(60, 60, 60, 180),
        width=2,
    )

    # Bridge arch — the "M" shape representing MCP bridge
    bridge_color = (86, 156, 214, 255)     # VS Code blue
    accent_color = (78, 201, 176, 255)     # teal/green
    highlight = (220, 220, 170, 255)       # warm yellow

    stroke_w = int(size * 0.045)

    # Draw bridge pillars
    pillar_y_top = int(cy - size * 0.10)
    pillar_y_bot = int(cy + size * 0.28)
    lx = int(cx - size * 0.22)
    rx = int(cx + size * 0.22)

    draw.line([(lx, pillar_y_top), (lx, pillar_y_bot)], fill=bridge_color, width=stroke_w)
    draw.line([(rx, pillar_y_top), (rx, pillar_y_bot)], fill=bridge_color, width=stroke_w)

    # Bridge deck (horizontal bar)
    deck_y = int(cy + size * 0.10)
    draw.line(
        [(int(cx - size * 0.34), deck_y), (int(cx + size * 0.34), deck_y)],
        fill=bridge_color,
        width=stroke_w,
    )

    # Bridge arch (arc above deck)
    arch_top = int(cy - size * 0.25)
    arch_rect = [lx - stroke_w // 2, arch_top, rx + stroke_w // 2, deck_y + stroke_w // 2]
    draw.arc(arch_rect, start=180, end=0, fill=accent_color, width=stroke_w)

    # Cable lines from arch to deck
    num_cables = 5
    for i in range(num_cables):
        t = (i + 1) / (num_cables + 1)
        cable_x = int(lx + (rx - lx) * t)
        # Find arch y at this x using ellipse equation
        a = (rx - lx) / 2
        b = (deck_y - arch_top)
        dx = cable_x - cx
        if abs(dx) < a:
            arch_y = int(arch_top + b - b * math.sqrt(1 - (dx / a) ** 2))
        else:
            arch_y = deck_y
        draw.line(
            [(cable_x, arch_y), (cable_x, deck_y)],
            fill=(accent_color[0], accent_color[1], accent_color[2], 140),
            width=max(2, stroke_w // 4),
        )

    # Code brackets "< >" at center top
    bracket_y = int(cy - size * 0.34)
    bracket_size = int(size * 0.08)
    bw = max(2, stroke_w // 2)

    # Left bracket "<"
    blx = int(cx - size * 0.06)
    draw.line([(blx, bracket_y), (blx - bracket_size, bracket_y + bracket_size)], fill=highlight, width=bw)
    draw.line([(blx - bracket_size, bracket_y + bracket_size), (blx, bracket_y + bracket_size * 2)], fill=highlight, width=bw)

    # Right bracket ">"
    brx = int(cx + size * 0.06)
    draw.line([(brx, bracket_y), (brx + bracket_size, bracket_y + bracket_size)], fill=highlight, width=bw)
    draw.line([(brx + bracket_size, bracket_y + bracket_size), (brx, bracket_y + bracket_size * 2)], fill=highlight, width=bw)

    # Slash "/" between brackets
    sx = int(cx)
    draw.line(
        [(sx + bracket_size // 3, bracket_y), (sx - bracket_size // 3, bracket_y + bracket_size * 2)],
        fill=(200, 200, 200, 200),
        width=bw,
    )

    # Bottom text area: small dots representing code
    dot_y = int(cy + size * 0.20)
    dot_r = max(2, int(size * 0.012))
    for row in range(3):
        y = dot_y + row * (dot_r * 4)
        widths = [6, 8, 5]
        x_start = int(cx - size * 0.15)
        for col in range(widths[row]):
            x = x_start + col * (dot_r * 4)
            alpha = 100 + col * 15
            draw.ellipse(
                [x - dot_r, y - dot_r, x + dot_r, y + dot_r],
                fill=(100, 100, 100, min(alpha, 200)),
            )

    return img


def main():
    print("Generating icons...")

    icon = draw_icon(SIZE)
    png_path = os.path.join(OUT_DIR, "icon.png")
    icon.save(png_path, "PNG")
    print(f"  Created: {png_path} ({SIZE}x{SIZE})")

    # Generate ICO with multiple sizes
    ico_path = os.path.join(OUT_DIR, "icon.ico")
    icon.save(ico_path, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print(f"  Created: {ico_path}")

    # For macOS .icns — create a 512x512 PNG as placeholder
    # (electron-builder can convert PNG to ICNS on macOS)
    icns_png = icon.resize((512, 512), Image.LANCZOS)
    icns_png_path = os.path.join(OUT_DIR, "icon_512.png")
    icns_png.save(icns_png_path, "PNG")
    print(f"  Created: {icns_png_path} (for macOS ICNS conversion)")

    print("Done! Icons saved to build/")


if __name__ == "__main__":
    main()

"""Draws extension/icons/*.png and docs/assets/icon.png. Needs Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
S = 1024

def tile(color, angle, center, size, minus=None):
    layer = Image.new("RGBA", (S, S))
    draw = ImageDraw.Draw(layer)
    x, y, h = center[0], center[1], size / 2
    draw.rounded_rectangle((x - h, y - h, x + h, y + h), size * 0.24, fill=color)
    if minus:
        draw.rounded_rectangle((x - h * 0.56, y - h * 0.15, x + h * 0.56, y + h * 0.15), h * 0.15, fill=minus)
    return layer.rotate(angle, center=center, resample=Image.BICUBIC)

icon = Image.new("RGBA", (S, S))
ImageDraw.Draw(icon).rounded_rectangle((0, 0, S - 1, S - 1), 230, fill="#ffcf26")
icon.alpha_composite(tile("#17140a", 9, (385, 375), 430))
icon.alpha_composite(tile("#b8122f", -13, (610, 620), 530, "#ffffff"))
for size in (16, 48):
    icon.resize((size, size), Image.LANCZOS).save(ROOT / f"extension/icons/icon{size}.png")
# The Chrome Web Store wants 96 px artwork with 16 px of clear space around it
store = Image.new("RGBA", (128, 128))
store.alpha_composite(icon.resize((96, 96), Image.LANCZOS), (16, 16))
store.save(ROOT / "extension/icons/icon128.png")
icon.resize((256, 256), Image.LANCZOS).save(ROOT / "docs/assets/icon.png")

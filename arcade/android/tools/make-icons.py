"""Generates the launcher icons in res/mipmap-* (needs Pillow). Run: python make-icons.py

Source art, both 1024x1024, in arcade/img/marca/:
  icone-frente.png  transparent foreground, content in the central 66%
  icone-fundo.png   opaque background
While they do not exist, arcade/img/icone-512.png is used as a placeholder.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ANDROID = Path(__file__).resolve().parent.parent
IMG = ANDROID.parent / "img"
DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
SIZE = 1024
LAYER_DP, VISIBLE_DP, SAFE_DP, LEGACY_DP = 108, 72, 66, 48  # Android's adaptive icon geometry


def load():
    front, back = IMG / "marca/icone-frente.png", IMG / "marca/icone-fundo.png"
    if front.exists() and back.exists():
        print("art: img/marca")
        fg = Image.open(front).convert("RGBA").resize((SIZE, SIZE), Image.LANCZOS)
        bg = Image.open(back).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
        return fit_safe_circle(fg), bg
    print("art: PLACEHOLDER (img/icone-512.png)")
    bg = Image.open(IMG / "icone-512.png").convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    return Image.new("RGBA", (SIZE, SIZE)), bg


def fit_safe_circle(fg):
    """Shrinks the foreground when it leaves the circle that no launcher mask cuts."""
    alpha = fg.getchannel("A").point(lambda a: 255 if a > 40 else 0)
    if alpha.getextrema()[1] == 0:
        raise SystemExit("icone-frente.png is fully transparent")
    if alpha.getextrema()[0] == 255:
        raise SystemExit("icone-frente.png has no transparency")
    scale = 1.0
    while scale > 0.5:
        size = round(SIZE * scale)
        layer = Image.new("L", (SIZE, SIZE))
        layer.paste(alpha.resize((size, size)), ((SIZE - size) // 2,) * 2)
        outside = ImageChops.subtract(layer, mask(SIZE, SAFE_DP / LAYER_DP, 0.5))
        if outside.point(lambda a: 255 if a > 128 else 0).getbbox() is None:
            break
        scale -= 0.01
    print(f"foreground scale: {scale:.2f}")
    size = round(SIZE * scale)
    out = Image.new("RGBA", (SIZE, SIZE))
    out.paste(fg.resize((size, size), Image.LANCZOS), ((SIZE - size) // 2,) * 2)
    return out


def mask(size, side, radius):
    """Centred rounded square; side is relative to size, radius to the side (0.5 = circle)."""
    big = size * 4
    m = Image.new("L", (big, big))
    pad = big * (1 - side) / 2
    ImageDraw.Draw(m).rounded_rectangle((pad, pad, big - pad - 1, big - pad - 1), big * side * radius, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def main():
    fg, bg = load()
    crop = round(SIZE * (1 - VISIBLE_DP / LAYER_DP) / 2)
    full = Image.alpha_composite(bg.convert("RGBA"), fg).crop((crop, crop, SIZE - crop, SIZE - crop))
    for name, factor in DENSITIES.items():
        folder = ANDROID / "res" / f"mipmap-{name}"
        folder.mkdir(parents=True, exist_ok=True)
        layer, legacy = round(LAYER_DP * factor), round(LEGACY_DP * factor)
        fg.resize((layer, layer), Image.LANCZOS).save(folder / "ic_launcher_fg.png", optimize=True)
        bg.resize((layer, layer), Image.LANCZOS).save(folder / "ic_launcher_bg.png", optimize=True)
        for file, side, radius in (("ic_launcher", 0.92, 0.22), ("ic_launcher_round", 0.96, 0.5)):
            inner = round(legacy * side)
            icon = Image.new("RGBA", (legacy, legacy))
            icon.paste(full.resize((inner, inner), Image.LANCZOS), ((legacy - inner) // 2,) * 2)
            icon.putalpha(ImageChops.multiply(icon.getchannel("A"), mask(legacy, side, radius)))
            icon.save(folder / f"{file}.png", optimize=True)
    print("ok: res/mipmap-*")


main()

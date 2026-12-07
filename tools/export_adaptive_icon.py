#!/usr/bin/env python3
"""Export the generated crystal as Android adaptive icon layers."""

import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SIZE = 1024
PALETTE = "1a14204ad8d0fff8e0ffd24ae8a62ea66a1c8e867a635c523f3a34"


def cutout(image: Image.Image) -> Image.Image:
    alpha = image.getchannel("A").point(lambda value: 255 if value >= 128 else 0)
    box = alpha.getbbox()
    if box is None:
        raise ValueError("The foreground source is empty")
    image = image.crop(box)
    image.putalpha(alpha.crop(box))
    return image


def max_radius(alpha: Image.Image) -> float:
    cx, cy = (alpha.width - 1) / 2, (alpha.height - 1) / 2
    return math.sqrt(max(
        (x - cx) ** 2 + (y - cy) ** 2
        for y in range(alpha.height)
        for x in range(alpha.width)
        if alpha.getpixel((x, y))
    ))


def main() -> None:
    source = ROOT / "assets/source/marketing/appicon-foreground.png"
    dest = ROOT / "assets/marketing"
    with Image.open(source) as original:
        subject = cutout(original.convert("RGBA"))
    scale = min(1, (SIZE * 0.30 - 2) / max_radius(subject.getchannel("A")))
    subject = cutout(subject.resize(
        (round(subject.width * scale), round(subject.height * scale)), Image.Resampling.LANCZOS,
    ))
    palette = Image.new("P", (1, 1))
    palette.putpalette(bytes.fromhex(PALETTE))
    alpha = subject.getchannel("A")
    subject = subject.convert("RGB").quantize(palette=palette, dither=Image.Dither.NONE).convert("RGBA")
    subject.putalpha(alpha)

    foreground = Image.new("RGBA", (SIZE, SIZE))
    foreground.paste(subject, ((SIZE - subject.width) // 2, (SIZE - subject.height) // 2))
    if max_radius(foreground.getchannel("A")) > SIZE * 0.33:
        raise ValueError("The foreground exceeds the Android safe circle")
    foreground.save(dest / "appicon-foreground-1024.png", optimize=True)
    Image.new("RGB", (SIZE, SIZE), "#ffd24a").save(dest / "appicon-background-1024.png", optimize=True)


if __name__ == "__main__":
    main()

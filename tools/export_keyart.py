#!/usr/bin/env python3
"""Export the existing key art as an opaque, fixed-palette PNG."""

from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
PALETTE = (
    "1a1420", "fff8e0", "8e867a", "635c52", "3f3a34", "c88a4a",
    "8a5a2e", "cdd4dc", "8a95a3", "e8b48a", "b07a52", "8a4a7a",
    "5e3052", "ffd24a", "e8a62e", "a66a1c", "ff8c3a", "4ad8d0",
)


def main() -> None:
    source = ROOT / "assets/source/marketing/keyart.png"
    dest = ROOT / "assets/marketing/keyart.png"
    palette = Image.new("P", (1, 1))
    palette.putpalette(bytes.fromhex("".join(PALETTE)))
    with Image.open(source) as original:
        if original.size != (1536, 1024):
            raise ValueError(f"Expected 1536×1024 key art, got {original.size}")
        image = original.convert("RGB").filter(ImageFilter.MedianFilter(5))
    image = image.quantize(palette=palette, dither=Image.Dither.NONE)
    image = image.convert("RGB").filter(ImageFilter.ModeFilter(5))
    image.quantize(palette=palette, dither=Image.Dither.NONE).save(dest, optimize=True)


if __name__ == "__main__":
    main()

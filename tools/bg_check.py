#!/usr/bin/env python3
"""스프라이트를 실제 배경색들 위에 합성해 대비를 확인한다.

단독 체커보드 위에서 괜찮아 보이는 스프라이트가 게임 배경 위에서 묻히는 일이 흔하다.
특히 두 가지를 잡는다:
  - 밝은 타일 위에서 밝은 부분이 사라지는가
  - 웹 포털 썸네일 배경(Poki 플레이그라운드 #83FFE7)에서 묻히는가

휘도 차이만으로는 부족하다. 색상(hue)이 다르면 휘도가 같아도 구분되므로
수치와 합성 이미지를 **둘 다** 보고 판단한다.
"""
import argparse, pathlib
from PIL import Image, ImageDraw

DEFAULT_BGS = [("#83FFE7", "Poki 민트"), ("#3a3a4a", "어두운 레인"),
               ("#6a8a4a", "풀밭"), ("#d8cdb4", "밝은 흙길")]


def luminance(c) -> float:
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def sprite_average(im: Image.Image):
    px = im.load()
    tot = [0, 0, 0]
    n = 0
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a:
                tot[0] += r; tot[1] += g; tot[2] += b; n += 1
    if not n:
        raise SystemExit("불투명 픽셀이 없다")
    return tuple(c // n for c in tot)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sprite", type=pathlib.Path)
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("bg-check.png"))
    ap.add_argument("--zoom", type=int, default=4)
    args = ap.parse_args()

    sp = Image.open(args.sprite).convert("RGBA")
    cell = sp.width * args.zoom
    pad = 14
    sheet = Image.new("RGB", (len(DEFAULT_BGS) * (cell + pad) + pad, cell + pad * 2 + 26), (32, 32, 36))
    draw = ImageDraw.Draw(sheet)
    avg = sprite_average(sp)
    print(f"스프라이트 평균색 RGB{avg}  휘도 {luminance(avg):.0f}")

    for i, (hex_color, label) in enumerate(DEFAULT_BGS):
        x = pad + i * (cell + pad)
        tile = Image.new("RGBA", (cell, cell), hex_color)
        tile.alpha_composite(sp.resize((cell, cell), Image.NEAREST))
        sheet.paste(tile.convert("RGB"), (x, pad))
        draw.text((x, pad + cell + 6), label, fill=(220, 220, 220))
        bg = tuple(int(hex_color[j:j + 2], 16) for j in (1, 3, 5))
        delta = abs(luminance(bg) - luminance(avg))
        note = "휘도 대비 약함 - 합성 이미지로 확인할 것" if delta < 40 else "OK"
        print(f"  {label:<12} 휘도 {luminance(bg):5.0f}  차이 {delta:5.0f}  {note}")

    sheet.save(args.out)
    print(f"\n{args.out} — 수치보다 이 이미지를 먼저 볼 것")


if __name__ == "__main__":
    main()

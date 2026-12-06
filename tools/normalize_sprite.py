#!/usr/bin/env python3
"""AI가 생성한 스프라이트를 게임용 PNG로 정규화한다.

AI 출력은 그대로 쓸 수 없다. 측정된 실제 결함 세 가지를 이 스크립트가 처리한다:
  1. 희미한 광역 헤일로(alpha 1~32)가 바운딩 박스를 42% 부풀려 다운스케일 해상도를 낭비한다
     -> alpha >= 128 기준으로 크롭한다
  2. 본체 알파가 253~254라 완전 불투명이 아니다
     -> 1비트 알파로 강제한다 (반투명 에지가 남으면 RGBA 고유값이 폭증해 색 수 게이트가 무력해진다)
  3. 안티앨리어싱으로 색이 37,000개까지 늘어난다
     -> 양자화해서 고정 팔레트 예산 안에 넣는다

출력은 정사각 캔버스다. 기본 앵커는 하단 중앙이며 이펙트는 --anchor center로 가운데 정렬한다.
검증: create-game-assets 스킬의 asset_report.py --require-alpha --max-colors
"""
from __future__ import annotations

import argparse, pathlib
from PIL import Image, ImageColor

OPAQUE_CUTOFF = 128   # 이 값 미만은 헤일로로 보고 잘라낸다


def normalize(
    src: pathlib.Path,
    size: int,
    colors: int,
    *,
    anchor: str = "bottom",
    palette: list[tuple[int, int, int]] | None = None,
) -> Image.Image:
    im = Image.open(src).convert("RGBA")
    box = im.getchannel("A").point(lambda v: 255 if v >= OPAQUE_CUTOFF else 0).getbbox()
    if box is None:
        raise SystemExit(f"{src}: 불투명 픽셀이 없다 (가짜 투명도이거나 빈 이미지)")
    im = im.crop(box)

    side = max(im.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    top = side - im.height
    if anchor == "center":
        top //= 2
    canvas.paste(im, ((side - im.width) // 2, top))

    small = canvas.resize((size, size), Image.LANCZOS)    # 플랫 아트는 LANCZOS가 NEAREST보다 깨끗하다
    alpha = small.getchannel("A").point(lambda v: 255 if v >= OPAQUE_CUTOFF else 0)
    if palette is None:
        # kmeans 보정: MEDIANCUT만 쓰면 이웃 색의 중간색이 면에 얼룩으로 흩어진다.
        indexed = small.convert("RGB").quantize(colors=colors, method=Image.MEDIANCUT, kmeans=3)
    else:
        # 고정 팔레트에서는 면 경계의 혼합색이 다른 팔레트 색으로 바뀌지 않게 한다.
        rgb = canvas.resize((size, size), Image.NEAREST).convert("RGB")
        swatches = Image.new("P", (1, 1))
        swatches.putpalette(bytes(channel for color in palette for channel in color))
        indexed = rgb.quantize(palette=swatches, dither=Image.Dither.NONE)
    out = indexed.convert("RGBA")
    out.putalpha(alpha)

    px = out.load()                                       # 투명 픽셀의 RGB를 통일해 헤일로 잔상을 없앤다
    for y in range(size):
        for x in range(size):
            if px[x, y][3] == 0:
                px[x, y] = (0, 0, 0, 0)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sources", nargs="+", type=pathlib.Path)
    ap.add_argument("--size", type=int, default=64, help="출력 한 변 (기본 64, 4의 배수 권장)")
    ap.add_argument("--colors", type=int, default=20, help="양자화 색 수 (기본 20)")
    ap.add_argument("--anchor", choices=("bottom", "center"), default="bottom",
                    help="스프라이트 앵커 (기본 bottom)")
    ap.add_argument("--palette", nargs="+", type=lambda value: ImageColor.getcolor(value, "RGB"),
                    help="자동 양자화 대신 사용할 고정 팔레트 (예: '#1a1420' '#fff8e0')")
    ap.add_argument("--out-dir", type=pathlib.Path, default=pathlib.Path("."))
    args = ap.parse_args()

    if args.palette and len(args.palette) > args.colors:
        ap.error("--palette 색 수가 --colors를 초과한다")
    if args.size % 4:
        print(f"경고: --size {args.size}는 4의 배수가 아니다. 블록 압축(BC/ETC2)에서 패딩된다")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for src in args.sources:
        out_path = args.out_dir / f"{src.stem}-{args.size}.png"
        normalize(src, args.size, args.colors, anchor=args.anchor, palette=args.palette).save(out_path)
        print(f"{src} -> {out_path}")


if __name__ == "__main__":
    main()

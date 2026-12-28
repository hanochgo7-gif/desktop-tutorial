"""The four states of the finished net house (page how-we-build): media-src/use/<in|out>-<state>.jpg -> AVIF, WebP and JPEG at 3 widths, 16:9.
Inside: gallery s075 is the base. Outside: a fixed field camera beside the road, made by AI from gallery s148 (28 Dec 2026).
Hail, wind and winter are edits of the same picture from the same spot. The clips use-<in|out>-<state>-<width>.mp4 are aligned to these stills. Run: python3 src/tools/use_images.py"""
from pathlib import Path
from PIL import Image

W = Path(__file__).resolve().parents[2]
SRC, OUT = W / "media-src/use", W / "public/assets/img"
for f in sorted(SRC.glob("*.jpg")):
    im = Image.open(f).convert("RGB")
    for w in (960, 1600, 2400):
        t = im.resize((w, w * 9 // 16), Image.LANCZOS); n = OUT / f"use-{f.stem}-{w}"
        t.save(f"{n}.avif", quality=52); t.save(f"{n}.webp", quality=76); t.save(f"{n}.jpg", quality=80, optimize=True, progressive=True)
    print(f.stem, im.size)

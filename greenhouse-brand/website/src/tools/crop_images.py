"""Exports the crop selector's pictures. All are real photos: bananas from the client, avocado a frame of the Atlantrees film (Hanoch, 24 Dec 2026).
media-src/crops/<crop>.png -> public/assets/img/crop-<crop>-{640,960,1280}.{avif,webp,jpg}, cropped to 4:3.
Run: python3 src/tools/crop_images.py"""
from pathlib import Path
from PIL import Image

W = Path(__file__).resolve().parents[2]
SRC, OUT = W / "media-src/crops", W / "public/assets/img"
CROPS = ("banana", "apple", "cherry", "kiwi", "avocado", "other")

for c in CROPS:
    im = Image.open(SRC / f"{c}.png").convert("RGB"); w, h = im.size
    if w / h > 4 / 3:
        nw = round(h * 4 / 3); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = round(w * 3 / 4); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    for wd in (640, 960, 1280):
        t = im.resize((wd, wd * 3 // 4), Image.LANCZOS); n = OUT / f"crop-{c}-{wd}"
        t.save(f"{n}.avif", quality=50); t.save(f"{n}.webp", quality=74); t.save(f"{n}.jpg", quality=78, optimize=True, progressive=True)
    print(c, im.size)

# tab thumbnails (Hanoch, 6 Dec 2026): a close-up square where the whole picture is too small to read in a 40px circle
THUMB = {"other": (1540, 1140, 2000, 1600)}  # anemones close up (other.png is the real anemone net house photo since 6 Dec 2026)
for c, box in THUMB.items():
    t = Image.open(SRC / f"{c}.png").convert("RGB").crop(box).resize((160, 160), Image.LANCZOS)
    t.save(OUT / f"crop-{c}-thumb.jpg", quality=82, optimize=True)

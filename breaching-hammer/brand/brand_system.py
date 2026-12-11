"""KAUFER HAMMER extended identity: badge, icon set, pattern, product ID plate.

Run: python3 brand_system.py  (writes SVG + PNG into assets/system/)
Text is converted to outlines with the Barlow fonts in fonts/, so the files need no fonts.
"""
import math, os, random, cairosvg
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from brand import F, D, text_path, mark, wordmark, svg, hexagon, ORANGE, GRAPH, STEEL, BONE, RED

OUT = D + 'assets/system/'
os.makedirs(OUT, exist_ok=True)


def save(name, s, png_w=None):
    open(OUT + name + '.svg', 'w').write(s)
    cairosvg.svg2png(bytestring=s.encode(), write_to=OUT + name + '.png', output_width=png_w)


def arc_text(txt, font, size, cx, cy, r, track=0.0, bottom=False):
    """Text on a circle. Top arc reads clockwise; bottom arc reads left to right, upright."""
    f = F[font]; gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm; s = size / upm
    names = [cmap[ord(c)] for c in txt]
    advs = [f['hmtx'][n][0] * s for n in names]
    total = sum(advs) + track * size * (len(names) - 1)
    out = ''; cum = 0.0
    for n, a in zip(names, advs):
        mid = cum + a / 2
        if not bottom:
            th = math.degrees((mid - total / 2) / r)
            pen = SVGPathPen(gs); gs[n].draw(TransformPen(pen, (s, 0, 0, -s, -a / 2, -r)))
            out += f'<path transform="translate({cx} {cy}) rotate({th:.3f})" d="{pen.getCommands()}"/>'
        else:
            th = math.degrees((total / 2 - mid) / r)
            pen = SVGPathPen(gs); gs[n].draw(TransformPen(pen, (s, 0, 0, -s, -a / 2, r)))
            out += f'<path transform="translate({cx} {cy}) rotate({th:.3f})" d="{pen.getCommands()}"/>'
        cum += a + track * size
    return out


# ---------- 1. Badge / seal ----------
def badge(fg=BONE, acc=ORANGE, ring=GRAPH, bgc=None):
    W = 400; c = 200
    b = f'<circle cx="{c}" cy="{c}" r="192" fill="{ring}"/>'
    b += f'<circle cx="{c}" cy="{c}" r="184" fill="none" stroke="{acc}" stroke-width="3"/>'
    b += f'<circle cx="{c}" cy="{c}" r="122" fill="none" stroke="{acc}" stroke-width="3"/>'
    b += f'<g fill="{fg}">' + arc_text('KAUFER HAMMER', 800, 40, c, c, 138, track=0.16) + '</g>'
    b += f'<g fill="{STEEL}">' + arc_text('FOLD · DEPLOY · BREACH', 700, 24, c, c, 168, track=0.14, bottom=True) + '</g>'
    for ang in (-90, 90):  # hexagon separators left/right
        x = c + 152 * math.cos(math.radians(ang + 90)); y = c + 152 * math.sin(math.radians(ang + 90))
        b += f'<path d="{hexagon(x, y, 7)}" fill="{acc}"/>'
    b += mark(GRAPH, acc, c - 84, c - 84, 1.4)
    return svg(W, W, b, bgc)


# ---------- 2. Icon set (48 grid, 3 px strokes, square caps) ----------
ICONS = {
    'fold': '<path d="M14 12 H38 M10 24 H38 M10 36 H38"/><path d="M38 12 A6 6 0 0 1 38 24" /><path d="M10 24 A6 6 0 0 0 10 36"/><rect x="6" y="7" width="8" height="10" fill="currentColor" stroke="none"/>',
    'lock': '<rect x="5" y="19" width="19" height="10"/><rect x="20" y="15" width="23" height="18"/><path d="M28 15 V9 H37 V15"/><path d="M24 24 H34" stroke-width="2"/>',
    'preload': '<path d="M24 8 V40"/><path d="M4 24 H18 M12 17 L19 24 L12 31"/><path d="M44 24 H30 M36 17 L29 24 L36 31"/>',
    'length': '<path d="M5 14 V34 M43 14 V34"/><path d="M8 24 H40"/><path d="M14 19 L8 24 L14 29 M34 19 L40 24 L34 29"/>',
    'weight': '<path d="M11 41 L15 19 H33 L37 41 Z"/><circle cx="24" cy="12" r="5"/>',
    'time': '<circle cx="24" cy="27" r="14"/><path d="M24 13 V8 M19 7 H29 M24 27 L31 20"/>',
    'carry': '<rect x="11" y="16" width="26" height="26"/><path d="M11 16 L24 26 L37 16"/><path d="M19 16 V9 H29 V16"/>',
    'breach': '<rect x="14" y="16" width="14" height="16"/><path d="M14 24 H3"/><path d="M35 5 V43"/><path d="M39 15 L44 10 M39 24 H45 M39 33 L44 38"/>',
}
ICON_LABELS = {'fold': 'FOLD', 'lock': 'LOCK', 'preload': '4 kN', 'length': '88 / 40', 'weight': '5 KG',
               'time': '2 S', 'carry': 'CARRY', 'breach': 'BREACH'}


def icon_svg(name, color=BONE, size=48):
    g = ICONS[name]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="{size}" height="{size}" '
            f'fill="none" stroke="{color}" stroke-width="3" stroke-linecap="square" stroke-linejoin="miter" '
            f'style="color:{color}">{g}</svg>')


def icon_sheet():
    W, H = 960, 300
    b = ''
    for i, n in enumerate(ICONS):
        col = i % 4; row = i // 4
        x = 40 + col * 230; y = 30 + row * 140
        b += f'<rect x="{x}" y="{y}" width="200" height="120" rx="8" fill="#1d2024" stroke="#2d3136"/>'
        b += (f'<g transform="translate({x + 20} {y + 36}) scale(1.0)" fill="none" stroke="{ORANGE}" stroke-width="3" '
              f'stroke-linecap="square" style="color:{ORANGE}">{ICONS[n]}</g>')
        d, w = text_path(ICON_LABELS[n], 700, 26, x + 84, y + 70, track=0.06)
        b += f'<path d="{d}" fill="{BONE}"/>'
    return svg(W, H, b, GRAPH)


# ---------- 3. Hex pattern ----------
def pattern(w=1200, h=600, r=28, accent_every=23, seed=7, bgc=GRAPH):
    rnd = random.Random(seed)
    dx = math.sqrt(3) * r; dy = 1.5 * r
    b = ''
    k = 0
    rows = int(h / dy) + 2; cols = int(w / dx) + 2
    for j in range(rows):
        for i in range(cols):
            x = i * dx + (dx / 2 if j % 2 else 0); y = j * dy
            k += 1
            if rnd.random() < 1 / accent_every:
                b += f'<path d="{hexagon(x, y, r - 3)}" fill="{ORANGE}" opacity=".9"/>'
            else:
                b += f'<path d="{hexagon(x, y, r - 3)}" fill="none" stroke="#2b2f35" stroke-width="2"/>'
    return svg(w, h, b, bgc)


def pattern_tile(r=28):
    """Seamless tile for CSS backgrounds (outline only)."""
    dx = math.sqrt(3) * r; dy = 1.5 * r
    W = dx; H = 2 * dy
    b = ''
    for (x, y) in [(0, 0), (W, 0), (W / 2, dy), (0, 2 * dy), (W, 2 * dy)]:
        b += f'<path d="{hexagon(x, y, r - 3)}" fill="none" stroke="#262a2f" stroke-width="2"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.3f} {H:.3f}" width="{W:.3f}" height="{H:.3f}">{b}</svg>')


# ---------- 4. Product ID plate (laser marked) ----------
def plate(model='PRO', serial='KH5P-26-00127'):
    W, H = 640, 240
    b = f'<rect x="4" y="4" width="{W - 8}" height="{H - 8}" rx="18" fill="#2b2e33" stroke="#40454c" stroke-width="2"/>'
    b += f'<rect x="16" y="16" width="{W - 32}" height="{H - 32}" rx="10" fill="none" stroke="#9aa0a8" stroke-width="1.2" opacity=".6"/>'
    for (x, y) in [(30, 30), (W - 30, 30), (30, H - 30), (W - 30, H - 30)]:
        b += f'<circle cx="{x}" cy="{y}" r="7" fill="#1a1c1f" stroke="#55595f"/><path d="M{x - 4} {y} H{x + 4}" stroke="#55595f" stroke-width="1.5"/>'
    b += mark('#2b2e33', '#d9d6cf', 48, 52, 0.95)
    wm, w = wordmark('#e6e3dc', '#e6e3dc', 180, 98, h=50)
    b += wm
    d, mw = text_path(f'KH-5 {model}', 800, 34, W - 54, 92, track=0.04, anchor='end')
    b += f'<path d="{d}" fill="{ORANGE}"/>'
    lines = ['HEAD 5.0 KG   ·   L 880 / 400 MM', 'PRELOAD 4 kN   ·   DEPLOY 2 S', f'S/N {serial}']
    for i, t in enumerate(lines):
        d, _ = text_path(t, 'b500', 18, 180, 156 + i * 26, track=0.08)
        b += f'<path d="{d}" fill="#cfccc5"/>'
    # decorative 2D code block
    rnd = random.Random(serial)
    cx0, cy0, cs = W - 130, 128, 7
    b += f'<rect x="{cx0 - 4}" y="{cy0 - 4}" width="{12 * cs + 8}" height="{12 * cs + 8}" fill="none"/>'
    for i in range(12):
        for j in range(12):
            on = (i == 0 or j == 11) or (i == 11 and j % 2 == 0) or (j == 0 and i % 2 == 0) or (0 < i < 11 and 0 < j < 11 and rnd.random() < .5)
            if on:
                b += f'<rect x="{cx0 + i * cs}" y="{cy0 + j * cs}" width="{cs}" height="{cs}" fill="#cfccc5"/>'
    return svg(W, H, b)


if __name__ == '__main__':
    save('badge-dark', badge(), 1200)
    save('badge-light', badge(fg=GRAPH, ring=BONE), 1200)
    for n in ICONS:
        save('icon-' + n, icon_svg(n, BONE), 192)
        open(OUT + 'icon-' + n + '-orange.svg', 'w').write(icon_svg(n, ORANGE))
    save('icon-sheet', icon_sheet(), 1920)
    save('pattern', pattern(), 1600)
    open(OUT + 'pattern-tile.svg', 'w').write(pattern_tile())
    save('plate-pro', plate('PRO', 'KH5P-26-00127'), 1280)
    save('plate-basic', plate('BASIC', 'KH5B-26-00342'), 1280)
    print('ok')

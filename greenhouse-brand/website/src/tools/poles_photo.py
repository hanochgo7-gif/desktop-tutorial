"""The field of poles (media-src/p-poles.jpg): straight, tensioned cables and a cleaner picture (Hanoch, 28 Dec 2026).
Input: the original photo (p-poles-original.jpg) and the restored picture without cables (p-poles-restored.jpg).
Every cable is one straight line from pole to pole, fixed with a clamp; the three people are put back from the original photo.
Run: python3 src/tools/poles_photo.py && python3 src/tools/images.py"""
from pathlib import Path
import cv2
import numpy as np

M = Path(__file__).resolve().parents[2] / "media-src"
W, H = 3520, 2200
K = W / 2400  # the coordinates below are on a 2400 x 1500 picture
LEFT = [(226, 252), (363, 361), (458, 498), (537, 566), (573, 618), (622, 665), (656, 700), (676, 723), (702, 737), (718, 752), (728, 776), (742, 792), (752, 803), (760, 817)]
RIGHT = [(2373, 323), (2061, 453), (1879, 542), (1739, 591), (1629, 628), (1550, 668), (1489, 698), (1440, 727), (1400, 745), (1366, 765), (1330, 785), (1302, 796), (1277, 807), (1255, 821)]
PEOPLE = [  # x, y, w, h and an outline on the original; what surrounds them there matches the restored picture, so the edge is soft
    (985, 940, 85, 140, [(1026, 950), (1052, 950), (1064, 985), (1064, 1040), (1058, 1070), (1030, 1070), (1024, 1030), (1012, 1006), (1014, 992), (1026, 978)]),
    (1750, 920, 220, 245, [(1756, 1146), (1754, 1116), (1786, 1050), (1790, 960), (1802, 928), (1838, 926), (1844, 975), (1880, 985), (1892, 952), (1935, 950), (1942, 1000),
                           (1966, 1040), (1956, 1056), (1950, 1096), (1975, 1140), (1968, 1158), (1870, 1156), (1756, 1156)]),
]


def ly(x): return 305 + (x - 226) * .993   # the row cable on the left
def ry(x): return 373 + (2373 - x) * .4151  # and on the right


def masks(im):
    """sky (1 where a cable can be seen) and the poles in front of it"""
    c = cv2.morphologyEx(im, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (1, 9)))
    bg = cv2.morphologyEx(c, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (41, 1)))
    sky = (cv2.GaussianBlur(bg, (0, 0), 2).min(2) > 172).astype(np.uint8); sky[int(900 * K):] = 0
    sky = cv2.morphologyEx(sky, cv2.MORPH_OPEN, np.ones((11, 11)))
    pole = np.clip(((bg.astype(np.float32) - im).max(2) - 14) / 26, 0, 1)
    return cv2.GaussianBlur(sky.astype(np.float32), (0, 0), 1.5) * (1 - pole)


def line(shape, a, b, w):
    """coverage of a straight line of width w (px), exact to a fraction of a pixel; second value: -1 upper edge .. 1 lower edge"""
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32)
    dx, dy = b[0] - a[0], b[1] - a[1]; n = np.hypot(dx, dy)
    d = ((yy - a[1]) * dx - (xx - a[0]) * dy) / n
    along = ((xx - a[0]) * dx + (yy - a[1]) * dy) / n
    return np.clip(w / 2 + .5 - np.abs(d), 0, 1) * min(1, w) * np.clip(along + .5, 0, 1) * np.clip(n - along + .5, 0, 1), np.clip(d / (w / 2 + .5), -1, 1)


def cable(im, vis, a, b, w, strength):
    a, b = (a[0] * K, a[1] * K), (b[0] * K, b[1] * K)
    y0, y1 = max(0, int(min(a[1], b[1])) - 8), min(H, int(max(a[1], b[1])) + 8)
    if y1 <= y0: return
    al, s = line((y1 - y0, W), (a[0], a[1] - y0), (b[0], b[1] - y0), w)
    al = cv2.GaussianBlur(al, (0, 0), .7) * vis[y0:y1] * strength
    col = np.array([122, 114, 108], np.float32) - 26 * s[..., None]  # galvanized: lighter from above
    im[y0:y1] = im[y0:y1] * (1 - al[..., None]) + col * al[..., None]


def clamp(im, x, y, w, k):
    """a band round the pole with its bolt, where the cables are fixed"""
    x, y = x * K, y * K; h = w * .62
    X0, X1, Y0, Y1 = int(x - w * 1.6), int(x + w * 1.6) + 1, int(y - h * 1.4), int(y + h * 1.4) + 1
    X0, X1 = max(0, X0), min(W, X1)
    yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32); u, v = (xx - x) / (w * .56), (yy - y) / (h / 2)
    band = np.clip((1 - np.abs(u)) * w * .56 + .5, 0, 1) * np.clip((1 - np.abs(v)) * h / 2 + .5, 0, 1)
    ear = np.clip((1.0 * w - np.abs(xx - x)) + .5, 0, 1) * np.clip(h * .2 - np.abs(yy - y) + .5, 0, 1)
    tone = 128 + 46 * np.exp(-((u + .25) / .35) ** 2) - 42 * np.clip(u, 0, 1) - 18 * np.clip(v, 0, 1)
    al = cv2.GaussianBlur(np.maximum(band, ear), (0, 0), .7) * k
    tone = np.where(band > ear, tone, 104)[..., None] * np.array([1.02, 1, .98], np.float32)
    im[Y0:Y1, X0:X1] = im[Y0:Y1, X0:X1] * (1 - al[..., None]) + tone * al[..., None]


def axis(im, x, y):
    """centre and width of the pole at (x, y), measured in the picture"""
    X, Y = int(x * K), int(y * K); r = 22; x0 = max(0, X - r)
    row = im[Y - 3:Y + 4, x0:X + r].mean((0, 2)); d = np.clip(np.percentile(row, 85) - 12 - row, 0, None)
    on = np.where(d > d.max() * .4)[0]
    return (x0 + on.mean()) / K, float(np.ptp(on) + 1)


def people(im, orig):
    small = cv2.resize(im, (2400, 1500), interpolation=cv2.INTER_AREA)
    for x, y, w, h, shape in PEOPLE:
        p = 40; X, Y, X2, Y2 = x - p, y - p, x + w + p, y + h + p
        a = cv2.cvtColor(orig[Y:Y2, X:X2], 6).astype(np.float32); b = cv2.cvtColor(small[Y:Y2, X:X2], 6).astype(np.float32)
        r = cv2.matchTemplate(cv2.cvtColor(small[Y - 30:Y2 + 30, X - 30:X2 + 30], 6).astype(np.float32), a, cv2.TM_CCOEFF_NORMED)
        dx, dy = (np.array(cv2.minMaxLoc(r)[3]) - 30).astype(float)
        A = np.array([[1, 0, dx], [0, 1, dy]], np.float32)
        cc, A = cv2.findTransformECC(a, b, A, cv2.MOTION_AFFINE, (3, 200, 1e-6), None, 5)
        gc = orig[Y:Y2, X:X2]; m = np.zeros(a.shape, np.float32)
        cv2.fillPoly(m, [np.array(shape, np.int32) - (X, Y)], 1.)
        print("person", (x, y), "match %.3f" % cc, "shift", A[:, 2].round(1), "area", int(m.sum()))
        D = np.array([[K, 0, X * K], [0, K, Y * K]], np.float64) @ np.vstack([A, [0, 0, 1]])
        warp = lambda q, f: cv2.warpAffine(q, D, (W, H), flags=f)
        al = np.clip(cv2.GaussianBlur(warp(cv2.dilate(m, np.ones((5, 5))), cv2.INTER_LINEAR), (0, 0), 5), 0, 1)[..., None]
        src = warp(gc.astype(np.float32), cv2.INTER_LANCZOS4)
        g = (im * al).sum((0, 1)) / np.maximum((src * al).sum((0, 1)), 1)  # the light of the restored picture
        im[:] = im * (1 - al) + np.clip(src * g, 0, 255) * al
    return im


def main():
    orig = cv2.imread(str(M / "p-poles-original.jpg"))
    im = cv2.resize(cv2.imread(str(M / "p-poles-restored.jpg")), (W, H), interpolation=cv2.INTER_AREA)
    clean = im.copy(); vis = masks(im); im = im.astype(np.float32)
    soft = cv2.GaussianBlur(cv2.medianBlur(clean, 21), (0, 0), 6).astype(np.float32)  # sky without specks, with a fine even grain
    soft += np.random.default_rng(4).normal(0, 1.3, (H, W, 1)).astype(np.float32); far = cv2.erode(vis, np.ones((31, 31)))[..., None]
    im = im * (1 - far) + soft * far
    im = people(im, orig)
    n = len(LEFT)
    for i in range(n - 1, -1, -1):  # far to near
        (xl, _), (xr, _) = LEFT[i], RIGHT[i]; xl, xr = axis(clean, xl, ly(xl) + 12)[0], axis(clean, xr, ry(xr) + 12)[0]
        a, b = (xl, ly(xl)), (xr, ry(xr)); s = (b[1] - a[1]) / (b[0] - a[0])
        near = 1 / (1 + i * .42)
        cable(im, vis, (-5, a[1] - s * (xl + 5)), (2405, b[1] + s * (2405 - xr)), max(1.05, 2.8 * near), .45 + .5 * near)
    cable(im, vis, (-5, 25), (2405, 151), 3.3, .92)  # the pair of poles behind the camera
    for y, x0, x1 in ((ly, -5, 760), (ry, 1255, 2405)):  # along the rows, thinner with distance
        q = np.linspace(x0, x1, 7) if y is ly else np.linspace(x1, x0, 7)
        for j in range(6):
            cable(im, vis, (q[j], y(q[j])), (q[j + 1], y(q[j + 1])), 2.9 - .33 * j, .92 - .07 * j)
    for i in range(8):
        for (x, _), y in ((LEFT[i], ly), (RIGHT[i], ry)):
            cx, w = axis(clean, x, y(x) + 12); clamp(im, cx, y(cx), w, .95 if i < 5 else .8)
    out = np.clip(im, 0, 255).astype(np.uint8)
    cv2.imwrite(str(M / "p-poles.jpg"), out, [cv2.IMWRITE_JPEG_QUALITY, 93])


if __name__ == "__main__":
    main()

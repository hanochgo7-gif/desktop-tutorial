"""Generator for the P-5 modular breaching hammer construct (premium version).

Everything is designed in the OPEN (assembled) pose, hammer lying along -X on a display
stand, head axis vertical (Face A up, pyramid Face B down). The scene's base pose is the
FOLDED carry bundle: each part of the folding groups is carried by the inverse of the
unfolding articulations, so the construct is built folded and then deploys:
  order 0  hinge A  (neck/segment-1 joint)  segment 1 + 2 swing out 180 deg
  order 1  hinge B  (segment-1/segment-2 joint)  segment 2 swings out 180 deg
  order 2  cam lever on the pommel closes: the cable is tensioned, joints seat.
Run:  python3 make_scene.py  -> scene.json
"""
import json
import math
from pathlib import Path

H = 0.15            # handle axis height above the floor
TOP = 0.04          # plinth top
X_A = -0.25         # neck / segment-1 joint
X_B = -0.55         # segment-1 / segment-2 joint
X_END = -0.845      # pommel end face
FOLD_Z = 0.056      # segment-1 offset beside the neck when folded
FOLD_Y = 0.044      # segment-2 offset under segment 1 when folded
LEVER_SWING = 10  # degrees the cam lever stands ajar when unlocked (stays inside the bundle)


# ---------------------------------------------------------------- matrix helpers
def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def mat_vec(m, v):
    return [sum(m[i][k] * v[k] for k in range(3)) for i in range(3)]


def euler_to_mat(rot):
    rx, ry, rz = (math.radians(a) for a in rot)
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
            [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
            [-sy, cy * sx, cy * cx]]


def mat_to_euler(m):
    sy = max(-1.0, min(1.0, -m[2][0]))
    ry = math.asin(sy)
    if abs(math.cos(ry)) > 1e-6:
        rx = math.atan2(m[2][1], m[2][2])
        rz = math.atan2(m[1][0], m[0][0])
    else:
        rx = math.atan2(-m[1][2], m[1][1])
        rz = 0.0
    out = [round(math.degrees(a), 4) for a in (rx, ry, rz)]
    return [0.0 if abs(a) < 1e-9 else a for a in out]


def axis_rot(axis, deg):
    x, y, z = axis
    n = math.sqrt(x * x + y * y + z * z)
    x, y, z = x / n, y / n, z / n
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    C = 1 - c
    return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
            [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
            [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]


class Op:
    """A rotation about a world axis through a world pivot."""
    def __init__(self, axis, pivot, deg):
        self.axis, self.pivot, self.deg = axis, pivot, deg
        self.m = axis_rot(axis, deg)

    def point(self, p):
        d = [p[i] - self.pivot[i] for i in range(3)]
        r = mat_vec(self.m, d)
        return [r[i] + self.pivot[i] for i in range(3)]


# Articulations as the scene states them (closed-pose world values).
A = Op([0, -1, 0], [X_A, H, FOLD_Z / 2], 180)                     # applied last
_xb_closed = -2 * X_A - X_B - 0.0                                  # joint B after A^-1 (x -> 2*X_A - x)
_xb_closed = 2 * X_A - X_B
B = Op([0, 0, 1], [_xb_closed, H - FOLD_Y / 2, FOLD_Z], 180)
# Lever: closing rotation in the open frame, then carried into the closed frame.
LEVER_PIVOT_OPEN = [X_END + 0.0045, H + 0.0262, 0.0]
L_open_close = Op([0, 0, -1], LEVER_PIVOT_OPEN, LEVER_SWING)       # lays the lever flat (closing)
L_open_unlock = Op([0, 0, 1], LEVER_PIVOT_OPEN, LEVER_SWING)


def fold_ops(group):
    """Operations taking an OPEN-pose placement to its CLOSED (folded) placement."""
    if group == "seg1":
        return [A]
    if group == "seg2":
        return [A, B]
    if group == "lever":
        return [L_open_unlock, A, B]
    return []


def r3(v):
    return [round(c, 5) + 0.0 for c in v]


# ---------------------------------------------------------------- the scene
parts = []
IDS = set()
GROUP = {}


def add(pid, role, shape, at=(0, 0, 0), rotate=(0, 0, 0), stage=2, group=None, look=None, label=None,
        basis=None, note=None, certainty="inferred", **extra):
    assert pid not in IDS, pid
    IDS.add(pid)
    GROUP[pid] = group
    R = euler_to_mat(rotate)
    t = list(at)
    for op in fold_ops(group):
        R = mat_mul(op.m, R)
        t = op.point(t)
    p = {"id": pid, "label": label or pid.replace("-", " ").title(), "role": role, "certainty": certainty,
         "stage": stage, "shape": shape, "at": r3(t)}
    rot = mat_to_euler(R)
    if any(abs(a) > 1e-9 for a in rot):
        p["rotate"] = rot
    if basis:
        p["basis"] = basis
    if note:
        p["note"] = note
    if look:
        p["look"] = look
    p.update(extra)
    parts.append(p)
    return p


def curve(pid, pts, role="detail", stage=5, group=None, look=None, label=None, basis=None, note=None, smooth=True,
          closed=False, certainty="inferred"):
    """A polyline baked in world space (closed pose)."""
    ops = fold_ops(group)
    out = []
    for q in pts:
        q = list(q)
        for op in ops:
            q = op.point(q)
        out.append(r3(q))
    shape = {"type": "curve", "points": out, "smooth": smooth}
    if closed:
        shape["closed"] = True
    p = add(pid, role, shape, (0, 0, 0), (0, 0, 0), stage, None, look, label, basis, note, certainty)
    GROUP[pid] = group
    return p


ALONG_NEG_X = (0, 0, 90)     # local +Y -> world -X
ALONG_POS_X = (0, 0, -90)    # local +Y -> world +X

MASS = {"fill": "dark", "weight": 0.5, "alpha": 0.6}
MASS_IDENT = {"fill": "dark", "weight": 1.2, "alpha": 0.9, "glow": 0.35}
STRUCT = {"fill": "dark", "weight": 0.85, "alpha": 0.75}
DETAIL = {"weight": 0.6, "alpha": 0.45}
FAINT = {"weight": 0.5, "alpha": 0.3}

# ---------------- display stand (ground, structure) ----------------
add("display-plinth", "mass", {"type": "box", "size": [1.16, TOP, 0.26], "ribs": 6, "anchor": "base"},
    (-0.38, 0, 0), stage=0, look={"fill": "dark", "weight": 0.45, "alpha": 0.5, "color": "#24272c"},
    label="Display stand",
    note="Designed display stand for the concept; not part of the tool.")
add("plinth-plate", "structure", {"type": "box", "size": [0.62, 0.026, 0.002], "anchor": "center"},
    (-0.38, TOP / 2, 0.131), stage=1, look={"fill": "dark", "weight": 0.9}, label="Stand name plate")


def saddle(pid, x, tube_r, label):
    """A post and a half-round saddle that the tube lies in (open pose)."""
    ys = H - tube_r - 0.008                       # saddle base
    add(pid + "-post", "structure", {"type": "box", "size": [0.016, ys - TOP, 0.03], "anchor": "base"},
        (x, TOP, 0), stage=1, look=STRUCT, label=label + " post")
    prof = [(-0.028, 0.0), (0.028, 0.0), (0.028, H - ys)]
    for k in range(0, 13):
        a = math.radians(-180 * k / 12)
        prof.append((round(tube_r * math.cos(a), 5), round(H - ys + tube_r * math.sin(a), 5)))
    prof.append((-0.028, H - ys))
    # drop duplicate endpoints at the arc ends
    clean = []
    for q in prof:
        if not clean or (abs(q[0] - clean[-1][0]) > 1e-6 or abs(q[1] - clean[-1][1]) > 1e-6):
            clean.append(q)
    add(pid, "structure", {"type": "extrude", "profile": [list(q) for q in clean], "height": 0.034, "axis": "x"},
        (x - 0.017, ys, 0), stage=1, look=STRUCT, label=label)


saddle("cradle-neck", -0.115, 0.021, "Neck cradle")
saddle("cradle-grip", -0.76, 0.0205, "Grip cradle")
# D20 / D14: the carry pouch the bundle rides in, shown on the stand (designed accessory)
PX0, PX1 = -0.735, -0.335
add("carry-pouch", "mass", {"type": "loft", "round": 0.7, "sections": [
    [0.0, 0.070, 0.0, 0.034], [0.035, 0.095, 0.0, 0.052], [0.365, 0.095, 0.0, 0.052], [0.40, 0.070, 0.0, 0.034]]},
    (PX0, TOP, 0.0), (0, 90, 0), stage=1, look={"fill": "dark", "weight": 0.5, "alpha": 0.6, "color": "#3b3f2e"},
    label="Carry pouch (MOLLE, quick-release)", basis=["carry-requirement", "deploy-requirement", "folded-length"],
    note="Sized for the folded bundle; worn on the back or the side of a plate carrier.")
for k in range(4):
    add("pouch-molle-" + str(k), "detail", {"type": "box", "size": [0.022, 0.003, 0.17], "anchor": "base"},
        (PX0 + 0.075 + 0.085 * k, TOP + 0.0515, 0.0), stage=5, look={"weight": 0.7, "alpha": 0.6, "color": "#4a4f39"},
        label="MOLLE webbing row")
zip_pts = []
for i in range(41):
    f = i / 40
    x = PX0 + 0.03 + (PX1 - PX0 - 0.06) * f
    zip_pts.append([x, TOP + 0.050, 0.083])
curve("pouch-zip", zip_pts, role="identity", stage=5, smooth=False, look={"weight": 1.1, "glow": 0.35},
      label="Pouch zip (two-way)", basis=["deploy-requirement"])
add("pouch-zip-pull", "identity", {"type": "box", "size": [0.012, 0.003, 0.008], "anchor": "base"},
    (PX1 - 0.03, TOP + 0.049, 0.088), stage=5, look={"weight": 1.2, "glow": 0.45}, label="Quick-pull tab",
    basis=["deploy-requirement"])
add("pouch-buckle", "identity", {"type": "box", "size": [0.026, 0.008, 0.042], "anchor": "base"},
    (PX1 + 0.004, TOP, 0.0), stage=5, look={"fill": "dark", "weight": 1.1, "glow": 0.35},
    label="Quick-release buckle", basis=["deploy-requirement"])
strap = [[PX1 + 0.017, TOP + 0.004, 0.0], [PX1 + 0.05, TOP + 0.002, 0.02], [PX1 + 0.08, TOP + 0.001, 0.05],
         [PX1 + 0.10, TOP + 0.001, 0.09]]
curve("pouch-strap", strap, role="detail", stage=5, look={"weight": 0.9, "alpha": 0.7}, label="Retention strap")

# D22: no rest under the head: the head is carried by the neck on its cradle, Face B ends in open air

# dimension lines on the plinth's front edge (ground): assembled length, and the folded bundle
yd = TOP + 0.001
for tag, x0, x1, zd, fact, lab in [
        ("assembled", X_END - 0.006, 0.047, 0.118, "assembled-length", "Assembled length"),
        ("folded", X_A - 0.048, 2 * X_A - X_B + 0.048, 0.094, "folded-length", "Folded length")]:
    curve("dim-" + tag, [[x0, yd, zd], [x1, yd, zd]], role="ground", stage=7, smooth=False,
          look={"weight": 0.7, "alpha": 0.6, "line": "dashed"}, label=lab, basis=[fact])
    for k, x in enumerate([x0, x1]):
        curve("dim-" + tag + "-tick-" + str(k), [[x, yd, zd - 0.01], [x, yd, zd + 0.01]], role="ground", stage=7,
              smooth=False, look={"weight": 0.8, "alpha": 0.7}, label=lab + " tick")

# ---------------- head (fixed) ----------------
HB = ["head-mass", "head-length", "head-diameter"]
R_HEAD = 0.0325
add("head-body", "mass", {"type": "lathe", "segments": 48, "meridians": 12, "profile": [
    [0.0, -0.045], [0.0292, -0.045], [0.0330, -0.0415], [0.0330, -0.038], [0.0312, -0.033],
    [0.0312, -0.0335], [0.0346, -0.0305], [0.0364, -0.026], [0.0364, 0.026], [0.0346, 0.0305],
    [0.0312, 0.035], [0.0312, 0.062], [0.0325, 0.066], [0.0325, 0.070], [0.0, 0.070]]},
    (0, H, 0), stage=2, look={"fill": "dark", "weight": 0.5, "alpha": 0.62}, label="Head body (4340 steel)",
    basis=HB + ["head-requirement"], note="Forged round head: 65 mm faces, waisted, with an eye boss around the neck.")
add("face-a-cap", "identity", {"type": "lathe", "segments": 48, "meridians": 12, "profile": [
    [0.0, 0.0], [0.0325, 0.0], [0.0325, 0.006], [0.0285, 0.012], [0.022, 0.0158], [0.012, 0.0172], [0.0, 0.0175]]},
    (0, H + 0.070, 0), stage=4, look=MASS_IDENT, label="Face A: flat, crowned, chamfered", basis=HB + ["target"])
add("face-a-chamfer-ring", "identity", {"type": "torus", "major": 0.0305, "minor": 0.0012, "segments": 48, "sides": 6},
    (0, H + 0.079, 0), stage=4, look={"weight": 1.5, "glow": 0.5}, label="Face A chamfer edge", basis=HB)
for k, (r, y) in enumerate([(0.0205, 0.0859), (0.011, 0.0873)]):
    pts = [[r * math.cos(2 * math.pi * i / 48), H + y, r * math.sin(2 * math.pi * i / 48)] for i in range(48)]
    curve("face-a-crown-" + str(k), pts, stage=5, closed=True, look={"weight": 0.6, "alpha": 0.5},
          label="Face A crown line", basis=HB)
for k, (r, y) in enumerate([(0.0366, -0.026), (0.0366, 0.026), (0.0314, 0.048), (0.0314, -0.036)]):
    add("head-seam-" + str(k), "detail", {"type": "torus", "major": r, "minor": 0.0004, "segments": 48, "sides": 4},
        (0, H + y, 0), stage=5, look={"weight": 0.55, "alpha": 0.4}, label="Head forging line")
# Face B: square blunt pyramid (loft along +Z, turned to point down)
add("face-b-pyramid", "identity", {"type": "loft", "round": 0, "sections": [
    [0.0, 0.0225, -0.0225, 0.0225], [0.0375, 0.011, -0.011, 0.011]]},
    (0, H - 0.045, 0), (90, 0, 0), stage=4, look=MASS_IDENT, label="Face B: blunt pyramid point",
    basis=HB + ["target"])
for k, (dx, dz) in enumerate([(0, 0)]):
    add("carbide-tip-" + str(k), "data", {"type": "sphere", "radius": 0.0040, "lat": 6, "lon": 12},
        (dx, H - 0.0825, dz), stage=6, look={"glow": 0.7, "weight": 0.9}, label="Carbide button", basis=["target"])
for k, (dx, dz) in enumerate([(0.0168, 0), (-0.0168, 0), (0, 0.0168), (0, -0.0168)]):
    add("carbide-facet-" + str(k), "data", {"type": "sphere", "radius": 0.0040, "lat": 6, "lon": 12},
        (dx, H - 0.064, dz), stage=6, look={"glow": 0.65, "weight": 0.9}, label="Carbide button (facet)",
        basis=["target"])
for k, y0 in enumerate([0.022, -0.054]):
    add("tungsten-core-" + str(k), "data", {"type": "cylinder", "radius": 0.0205, "height": 0.032, "segments": 32,
        "rings": 3}, (0, H + y0, 0), stage=6,
        look={"fill": "glass", "glow": 0.45, "weight": 0.8, "line": "dashed"},
        label="Tungsten core slug", basis=["tungsten-core-mass", "mass-limit"],
        note="Core split into two slugs above and below the eye; 2 x 0.75 kg.")
add("eye-cap", "structure", {"type": "cylinder", "radius": 0.014, "height": 0.0115, "segments": 32, "rings": 1},
    (0.047, H, 0), ALONG_NEG_X, stage=3, look=STRUCT, label="Eye retaining cap")
add("eye-cap-bolt", "detail", {"type": "cylinder", "radius": 0.005, "height": 0.003, "segments": 6},
    (0.050, H, 0), ALONG_NEG_X, stage=5, look=DETAIL, label="Cap bolt (hex)")
add("head-nameplate", "identity", {"type": "plane", "size": [0.030, 0.016]},
    (0, H + 0.047, 0.0316), stage=5, look={"weight": 0.9, "alpha": 0.8}, label="Machined name flat",
    certainty="decorative")

for k, sz in enumerate([1, -1]):
    add("cross-pin-" + str(k), "structure", {"type": "cylinder", "radius": 0.0052, "height": 0.003, "segments": 20,
        "rings": 1}, (0, H, sz * 0.0362), (90, 0, 0) if sz > 0 else (-90, 0, 0), stage=5, look={"weight": 1.0},
        label="Eye cross-pin head", basis=HB)
    add("cross-pin-hex-" + str(k), "detail", {"type": "cylinder", "radius": 0.0026, "height": 0.0012, "segments": 6},
        (0, H, sz * 0.0392), (90, 0, 0) if sz > 0 else (-90, 0, 0), stage=5, look=DETAIL, label="Pin hex socket")

# ---------------- neck (fixed): Ti-6Al-4V with steel overstrike sleeve ----------------
NB = ["neck-length", "neck-requirement"]
add("neck-tube", "mass", {"type": "cylinder", "radius": 0.0175, "height": 0.034 - X_A, "segments": 32, "rings": 4},
    (0.034, H, 0), ALONG_NEG_X, stage=2, look=MASS, label="Neck (Ti-6Al-4V, fixed)", basis=NB)
add("head-bolster", "structure", {"type": "lathe", "segments": 40, "meridians": 8, "profile": [
    [0.0, 0.0], [0.0265, 0.0], [0.0258, 0.004], [0.0225, 0.010], [0.0212, 0.013], [0.0, 0.013]]},
    (-0.0335, H, 0), ALONG_NEG_X, stage=3, look=STRUCT, label="Head bolster", basis=NB)
add("overstrike-sleeve", "structure", {"type": "lathe", "segments": 40, "meridians": 8, "profile": [
    [0.0, 0.0], [0.0212, 0.0], [0.0212, 0.092], [0.0195, 0.104], [0.0178, 0.108], [0.0, 0.108]]},
    (-0.0465, H, 0), ALONG_NEG_X, stage=3, look=STRUCT, label="Steel overstrike sleeve", basis=NB)
for k in range(5):
    add("sleeve-groove-" + str(k), "detail", {"type": "torus", "major": 0.0214, "minor": 0.0006, "segments": 32,
        "sides": 4}, (-0.057 - 0.018 * k, H, 0), (0, 0, 90), stage=5, look=DETAIL, label="Sleeve groove")
arc = [[round(r * math.sin(math.radians(a)), 5), round(r * math.cos(math.radians(a)), 5)]
       for r, rng in [(0.0244, range(-72, 73, 8)), (0.0213, range(72, -73, -8))] for a in rng]
add("sleeve-wear-plate", "structure", {"type": "extrude", "profile": arc, "height": 0.07, "axis": "x"},
    (-0.135, H, 0), stage=4, look={"fill": "dark", "weight": 0.9, "alpha": 0.8}, label="Steel wear plate (overstrike)",
    basis=NB)
for k, x in enumerate([-0.075, -0.125]):
    add("wear-plate-rivet-" + str(k), "detail", {"type": "sphere", "radius": 0.0022, "lat": 4, "lon": 8},
        (x, H + 0.0244, 0), stage=5, look=DETAIL, label="Wear plate rivet")
add("cable-anchor", "structure", {"type": "cylinder", "radius": 0.0075, "height": 0.022, "segments": 16},
    (-0.055, H, 0), ALONG_NEG_X, stage=3, look={"line": "dashed", "weight": 0.7, "alpha": 0.6},
    label="Cable anchor (inside neck)", basis=["cable"])
# joint A female collar on the neck end
add("collar-a", "identity", {"type": "lathe", "segments": 40, "meridians": 6, "profile": [
    [0.0, 0.0], [0.0198, 0.0], [0.0215, 0.004], [0.0215, 0.031], [0.0205, 0.036], [0.0, 0.036]]},
    (X_A + 0.036, H, 0), ALONG_NEG_X, stage=4, look=MASS_IDENT, label="Joint A collar (female tri-lobe)",
    basis=["joint-engagement", "joint-requirement"])
curve("cable-neck", [[-0.066, H, 0], [X_A, H, 0]], role="data", stage=6, smooth=False,
      look={"weight": 0.8, "alpha": 0.75, "line": "dashed", "glow": 0.5}, label="Internal steel cable",
      basis=["cable"])


# ---------------- tri-lobe male plug ----------------
def trilobe(r0=0.0128, amp=0.0026, n=24):
    return [[round((r0 + amp * math.cos(3 * t)) * math.cos(t), 5), round((r0 + amp * math.cos(3 * t)) * math.sin(t), 5)]
            for t in (2 * math.pi * i / n for i in range(n))]


def segment_joint_plug(tag, x0, group):
    """Male tri-lobe taper and its red unlocked band, from x0 running +X into the next collar."""
    add("plug-" + tag, "identity", {"type": "extrude", "profile": trilobe(), "height": 0.048, "axis": "x"},
        (x0, H, 0), stage=3, group=group, look={"fill": "dark", "weight": 1.3, "alpha": 0.95, "glow": 0.45},
        label="Tri-lobe taper plug " + tag.upper(), basis=["joint-engagement", "joint-requirement"])
    # three lobe crests, tapering about 3 degrees toward the tip, and the tri-lobe outline of the end face
    for k in range(3):
        t = 2 * math.pi * k / 3
        r_base, r_tip = 0.0128 + 0.0026 + 0.0003, 0.0128 + 0.0026 - 0.0022
        curve("plug-" + tag + "-crest-" + str(k), [[x0 + 0.017, H + r_base * math.sin(t), r_base * math.cos(t)],
              [x0 + 0.048, H + r_tip * math.sin(t), r_tip * math.cos(t)]], role="identity", stage=4, group=group,
              smooth=False, look={"weight": 1.5, "glow": 0.5}, label="Tri-lobe crest", basis=["joint-requirement"])
    face = [[x0 + 0.0482, H + q[1] * 0.86, q[0] * 0.86] for q in trilobe(n=48)]
    curve("plug-" + tag + "-face", face, role="identity", stage=4, group=group, closed=True,
          look={"weight": 1.6, "glow": 0.55}, label="Tri-lobe end face", basis=["joint-requirement"])
    add("red-band-" + tag, "identity", {"type": "cylinder", "radius": 0.0153, "height": 0.007, "segments": 32},
        (x0 + 0.010, H, 0), ALONG_POS_X, stage=4, group=group,
        look={"glow": 0.5, "weight": 1.0, "alpha": 0.6, "color": "#e0322b"}, label="Red unlocked band " + tag.upper(),
        basis=["joint-requirement"], note="Visible only when the joint is not fully seated.")


def socket_outline(pid, x, group):
    face = [[x, H + q[1] * 1.04, q[0] * 1.04] for q in trilobe(n=48)]
    curve(pid, face, role="identity", stage=4, group=group, closed=True, look={"weight": 1.4, "glow": 0.5},
          label="Tri-lobe socket mouth", basis=["joint-requirement"])


def latch(tag, x, group):
    """Spring latch pawl in a recessed housing on top of a collar: press button, hinge pin, coil spring."""
    y0 = H + 0.0212
    add("latch-" + tag, "identity", {"type": "box", "size": [0.018, 0.0016, 0.010], "anchor": "base"},
        (x, y0 - 0.0006, 0), stage=5, group=group, look={"fill": "dark", "weight": 1.0}, label="Latch housing " + tag.upper(),
        basis=["joint-requirement"])
    add("latch-" + tag + "-button", "identity", {"type": "sphere", "radii": [0.0042, 0.0022, 0.0034], "lat": 6,
        "lon": 14}, (x + 0.003, y0 + 0.0010, 0), stage=5, group=group, look={"weight": 1.2, "glow": 0.5},
        label="Latch press button " + tag.upper(), basis=["joint-requirement"])
    add("latch-" + tag + "-pin", "detail", {"type": "cylinder", "radius": 0.0011, "height": 0.012, "segments": 8},
        (x - 0.0065, y0 + 0.0008, -0.006), (90, 0, 0), stage=5, group=group, look={"weight": 0.8},
        label="Latch hinge pin")
    pts = []
    for i in range(61):
        a = 2 * math.pi * 5 * i / 60
        pts.append([x - 0.004 + 0.008 * i / 60, y0 + 0.0009 + 0.0011 * math.cos(a), 0.0011 * math.sin(a)])
    curve("latch-" + tag + "-spring", pts, role="detail", stage=5, group=group, look={"weight": 0.6, "alpha": 0.7},
          label="Latch coil spring")


def helices(tag, x0, x1, r, group, turns=3.0):
    n = 90
    for k, hand in enumerate([1, -1]):
        pts = []
        for i in range(n + 1):
            f = i / n
            a = hand * 2 * math.pi * turns * f
            pts.append([x0 + (x1 - x0) * f, H + r * math.cos(a), r * math.sin(a)])
        curve("weave-" + tag + "-" + str(k), pts, stage=5, group=group, look={"weight": 0.55, "alpha": 0.42},
              label="Carbon weave line")


latch("a", X_A + 0.018, None)
socket_outline("socket-a-mouth", X_A - 0.0003, None)

# ---------------- segment 1 (carbon / glass) ----------------
SB = ["segment-length", "segment-od", "carry-requirement"]
segment_joint_plug("a", X_A, "seg1")
add("segment-1-tube", "mass", {"type": "cylinder", "radius": 0.017, "height": 0.265, "segments": 32, "rings": 6},
    (X_A, H, 0), ALONG_NEG_X, stage=3, group="seg1", look=MASS, label="Segment 1 (carbon, glass outer)", basis=SB + ["mass-limit"])
helices("s1", X_A - 0.006, X_B + 0.038, 0.0173, "seg1", turns=12.0)
# D9: axial carbon tows between the helices, so the middle segment reads as a wound composite tube
for k in range(6):
    ang = 2 * math.pi * k / 6 + math.pi / 6
    curve("tow-s1-" + str(k), [[X_A - 0.010, H + 0.0174 * math.cos(ang), 0.0174 * math.sin(ang)],
          [X_B + 0.042, H + 0.0174 * math.cos(ang), 0.0174 * math.sin(ang)]], stage=5, group="seg1", smooth=False,
          look={"weight": 0.5, "alpha": 0.35}, label="Carbon tow line")
for k, x in enumerate([X_A - 0.008, X_B + 0.040]):
    add("ferrule-s1-" + str(k), "structure", {"type": "lathe", "segments": 32, "meridians": 6, "profile": [
        [0.0, 0.0], [0.0181, 0.0], [0.0181, 0.006], [0.0172, 0.0085], [0.0, 0.0085]]},
        (x, H, 0), ALONG_NEG_X if k == 0 else ALONG_POS_X, stage=4, group="seg1", look=STRUCT,
        label="Segment ferrule", basis=SB)
for k, x in enumerate([-0.392, -0.399]):
    add("id-band-s1-" + str(k), "detail", {"type": "torus", "major": 0.0174, "minor": 0.0004, "segments": 32,
        "sides": 4}, (x, H, 0), (0, 0, 90), stage=5, group="seg1", look={"weight": 0.7, "alpha": 0.6},
        label="Etched segment ID band")
add("collar-b", "identity", {"type": "lathe", "segments": 40, "meridians": 6, "profile": [
    [0.0, 0.0], [0.0198, 0.0], [0.0212, 0.004], [0.0212, 0.031], [0.0185, 0.036], [0.0, 0.036]]},
    (X_B, H, 0), ALONG_POS_X, stage=4, group="seg1", look=MASS_IDENT, label="Joint B collar (female tri-lobe)",
    basis=["joint-engagement", "joint-requirement"])
latch("b", X_B + 0.018, "seg1")
socket_outline("socket-b-mouth", X_B + 0.0003, "seg1")
curve("cable-seg1", [[X_A, H, 0], [X_B, H, 0]], role="data", stage=6, group="seg1", smooth=False,
      look={"weight": 0.8, "alpha": 0.75, "line": "dashed", "glow": 0.5}, label="Internal steel cable",
      basis=["cable"])

# ---------------- segment 2: grip, choke-up, pommel, cam lever ----------------
segment_joint_plug("b", X_B, "seg2")
add("segment-2-tube", "mass", {"type": "cylinder", "radius": 0.017, "height": 0.27, "segments": 32, "rings": 2},
    (X_B, H, 0), ALONG_NEG_X, stage=3, group="seg2", look=MASS, label="Segment 2 core tube", basis=SB + ["mass-limit"])
add("choke-up-zone", "structure", {"type": "cylinder", "radius": 0.0186, "height": 0.042, "segments": 32, "rings": 9,
    "ribs": 16}, (X_B - 0.036, H, 0), ALONG_NEG_X, stage=3, group="seg2", look=STRUCT,
    label="Choke-up zone (knurled)", basis=["carry-requirement"])
add("grip-sleeve", "mass", {"type": "lathe", "segments": 40, "meridians": 10, "profile": [
    [0.0, 0.0], [0.0188, 0.0], [0.0198, 0.03], [0.0206, 0.09], [0.0201, 0.15], [0.0196, 0.172], [0.0, 0.172]]},
    (X_B - 0.082, H, 0), ALONG_NEG_X, stage=3, group="seg2", look={"fill": "dark", "weight": 0.55, "alpha": 0.7},
    label="Anti-slip grip", basis=["carry-requirement"])
add("grip-ring", "detail", {"type": "torus", "major": 0.0203, "minor": 0.0009, "segments": 32, "sides": 4},
    (X_B - 0.094, H, 0), (0, 0, 90), stage=5, group="seg2", look={"weight": 0.6, "alpha": 0.5},
    label="Grip rib", repeat={"count": 12, "step": {"at": [-0.0125, 0, 0]}})
add("pommel", "identity", {"type": "lathe", "segments": 40, "meridians": 10, "profile": [
    [0.0, 0.0], [0.0196, 0.0], [0.0212, 0.012], [0.0248, 0.026], [0.0278, 0.037], [0.0282, 0.043],
    [0.0255, 0.0505], [0.0, 0.0505]]},
    (X_END + 0.0505, H, 0), ALONG_NEG_X, stage=4, group="seg2", look=MASS_IDENT, label="Flared pommel",
    basis=["carry-requirement"])
add("sling-swivel", "detail", {"type": "torus", "major": 0.007, "minor": 0.0014, "segments": 20, "sides": 6},
    (X_END + 0.016, H - 0.0285, 0), (90, 0, 0), stage=5, group="seg2", look={"weight": 0.7, "alpha": 0.6},
    label="Sling swivel (QD)", basis=["carry-requirement"])
curve("cable-seg2", [[X_B, H, 0], [X_END + 0.004, H, 0]], role="data", stage=6, group="seg2", smooth=False,
      look={"weight": 0.8, "alpha": 0.75, "line": "dashed", "glow": 0.5}, label="Internal steel cable",
      basis=["cable"])
# D3 / D25: the over-centre cam lever is a long curved blade (about 1.2x the pommel diameter) lying flush in
# a slot along the top of the pommel flare and grip when locked, with a raised finger tab at its free end. It
# pivots on a cross pin at the butt; the eccentric cam discs beside the pin pull the cable anchor tight.
POM = [(-0.03, 0.0201), (0.0, 0.0198), (0.012, 0.0212), (0.026, 0.0248), (0.037, 0.0278), (0.043, 0.0282),
       (0.0505, 0.0255)]


def pommel_r(yp):
    for (y0, r0), (y1, r1) in zip(POM, POM[1:]):
        if y0 <= yp <= y1:
            return r0 + (r1 - r0) * (yp - y0) / (y1 - y0)
    return POM[-1][1]


def px(yp):
    return X_END + 0.0505 - yp


outer, inner = [], []
N_L = 18
for i in range(N_L + 1):
    yp = -0.022 + (0.0478 + 0.022) * i / N_L
    tab = 0.005 if i <= 1 else 0.0                # finger tab at the free end
    outer.append([round(px(yp), 5), round(H + pommel_r(yp) + 0.0022 + tab, 5)])
    inner.append([round(px(yp), 5), round(H + pommel_r(yp) - 0.0031, 5)])
lever_profile = outer + inner[::-1]
add("cam-lever", "identity", {"type": "extrude", "profile": lever_profile, "height": 0.015, "axis": "z"},
    (0, 0, -0.0075), stage=4, group="lever", look={"fill": "dark", "weight": 2.0, "glow": 0.45},
    label="Over-centre cam lever (curved blade)", basis=["cable", "deploy-requirement"])
for k, z0 in enumerate([0.0066, -0.0101]):
    add("cam-lobe-" + str(k), "identity", {"type": "cylinder", "radius": 0.0056, "height": 0.0035, "segments": 24,
        "ribs": 4}, (LEVER_PIVOT_OPEN[0] + 0.0022, LEVER_PIVOT_OPEN[1] - 0.0012, z0), (90, 0, 0), stage=5,
        group="lever", look={"weight": 1.3, "glow": 0.45}, label="Eccentric cam disc", basis=["cable"])
add("cam-pin", "identity", {"type": "cylinder", "radius": 0.0019, "height": 0.028, "segments": 12},
    (LEVER_PIVOT_OPEN[0], LEVER_PIVOT_OPEN[1], -0.014), (90, 0, 0), stage=5, group="seg2",
    look={"weight": 1.3, "glow": 0.45}, label="Lever pivot pin", basis=["deploy-requirement"])
for k, zs in enumerate([-0.0072, 0.0072]):
    pts = []
    for i in range(19):
        yp = -0.024 + (0.0485 + 0.024) * i / 18
        r = pommel_r(yp) + 0.0003
        ang = math.asin(zs / r)
        pts.append([px(yp), H + r * math.cos(ang), zs])
    curve("lever-slot-" + str(k), pts, role="detail", stage=5, group="seg2", look={"weight": 0.9, "alpha": 0.75},
          label="Lever slot edge")

# ---------------------------------------------------------------- articulations
seg1_ids = [k for k, g in GROUP.items() if g == "seg1"]
seg2_ids = [k for k, g in GROUP.items() if g in ("seg2", "lever")]
lever_ids = [k for k, g in GROUP.items() if g == "lever"]
lev_pivot_closed = B.point(A.point(LEVER_PIVOT_OPEN))
lev_axis_closed = mat_vec(B.m, mat_vec(A.m, [0, 0, -1]))
articulations = [
    {"id": "unfold-joint-a", "type": "hinge", "parts": seg1_ids + seg2_ids, "axis": A.axis, "pivot": r3(A.pivot),
     "amount": 180, "order": 0},
    {"id": "unfold-joint-b", "type": "hinge", "parts": seg2_ids, "axis": B.axis, "pivot": r3(B.pivot),
     "amount": 180, "order": 1},
    {"id": "cam-lever-lock", "type": "hinge", "parts": lever_ids, "axis": r3(lev_axis_closed),
     "pivot": r3(lev_pivot_closed), "amount": LEVER_SWING, "order": 2},
]

# ---------------------------------------------------------------- facts
facts = [
    {"key": "designation", "value": "P-5 MODULAR BREACHING HAMMER", "certainty": "decorative",
     "note": "Working name for the concept."},
    {"key": "tagline", "value": "ORIGINAL DESIGN · FOLDS FOR CARRY · LOCKS RIGID FOR THE STRIKE",
     "certainty": "decorative"},
    {"key": "head-requirement", "value": "Sledgehammer with a 5 kg head", "certainty": "user_supplied",
     "source": "request", "requirement": True},
    {"key": "head-mass", "value": 5.0, "unit": "kg", "certainty": "user_supplied", "source": "request"},
    {"key": "mass-limit", "value": 6.0, "unit": "kg", "certainty": "user_supplied", "source": "request",
     "requirement": True, "note": "Whole tool may weigh up to 6 kg."},
    {"key": "target", "value": "Breach walls (hollow blocks, concrete) and doors", "certainty": "user_supplied",
     "source": "request", "requirement": True},
    {"key": "carry-requirement", "value": "Comfortable carry for a soldier, folding or modular",
     "certainty": "user_supplied", "source": "request", "requirement": True},
    {"key": "deploy-requirement", "value": "Fast draw: deploys quickly from the carry pose",
     "certainty": "user_supplied", "source": "request", "requirement": True},
    {"key": "neck-requirement", "value": "Keep strike shape and momentum: no joint near the head",
     "certainty": "user_supplied", "source": "request", "requirement": True},
    {"key": "joint-requirement", "value": "Joints that lock rigid and show when they are not seated",
     "certainty": "inferred", "source": "design",
     "note": "Design answer to the request's demand for strength and safety."},
    {"key": "head-length", "value": 0.175, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "head-diameter", "value": 0.065, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "tungsten-core-mass", "value": 1.5, "unit": "kg", "certainty": "inferred", "source": "design",
     "note": "Dense core shortens the head for the same 5 kg."},
    {"key": "neck-length", "value": 0.25, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "segment-length", "value": 0.30, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "segment-od", "value": 0.034, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "joint-engagement", "value": 0.048, "unit": "m", "certainty": "inferred", "source": "design"},
    {"key": "cable", "value": "4 mm steel cable, 3-5 kN preload from the cam lever", "certainty": "inferred",
     "source": "design"},
    {"key": "folded-length", "value": 0.40, "unit": "m", "certainty": "inferred", "source": "design",
     "note": "Measured on this construct: plug tip to plug tip of the carry bundle."},
    {"key": "assembled-length", "value": 0.88, "unit": "m", "certainty": "inferred", "source": "design",
     "note": "Measured on this construct, head face to cam lever."},
    {"key": "total-mass", "value": 5.9, "unit": "kg", "certainty": "inferred", "source": "design",
     "note": "Estimate from the parts list; under the 6 kg limit."},
]

sources = [
    {"id": "request", "kind": "user_request", "title": "The user's request (Hebrew), with follow-up answers",
     "rights": "user_private",
     "ref": "A collapsible or modular 5 kg breaching sledgehammer for soldiers; up to 6 kg in all; blocks and "
            "concrete; comfortable carry, fast draw; cheap first version, premium final product."},
    {"id": "design", "kind": "generated", "title": "Concept engineering in this conversation", "rights": "synthetic",
     "ref": "Materials, joints and load estimates worked out for this concept; not tested hardware."},
]

labels = [
    {"id": "plate-title", "part": "plinth-plate", "face": "front", "field": "designation", "role": "title",
     "region": [0.03, 0.08, 0.97, 0.55], "align": "center"},
    {"id": "plate-tagline", "part": "plinth-plate", "face": "front", "field": "tagline", "role": "meta",
     "region": [0.03, 0.6, 0.97, 0.94], "align": "center"},
    {"id": "nameplate-mark", "part": "head-nameplate", "face": "front", "field": "head-mass", "role": "meta",
     "region": [0.08, 0.15, 0.92, 0.85], "align": "center"},
]

annotations = [
    # the labelled hero shows the deployed hammer: offsets are laid out for the open pose
    {"id": "n-face-a", "text": "Face A: flat, crowned", "part": "face-a-cap", "offset": [0, 0.002, 0]},
    {"id": "n-face-b", "text": "Face B: pyramid + carbide", "part": "carbide-tip-0", "offset": [0, 0.002, 0]},
    {"id": "n-neck", "text": "Fixed Ti neck", "part": "overstrike-sleeve",
     "offset": [0, 0.002, 0]},
    {"id": "n-joint", "text": "Tri-lobe taper joint + latch", "part": "collar-a", "offset": [0, 0.002, 0]},
    {"id": "n-lever", "text": "Cam lever tensions the cable", "part": "cam-lever", "offset": [0, 0.002, 0]},
    {"id": "n-grip", "text": "Anti-slip grip, choke-up zone", "part": "grip-sleeve", "offset": [0, 0.002, 0]},
]

scene = {
    "format": "construct-scene", "version": 2,
    "id": "p5-modular-breaching-hammer",
    "title": "P-5 Modular Breaching Hammer · premium concept",
    "subject": {"category": "machine", "accuracy": "original", "synthetic": False,
                "summary": "An original design for a 5 kg breaching sledgehammer that folds into a compact carry "
                           "bundle and deploys in seconds: fixed titanium neck under a steel and tungsten head, "
                           "two carbon segments on tri-lobe taper joints, tensioned by an internal cable and an "
                           "over-centre cam lever in the pommel."},
    "units": "m", "seed": 5,
    "sources": sources, "facts": facts, "assets": [],
    "parts": parts, "articulations": articulations, "labels": labels,
    "anchors": {"front": {"part": "plinth-plate", "face": "front"}, "grip": {"part": "grip-sleeve"},
                "base": {"point": [0, 0, 0], "up": [0, 1, 0]}},
    "annotations": annotations,
    "presentation": {
        "framing": {"yaw": 14, "pitch": 16, "fit": 1.0},
        "views": [
            {"id": "open", "label": "Deployed and locked", "yaw": 18, "pitch": 14, "distance": 1.0},
            {"id": "head", "label": "Strike head: Face A and Face B", "yaw": 38, "pitch": 8, "distance": 2.6,
             "target": "head-body"},
            {"id": "joint", "label": "Joint B unseated in the bundle", "yaw": 68, "pitch": 18,
             "distance": 5.0, "target": "eye-cap"},
            {"id": "pommel", "label": "Pommel and cam lever (unlocked)", "yaw": -55, "pitch": 20,
             "distance": 3.6, "target": "collar-a"},
        ],
        "still_pose": "closed",
        "atmosphere": {"haze": 0.35, "scanlines": True, "vignette": True, "grid": True, "projector": False,
                       "motes": 0.25},
        "occlusion": "xray", "certainty_style": "subtle", "float": 0,
    },
    "animation": {
        "assembly": {"style": "ceremony", "seconds": 8, "interference": True},
        "idle": {"life": "calm", "events": ["scan", "sweep", "shimmer"], "cadence": [9, 17], "strength": 0.35},
        "camera": {"drift": 3, "breathe": 0.015, "tour": [
            {"view": "head", "at": 18, "fly": 3.5},
            {"view": "joint", "at": 27, "fly": 3.5},
            {"view": "pommel", "at": 36, "fly": 3.5},
            {"view": "hero", "at": 45, "fly": 4.5}]},
        "reduced_motion": "still",
    },
    "authoring": {
        "tier": "masterpiece", "research": "skipped", "sources": ["request"], "review_rounds": 7,
        "outcome": "limit", "next": [
            "Show the internal cable as U-loops between the fold ends in the folded bundle (needs pose-only visibility)",
            "Pack the folded tubes into a tight parallel triangle against the head",
            "Slim the overstrike sleeve and close the gap to the head; stagger the build so it assembles piece by piece",
            "Fill the carry pouch to the bundle's depth and give it contents"],
        "identity": [
            {"feature": "Heavy round strike head: flat crowned Face A, blunt pyramid Face B with carbide buttons",
             "parts": ["head-body", "face-a-cap", "face-a-chamfer-ring", "face-b-pyramid", "carbide-tip-0"]},
            {"feature": "Fixed titanium neck with a steel overstrike sleeve: no joint near the head",
             "parts": ["neck-tube", "overstrike-sleeve", "head-bolster"]},
            {"feature": "Two carbon segments on tri-lobe taper joints with spring latches and red unlocked bands",
             "parts": ["segment-1-tube", "segment-2-tube", "collar-a", "collar-b", "plug-a", "plug-b",
                       "red-band-a", "red-band-b"]},
            {"feature": "Folds into a compact bundle and deploys: internal cable, cam lever in the flared pommel",
             "parts": ["pommel", "cam-lever", "cam-lobe-0", "cam-pin", "cable-neck", "cable-seg1", "cable-seg2"]},
        ],
    },
}

COLORS = [("red-band", "#c62828"), ("segment-1-tube", "#1c1e21"), ("segment-2-tube", "#1c1e21"),
          ("plug-", "#5a5e66"), ("collar-", "#8c9096"), ("latch-", "#8c9096"), ("neck-tube", "#8c9096"),
          ("overstrike-sleeve", "#4b4f55"), ("sleeve-wear-plate", "#5c6068"), ("cross-pin", "#6a6e75"), ("head-bolster", "#4b4f55"), ("head-body", "#4b4f55"),
          ("face-b-pyramid", "#4b4f55"), ("face-a-cap", "#a9adb2"), ("eye-cap", "#6a6e75"),
          ("choke-up-zone", "#303236"), ("grip-sleeve", "#262626"), ("grip-ring", "#262626"),
          ("pommel", "#3a4a5a"), ("cam-", "#3a4a5a"), ("cam-lever", "#d9822b"), ("cam-lobe", "#b8641c"), ("carbide-", "#6f6f73"), ("tungsten-core", "#9a9aa2"),
          ("sling-swivel", "#5a5e66"), ("cradle-", "#3a3d43"), ("head-rest-pad", "#3a3d43"),
          ("plinth-plate", "#8c9096")]
for p in parts:
    for pre, col in COLORS:
        if p["id"].startswith(pre) and p["shape"]["type"] != "curve":
            p.setdefault("look", {})
            p["look"] = dict(p["look"], color=col)
            break

out = Path(__file__).parent / "run-7c2e" / "scene.json"
out.write_text(json.dumps(scene, indent=1, ensure_ascii=False))
print("wrote", out, len(parts), "parts")

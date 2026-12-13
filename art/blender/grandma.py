"""Rosie, seated, built from sculpted primitives. Exports grandma.glb. With --style nainai: 奶奶 (docs/17).

Run:  blender -b --factory-startup --python grandma.py -- <out.glb> [preview.png] [--style nainai]

奶奶 is the same seated body, dressed as a Shanghai grandmother in the 1990s-2020s: a navy padded jacket (棉袄)
closed down the front with knotted frog buttons (盘扣) and a stand collar, dark trousers, black cloth shoes with
white soles (布鞋), short permed grey hair (no bun), a camel wool blanket on her knees, and green tea in a glass.
Copied from the Godot edition (grandma-wifi-godot/art/blender/grandma.py); Rosie's build is unchanged.

Proportions follow docs/art-references.md section 1 (the shared conventions of stylized grandma
models): head height H = 0.32 m, about 4 heads tall, bottom-heavy face with full cheeks and jowls,
big thin round glasses, a silver curly hair cloud with a bun, hunched rounded shoulders, a pear-shaped
torso, knees together under a lap blanket.

Local frame: she faces -Y, the seat surface is z = 0, her feet rest on z = -0.5.
Named pivots that Godot animates (scripts/grandma.gd):
  Torso (breathing, leaning)  > Head (nods, turns, dozing)  > EyelidL/R (blinks), MouthOpen (talking), Brows
  ArmR > ForearmR > HandR > Teacup > TeaLevel (the tea level is her stamina)
  ArmL > ForearmL (gestures)
"""
import math
import random
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))
from lib import *  # noqa
import bmesh
from mathutils import Vector

random.seed(3)
reset()
NAINAI = "--style" in sys.argv and sys.argv[sys.argv.index("--style") + 1] == "nainai"
if NAINAI:
    # Phones (12-13): small round parts with fewer segments. At her size on a phone a 16x10 eye or button looks the
    # same as a 32x16 one, and she drops from ~105k triangles to well under 80k.
    _sphere, _torus = sphere, torus

    def sphere(name, r, *a, **k):
        if r < 0.03:
            k.setdefault("seg", 16)
            k.setdefault("rings", 10)
        return _sphere(name, r, *a, **k)

    def torus(name, R_, r_, *a, **k):
        k.setdefault("seg", 28)
        k.setdefault("rseg", 10)
        return _torus(name, R_, r_, *a, **k)
R = math.radians

H = 0.32          # head height, crown to chin
W = 0.88 * H      # head width

M = dict(
    skin=mat("skin", (0.95, 0.79, 0.66), 0.55),
    blush=mat("skin_blush", (0.91, 0.60, 0.55), 0.6),
    hair=mat("hair_silver", (0.85, 0.85, 0.87), 0.5),
    cardigan=mat("knit_lilac", (0.61, 0.50, 0.72), 0.95),
    blouse=mat("fabric_blouse", (0.96, 0.94, 0.9), 0.75),
    skirt=mat("fabric_skirt", (0.33, 0.36, 0.48), 0.9),
    blanket=mat("knit_granny", (0.85, 0.55, 0.3), 0.95),
    stocking=mat("stocking", (0.80, 0.64, 0.55), 0.6),
    slipper=mat("slipper_pink", (0.92, 0.6, 0.66), 0.95),
    pearl=mat("pearl", (0.96, 0.94, 0.9), 0.15),
    eye=mat("eye_white", (0.97, 0.97, 0.95), 0.1),
    iris=mat("iris", (0.30, 0.42, 0.55), 0.1),
    pupil=mat("pupil", (0.02, 0.02, 0.02), 0.05),
    lip=mat("lip", (0.70, 0.33, 0.36), 0.45),
    mouth=mat("mouth_inside", (0.35, 0.08, 0.1), 0.6),
    teeth=mat("teeth", (0.97, 0.96, 0.92), 0.2),
    gold=mat("gold", (1.0, 0.78, 0.34), 0.2, 1.0),
    glass=mat("glass", (0.85, 0.92, 0.95), 0.03),
    ceramic=mat("ceramic_white", (0.95, 0.94, 0.90), 0.15),
    rose=mat("ceramic_rose", (0.85, 0.45, 0.5), 0.2),
    tea=mat("tea", (0.45, 0.22, 0.08), 0.05),
    button=mat("button_pearl", (0.95, 0.92, 0.85), 0.2),
    brow=mat("brow", (0.80, 0.80, 0.82), 0.6),
)
if NAINAI:
    M.update(
        # 12-13, from play: "not as cute and kind as Rosie". Soft silver perm, a wine-rose knitted cardigan over a cream
        # blouse, pearl studs and a jade bangle, thin gold-wire glasses: a well-kept Shanghai grandma at home.
        hair=mat("hair_silver_cn", (0.80, 0.77, 0.73), 0.5),
        cardigan=mat("knit_rose_cn", (0.55, 0.19, 0.25), 0.95),
        blouse=mat("fabric_blouse", (0.96, 0.94, 0.9), 0.75),
        skirt=mat("fabric_trousers", (0.24, 0.22, 0.24), 0.9),
        stocking=mat("fabric_trousers", (0.24, 0.22, 0.24), 0.9),
        jade=mat("jade", (0.30, 0.72, 0.47), 0.12),
        hair_dark=mat("hair_grey", (0.55, 0.55, 0.57), 0.5),
        slipper=mat("cloth_shoe", (0.05, 0.05, 0.05), 0.95),
        blanket=mat("knit_camel", (0.70, 0.52, 0.34), 0.95),
        knot=mat("frog_knot", (0.10, 0.12, 0.22), 0.7),
        sole=mat("sole_white", (0.92, 0.9, 0.85), 0.8),
        cupglass=mat("glass_cup", (0.9, 0.96, 0.94), 0.05),
        tea=mat("tea_green", (0.6, 0.55, 0.2), 0.05),
        leaf=mat("tea_leaf", (0.35, 0.45, 0.15), 0.5),
        # 12-12, from play: "her face doesn't look Chinese". Warmer skin, dark brown eyes, grey brows, a quieter lip,
        # tortoiseshell reading glasses instead of gold.
        skin=mat("skin_cn", (0.95, 0.80, 0.66), 0.55),
        blush=mat("skin_blush_cn", (0.93, 0.58, 0.54), 0.6),
        iris=mat("iris_brown", (0.16, 0.10, 0.07), 0.1),
        brow=mat("brow_grey", (0.42, 0.41, 0.40), 0.6),
        lip=mat("lip_cn", (0.76, 0.40, 0.40), 0.45),
        frame=mat("gold", (1.0, 0.78, 0.34), 0.2, 1.0),
    )


def link_mesh(name, bm, material, parent, loc=(0, 0, 0), smooth=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.data.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return o


def bump(d, c, width, amp):
    c = Vector(c).normalized()
    return amp * math.exp(-((d - c).length / width) ** 2)


ROOT = empty("Grandma")

# ---------------------------------------------------------------- lower body (static)
BODY = empty("Body", (0, 0, 0), ROOT)
sphere("Hips", 0.22, (0, 0.07, 0.1), M["skirt"], BODY, scale=(1.1, 0.85, 0.55))
for s in (-1, 1):
    tube("Thigh", [(s * 0.085, 0.07, 0.09), (s * 0.075, -0.12, 0.09), (s * 0.066, -0.28, 0.085)], (0.088, 0.068),
         M["skirt"], BODY, rseg=16)
    sphere("Knee", 0.066, (s * 0.066, -0.29, 0.075), M["skirt"], BODY)
    tube("Shin", [(s * 0.066, -0.31, 0.02), (s * 0.07, -0.33, -0.2), (s * 0.072, -0.32, -0.42)], (0.05, 0.034),
         M["stocking"], BODY, rseg=14)
    if NAINAI:
        # black cloth shoes (布鞋): a low rounded upper on a thick white sole
        cushion("Shoe", (0.085, 0.2, 0.05), (s * 0.075, -0.39, -0.452), M["slipper"], BODY, puff=0.5, levels=1)  # low: barely seen
        box("ShoeSole", (0.09, 0.205, 0.018), (s * 0.075, -0.39, -0.482), M["sole"], BODY, bev=0.008)
    else:
        # fluffy slippers (0.6 H long) with a pompom
        cushion("Slipper", (0.095, 0.19, 0.07), (s * 0.075, -0.385, -0.462), M["slipper"], BODY, puff=0.6)
        sphere("Pompom", 0.028, (s * 0.075, -0.47, -0.43), M["slipper"], BODY)

# Lap blanket: 1.4 H wide, over the knees, draped to mid-shin
bm = bmesh.new()
nu, nv = 20, 28
BW = 1.4 * H if not NAINAI else 1.12 * H
rows = []
for j in range(nv + 1):
    v = j / nv
    row = []
    for i in range(nu + 1):
        u = i / nu
        x = (u - 0.5) * BW
        if v < 0.45:
            t = v / 0.45
            y = (0.04 - t * 0.33) if not NAINAI else (-0.12 - t * 0.17)
            z = 0.168 - 0.01 * t
        elif v < 0.62:
            t = (v - 0.45) / 0.17
            a = t * math.pi / 2
            y = -0.29 - math.sin(a) * 0.08
            z = 0.158 - (1 - math.cos(a)) * 0.08
        else:
            t = (v - 0.62) / 0.38
            y = -0.37 - 0.03 * t
            z = 0.078 - t * (0.33 if not NAINAI else 0.2)  # 奶奶's stops at her shins
        dip = 0.02 * math.exp(-((x / 0.04) ** 2)) * min(1.0, v / 0.2)
        side = max(0.0, abs(x) - (0.16 if not NAINAI else 0.13))
        droop = (side / 0.07) ** 1.5 * 0.09 if v < 0.62 else 0
        wave = 0.007 * math.sin(u * 15 + v * 3) * (v > 0.62)
        row.append(bm.verts.new((x, y - wave, z - dip - droop)))
    rows.append(row)
for j in range(nv):
    for i in range(nu):
        bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]))
blanket = link_mesh("LapBlanket", bm, M["blanket"], BODY)
solidify(blanket, 0.016)
if not NAINAI:
    subsurf(blanket, 1)
for i in range(15):
    x = -BW / 2 + 0.01 + i * (BW - 0.02) / 14
    tz = -0.25 if not NAINAI else -0.12  # from the blanket's bottom edge
    tube("BlanketTassel", [(x, -0.405, tz), (x, -0.41, tz - 0.05)], 0.006, M["blanket"], BODY, smooth_path=False)

# ---------------------------------------------------------------- torso (hunched forward)
TORSO = empty("Torso", (0, 0.06, 0.1), ROOT, (R(11), 0, 0))
# pear-shaped body under the blouse; z is torso-local (0 = hips)
body_prof = [(0.0, -0.05), (0.235, -0.05), (0.25, 0.04), (0.228, 0.13), (0.2, 0.2), (0.203, 0.26),
             (0.196, 0.3), (0.165, 0.33), (0.1, 0.352), (0.055, 0.36), (0.0, 0.36)]
chest = lathe("Chest", body_prof, (0, -0.01, 0), M["blouse"], TORSO, seg=40)
chest.scale = (1.0, 0.72, 1.0)
sphere("Bust", 0.09, (0, -0.06, 0.2), M["blouse"], TORSO, scale=(1.7, 0.75, 0.75))
# rounded upper back
sphere("UpperBack", 0.13, (0, 0.085, 0.25), M["cardigan"], TORSO, scale=(1.3, 0.75, 0.85))
for s in (-1, 1):
    sphere("Shoulder", 0.072, (s * 0.175, 0.0, 0.3), M["cardigan"], TORSO, scale=(1.0, 0.95, 0.8))


def shell(name, profile, arc0, arc1, parent, material, loc=(0, 0, 0), scale_y=0.74, seg=44, thick=0.012):
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        ring = []
        for k in range(seg + 1):
            a = arc0 + (arc1 - arc0) * k / seg
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a) * scale_y, z)))
        rings.append(ring)
    for a_, b_ in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a_[k], a_[k + 1], b_[k + 1], b_[k]))
    o = link_mesh(name, bm, material, parent, loc)
    solidify(o, thick)
    subsurf(o, 1)
    return o


# open-front cardigan (hip length); 奶奶's jacket closes down the middle
card_prof = [(0.255, -0.06), (0.262, 0.04), (0.24, 0.13), (0.214, 0.2), (0.216, 0.26), (0.21, 0.3),
             (0.18, 0.333), (0.115, 0.356)]
OPEN = 22 if NAINAI else 26
shell("Cardigan", card_prof, R(-90 + OPEN), R(270 - OPEN), TORSO, M["cardigan"], loc=(0, -0.01, 0))
# the front bands follow the cardigan's open edge
EDGE = R(-90 + OPEN)
for s in (-1, 1):
    pts = []
    for (r, z) in card_prof[:-1]:
        pts.append((s * (r + 0.004) * math.cos(EDGE), (r + 0.004) * math.sin(EDGE) * 0.74 - 0.01, z))
    tube("CardiganBand", pts, 0.014, M["cardigan"], TORSO, rseg=10)
    tube("Pocket", [(s * 0.15, -0.175, 0.02), (s * 0.215, -0.135, 0.02)], 0.008, M["cardigan"], TORSO, rseg=8)
if False:
    # frog buttons (盘扣) across the closed front: a knot on one side, a loop on the other, joined by a cord bar
    def _front_r(z):
        for (r0, z0), (r1, z1) in zip(card_prof, card_prof[1:]):
            if z0 <= z <= z1:
                return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
        return card_prof[-1][0]

    for k in range(5):
        z = 0.02 + k * 0.064
        y = -(_front_r(z) * 0.74) - 0.01 - 0.024
        box("FrogBar", (0.056, 0.01, 0.009), (0, y, z), M["knot"], TORSO, bev=0.004)
        sphere("FrogKnot", 0.01, (0.022, y - 0.006, z), M["knot"], TORSO)
        torus("FrogLoop", 0.01, 0.0032, (-0.024, y - 0.004, z), M["knot"], TORSO, rot=(R(90), 0, 0), seg=12,
              rseg=5)
    # a stand collar (立领) round the neck
    cyl("StandCollar", 0.062, 0.04, (0, -0.02, 0.335), M["cardigan"], TORSO, verts=32, bev=0.006, r2=0.056)
    cyl("Neck", 0.046, 0.08, (0, -0.02, 0.33), M["skin"], TORSO, bev=0)
if True:
    for k in range(5):
        z = -0.02 + k * 0.06
        r = 0.25 - 0.012 * k
        sphere("CardButton", 0.009, (-(r + 0.02) * math.cos(EDGE), (r + 0.02) * math.sin(EDGE) * 0.74 - 0.008, z),
               M["button"], TORSO, scale=(1, 0.5, 1))
    # Peter Pan collar: two rounded flat lobes resting on the chest (奶奶: a rolled round collar)
    if NAINAI:
        # a soft cream turtleneck hugging her neck up to the jaw (no ring, no gap), with a gentle roll at the top
        cyl("Turtleneck", 0.082, 0.085, (0, -0.024, 0.318), M["blouse"], TORSO, verts=28, bev=0.012, r2=0.077)
        torus("TurtleneckRoll", 0.076, 0.013, (0, -0.024, 0.398), M["blouse"], TORSO, rot=(R(10), 0, 0), seg=32, rseg=10,
              scale=(1.0, 0.9, 1.0))
    for s in ((-1, 1) if not NAINAI else ()):
        sphere("Collar", 0.042, (s * 0.038, -0.075, 0.345), M["blouse"], TORSO, scale=(1.0, 0.95, 0.22),
               rot=(R(-38), 0, R(s * -14)))
    cyl("Neck", 0.046, 0.08, (0, -0.02, 0.33), M["skin"], TORSO, bev=0)
    # about 30 pearls at the collarbone, lower in front (Rosie's; 奶奶 wears pearl studs instead)
    for k in range(30 if not NAINAI else 0):
        a = R(-90 - 85 + k * 170 / 29)
        front = max(0.0, -math.sin(a))
        sphere("Pearl", 0.025 * H, (math.cos(a) * 0.063, -0.022 + math.sin(a) * 0.058, 0.36 - 0.03 * front),
               M["pearl"], TORSO)


# ---------------------------------------------------------------- arms
def arm(side):
    s = side
    nm = "R" if s > 0 else "L"
    A = empty("Arm" + nm, (s * 0.18, 0.0, 0.29), TORSO)
    tube("UpperArm", [(0, 0, 0), (s * 0.03, -0.03, -0.1), (s * 0.04, -0.05, -0.2)], (0.06, 0.05),
         M["cardigan"], A, rseg=16)
    F = empty("Forearm" + nm, (s * 0.04, -0.05, -0.21), A)
    sphere("Elbow", 0.05, (0, 0, 0), M["cardigan"], F)
    end = (-s * 0.1, -0.2, 0.0)
    tube("Sleeve", [(0, 0, 0), (-s * 0.04, -0.1, -0.02), end], (0.048, 0.042), M["cardigan"], F, rseg=16)
    torus("Cuff", 0.041, 0.012, end, M["cardigan"], F, rot=(R(80), 0, R(-s * 25)))
    Hd = empty("Hand" + nm, (end[0] - s * 0.018, end[1] - 0.045, end[2] - 0.005), F)
    sphere("Palm", 0.038, (0, 0, 0), M["skin"], Hd, scale=(0.95, 1.15, 0.55), rot=(R(10), 0, R(-s * 25)))
    for k in range(4):
        tube("Finger", [(-s * 0.027 + s * k * 0.017, -0.033, 0.0), (-s * 0.029 + s * k * 0.018, -0.056, -0.011),
                        (-s * 0.027 + s * k * 0.017, -0.065, -0.028)], (0.0105, 0.0085), M["skin"], Hd, rseg=8)
    tube("Thumb", [(s * 0.033, -0.01, 0.005), (s * 0.028, -0.043, 0.019), (s * 0.014, -0.057, 0.024)],
         (0.0115, 0.0095), M["skin"], Hd, rseg=8)
    if s < 0:
        torus("WeddingRing", 0.011, 0.0025, (s * 0.01, -0.052, -0.006), M["gold"], Hd, rot=(R(80), 0, 0))
    if s > 0 and NAINAI:  # a jade bangle on the wrist of the hand that holds her tea
        torus("JadeBangle", 0.05, 0.0085, (end[0] - s * 0.012, end[1] - 0.03, end[2] - 0.004), M["jade"], F,
              rot=(R(80), 0, R(-s * 25)), seg=24, rseg=8)
    return A, F, Hd


ARM_R, FORE_R, HAND_R = arm(1)
ARM_L, FORE_L, HAND_L = arm(-1)
# rose china teacup on its saucer, in her right hand
CUP = empty("Teacup", (-0.035, -0.04, 0.032), HAND_R)
if NAINAI:
    # green tea in a plain glass (a jam jar's grown-up cousin), a few leaves standing in it
    lathe("Cup", [(0, 0.0), (0.03, 0.0), (0.032, 0.004), (0.036, 0.075), (0.033, 0.075), (0.029, 0.006),
                  (0.0, 0.006)], (0, 0, 0), M["cupglass"], CUP, seg=32)
    for k in range(5):
        a = k * 1.3
        sphere("TeaLeafBit", 0.006, (math.cos(a) * 0.015, math.sin(a) * 0.015, 0.02 + k * 0.006), M["leaf"], CUP,
               scale=(1.0, 0.35, 0.15), rot=(0, R(30 * k), a))
    TEA = empty("TeaLevel", (0, 0, 0.06), CUP)
    cyl("Tea", 0.033, 0.002, (0, 0, 0), M["tea"], TEA, bev=0, origin="center", verts=32)
else:
    lathe("Saucer", [(0, 0), (0.045, 0), (0.068, 0.008), (0.072, 0.013), (0.068, 0.013), (0.0, 0.005)], (0, 0, -0.01),
          M["ceramic"], CUP)
    lathe("Cup", [(0, 0.0), (0.021, 0.0), (0.024, 0.006), (0.019, 0.012), (0.03, 0.02), (0.041, 0.04),
                  (0.046, 0.062), (0.044, 0.062), (0.039, 0.042), (0.027, 0.022), (0.0, 0.018)], (0, 0, 0),
          M["ceramic"], CUP)
    torus("CupRim", 0.045, 0.0022, (0, 0, 0.062), M["gold"], CUP)
    for k in range(4):
        a = k * math.pi / 2 + 0.4
        sphere("CupRose", 0.008, (math.cos(a) * 0.04, math.sin(a) * 0.04, 0.045), M["rose"], CUP, scale=(1, 1, 0.6))
    tube("CupHandle", [(0.04, 0, 0.052), (0.064, 0, 0.05), (0.066, 0, 0.03), (0.036, 0, 0.026)], 0.005, M["ceramic"],
         CUP)
    TEA = empty("TeaLevel", (0, 0, 0.052), CUP)
    cyl("Tea", 0.04, 0.002, (0, 0, 0), M["tea"], TEA, bev=0, origin="center", verts=32)

# ---------------------------------------------------------------- head
HEAD = empty("Head", (0, -0.04, 0.37), TORSO)
C = Vector((0, -0.01, H / 2))     # head centre in head space; chin at z=0, crown at z=H
RX, RY, RZ = W / 2, 0.148, H / 2


def head_point(d):
    """Unit direction -> point on the face surface (head space)."""
    x, y, z = d.x * RX, d.y * RY, d.z * RZ
    # jowls: the lower face stays full (0.9 W at 0.8 H), the grandma pear shape
    if d.z < 0.15:
        k = min(1.0, (0.15 - d.z) / 0.6)
        x *= 1.0 + 0.07 * k * (1.0 - max(0.0, (-d.z - 0.75) / 0.25))
        y *= 1.0 + 0.04 * k
    off = 0.0
    if NAINAI:
        # A flatter East Asian profile: shallow eye sockets, a low brow, broad cheekbones out to the sides, and a
        # full, round lower face.
        for s in (-1, 1):
            off += bump(d, (s * 0.52, -0.74, -0.2), 0.36, 0.016)    # round apple cheeks
            off += bump(d, (s * 0.82, -0.45, -0.02), 0.3, 0.009)    # cheekbones, wide
            off -= bump(d, (s * 0.36, -0.9, 0.02), 0.17, 0.0025)   # barely any eye socket
        off -= bump(d, (0, -0.92, 0.0), 0.22, 0.004)                # a low, flat bridge between the eyes
        off += bump(d, (0, -0.86, -0.32), 0.34, 0.011)              # a soft round middle: no crease between the cheeks
    for s in ((-1, 1) if not NAINAI else ()):
        off += bump(d, (s * 0.52, -0.74, -0.22), 0.33, 0.012)    # cheek apples
        off -= bump(d, (s * 0.36, -0.9, 0.02), 0.17, 0.008)     # eye sockets
    off += bump(d, (0, -0.8, 0.28), 0.35, 0.004 if not NAINAI else 0.0015)  # brow
    off += bump(d, (0, -0.72, -0.68), 0.28, 0.006)               # chin
    off -= bump(d, (0, 1.0, -0.5), 0.5, 0.012)                   # nape
    p = Vector((x, y, z))
    return p + p.normalized() * off + C


bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=40, radius=1.0)
for v in bm.verts:
    v.co = head_point(v.co.normalized())
link_mesh("Face", bm, M["skin"], HEAD)


def on_face(x, z, push=0.0):
    """The point on the face surface in front at (x, z), pushed out by `push`."""
    best = None
    for k in range(60):
        yy = -1.0 + k / 60.0
        d = Vector((x / RX, yy, (z - C.z) / RZ))
        if d.length > 1.0:
            continue
        d.y = -math.sqrt(max(0.0, 1 - d.x * d.x - d.z * d.z))
        best = head_point(d.normalized())
        break
    return Vector((x, best.y - push, z)) if best else Vector((x, -RY + C.y - push, z))


EYE_Z = C.z
EX = 0.19 * W
for s in (-1, 1):
    sphere("Ear", 0.03, (s * (RX - 0.002), 0.0, C.z - 0.02), M["skin"], HEAD, scale=(0.35, 0.7, 1.5))
    sphere("Earring", 0.009 if not NAINAI else 0.0075, (s * (RX + 0.003), -0.005, C.z - 0.065), M["pearl"], HEAD)
    ck = on_face(s * 0.078, C.z - 0.04)
    sphere("Cheek", 0.042, (ck.x, ck.y + (0.03 if not NAINAI else 0.031), ck.z), M["skin"], HEAD, scale=(1.0, 0.9, 0.9) if not NAINAI else (1.08, 0.9, 0.9))
    bl = on_face(s * 0.08, C.z - 0.042, 0.009 if not NAINAI else 0.0035)
    sphere("Blush", 0.025 if not NAINAI else 0.03, bl, M["blush"], HEAD, scale=(1.15, 0.3, 0.75) if not NAINAI else (1.15, 0.12, 0.75))
# nose: a soft ball with a bridge, 0.20 W wide, tip at 0.66 H
nt = on_face(0.0, H - 0.66 * H)
if NAINAI:
    # a lower bridge, a smaller rounder tip, wider wings
    sphere("NoseBridge", 0.010, (0, nt.y + 0.012, C.z - 0.016), M["skin"], HEAD, scale=(0.95, 0.7, 1.5))
    sphere("Nose", 0.012, (0, nt.y + 0.001, nt.z + 0.001), M["skin"], HEAD, scale=(1.3, 0.85, 0.85))
    for s in (-1, 1):
        sphere("NoseWing", 0.008, (s * 0.015, nt.y + 0.007, nt.z - 0.003), M["skin"], HEAD, scale=(1.15, 0.9, 0.85))
else:
    sphere("NoseBridge", 0.015, (0, nt.y + 0.004, C.z - 0.012), M["skin"], HEAD, scale=(0.85, 1.0, 1.9))
    sphere("Nose", 0.024, (0, nt.y - 0.012, nt.z), M["skin"], HEAD, scale=(1.1, 1.0, 0.95))
    for s in (-1, 1):
        sphere("NoseWing", 0.012, (s * 0.019, nt.y + 0.002, nt.z - 0.006), M["skin"], HEAD)
# eyes, with upper lids that pivot at the eye centre
for s, nm in ((-1, "L"), (1, "R")):
    ec = on_face(s * EX, EYE_Z, -0.012 if not NAINAI else -0.009)
    E = empty("Eye" + nm, ec, HEAD)
    # 奶奶: almond eyes, longer than tall, their outer corners lifted a little
    sphere("Sclera", 0.02, (0, 0, 0), M["eye"], E, scale=(1, 0.8, 1) if not NAINAI else (1.04, 0.8, 0.96))
    # 奶奶's lids cover half the eye, so everything in it stays inside the lids' inner surface (no poking through)
    d = 0.001 if NAINAI else 0.0
    sphere("Iris", 0.0115 if not NAINAI else 0.0128, (0, -0.0145 + d, 0.0 if not NAINAI else -0.0015), M["iris"], E, scale=(1, 0.45, 1))
    sphere("Pupil", 0.006 if not NAINAI else 0.0066, (0, -0.0195 + 2 * d, 0.0 if not NAINAI else -0.0015), M["pupil"], E, scale=(1, 0.35, 1))
    sphere("Glint", 0.0022 if not NAINAI else 0.0029, (0.004, -0.0205 + 2 * d, 0.004) if not NAINAI else (0.0042, -0.0177, 0.0024), M["eye"], E)
    if NAINAI:
        sphere("Glint2", 0.0015, (-0.0045, -0.0186, -0.006), M["eye"], E)
    L = empty("Eyelid" + nm, ec, HEAD)
    lid = sphere("Lid", 0.0222, (0, 0, 0), M["skin"], L, scale=(1.08, 0.86, 1.0) if not NAINAI else (1.16, 1.0, 1.0))
    b2 = bmesh.new()
    b2.from_mesh(lid.data)
    bmesh.ops.delete(b2, geom=[v for v in b2.verts if v.co.z < -0.002], context="VERTS")
    b2.to_mesh(lid.data)
    b2.free()
    solidify(lid, 0.002)
    L.rotation_euler = (R(-26), 0, 0) if not NAINAI else (R(-33), 0, 0)
    if NAINAI:
        # a lower lid too: the eye is a narrow almond, not a round one
        LL = empty("LowerLid" + nm, ec, HEAD)
        low = sphere("LowLid", 0.0218, (0, 0, 0), M["skin"], LL, scale=(1.12, 1.08, 1.0))
        b3 = bmesh.new()
        b3.from_mesh(low.data)
        bmesh.ops.delete(b3, geom=[v for v in b3.verts if v.co.z > 0.002], context="VERTS")
        b3.to_mesh(low.data)
        b3.free()
        solidify(low, 0.002)
        LL.rotation_euler = (R(22), 0, 0)  # a smiling lower lid: the cheeks push it up into a crescent (笑眼)
        for o in (E, L, LL):
            o.scale = (1.28, 1.28, 1.28)  # bigger, rounder eyes read as warm at phone size
    # under-eye bags and crow's feet
    torus("UnderEye", 0.02, 0.0032, (ec.x, ec.y - 0.002, ec.z - 0.006), M["skin"], HEAD, arc=R(140),
          rot=(R(100), 0, R(200)), scale=(1, 1, 0.8))
    for k in range(2):
        tube("CrowsFoot", [(s * (EX + 0.026), ec.y + 0.012, ec.z + 0.006 - k * 0.011),
                           (s * (EX + 0.037), ec.y + 0.022, ec.z + 0.002 - k * 0.016)], 0.0012, M["blush"], HEAD,
             smooth_path=False, rseg=6)
# forehead lines
for k in range(2):
    fz = C.z + 0.058 + k * 0.014
    pts = [on_face(x, fz, 0.0006) for x in (-0.045, -0.015, 0.015, 0.045)]
    tube("ForeheadLine", [tuple(p) for p in pts], 0.0011, M["blush"], HEAD, rseg=5)
# brows
BROWS = empty("Brows", (0, on_face(0, C.z + 0.03).y, C.z + 0.03), HEAD)
for s in (-1, 1):
    pts = []
    for x in (0.02, 0.045, 0.07):
        lift = (0.006 if x == 0.045 else 0.0) if not NAINAI else (0.011 if x == 0.045 else (0.003 if x == 0.07 else 0.002))
        p = on_face(s * x, C.z + 0.03 + lift, 0.003 if not NAINAI else 0.0015)
        pts.append((p.x, p.y - BROWS.location.y, p.z - BROWS.location.z))
    tube("Brow", pts, (0.0055, 0.0035) if not NAINAI else (0.0052, 0.003), M["brow"], BROWS, rseg=8)
# mouth (0.32 W wide at 0.78 H): a smiling line and an open mouth Godot scales while she talks
MZ = H - 0.78 * H
mc = on_face(0, MZ)
MOUTH = empty("Mouth", (0, mc.y, MZ), HEAD)
pts = []
for x in ((-0.042, -0.02, 0.0, 0.02, 0.042) if not NAINAI else (-0.05, -0.025, 0.0, 0.025, 0.05)):
    p = on_face(x, MZ + ((0.008 if abs(x) > 0.03 else 0.0) if not NAINAI else (0.021 if abs(x) > 0.03 else 0.004 if abs(x) > 0.01 else 0.0)), 0.002)
    pts.append((p.x, p.y - mc.y, p.z - MZ))
tube("Lips", pts, 0.0048 if not NAINAI else 0.0062, M["lip"], MOUTH, rseg=10)
if NAINAI:
    for s in (-1, 1):
        sm = on_face(s * 0.056, MZ + 0.024, -0.006)
        sphere("SmileCheek", 0.015, (sm.x, sm.y, sm.z), M["skin"], HEAD, scale=(1.1, 0.7, 0.8))
OPEN = empty("MouthOpen", (0, 0.004, -0.004), MOUTH)
sphere("MouthHole", 0.019, (0, 0, 0), M["mouth"], OPEN, scale=(1.2, 0.3, 0.7))
box("Teeth", (0.024, 0.006, 0.005), (0, -0.003, 0.008), M["teeth"], OPEN, bev=0.002)
OPEN.scale = (1, 1, 0.05)
for s in ((-1, 1) if not NAINAI else ()):
    a = on_face(s * 0.032, nt.z - 0.002, 0.001)
    b = on_face(s * 0.047, MZ + 0.012, 0.001)
    c = on_face(s * 0.05, MZ - 0.008, 0.001)
    tube("SmileLine", [tuple(a), tuple(b), tuple(c)], 0.0016, M["blush"], HEAD, rseg=6)
# glasses: big thin round gold rims (0.27 W across) on the nose
LR = 0.135 * W
gy = on_face(0, EYE_Z).y - 0.03
GL = empty("Glasses", (0, gy, EYE_Z + 0.002), HEAD)
RIM = M["frame"] if NAINAI else M["gold"]
for s in (-1, 1):
    rim = torus("Rim", LR, 0.0024 if not NAINAI else 0.0014, (s * EX, 0, 0), RIM, GL, rot=(R(90), 0, 0))
    cyl("Lens", LR - 0.001, 0.001, (s * EX, 0, 0), M["glass"], GL, rot=(R(90), 0, 0), origin="center", bev=0)
    tube("Temple", [(s * (EX + LR), 0.0, 0.002), (s * (RX + 0.004), 0.06, 0.006), (s * (RX + 0.006), 0.12, -0.012)],
         0.0018, RIM, GL, rseg=6)
tube("GBridge", [(-EX + LR, 0, 0.004), (0, -0.004, 0.012), (EX - LR, 0, 0.004)], 0.002, RIM, GL, rseg=6)

# hair: a silver cloud. A curly cap that leaves the face and ears open, puffs at the top and temples,
# soft curls along the hairline, and a bun behind the crown.
HAIR = empty("Hair", (0, 0, 0), HEAD)
HC = Vector((0, 0.002, C.z + 0.004))
HR = Vector((RX + 0.012, RY + 0.012, RZ + 0.01))


def hair_keep(d):
    if d.y < -0.25:
        return d.z > 0.42 - 0.38 * abs(d.x)       # forehead hairline at 0.28 H, lower at the temples
    if d.y < 0.3:
        return d.z > 0.2                          # above the ears
    return d.z > -0.5                             # the nape


def hair_point(d):
    puff = 0.026 * max(0.0, d.z) ** 2 + 0.03 * math.exp(-((abs(d.x) - 0.85) / 0.25) ** 2) * max(0.0, d.z + 0.2)
    if NAINAI:  # a short set perm: height on the crown, rounded at the temples
        puff *= 0.95
    th = math.atan2(d.y, d.x)
    ph = math.acos(max(-1, min(1, d.z)))
    curl = 0.006 * (0.5 + 0.5 * math.sin(th * 11 + ph * 5) * math.sin(ph * 13))
    if NAINAI:  # the curls below make the texture; the cap underneath stays smooth
        curl = 0.0
    lump = 0.008 * math.sin(th * 3 + 1.0) * math.sin(ph * 4)
    p = Vector((d.x * HR.x, d.y * HR.y, d.z * HR.z))
    return HC + p + d * (puff + curl + lump)


bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=72 if not NAINAI else 32, v_segments=44 if not NAINAI else 20, radius=1.0)  # 奶奶's is under the curls
drop = []
for v in bm.verts:
    d = v.co.normalized()
    if not hair_keep(d):
        drop.append(v)
    v.co = hair_point(d)
bmesh.ops.delete(bm, geom=drop, context="VERTS")
cap = link_mesh("HairCap", bm, M["hair"] if not NAINAI else M["hair_dark"], HAIR)
solidify(cap, 0.012)
subsurf(cap, 1)
curls = []
for k in range(40 if not NAINAI else 0):
    a = R(-165 + k * 330 / 39)
    dx, dy = math.cos(a), math.sin(a)
    if dy < -0.25:
        zl = 0.42 - 0.38 * abs(dx)
    elif dy < 0.3:
        zl = 0.2
    else:
        zl = -0.5
    h = math.sqrt(max(0.0, 1 - zl * zl))
    d = Vector((dx * h, dy * h, zl)).normalized()
    if k % 3 == 1:
        continue
    lift = Vector((0, 0.006, 0.008)) * random.uniform(0.0, 1.0)
    curls.append(sphere("Curl", random.uniform(0.016, 0.026) * (0.85 if NAINAI else 1.0), hair_point(d) + lift * (0.6 if NAINAI else 1.0), M["hair"], HAIR,
                        scale=(random.uniform(0.9, 1.25), 1.0, random.uniform(0.8, 1.0)), **({} if not NAINAI else {"seg": 14, "rings": 9})))
for k in range(30 if not NAINAI else 0):
    d = Vector((random.uniform(-0.8, 0.8), random.uniform(-0.5, 0.9), random.uniform(0.45, 1.0) if not NAINAI else random.uniform(0.2, 1.0))).normalized()
    r = random.uniform(0.02, 0.026) if not NAINAI else random.uniform(0.021, 0.027)
    curls.append(sphere("TopCurl", r, hair_point(d) - d * (0.006 if not NAINAI else 0.011), M["hair"], HAIR,
                        **({} if not NAINAI else {"seg": 14, "rings": 9})))
if NAINAI:
    # A set perm (烫发): ~70 soft clumps spread evenly (a Fibonacci sphere) over where the hair is, a little apart so
    # the darker underlayer shows between them. The part is on her right: there the clumps lie flatter and sweep
    # across the forehead in a front wave.
    n = 230
    for k in range(n):
        z = 1 - 2 * (k + 0.5) / n
        rr = math.sqrt(max(0.0, 1 - z * z))
        a = k * math.pi * (3 - math.sqrt(5))
        d = Vector((rr * math.cos(a), rr * math.sin(a), z))
        if not hair_keep(d) or d.z < -0.3:
            continue
        crown = max(0.0, d.z)
        part = math.exp(-((d.x - 0.32) / 0.12) ** 2) * max(0.0, d.z - 0.3)  # along the side part
        r = random.uniform(0.025, 0.033) * (1.0 + 0.15 * crown) * (1.0 - 0.35 * part)
        lift = d * (0.002 + 0.007 * crown)
        curls.append(sphere("PermClump", r, hair_point(d) + lift - d * r * 0.55, M["hair"], HAIR,
                            scale=(1.0, 1.0, 0.78), seg=10, rings=7))
    # the front wave: a soft roll swept from the part across the forehead
    wave = [hair_point(Vector((x, -0.75, 0.62 - 0.12 * abs(x - 0.25))).normalized()) for x in (0.3, 0.12, -0.08, -0.28, -0.45)]
    tube("FrontWave", [tuple(w + Vector((0, -0.006, 0.004))) for w in wave], 0.019, M["hair"], HAIR, rseg=10)
join(curls, "Curls")
crown = HC.z + HR.z + 0.026
for s in ((-1, 1) if not NAINAI else ()):
    tube("HairPin", [(s * 0.03, HC.y + 0.02, crown + 0.03), (s * 0.045, HC.y + 0.07, crown - 0.02)], 0.0018,
         M["gold"], HAIR, smooth_path=False, rseg=5)
if not NAINAI:
    sphere("Bun", 0.06, (0, HC.y + 0.04, crown - 0.004), M["hair"], HAIR, scale=(1.1, 1.0, 0.85))
    torus("BunWrap", 0.046, 0.017, (0, HC.y + 0.04, crown - 0.012), M["hair"], HAIR, rot=(R(-25), 0, 0))

# a resting pose: the head pushed a little forward and tilted, as in the references
HEAD.rotation_euler = (R(-6), 0, 0)

import bpy  # noqa: E402
out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "grandma.glb"
export_glb(out)
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2 and sys.argv[sys.argv.index("--") + 2] != "--style":
    prev = sys.argv[sys.argv.index("--") + 2]
    if "--noglasses" in sys.argv:  # a preview of the face alone (the render's lenses aren't see-through)
        for o in [GL, *GL.children_recursive]:
            o.hide_render = True
    render_preview(prev, (0.5, -1.35, 0.7), (0, -0.1, 0.35), lens=45, res=(900, 1000))
    render_preview(prev.replace(".png", "_face.png"), (0.1, -0.75, 0.66), (0, -0.05, 0.58), lens=70, res=(800, 800))

"""Builds 奶奶's home (docs/17): a 1990s Shanghai flat in an old 里弄 house, and exports room_nainai.glb.

Run (Blender 4.5):
    blender -b --factory-startup --python art/blender/room_nainai.py -- apps/web/public/models/house/room_nainai.glb [preview.png]

Same shell as Rosie's room (8 x 6 x 2.7 m; window in the back wall, front door, arch to the kitchen; built from
art/blender/lib.py, copied from the Godot edition) so the camera views and the Grandma model fit, but everything in
it is hers:
- walls: lime-washed white above an oil-painted green dado; red-brown painted floorboards; a fluorescent tube light.
- her rattan armchair (藤椅) with a floral seat pad, a thermos (热水瓶) and a desk lamp on a stool beside it.
- a chest of drawers (五斗柜) under glass and lace, with the wedding photo, the pigeon-race trophy and a mirror;
  above it the framed 奖状 and photos; a pendulum wall clock (挂钟) over the Butterfly sewing machine (缝纫机).
- a square table (八仙桌) with stools in the middle; the album, 桃酥 and her reading glasses on it.
- a wood-armed sofa with crocheted covers under a green steel window with an iron grille and floral curtains;
  outside, the next house's wall and bamboo poles with washing.
- the TV corner: a CRT on a low cabinet under a lace cover, rabbit-ear aerial, cassette player, the 1997 plate;
  a mirrored wardrobe (大衣柜).
- by the door: a low cabinet with the router, the note and the red phone; a coat stand, a shoe rack, 倒福 on the door.
- the kitchen: white tiles, a two-ring gas stove, aluminium pots, a screened cupboard, thermoses, the white fridge.

Names the game reads: PROP_<id> (things you can tap), GRANDMA_SEAT, LIGHT_*, ClockPendulum / ClockHands,
RouterLED0-3, WallFrameA-D and PROP_* frames (photos and painted signs are drawn by the game: photos.ts), Fridge.
Material names pick the game's shaders (apps/web/src/scene/materials.ts); unknown names keep these colours.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from lib import *  # noqa
from lib import _obj_from_bm  # noqa: F401
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

random.seed(1949)
reset()

R = math.radians
W, D, H = 8.0, 6.0, 2.7
X0, X1, Y0, Y1 = -4.0, 4.0, -3.0, 3.0
T = 0.12
DADO = 1.15  # top of the green dado

# ---------------------------------------------------------------- materials
M = dict(
    floor=mat("wood_floor_red", (0.36, 0.14, 0.09), 0.4),
    lime=mat("limewash", (0.93, 0.91, 0.85), 0.95),
    green=mat("paint_green", (0.45, 0.62, 0.52), 0.35),
    green_dark=mat("paint_green_dark", (0.16, 0.33, 0.25), 0.4),
    plaster=mat("plaster", (0.93, 0.89, 0.80), 0.95),
    maroon=mat("paint_maroon", (0.35, 0.10, 0.07), 0.35),
    walnut=mat("wood_walnut", (0.30, 0.17, 0.09), 0.4),
    chestnut=mat("wood_chestnut", (0.38, 0.18, 0.09), 0.3),
    cherry=mat("wood_cherry", (0.45, 0.19, 0.11), 0.35),
    oak=mat("wood_oak", (0.62, 0.42, 0.24), 0.45),
    rattan=mat("rattan", (0.74, 0.56, 0.32), 0.7),
    bamboo=mat("bamboo", (0.78, 0.66, 0.40), 0.5),
    floral=mat("fabric_floral", (0.80, 0.72, 0.62), 0.9),
    pad=mat("fabric_pad", (0.55, 0.20, 0.18), 0.9),
    blue_cloth=mat("fabric_blue", (0.20, 0.27, 0.45), 0.9),
    lace=mat("lace", (0.98, 0.97, 0.93), 0.9),
    brass=mat("brass", (0.85, 0.65, 0.30), 0.25, 1.0),
    brass_dark=mat("brass_dark", (0.70, 0.52, 0.25), 0.3, 1.0),
    gold=mat("gold", (1.0, 0.78, 0.34), 0.2, 1.0),
    chrome=mat("chrome", (0.85, 0.85, 0.88), 0.12, 1.0),
    alu=mat("metal_brushed", (0.78, 0.76, 0.72), 0.35, 1.0),
    iron=mat("plastic_black_gloss", (0.02, 0.02, 0.02), 0.15),
    black=mat("plastic_black", (0.05, 0.05, 0.05), 0.4),
    grey_plastic=mat("plastic_grey", (0.22, 0.22, 0.23), 0.35),
    glass=mat("glass", (0.85, 0.92, 0.95), 0.03),
    mirror=mat("mirror", (0.85, 0.88, 0.9), 0.02, 1.0),
    ceramic=mat("ceramic_white", (0.95, 0.94, 0.90), 0.15),
    enamel=mat("enamel_white", (0.93, 0.93, 0.90), 0.2),
    enamel_red=mat("enamel_red", (0.70, 0.10, 0.08), 0.25),
    enamel_blue=mat("ceramic_blue", (0.25, 0.40, 0.70), 0.15),
    red=mat("paint_red", (0.70, 0.12, 0.10), 0.35),
    crt=mat("screen_crt", (0.08, 0.1, 0.1), 0.1),
    paper=mat("paper", (0.97, 0.95, 0.88), 0.9),
    note=mat("paper_note", (0.98, 0.90, 0.35), 0.85),
    photo=mat("photo_print", (0.7, 0.65, 0.55), 0.5),
    tile=mat("tile_white", (0.93, 0.93, 0.90), 0.2),
    terrazzo=mat("terrazzo", (0.72, 0.70, 0.66), 0.4),
    brick=mat("brick_grey", (0.55, 0.53, 0.50), 0.95),
    sky=mat("sky_backdrop", (0.25, 0.30, 0.45), 1.0),
    bulb=mat("bulb", (1, 0.9, 0.7), 0.3, emit=(1.0, 0.82, 0.55), emit_strength=6),
    tube_light=mat("glass_frosted", (0.95, 0.94, 0.91), 0.85),
    shade=mat("lampshade_green", (0.12, 0.40, 0.25), 0.3),
    led=mat("led_green", (0.1, 1, 0.3), 0.3, emit=(0.1, 1.0, 0.3), emit_strength=4),
    clockface=mat("clock_face", (0.95, 0.92, 0.82), 0.5),
    cookie=mat("cookie", (0.90, 0.75, 0.50), 0.8),
    leaf=mat("leaves", (0.20, 0.40, 0.18), 0.6),
    soil=mat("soil", (0.18, 0.12, 0.08), 1.0),
    pot=mat("terracotta", (0.72, 0.38, 0.22), 0.8),
    washing=[mat("cloth_wash_a", (0.85, 0.30, 0.25), 0.9), mat("cloth_wash_b", (0.25, 0.40, 0.70), 0.9),
             mat("cloth_wash_c", (0.92, 0.90, 0.82), 0.9)],
    rubber=mat("rubber_black", (0.04, 0.04, 0.04), 0.8),
)

ROOT = empty("Room")


# ---------------------------------------------------------------- helpers
def plate_xz(name, pts, y0, y1, material, parent=None, loc=(0, 0, 0), smooth=False):
    """A flat plate whose outline lies in the XZ plane, from y0 (front) to y1."""
    bm = bmesh.new()
    f = [bm.verts.new((x, y0, z)) for x, z in pts]
    b = [bm.verts.new((x, y1, z)) for x, z in pts]
    bm.faces.new(f)
    bm.faces.new(list(reversed(b)))
    n = len(pts)
    for k in range(n):
        bm.faces.new((f[k], f[(k + 1) % n], b[(k + 1) % n], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj_from_bm(name, bm, material, parent, loc, (0, 0, 0), smooth)


def frame_picture(name, w, h, loc, rot, parent, depth=0.025, fw=0.03, mat_frame=None, stand=False, mat_print=None):
    """A picture frame with a print inside, facing -Y in local space. The game paints the print (photos.ts)."""
    g = empty(name, loc, parent, rot)
    mf = mat_frame or M["walnut"]
    bars = [
        box("FrameT", (w, depth, fw), (0, 0, h / 2 - fw / 2), mf, g, bev=0.006),
        box("FrameB", (w, depth, fw), (0, 0, -h / 2 + fw / 2), mf, g, bev=0.006),
        box("FrameL", (fw, depth, h - 2 * fw), (-w / 2 + fw / 2, 0, 0), mf, g, bev=0.006),
        box("FrameR", (fw, depth, h - 2 * fw), (w / 2 - fw / 2, 0, 0), mf, g, bev=0.006),
    ]
    join(bars, name + "_frame")
    box(name + "_back", (w - 2 * fw, 0.004, h - 2 * fw), (0, 0.004, 0), M["paper"], g, bev=0)
    box(name + "_photo", (w - 2 * fw - 0.01, 0.004, h - 2 * fw - 0.01), (0, -0.0005, 0), mat_print or M["photo"], g,
        bev=0)
    box(name + "_glass", (w - 2 * fw, 0.002, h - 2 * fw), (0, -depth * 0.3, 0), M["glass"], g, bev=0)
    if stand:
        box(name + "_stand", (0.03, 0.01, h * 0.7), (0, depth * 0.5 + 0.04, -h * 0.18), mf, g,
            rot=(R(-25), 0, 0), bev=0.003)
    return g


def painted_sign(name, w, h, loc, rot, parent, thick=0.004):
    """A flat paper sign the game paints (photos.ts): a 'photo_print' sheet inside an empty named `name`."""
    g = empty(name, loc, parent, rot)
    box(name + "_photo", (w, thick, h), (0, 0, 0), M["photo"], g, bev=0)
    return g


def leg_set(name, parent, xs, ys, h, r, material, splay=0.0):
    out = []
    for x in xs:
        for y in ys:
            out.append(cyl(name, r, h, (x, y, 0), material, parent, rot=(R(splay * (-1 if y < 0 else 1)),
                                                                          R(splay * (1 if x < 0 else -1)), 0),
                           verts=12, bev=0.002))
    return out


def stool(name, loc, parent=ROOT, rot=0.0, h=0.45, top=0.32, material=None):
    """方凳: a square wooden stool with stretchers."""
    g = empty(name, loc, parent, (0, 0, rot))
    m = material or M["chestnut"]
    box(name + "Top", (top, top, 0.035), (0, 0, h - 0.0175), m, g, bev=0.008)
    o = top / 2 - 0.035
    for x in (-o, o):
        for y in (-o, o):
            box(name + "Leg", (0.032, 0.032, h - 0.035), (x, y, (h - 0.035) / 2), m, g, bev=0.004)
    for z in (0.12,):
        for y in (-o, o):
            box(name + "Rail", (2 * o, 0.018, 0.025), (0, y, z), m, g, bev=0.003)
        for x in (-o, o):
            box(name + "Rail", (0.018, 2 * o, 0.025), (x, 0, z + 0.06), m, g, bev=0.003)
    box(name + "Apron", (top - 0.05, top - 0.05, 0.05), (0, 0, h - 0.06), m, g, bev=0.004)
    return g


def thermos(name, loc, parent=ROOT, body=None, h=0.36):
    """热水瓶: a tin or bamboo-cased vacuum flask with a cork stopper and a handle."""
    g = empty(name, loc, parent)
    b = body or M["enamel_red"]
    lathe(name + "Body", [(0, 0), (0.06, 0), (0.065, 0.01), (0.065, h * 0.78), (0.05, h * 0.86), (0.032, h * 0.9),
                          (0.032, h * 0.95), (0, h * 0.95)], (0, 0, 0), b, g, seg=28)
    lathe(name + "Foot", [(0, 0), (0.066, 0), (0.068, 0.02), (0, 0.02)], (0, 0, 0), M["alu"], g, seg=28)
    lathe(name + "Neck", [(0.034, 0), (0.035, 0.03), (0, 0.03)], (0, 0, h * 0.9), M["alu"], g, seg=20)
    cyl(name + "Cork", 0.025, 0.035, (0, 0, h * 0.93), M["oak"], g, verts=16, r2=0.022)
    tube(name + "Handle", [(0.064, 0, h * 0.72), (0.1, 0, h * 0.66), (0.1, 0, h * 0.4), (0.064, 0, h * 0.34)],
         0.008, M["alu"], g, rseg=8)
    for z in (0.08, h * 0.5):
        torus(name + "Band", 0.066, 0.004, (0, 0, z), M["alu"], g, seg=28, rseg=6)
    return g


def enamel_mug(name, loc, parent=ROOT, rot=0.0):
    """搪瓷杯: a white enamel mug with a blue rim and a lid."""
    g = empty(name, loc, parent, (0, 0, rot))
    lathe(name + "Body", [(0, 0), (0.04, 0), (0.042, 0.09), (0.038, 0.09), (0.036, 0.008), (0, 0.008)], (0, 0, 0),
          M["enamel"], g, seg=24)
    torus(name + "Rim", 0.041, 0.003, (0, 0, 0.09), M["enamel_blue"], g, seg=24, rseg=6)
    tube(name + "Handle", [(0.04, 0, 0.075), (0.065, 0, 0.065), (0.065, 0, 0.03), (0.04, 0, 0.022)], 0.005,
         M["enamel"], g, rseg=6)
    lathe(name + "Lid", [(0, 0.012), (0.044, 0.0), (0.044, 0.004), (0.01, 0.016), (0.01, 0.024), (0, 0.024)],
          (0, 0, 0.09), M["enamel"], g, seg=24)
    return g


# ---------------------------------------------------------------- shell
def wall_with_holes(name, axis, coord, span, holes, material, inward, z_from=0.0, z_to=H):
    parts = []
    a0, a1 = span
    cur = a0
    for (ha, hb, z0, z1) in sorted(holes):
        if ha > cur:
            parts.append((cur, ha, z_from, z_to))
        if z0 > z_from:
            parts.append((ha, hb, z_from, min(z0, z_to)))
        if z1 < z_to:
            parts.append((ha, hb, max(z1, z_from), z_to))
        cur = hb
    if cur < a1:
        parts.append((cur, a1, z_from, z_to))
    objs = []
    for i, (a, b, z0, z1) in enumerate(parts):
        if z1 - z0 < 0.002 or b - a < 0.002:
            continue
        mid, ln = (a + b) / 2, b - a
        if axis == "x":
            objs.append(box(f"{name}_{i}", (ln, T, z1 - z0), (mid, coord - inward * T / 2, (z0 + z1) / 2), material,
                            ROOT, bev=0))
        else:
            objs.append(box(f"{name}_{i}", (T, ln, z1 - z0), (coord - inward * T / 2, mid, (z0 + z1) / 2), material,
                            ROOT, bev=0))
    return join(objs, name)


WIN = (0.45, 2.15, 0.95, 2.2)
ARCH = (-2.5, -1.1, 0.0, 2.1)
DOOR = (2.1, 3.1, 0.0, 2.12)

box("Floor", (W + 0.2, D + 0.2, 0.1), (0, 0, -0.05), M["floor"], ROOT, bev=0)
box("Ceiling", (W + 0.2, D + 0.2, 0.08), (0, 0, H + 0.04), M["plaster"], ROOT, bev=0)
walls = [("WallBack", "x", Y1, (X0, X1), [WIN], -1), ("WallFront", "x", Y0, (X0, X1), [DOOR], 1),
         ("WallLeft", "y", X0, (Y0, Y1), [ARCH], 1), ("WallRight", "y", X1, (Y0, Y1), [], -1)]
for (nm, ax, c, span, holes, inw) in walls:
    # the wall itself (lime-wash), and a thin green-painted skin over its lower part (the dado)
    wall_with_holes(nm, ax, c, span, holes, M["lime"], inw)
    skin = []
    a0, a1 = span
    cur = a0
    for (ha, hb, z0, z1) in sorted(holes):
        if ha > cur:
            skin.append((cur, ha, 0, DADO))
        if z0 > 0:
            skin.append((ha, hb, 0, min(z0, DADO)))
        cur = hb
    if cur < a1:
        skin.append((cur, a1, 0, DADO))
    objs = []
    for i, (a, b, z0, z1) in enumerate(skin):
        if z1 - z0 < 0.01:
            continue
        mid, ln = (a + b) / 2, b - a
        if ax == "x":
            objs.append(box(f"{nm}Dado{i}", (ln, 0.006, z1 - z0), (mid, c + inw * 0.003, (z0 + z1) / 2), M["green"],
                            ROOT, bev=0))
            objs.append(box(f"{nm}DadoLine{i}", (ln, 0.008, 0.025), (mid, c + inw * 0.004, z1 + 0.0125),
                            M["green_dark"], ROOT, bev=0))
            objs.append(box(f"{nm}Skirt{i}", (ln, 0.02, 0.12), (mid, c + inw * 0.01, 0.06), M["maroon"], ROOT,
                            bev=0.003))
        else:
            objs.append(box(f"{nm}Dado{i}", (0.006, ln, z1 - z0), (c + inw * 0.003, mid, (z0 + z1) / 2), M["green"],
                            ROOT, bev=0))
            objs.append(box(f"{nm}DadoLine{i}", (0.008, ln, 0.025), (c + inw * 0.004, mid, z1 + 0.0125),
                            M["green_dark"], ROOT, bev=0))
            objs.append(box(f"{nm}Skirt{i}", (0.02, ln, 0.12), (c + inw * 0.01, mid, 0.06), M["maroon"], ROOT,
                            bev=0.003))
    if objs:
        join(objs, nm + "Dado")

# Window: a green steel casement with six panes, an iron grille outside, a marble-chip sill
wx0, wx1, wz0, wz1 = WIN
wcx = (wx0 + wx1) / 2
fr = []
fr.append(box("WinSill", (wx1 - wx0 + 0.16, 0.22, 0.04), (wcx, Y1 - 0.05, wz0 - 0.02), M["terrazzo"], ROOT, bev=0.006))
for sx in (wx0 + 0.02, wx1 - 0.02):
    fr.append(box("WinJamb", (0.04, T, wz1 - wz0), (sx, Y1 + T / 2, (wz0 + wz1) / 2), M["green_dark"], ROOT, bev=0.003))
fr.append(box("WinHead", (wx1 - wx0, T, 0.04), (wcx, Y1 + T / 2, wz1 - 0.02), M["green_dark"], ROOT, bev=0.003))
fr.append(box("WinBottom", (wx1 - wx0, T, 0.04), (wcx, Y1 + T / 2, wz0 + 0.02), M["green_dark"], ROOT, bev=0.003))
for k in (1, 2):
    fr.append(box("WinMullion", (0.03, 0.035, wz1 - wz0), (wx0 + (wx1 - wx0) * k / 3, Y1 + 0.04, (wz0 + wz1) / 2),
                  M["green_dark"], ROOT, bev=0.003))
fr.append(box("WinTransom", (wx1 - wx0, 0.035, 0.03), (wcx, Y1 + 0.04, wz0 + (wz1 - wz0) * 0.68), M["green_dark"],
              ROOT, bev=0.003))
join(fr, "WindowFrame")
box("WindowGlass", (wx1 - wx0, 0.006, wz1 - wz0), (wcx, Y1 + 0.06, (wz0 + wz1) / 2), M["glass"], ROOT, bev=0)
grille = []
for i in range(11):
    gx = wx0 + 0.08 + i * (wx1 - wx0 - 0.16) / 10
    grille.append(cyl("GrilleBar", 0.008, wz1 - wz0, (gx, Y1 + 0.16, wz0), M["iron"], ROOT, verts=8, bev=0))
for z in (wz0 + 0.1, wz1 - 0.1):
    grille.append(box("GrilleRail", (wx1 - wx0, 0.02, 0.02), (wcx, Y1 + 0.16, z), M["iron"], ROOT, bev=0))
join(grille, "WindowGrille")
# outside: the next house across the lane, washing on bamboo poles, a strip of sky
box("SkyBackdrop", (9.0, 0.05, 6.0), (wcx, Y1 + 4.0, 1.5), M["sky"], ROOT, bev=0)
box("LaneFloor", (12, 6, 0.1), (wcx, Y1 + 2.5, -0.3), M["terrazzo"], ROOT, bev=0)
opp = [box("OppositeWall", (7.0, 0.2, 4.2), (wcx, Y1 + 2.6, 1.6), M["brick"], ROOT, bev=0)]
for i in range(4):
    ox = wcx - 2.4 + i * 1.6
    opp.append(box("OppWindow", (0.8, 0.05, 1.0), (ox, Y1 + 2.48, 1.6), M["green_dark"], ROOT, bev=0.01))
    opp.append(box("OppGlass", (0.7, 0.04, 0.9), (ox, Y1 + 2.46, 1.6), M["crt"], ROOT, bev=0))
join(opp, "OppositeHouse")
wash = []
for pz, py in ((2.05, Y1 + 1.0), (1.75, Y1 + 1.4)):
    wash.append(cyl("Pole", 0.018, 5.5, (wcx - 2.7, py, pz), M["bamboo"], ROOT, rot=(0, R(90), 0), verts=10, bev=0))
for i, (cx, w, h, mi) in enumerate([(-0.8, 0.45, 0.55, 0), (-0.2, 0.32, 0.7, 2), (0.35, 0.5, 0.42, 1),
                                    (0.95, 0.3, 0.6, 0), (1.5, 0.42, 0.5, 2)]):
    wash.append(box("Washing", (w, 0.01, h), (wcx + cx, Y1 + 1.0, 2.05 - h / 2 - 0.02), M["washing"][mi], ROOT,
                    rot=(0, 0, R(random.uniform(-6, 6))), bev=0))
join(wash, "Washing")

# Curtains: floral cotton on a wire, gathered to the sides; a valance
rod_z = wz1 + 0.12
tube("CurtainWire", [(wx0 - 0.4, Y1 - 0.06, rod_z), (wx1 + 0.4, Y1 - 0.06, rod_z)], 0.004, M["chrome"], ROOT,
     smooth_path=False)
for side, (ca, cb) in (("L", (wx0 - 0.38, wx0 + 0.18)), ("R", (wx1 - 0.18, wx1 + 0.38))):
    pts, n = [], 22
    for i in range(n + 1):
        x = ca + (cb - ca) * i / n
        pts.append((x, 0.022 * math.sin(i * 2.1)))
    outline = pts + [(x, y - 0.01) for (x, y) in reversed(pts)]
    c = poly_extrude(f"Curtain{side}", outline, rod_z - 0.02 - 0.55, (0, Y1 - 0.08, 0.55), M["floral"], ROOT)
    for p in c.data.polygons:
        p.use_smooth = True
box("CurtainValance", (wx1 - wx0 + 0.8, 0.02, 0.16), (wcx, Y1 - 0.1, rod_z - 0.05), M["floral"], ROOT, bev=0.004)
# a pot of 吊兰 (spider plant) on the sill
lathe("SillPot", [(0, 0), (0.06, 0), (0.075, 0.11), (0.08, 0.12), (0, 0.12)], (wx1 - 0.3, Y1 - 0.06, wz0),
      M["pot"], ROOT, seg=20)
leaves = []
for i in range(16):
    a = R(i * 360 / 16 + random.uniform(-8, 8))
    ln = random.uniform(0.18, 0.3)
    base = Vector((wx1 - 0.3, Y1 - 0.06, wz0 + 0.12))
    mid = base + Vector((math.cos(a) * ln * 0.5, math.sin(a) * ln * 0.5, 0.1))
    tip = base + Vector((math.cos(a) * ln, math.sin(a) * ln, -0.02))
    leaves.append(tube("SpiderLeaf", [tuple(base), tuple(mid), tuple(tip)], (0.008, 0.002), M["leaf"], ROOT, rseg=4))
join(leaves, "SpiderPlant")

# Front door: maroon-painted panelled door, a brass rim lock, an upside-down 福 (painted by the game)
dx0, dx1, dz0, dz1 = DOOR
dcx = (dx0 + dx1) / 2
door = empty("FrontDoorLeaf", (dcx, Y0 + 0.02, 0), ROOT)
box("DoorSlab", (dx1 - dx0 - 0.02, 0.045, dz1 - 0.02), (0, 0, (dz1 - 0.02) / 2), M["maroon"], door, bev=0.006)
for (pz, ph) in ((0.2, 0.75), (1.1, 0.8)):
    for px in (-0.2, 0.2):
        box("DoorPanel", (0.32, 0.012, ph), (px, 0.026, pz + ph / 2), M["maroon"], door, bev=0.01)
box("DoorLock", (0.09, 0.03, 0.12), (0.36, 0.04, 1.05), M["brass"], door, bev=0.005)
sphere("DoorKnob", 0.022, (0.36, 0.07, 1.0), M["brass"], door)
painted_sign("DoorFu", 0.3, 0.3, (0, 0.05, 1.55), (0, 0, 0), door)
for sx in (dx0 - 0.04, dx1 + 0.04):
    box("DoorCasing", (0.08, 0.04, dz1 + 0.06), (sx, Y0 + 0.02, (dz1 + 0.06) / 2), M["maroon"], ROOT, bev=0.004)
box("DoorHeadCasing", (dx1 - dx0 + 0.24, 0.05, 0.1), (dcx, Y0 + 0.025, dz1 + 0.07), M["maroon"], ROOT, bev=0.004)
box("Doormat", (0.8, 0.5, 0.012), (dcx, Y0 + 0.45, 0.006), M["pad"], ROOT, bev=0.004)

# Arch to the kitchen: a plain opening with a wooden casing and a short floral valance (the kitchen stays in view)
ay0, ay1, az0, az1 = ARCH
for sy in (ay0 - 0.04, ay1 + 0.04):
    box("ArchCasing", (0.04, 0.08, az1 + 0.04), (X0 + 0.02, sy, (az1 + 0.04) / 2), M["maroon"], ROOT, bev=0.004)
box("ArchHead", (0.05, ay1 - ay0 + 0.24, 0.1), (X0 + 0.025, (ay0 + ay1) / 2, az1 + 0.05), M["maroon"], ROOT, bev=0.004)
tube("ArchRod", [(X0 + 0.05, ay0, az1 - 0.05), (X0 + 0.05, ay1, az1 - 0.05)], 0.008, M["chrome"], ROOT)
pts = [(X0 + 0.06 + 0.01 * math.sin(k * 2.3), ay0 + (ay1 - ay0) * k / 40) for k in range(41)]
outline = pts + [(x + 0.008, y) for (x, y) in reversed(pts)]
c = poly_extrude("ArchValance", outline, 0.24, (0, 0, az1 - 0.28), M["floral"], ROOT)
for p in c.data.polygons:
    p.use_smooth = True

# Ceiling: a fluorescent tube in a white batten, and a pendant with an enamel shade over the table
box("TubeBatten", (1.3, 0.1, 0.05), (0.15, 0.3, H - 0.03), M["enamel"], ROOT, bev=0.01)
cyl("TubeLight", 0.017, 1.2, (0.15 - 0.6, 0.3, H - 0.08), M["tube_light"], ROOT, rot=(0, R(90), 0), verts=12, bev=0)
empty("LIGHT_ceiling", (0.15, 0.3, H - 0.45), ROOT)

# ---------------------------------------------------------------- kitchen (through the arch)
KX0, KX1 = -6.4, X0 - T
kitchen = empty("Kitchen", (0, 0, 0), ROOT)
box("KitchenFloor", (KX1 - KX0, 3.4, 0.1), ((KX0 + KX1) / 2, -1.8, -0.049), M["terrazzo"], kitchen, bev=0)
box("KitchenCeiling", (KX1 - KX0, 3.4, 0.08), ((KX0 + KX1) / 2, -1.8, H + 0.04), M["plaster"], kitchen, bev=0)
box("KitchenWallBack", (T, 3.4, H), (KX0 - T / 2, -1.8, H / 2), M["lime"], kitchen, bev=0)
box("KitchenWallN", (KX1 - KX0, T, H), ((KX0 + KX1) / 2, -0.1 + T / 2, H / 2), M["lime"], kitchen, bev=0)
box("KitchenWallS", (KX1 - KX0, T, H), ((KX0 + KX1) / 2, -3.5 - T / 2, H / 2), M["lime"], kitchen, bev=0)
box("KitchenTiles", (0.01, 3.4, 1.5), (KX0 + 0.005, -1.8, 0.75), M["tile"], kitchen, bev=0)
# a tiled concrete counter with a two-ring gas stove and aluminium pots
box("KCounter", (0.62, 2.2, 0.8), (KX0 + 0.31, -2.2, 0.4), M["terrazzo"], kitchen, bev=0.01)
box("KCounterTop", (0.66, 2.24, 0.04), (KX0 + 0.33, -2.2, 0.82), M["tile"], kitchen, bev=0.006)
st = empty("GasStove", (KX0 + 0.33, -2.75, 0.84), kitchen)
box("StoveBody", (0.4, 0.7, 0.09), (0, 0, 0.045), M["alu"], st, bev=0.01)
for sy in (-0.17, 0.17):
    torus("Burner", 0.06, 0.012, (0, sy, 0.1), M["iron"], st, seg=20, rseg=6)
    for k in range(4):
        a = R(k * 90 + 45)
        box("PanSupport", (0.12, 0.01, 0.012), (math.cos(a) * 0.05, sy + math.sin(a) * 0.05, 0.105), M["iron"], st,
            rot=(0, 0, a), bev=0)
    cyl("StoveKnob", 0.018, 0.02, (0.21, sy, 0.045), M["black"], st, rot=(0, R(90), 0), verts=12, bev=0.002)
lathe("Wok", [(0, 0.0), (0.1, 0.01), (0.17, 0.06), (0.18, 0.08), (0.17, 0.08), (0.095, 0.02), (0, 0.012)],
      (KX0 + 0.33, -2.92, 0.95), M["iron"], kitchen, seg=32)
lathe("Pot", [(0, 0), (0.11, 0), (0.115, 0.14), (0.12, 0.145), (0.11, 0.145), (0.108, 0.01), (0, 0.01)],
      (KX0 + 0.33, -2.58, 0.95), M["alu"], kitchen, seg=32)
lathe("PotLid", [(0, 0.03), (0.02, 0.03), (0.02, 0.02), (0.118, 0.0), (0, 0.0)], (KX0 + 0.33, -2.58, 1.095), M["alu"],
      kitchen, seg=32)
thermos("KThermosA", (KX0 + 0.25, -1.55, 0.84), kitchen, M["bamboo"])
thermos("KThermosB", (KX0 + 0.42, -1.45, 0.84), kitchen, M["enamel_red"])
# a screened wooden food cupboard (纱橱) on legs
cb = empty("FoodCupboard", (KX0 + 0.3, -0.6, 0), kitchen)
box("CupBody", (0.5, 0.8, 1.2), (0, 0, 0.3 + 0.6), M["chestnut"], cb, bev=0.01)
for sy in (-0.2, 0.2):
    box("CupScreen", (0.01, 0.34, 0.5), (0.255, sy, 1.15), M["iron"], cb, bev=0)
    box("CupDoorLow", (0.01, 0.34, 0.4), (0.255, sy, 0.6), M["chestnut"], cb, bev=0.004)
    sphere("CupKnob", 0.012, (0.27, sy * 0.2, 0.9), M["brass"], cb)
for x in (-0.22, 0.22):
    for y in (-0.36, 0.36):
        box("CupLeg", (0.04, 0.04, 0.3), (x, y, 0.15), M["chestnut"], cb, bev=0.004)
# the white fridge (双鹿-style), with Dad's contact list on the door
fr_ = box("Fridge", (0.6, 0.6, 1.4), (KX0 + 1.1, -0.45, 0.7), M["enamel"], kitchen, bev=0.05, segs=4)
box("FridgeHandle", (0.03, 0.03, 0.3), (KX0 + 1.35, -0.77, 1.05), M["chrome"], kitchen, bev=0.008)
box("FridgeBadge", (0.12, 0.01, 0.03), (KX0 + 1.1, -0.755, 1.3), M["red"], kitchen, bev=0.002)
box("FridgeSplit", (0.6, 0.012, 0.012), (KX0 + 1.1, -0.755, 0.95), M["grey_plastic"], kitchen, bev=0)
box("FridgeContacts", (0.2, 0.004, 0.28), (KX0 + 1.0, -0.758, 1.12), M["paper"], kitchen, bev=0)
# a bare bulb on a flex, and the kitchen calendar
tube("KitchenCord", [(KX0 + 1.1, -1.9, H - 0.4), (KX0 + 1.1, -1.9, H)], 0.004, M["black"], kitchen, smooth_path=False)
lathe("KitchenShade", [(0.0, 0.1), (0.03, 0.1), (0.14, 0.02), (0.15, 0.0), (0.14, 0.0), (0.025, 0.09), (0.0, 0.09)],
      (KX0 + 1.1, -1.9, H - 0.52), M["enamel"], kitchen, cap_top=False, cap_bottom=False)
sphere("KitchenBulb", 0.045, (KX0 + 1.1, -1.9, H - 0.52), M["bulb"], kitchen)
empty("LIGHT_kitchen", (KX0 + 1.1, -1.9, H - 0.7), ROOT)
painted_sign("KitchenCalendar", 0.32, 0.46, (KX0 + 0.02, -1.0, 1.75), (0, 0, R(90)), kitchen)

# ---------------------------------------------------------------- Grandma's corner: the rattan armchair
CH = empty("Armchair", (-2.75, 1.85, 0), ROOT, (0, 0, R(35)))
SEAT_Z = 0.42
rattan = []
# a hoop frame: two side loops make the legs and arms, a curved back hoop on top
for sx in (-0.36, 0.36):
    rattan.append(tube("RattanSide", [(sx, -0.38, 0.0), (sx, -0.36, SEAT_Z - 0.02), (sx, -0.34, 0.64),
                                      (sx * 1.04, -0.1, 0.66), (sx * 1.04, 0.2, 0.68), (sx, 0.3, 0.6),
                                      (sx, 0.32, 0.0)], 0.022, M["rattan"], CH, rseg=10))
    for z in (0.12, 0.26):
        rattan.append(tube("RattanSideRail", [(sx, -0.37, z), (sx, 0.31, z)], 0.012, M["rattan"], CH, rseg=8,
                           smooth_path=False))
back = [(math.sin(t) * 0.4, 0.3 + 0.08 * math.cos(t), 0.45 + 0.55 * math.cos(t * 0.5) ** 1.4)
        for t in [(-1.45 + 2.9 * i / 18) for i in range(19)]]
rattan.append(tube("RattanBackHoop", back, 0.024, M["rattan"], CH, rseg=10))
for i in range(13):
    x = -0.33 + i * 0.055
    top = 0.45 + 0.55 * math.cos(math.asin(max(-1, min(1, x / 0.4))) * 0.5) ** 1.4 - 0.03
    rattan.append(tube("RattanBackRib", [(x, 0.3, SEAT_Z + 0.02), (x * 1.02, 0.34, (SEAT_Z + top) / 2), (x, 0.33, top)],
                       0.007, M["rattan"], CH, rseg=6))
for z in (0.62, 0.8):
    rattan.append(tube("RattanBackWeave", [(-0.36, 0.33, z), (0, 0.37, z), (0.36, 0.33, z)], 0.006, M["rattan"], CH,
                       rseg=6))
rattan.append(tube("RattanSeatFront", [(-0.36, -0.36, SEAT_Z), (0.36, -0.36, SEAT_Z)], 0.02, M["rattan"], CH, rseg=8,
                   smooth_path=False))
join(rattan, "RattanFrame")
box("RattanSeat", (0.7, 0.68, 0.03), (0, -0.03, SEAT_Z), M["rattan"], CH, bev=0.01)
cushion("SeatPad", (0.6, 0.58, 0.07), (0, -0.04, SEAT_Z + 0.05), M["pad"], CH, puff=0.3, levels=2)
cushion("BackPad", (0.5, 0.07, 0.42), (0, 0.26, SEAT_Z + 0.32), M["floral"], CH, rot=(R(-8), 0, 0), puff=0.25,
        levels=2)
empty("GRANDMA_SEAT", (0, -0.02, 0.50), CH)

# beside her: a stool with the desk lamp and a radio; a thermos on the floor
sd = stool("SideStool", (-2.0, 2.55, 0), rot=R(10), h=0.55, top=0.34)
lp = empty("DeskLamp", (-2.0, 2.6, 0.55), ROOT)
lathe("LampBase", [(0, 0), (0.07, 0), (0.07, 0.015), (0.02, 0.03), (0, 0.03)], (0, 0, 0), M["iron"], lp, seg=24)
tube("LampArm", [(0, 0, 0.03), (0, 0.02, 0.25), (0, -0.06, 0.38)], 0.007, M["iron"], lp, rseg=8)
lathe("LampShade", [(0.0, 0.08), (0.02, 0.08), (0.09, 0.0), (0.085, 0.0), (0.017, 0.075), (0, 0.075)],
      (0, -0.07, 0.3), M["shade"], lp, cap_top=False, cap_bottom=False, seg=28)
sphere("LampBulb", 0.025, (0, -0.07, 0.32), M["bulb"], lp)
empty("LIGHT_floorlamp", (-2.0, 2.55, 0.85), ROOT)
thermos("ChairThermos", (-2.25, 2.25, 0), ROOT, M["bamboo"])
enamel_mug("SideMug", (-1.9, 2.45, 0.55), rot=R(30))

# ---------------------------------------------------------------- back wall: chest of drawers and keepsakes
CHX, CHW, CHD, CHH = -1.0, 1.0, 0.48, 1.0
ch = empty("ChestOfDrawers", (CHX, Y1 - CHD / 2 - 0.02, 0), ROOT)
box("ChestBody", (CHW, CHD, CHH - 0.1), (0, 0, 0.1 + (CHH - 0.1) / 2), M["chestnut"], ch, bev=0.012)
box("ChestTop", (CHW + 0.04, CHD + 0.03, 0.03), (0, -0.01, CHH + 0.015), M["chestnut"], ch, bev=0.008)
for x in (-CHW / 2 + 0.04, CHW / 2 - 0.04):
    for y in (-CHD / 2 + 0.04, CHD / 2 - 0.04):
        box("ChestFoot", (0.05, 0.05, 0.1), (x, y, 0.05), M["chestnut"], ch, bev=0.006)
rows = [0.16, 0.16, 0.16, 0.16, 0.16]
z = 0.12
for i, rh in enumerate(rows):
    if i == 0:
        for sx in (-0.24, 0.24):
            box("Drawer", (0.46, 0.015, rh - 0.02), (sx, -CHD / 2 - 0.006, z + rh / 2), M["chestnut"], ch, bev=0.006)
            box("DrawerPull", (0.1, 0.02, 0.018), (sx, -CHD / 2 - 0.02, z + rh / 2), M["brass"], ch, bev=0.004)
    else:
        box("Drawer", (CHW - 0.04, 0.015, rh - 0.02), (0, -CHD / 2 - 0.006, z + rh / 2), M["chestnut"], ch, bev=0.006)
        for sx in (-0.28, 0.28):
            box("DrawerPull", (0.1, 0.02, 0.018), (sx, -CHD / 2 - 0.02, z + rh / 2), M["brass"], ch, bev=0.004)
    z += rh + 0.005
box("ChestLace", (CHW - 0.06, CHD - 0.06, 0.003), (0, -0.01, CHH + 0.031), M["lace"], ch, bev=0)
box("ChestGlass", (CHW + 0.02, CHD + 0.01, 0.008), (0, -0.01, CHH + 0.036), M["glass"], ch, bev=0)
TOP = CHH + 0.04
# a standing mirror with a carved frame, at the back of the chest
mr = empty("ChestMirror", (0.12, CHD / 2 - 0.08, TOP), ch)
box("MirrorFrame", (0.36, 0.03, 0.5), (0, 0, 0.27), M["chestnut"], mr, bev=0.01)
box("MirrorGlass", (0.3, 0.004, 0.44), (0, -0.017, 0.27), M["mirror"], mr, bev=0)
box("MirrorFoot", (0.4, 0.12, 0.03), (0, 0.0, 0.015), M["chestnut"], mr, bev=0.006)
# the wedding photo, standing on the chest
frame_picture("PROP_wedding_photo", 0.24, 0.3, (CHX - 0.32, Y1 - 0.3, TOP + 0.15), (0, 0, R(12)), ROOT, stand=True,
              mat_frame=M["cherry"])
# the pigeon-race trophy: a small brass cup on a wooden plinth
tr = empty("PROP_trophy", (CHX + 0.36, Y1 - 0.3, TOP), ROOT)
box("TrophyPlinth", (0.11, 0.11, 0.06), (0, 0, 0.03), M["walnut"], tr, bev=0.008)
box("TrophyPlate", (0.07, 0.004, 0.025), (0, -0.057, 0.03), M["brass"], tr, bev=0.001)
lathe("TrophyCup", [(0, 0.06), (0.025, 0.06), (0.03, 0.07), (0.008, 0.085), (0.008, 0.12), (0.02, 0.13),
                    (0.05, 0.17), (0.058, 0.22), (0.054, 0.22), (0.045, 0.175), (0, 0.16)], (0, 0, 0), M["brass"], tr,
      seg=36)
for sx in (-1, 1):
    tube("TrophyHandle", [(sx * 0.052, 0, 0.21), (sx * 0.085, 0, 0.2), (sx * 0.08, 0, 0.17), (sx * 0.035, 0, 0.165)],
         0.005, M["brass"], tr, rseg=6)
# a small dove on the lid
sphere("TrophyDove", 0.022, (0, 0, 0.235), M["brass"], tr, scale=(1.4, 0.8, 0.8))
enamel_mug("ChestMug", (CHX - 0.02, Y1 - 0.36, TOP), rot=R(-20))

# on the wall above: the framed award (奖状) between two photos, and a calendar to the side
frame_picture("PROP_ribbon", 0.52, 0.38, (CHX, Y1 - 0.015, 1.72), (0, 0, 0), ROOT, mat_frame=M["gold"], fw=0.025)
frame_picture("WallFrameA", 0.26, 0.34, (CHX - 0.52, Y1 - 0.015, 1.78), (0, 0, 0), ROOT, mat_frame=M["walnut"])
frame_picture("WallFrameB", 0.22, 0.28, (CHX + 0.5, Y1 - 0.015, 1.8), (0, 0, 0), ROOT, mat_frame=M["walnut"])
painted_sign("WallCalendar", 0.36, 0.54, (0.05, Y1 - 0.01, 1.62), (0, 0, 0), ROOT)
tube("CalendarNail", [(0.05, Y1 - 0.005, 1.93), (0.05, Y1 - 0.03, 1.93)], 0.003, M["iron"], ROOT, smooth_path=False)

# ---------------------------------------------------------------- left wall: the sewing machine and the wall clock
sm = empty("SewingMachine", (X0 + 0.32, 0.4, 0), ROOT, (0, 0, R(90)))
# cast-iron treadle stand
for sx in (-0.36, 0.36):
    pts = [(-0.04, 0.0), (0.04, 0.0), (0.03, 0.4), (0.06, 0.7), (-0.06, 0.7), (-0.03, 0.4)]
    plate_xz("TreadleLeg", [(sx + x, z) for x, z in pts], -0.17, -0.15, M["iron"], sm)
    plate_xz("TreadleLegB", [(sx + x, z) for x, z in pts], 0.15, 0.17, M["iron"], sm)
    box("TreadleFoot", (0.06, 0.36, 0.03), (sx, 0, 0.015), M["iron"], sm, bev=0.004)
box("TreadlePlate", (0.5, 0.26, 0.015), (0, -0.02, 0.12), M["iron"], sm, rot=(R(8), 0, 0), bev=0.004)
torus("TreadleWheel", 0.15, 0.01, (0.34, 0.0, 0.32), M["iron"], sm, rot=(0, R(90), 0), seg=32, rseg=6)
box("TreadleBar", (0.72, 0.02, 0.02), (0, 0, 0.22), M["iron"], sm, bev=0)
# the wooden top with drawers
box("SewTop", (0.92, 0.46, 0.03), (0, 0, 0.75), M["chestnut"], sm, bev=0.008)
box("SewApron", (0.88, 0.42, 0.06), (0, 0, 0.705), M["chestnut"], sm, bev=0.006)
for sx in (-0.33, 0.33):
    box("SewDrawer", (0.2, 0.4, 0.14), (sx, 0, 0.6), M["chestnut"], sm, bev=0.006)
    box("SewDrawerPull", (0.05, 0.015, 0.015), (sx, -0.207, 0.6), M["brass"], sm, bev=0.003)
# the black machine head (蝴蝶牌) with gold decals, a cloth cover folded beside it
hd = empty("SewHead", (0, 0.04, 0.765), sm)
box("HeadBed", (0.42, 0.18, 0.05), (0, 0, 0.025), M["iron"], hd, bev=0.01)
box("HeadPillar", (0.07, 0.1, 0.2), (0.15, 0, 0.15), M["iron"], hd, bev=0.02)
box("HeadArm", (0.38, 0.1, 0.07), (0.0, 0, 0.27), M["iron"], hd, bev=0.03)
box("HeadNose", (0.07, 0.1, 0.13), (-0.17, 0, 0.2), M["iron"], hd, bev=0.02)
cyl("HeadNeedle", 0.003, 0.08, (-0.17, -0.02, 0.06), M["chrome"], hd, verts=6, bev=0)
torus("HeadWheel", 0.055, 0.012, (0.22, 0, 0.23), M["chrome"], hd, rot=(0, R(90), 0), seg=24, rseg=6)
box("HeadDecal", (0.2, 0.003, 0.03), (0.0, -0.051, 0.27), M["gold"], hd, bev=0)
cyl("HeadSpool", 0.012, 0.03, (0.05, 0, 0.305), M["red"], hd, verts=12, bev=0)
cushion("SewCover", (0.18, 0.25, 0.04), (0.33, 0.0, 0.79), M["blue_cloth"], sm, puff=0.2, levels=1)

ck = empty("PROP_clock", (X0 + 0.05, 0.4, 1.72), ROOT, (0, 0, R(90)))
box("ClockCase", (0.34, 0.1, 0.7), (0, 0.0, 0.0), M["chestnut"], ck, bev=0.015)
box("ClockCaseTop", (0.4, 0.12, 0.05), (0, 0.0, 0.37), M["chestnut"], ck, bev=0.01)
box("ClockCaseFoot", (0.38, 0.12, 0.04), (0, 0.0, -0.37), M["chestnut"], ck, bev=0.01)
DY = -0.052
cyl("ClockDialPlate", 0.12, 0.004, (0, DY + 0.001, 0.18), M["clockface"], ck, rot=(R(90), 0, 0), origin="center",
    verts=48, bev=0)
torus("ClockBezel", 0.123, 0.008, (0, DY, 0.18), M["brass"], ck, rot=(R(90), 0, 0), seg=48, rseg=8)
for i in range(12):
    a = 2 * math.pi * i / 12
    box("ClockTick", (0.008, 0.003, 0.022 if i % 3 == 0 else 0.012),
        (math.sin(a) * 0.1, DY - 0.002, 0.18 + math.cos(a) * 0.1), M["black"], ck, rot=(0, -a, 0), bev=0)
box("ClockWindow", (0.26, 0.004, 0.34), (0, DY, -0.13), M["glass"], ck, bev=0)
box("ClockWindowBack", (0.26, 0.004, 0.34), (0, 0.03, -0.13), M["cherry"], ck, bev=0)
pend = empty("ClockPendulum", (0, DY + 0.03, 0.05), ck)
cyl("PendRod", 0.0035, 0.26, (0, 0, -0.26), M["brass_dark"], pend, bev=0, verts=10)
lathe("PendBob", [(0, -0.006), (0.04, -0.004), (0.05, 0), (0.04, 0.004), (0, 0.006)], (0, 0, -0.27), M["brass"], pend,
      rot=(R(90), 0, 0), seg=32)
hands = empty("ClockHands", (0, DY - 0.004, 0.18), ck)


def _hand(half, tail, tip):
    right = [(x, z) for x, z in half]
    return [(0.0, tail)] + right + [(0.0, tip)] + [(-x, z) for x, z in reversed(right)]


plate_xz("ClockHourHand", _hand([(0.006, -0.012), (0.004, 0.03), (0.007, 0.05), (0.002, 0.06)], -0.015, 0.065), 0.0,
         -0.0015, M["black"], hands)
plate_xz("ClockMinHand", _hand([(0.005, -0.015), (0.0025, 0.06), (0.005, 0.075), (0.0015, 0.088)], -0.02, 0.095),
         -0.0018, -0.0033, M["black"], hands)
cyl("ClockArbor", 0.006, 0.008, (0, DY - 0.006, 0.18), M["brass"], ck, rot=(R(90), 0, 0), origin="center", verts=12,
    bev=0.001)

# ---------------------------------------------------------------- under the window: the wood-armed sofa
SX, SY = 1.3, Y1 - 0.42
so = empty("Sofa", (SX, SY, 0), ROOT)
SW = 1.7
for sx in (-SW / 2, SW / 2):
    box("SofaArm", (0.07, 0.7, 0.06), (sx, 0, 0.62), M["chestnut"], so, bev=0.012)
    for sy in (-0.3, 0.3):
        box("SofaLeg", (0.05, 0.05, 0.62), (sx, sy, 0.31), M["chestnut"], so, bev=0.006)
    box("SofaSideRail", (0.04, 0.6, 0.04), (sx, 0, 0.2), M["chestnut"], so, bev=0.004)
box("SofaFrame", (SW, 0.66, 0.1), (0, 0, 0.32), M["chestnut"], so, bev=0.01)
box("SofaBackFrame", (SW, 0.06, 0.55), (0, 0.32, 0.65), M["chestnut"], so, bev=0.01)
for i in range(3):
    cushion("SofaSeat", (0.54, 0.6, 0.12), (-0.56 + i * 0.56, -0.02, 0.43), M["blue_cloth"], so, puff=0.25, levels=2)
    cushion("SofaBack", (0.54, 0.12, 0.42), (-0.56 + i * 0.56, 0.25, 0.72), M["blue_cloth"], so, rot=(R(-6), 0, 0),
            puff=0.25, levels=2)
    box("SofaLace", (0.36, 0.01, 0.26), (-0.56 + i * 0.56, 0.18, 0.85), M["lace"], so, rot=(R(-6), 0, 0), bev=0)
for sx in (-SW / 2, SW / 2):
    box("ArmLace", (0.1, 0.34, 0.004), (sx, -0.1, 0.652), M["lace"], so, bev=0)

# ---------------------------------------------------------------- the right wall: TV cabinet and wardrobe
tvc = empty("TvStand", (X1 - 0.27, 0.35, 0), ROOT, (0, 0, R(-90)))
box("TvCabBody", (1.3, 0.45, 0.5), (0, 0, 0.3), M["chestnut"], tvc, bev=0.01)
for sx in (-0.45, 0.0, 0.45):
    box("TvCabDoor", (0.42, 0.012, 0.36), (sx, -0.231, 0.3), M["chestnut"], tvc, bev=0.006)
    sphere("TvCabKnob", 0.012, (sx + 0.15, -0.245, 0.3), M["brass"], tvc)
for sx in (-0.6, 0.6):
    box("TvCabFoot", (0.06, 0.4, 0.05), (sx, 0, 0.025), M["chestnut"], tvc, bev=0.006)
box("TvCabLace", (1.1, 0.38, 0.004), (0, -0.02, 0.552), M["lace"], tvc, bev=0)
tv = empty("PROP_tv", (X1 - 0.3, 0.2, 0.554), ROOT, (0, 0, R(-90)))
box("TvBody", (0.62, 0.46, 0.5), (0, 0.05, 0.25), M["grey_plastic"], tv, bev=0.03)
box("TvBezel", (0.6, 0.02, 0.46), (0, -0.18, 0.25), M["grey_plastic"], tv, bev=0.02)
box("TvScreen", (0.44, 0.012, 0.34), (-0.05, -0.19, 0.27), M["crt"], tv, bev=0.02)
for i in range(4):
    box("TvButton", (0.025, 0.01, 0.012), (0.23, -0.195, 0.38 - i * 0.03), M["black"], tv, bev=0.002)
box("TvSpeaker", (0.06, 0.008, 0.12), (0.23, -0.192, 0.15), M["black"], tv, bev=0.003)
box("TvCover", (0.58, 0.4, 0.004), (0, 0.06, 0.5), M["lace"], tv, bev=0)
for k in (-1, 1):
    tube("TvAerial", [(0.0, 0.15, 0.5), (k * 0.18, 0.2, 0.85)], 0.004, M["chrome"], tv, smooth_path=False)
cyl("TvAerialBase", 0.04, 0.03, (0, 0.15, 0.5), M["black"], tv, verts=16, bev=0.004)
# a cassette player and tapes beside the TV
rc = empty("CassettePlayer", (X1 - 0.3, -0.12, 0.554), ROOT, (0, 0, R(-90)))
box("CassBody", (0.34, 0.12, 0.16), (0, 0, 0.08), M["black"], rc, bev=0.015)
for sx in (-0.11, 0.11):
    cyl("CassSpeaker", 0.045, 0.006, (sx, -0.062, 0.08), M["grey_plastic"], rc, rot=(R(90), 0, 0), origin="center",
        verts=24, bev=0)
box("CassDeck", (0.1, 0.006, 0.06), (0, -0.062, 0.09), M["glass"], rc, bev=0)
tube("CassHandle", [(-0.14, 0, 0.16), (-0.12, 0, 0.2), (0.12, 0, 0.2), (0.14, 0, 0.16)], 0.005, M["chrome"], rc)
for i in range(3):
    box("Tape", (0.11, 0.07, 0.017), (X1 - 0.3, -0.32, 0.554 + 0.009 + i * 0.018), M["washing"][i], ROOT,
        rot=(0, 0, R(random.uniform(-8, 8))), bev=0.002)
# the 1997 plate on a little stand
mp = empty("PROP_moon_plate", (X1 - 0.3, 0.78, 0.554), ROOT, (0, 0, R(-90)))
cyl("PlateDisc", 0.11, 0.01, (0, 0.0, 0.12), M["ceramic"], mp, rot=(R(80), 0, 0), origin="center", verts=40, bev=0.003)
torus("PlateRim", 0.108, 0.004, (0, -0.006, 0.12), M["gold"], mp, rot=(R(80), 0, 0), seg=40, rseg=6)
painted_sign("PlateFace", 0.15, 0.15, (0, -0.008, 0.12), (R(-10), 0, 0), mp, thick=0.002)
tube("PlateStand", [(-0.05, 0.03, 0.0), (0, 0.04, 0.1), (0.05, 0.03, 0.0)], 0.003, M["brass"], mp, rseg=6)
# photos on the right wall
frame_picture("PROP_family_frames", 0.5, 0.36, (X1 - 0.015, 0.35, 1.62), (0, 0, R(-90)), ROOT, mat_frame=M["walnut"])
frame_picture("WallFrameC", 0.22, 0.28, (X1 - 0.015, -0.3, 1.7), (0, 0, R(-90)), ROOT, mat_frame=M["walnut"])
frame_picture("WallFrameD", 0.22, 0.28, (X1 - 0.015, 1.0, 1.7), (0, 0, R(-90)), ROOT, mat_frame=M["walnut"])
empty("LIGHT_tvglow", (X1 - 0.8, 0.2, 0.7), ROOT)
# the mirrored wardrobe (大衣柜) in the back-right corner
wd = empty("Wardrobe", (X1 - 0.32, 2.15, 0), ROOT, (0, 0, R(-90)))
box("WardBody", (1.2, 0.6, 1.9), (0, 0, 0.1 + 0.95), M["chestnut"], wd, bev=0.012)
box("WardCrown", (1.26, 0.64, 0.06), (0, 0, 2.08), M["chestnut"], wd, bev=0.01)
box("WardBase", (1.24, 0.62, 0.1), (0, 0, 0.05), M["chestnut"], wd, bev=0.008)
box("WardDoorL", (0.58, 0.015, 1.5), (-0.3, -0.306, 1.15), M["chestnut"], wd, bev=0.006)
box("WardMirror", (0.46, 0.006, 1.3), (-0.3, -0.315, 1.15), M["mirror"], wd, bev=0)
box("WardDoorR", (0.58, 0.015, 1.5), (0.3, -0.306, 1.15), M["chestnut"], wd, bev=0.006)
box("WardPanelR", (0.44, 0.01, 1.2), (0.3, -0.315, 1.15), M["cherry"], wd, bev=0.01)
box("WardDrawer", (1.14, 0.015, 0.2), (0, -0.306, 0.25), M["chestnut"], wd, bev=0.006)
for sx in (-0.04, 0.04):
    box("WardPull", (0.015, 0.02, 0.12), (sx, -0.32, 1.15), M["brass"], wd, bev=0.004)
box("WardDrawerPull", (0.12, 0.02, 0.018), (0, -0.32, 0.25), M["brass"], wd, bev=0.004)
# a suitcase and a quilt bundle on top
box("Suitcase", (0.6, 0.4, 0.18), (0.15, 0, 2.2), M["maroon"], wd, bev=0.02)
cushion("QuiltBundle", (0.5, 0.4, 0.2), (-0.3, 0, 2.21), M["floral"], wd, puff=0.4, levels=2)

# ---------------------------------------------------------------- middle: the square table (八仙桌) and stools
TX, TY, TH, TW = 0.15, 0.2, 0.78, 0.9
tb = empty("SquareTable", (TX, TY, 0), ROOT)
box("TableTop", (TW, TW, 0.04), (0, 0, TH - 0.02), M["chestnut"], tb, bev=0.01)
box("TableApron", (TW - 0.08, TW - 0.08, 0.08), (0, 0, TH - 0.08), M["chestnut"], tb, bev=0.006)
o = TW / 2 - 0.05
for x in (-o, o):
    for y in (-o, o):
        box("TableLeg", (0.055, 0.055, TH - 0.04), (x, y, (TH - 0.04) / 2), M["chestnut"], tb, bev=0.006)
for y in (-o, o):
    box("TableStretcher", (2 * o, 0.03, 0.04), (0, y, 0.18), M["chestnut"], tb, bev=0.004)
for x in (-o, o):
    box("TableStretcher", (0.03, 2 * o, 0.04), (x, 0, 0.24), M["chestnut"], tb, bev=0.004)
# a cut-glass plate of 桃酥 (PROP_cookies), the album (PROP_album), the reading glasses (PROP_glasses)
TT = TH
ck2 = empty("PROP_cookies", (TX + 0.22, TY - 0.14, TT), ROOT)
lathe("CookiePlate", [(0, 0), (0.09, 0), (0.11, 0.012), (0.125, 0.02), (0.12, 0.022), (0.1, 0.014), (0, 0.008)],
      (0, 0, 0), M["ceramic"], ck2, seg=36)
torus("CookiePlateRim", 0.122, 0.003, (0, 0, 0.021), M["enamel_blue"], ck2, seg=36, rseg=6)
for i, (cx, cy, cz) in enumerate([(-0.035, -0.02, 0.012), (0.035, -0.015, 0.012), (0.0, 0.035, 0.012),
                                  (0.0, 0.0, 0.03), (-0.04, 0.03, 0.03)]):
    cyl("Taosu", 0.034, 0.016, (cx, cy, cz), M["cookie"], ck2, rot=(R(random.uniform(-6, 6)), R(random.uniform(-6, 6)), 0),
        verts=20, bev=0.005)
al = empty("PROP_album", (TX - 0.17, TY + 0.06, TT), ROOT, (0, 0, R(-14)))
box("AlbumCover", (0.34, 0.27, 0.05), (0, 0, 0.025), M["maroon"], al, bev=0.008)
box("AlbumPages", (0.32, 0.25, 0.04), (0.008, 0, 0.025), M["paper"], al, bev=0.003)
box("AlbumLabel", (0.12, 0.002, 0.03), (0, -0.136, 0.025), M["gold"], al, bev=0)
gl = empty("PROP_glasses", (TX - 0.02, TY - 0.3, TT), ROOT, (0, 0, R(-10)))
box("GlassesCase", (0.16, 0.06, 0.035), (0, 0.02, 0.0175), M["enamel_red"], gl, bev=0.015)
for sx in (-0.028, 0.028):
    torus("GlassesRim", 0.022, 0.0025, (sx, -0.04, 0.042), M["gold"], gl, rot=(R(70), 0, 0), seg=24, rseg=5)
tube("GlassesBridge", [(-0.007, -0.04, 0.047), (0, -0.04, 0.05), (0.007, -0.04, 0.047)], 0.002, M["gold"], gl, rseg=5)
enamel_mug("TableMug", (TX - 0.3, TY + 0.32, TT), rot=R(40))
thermos("TableThermos", (TX + 0.3, TY + 0.3, TT), ROOT, M["enamel_red"], h=0.3)
for (dx, dy, r) in ((0, -0.62, 0), (0, 0.62, 0), (-0.62, 0, 90), (0.62, 0, 90)):
    stool(f"TableStool", (TX + dx, TY + dy, 0), rot=R(r + random.uniform(-6, 6)))

# ---------------------------------------------------------------- the front wall: hall cabinet, router, phone
hc = empty("HallCabinet", (-0.5, Y0 + 0.21, 0), ROOT)
box("HallCabBody", (1.0, 0.38, 0.74), (0, 0, 0.06 + 0.37), M["chestnut"], hc, bev=0.01)
box("HallCabTop", (1.04, 0.42, 0.03), (0, 0, 0.815), M["chestnut"], hc, bev=0.008)
for sx in (-0.25, 0.25):
    box("HallCabDoor", (0.46, 0.012, 0.6), (sx, 0.196, 0.4), M["chestnut"], hc, bev=0.006)
    sphere("HallCabKnob", 0.012, (sx - 0.18 * (1 if sx > 0 else -1), 0.21, 0.45), M["brass"], hc)
for sx in (-0.46, 0.46):
    box("HallCabFoot", (0.05, 0.34, 0.06), (sx, 0, 0.03), M["chestnut"], hc, bev=0.004)
box("HallLace", (0.5, 0.3, 0.003), (-0.28, 0, 0.832), M["lace"], hc, bev=0)
# the router (the only new thing in the room), with four blinking lights
rt = empty("PROP_router", (-0.2, Y0 + 0.24, 0.83), ROOT, (0, 0, R(180)))
box("RouterBody", (0.24, 0.13, 0.035), (0, 0, 0.0175), M["enamel"], rt, bev=0.008)
for sx in (-0.08, 0.08):
    tube("RouterAntenna", [(sx, 0.05, 0.03), (sx, 0.06, 0.2)], 0.006, M["enamel"], rt, smooth_path=False)
for i in range(4):
    box(f"RouterLED{i}", (0.007, 0.0016, 0.0035), (0.05 + i * 0.016, -0.066, 0.02), M["led"], rt, bev=0)
nt = empty("PROP_note", (-0.32, Y0 + 0.13, 0.85), ROOT)
box("NoteSheet", (0.1, 0.002, 0.1), (0, 0, 0.05), M["note"], nt, rot=(0, R(-4), 0), bev=0)
# the red phone with its number strip, on the lace
ph = empty("PROP_phone", (-0.78, Y0 + 0.24, 0.832), ROOT, (0, 0, R(195)))
box("PhoneBase", (0.2, 0.22, 0.07), (0, 0, 0.035), M["red"], ph, bev=0.025)
box("PhoneHandset", (0.22, 0.05, 0.04), (0, 0.06, 0.09), M["red"], ph, bev=0.018)
for sx in (-0.09, 0.09):
    box("PhoneCradle", (0.04, 0.06, 0.03), (sx, 0.06, 0.07), M["red"], ph, bev=0.008)
box("PhoneKeys", (0.12, 0.09, 0.006), (0, -0.04, 0.072), M["ceramic"], ph, rot=(R(-12), 0, 0), bev=0.002)
for i in range(12):
    box("PhoneKey", (0.026, 0.016, 0.006), (-0.035 + (i % 3) * 0.035, -0.072 + (i // 3) * 0.021, 0.078), M["grey_plastic"],
        ph, rot=(R(-12), 0, 0), bev=0.002)
box("PhoneStrip", (0.1, 0.002, 0.025), (0, -0.111, 0.035), M["paper"], ph, bev=0)
tube("PhoneCord", [(0.1, 0.06, 0.08), (0.13, 0.0, 0.03), (0.12, -0.08, 0.0)], 0.004, M["red"], ph)
# by the door: a coat stand with Grandpa's cap and a scarf, a shoe rack with cloth shoes, an umbrella
cs = empty("CoatStand", (1.6, Y0 + 0.3, 0), ROOT)
lathe("CoatBase", [(0, 0), (0.18, 0), (0.18, 0.03), (0.03, 0.06), (0, 0.06)], (0, 0, 0), M["chestnut"], cs, seg=24)
cyl("CoatPole", 0.02, 1.75, (0, 0, 0.05), M["chestnut"], cs, verts=12, bev=0.003)
for k in range(4):
    a = R(k * 90 + 20)
    tube("CoatHook", [(0, 0, 1.62), (math.cos(a) * 0.14, math.sin(a) * 0.14, 1.7)], 0.008, M["chestnut"], cs)
cushion("Cap", (0.2, 0.2, 0.06), (0.11, 0.05, 1.74), M["blue_cloth"], cs, puff=0.6, levels=2)
box("Scarf", (0.05, 0.12, 0.7), (-0.12, -0.05, 1.32), M["washing"][0], cs, rot=(0, R(8), 0), bev=0.01)
sr = empty("ShoeRack", (1.6, Y0 + 0.72, 0), ROOT, (0, 0, R(90)))
for z in (0.05, 0.25):
    box("RackShelf", (0.7, 0.28, 0.02), (0, 0, z), M["bamboo"], sr, bev=0.004)
for sx in (-0.33, 0.33):
    box("RackSide", (0.02, 0.28, 0.32), (sx, 0, 0.16), M["bamboo"], sr, bev=0.003)
for i, sx in enumerate((-0.2, -0.1, 0.1, 0.2)):
    for z in (0.07, 0.27):
        box("ClothShoe", (0.08, 0.24, 0.05), (sx, 0.0, z + 0.025), M["black"], sr, bev=0.02)
        box("ShoeSole", (0.08, 0.24, 0.012), (sx, 0.0, z + 0.006), M["paper"], sr, bev=0.004)

# ---------------------------------------------------------------- details: ceiling fan, clivia, birdcage, recipe
# a ceiling fan (吊扇) over the middle of the room, still for the winter
fan = empty("CeilingFan", (TX + 0.9, TY - 0.6, H), ROOT)
cyl("FanRod", 0.012, 0.35, (0, 0, -0.35), M["enamel"], fan, verts=12, bev=0)
lathe("FanMotor", [(0, 0), (0.1, 0.0), (0.12, 0.05), (0.1, 0.1), (0.03, 0.12), (0, 0.12)], (0, 0, -0.47), M["enamel"],
      fan, seg=32)
for k in range(3):
    a = R(k * 120 + 15)
    box("FanBlade", (0.62, 0.11, 0.008), (math.cos(a) * 0.42, math.sin(a) * 0.42, -0.43), M["enamel"], fan,
        rot=(R(6), 0, a), bev=0.004)
# a clivia (君子兰) on a little flower stand by the sofa
fs_ = empty("FlowerStand", (2.45, Y1 - 0.4, 0), ROOT)
box("StandTop", (0.32, 0.32, 0.03), (0, 0, 0.72), M["chestnut"], fs_, bev=0.006)
for x in (-0.13, 0.13):
    for y in (-0.13, 0.13):
        box("StandLeg", (0.03, 0.03, 0.71), (x, y, 0.355), M["chestnut"], fs_, bev=0.004)
lathe("CliviaPot", [(0, 0), (0.08, 0), (0.1, 0.16), (0.11, 0.17), (0, 0.17)], (0, 0, 0.735), M["enamel_blue"], fs_,
      seg=24)
cl = []
for k in range(10):
    a = R(90 if k % 2 else -90) + R(random.uniform(-8, 8))
    ln = 0.25 + 0.03 * (k // 2)
    base = Vector((0, 0, 0.9 + 0.008 * k))
    tip = base + Vector((math.cos(a) * ln, math.sin(a) * ln * 0.25, 0.12 + 0.02 * (k // 2)))
    mid = (base + tip) / 2 + Vector((0, 0, 0.05))
    cl.append(tube("CliviaLeaf", [tuple(base), tuple(mid), tuple(tip)], (0.018, 0.008), M["leaf"], fs_, rseg=4))
join(cl, "CliviaLeaves")
# a birdcage hanging in the window (爷爷 kept birds as well as pigeons)
bc = empty("Birdcage", (wx0 + 0.25, Y1 - 0.22, 1.55), ROOT)
tube("CageHook", [(0, 0, 0.55), (0, 0, 0.42)], 0.004, M["iron"], bc, smooth_path=False)
torus("CageTopRing", 0.03, 0.005, (0, 0, 0.42), M["bamboo"], bc, seg=16, rseg=6)
cyl("CageBase", 0.13, 0.03, (0, 0, -0.03), M["bamboo"], bc, verts=24, bev=0.004)
bars = []
for k in range(18):
    a = 2 * math.pi * k / 18
    bars.append(tube("CageBar", [(math.cos(a) * 0.12, math.sin(a) * 0.12, 0.0), (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.26),
                                 (math.cos(a) * 0.03, math.sin(a) * 0.03, 0.41)], 0.0025, M["bamboo"], bc, rseg=4))
join(bars, "CageBars")
torus("CageRing", 0.12, 0.004, (0, 0, 0.13), M["bamboo"], bc, seg=24, rseg=5)
cushion("CageCover", (0.18, 0.04, 0.18), (0.0, 0.11, 0.3), M["blue_cloth"], bc, puff=0.2, levels=1)
sphere("CageBird", 0.03, (0.02, 0.0, 0.1), M["washing"][2], bc, scale=(1.4, 0.8, 0.9))
# the 红烧肉 recipe on the fridge door, in her hand (the fridge's inspect text)
box("FridgeRecipe", (0.14, 0.004, 0.18), (KX0 + 1.24, -0.758, 1.2), M["paper"], kitchen, bev=0)

# ---------------------------------------------------------------- export
# Print each tappable thing's box in the game's coordinates (x, z up, -y), for data/scenes/nainai-living-room.json.
bpy.context.view_layer.update()
_boxes = {}
for o in bpy.data.objects:
    if not (o.name.startswith("PROP_") or o.name == "Fridge"):
        continue
    pts = []
    for c in [o] + list(o.children_recursive):
        if c.type == "MESH":
            pts += [c.matrix_world @ Vector(v) for v in c.bound_box]
    if pts:
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
        cen = [(lo[i] + hi[i]) / 2 for i in range(3)]
        _boxes[o.name] = {"position": [round(cen[0], 3), round(cen[2], 3), round(-cen[1], 3)],
                          "size": [round(hi[0] - lo[0], 3), round(hi[2] - lo[2], 3), round(hi[1] - lo[1], 3)]}
print("BOXES", __import__("json").dumps(_boxes))
out = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "room_nainai.glb"
export_glb(out)
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2:
    prev = sys.argv[sys.argv.index("--") + 2]
    bpy.data.objects.remove(bpy.data.objects["Ceiling"])
    M["glass"].node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.12
    M["glass"].surface_render_method = "BLENDED"
    render_preview(prev, (2.6, -2.4, 2.3), (-1.0, 1.4, 0.7), lens=18)

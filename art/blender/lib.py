"""Small modeling toolkit for building the game's assets in code (Blender 4.5, background mode).

Coordinates are Blender's: X right, Y into the room (back wall at +Y), Z up. The glTF exporter turns
them into Godot's Y-up space. Every object gets a material whose *name* tells Godot which shader to use
(see game/scripts/material_library.gd): "wood_walnut", "fabric_rose", "ceramic_white" and so on.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


_MATS = {}


def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, emit=None, emit_strength=1.0, alpha=1.0):
    """A Principled material. Godot swaps most of these for procedural shaders by name, so the
    colors here are the fallback and the base tint."""
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    _MATS[name] = m
    return m


def _link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.2
    e.location = loc
    e.rotation_euler = rot
    return _link(e, parent)


def _obj_from_bm(name, bm, material, parent, loc, rot, smooth):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    if material is not None:
        obj.data.materials.append(material)
    obj.location = loc
    obj.rotation_euler = rot
    return _link(obj, parent)


def bevel(obj, width=0.01, segments=3, harden=True, limit="ANGLE"):
    if width <= 0:
        return obj
    m = obj.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = limit
    m.angle_limit = math.radians(40)
    m.harden_normals = harden
    m.miter_outer = "MITER_ARC"
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def subsurf(obj, levels=2):
    m = obj.modifiers.new("Subsurf", "SUBSURF")
    m.levels = levels
    m.render_levels = levels
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def solidify(obj, thickness=0.01):
    m = obj.modifiers.new("Solidify", "SOLIDIFY")
    m.thickness = thickness
    m.offset = 0
    return obj


# ---------------------------------------------------------------- primitives

def box(name, size, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), bev=0.008, segs=3,
        origin="center"):
    """Axis-aligned box of `size` (x, y, z). origin="bottom" puts the pivot on the bottom face."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    oz = sz / 2 if origin == "bottom" else 0
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz + oz))
    obj = _obj_from_bm(name, bm, material, parent, loc, rot, smooth=False)
    if bev > 0:
        bevel(obj, min(bev, min(size) * 0.45), segs)
    return obj


def cushion(name, size, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), puff=0.35, levels=3):
    """A soft, pillowy box: a subdivided cube with creased-in edges and a bulging middle."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    sx, sy, sz = size
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z  # -0.5..0.5
        bulge = 1.0 + puff * (1 - (2 * x) ** 2) * (1 - (2 * y) ** 2) * 0.5
        v.co = Vector((x * sx, y * sy, z * sz * bulge))
    obj = _obj_from_bm(name, bm, material, parent, loc, rot, smooth=True)
    subsurf(obj, levels)
    return obj


def cyl(name, r, h, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), verts=40, bev=0.004,
        origin="bottom", r2=None):
    """Cylinder (or a cone frustum when r2 is given) standing on Z."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r,
                          radius2=r if r2 is None else r2, depth=h)
    if origin == "bottom":
        for v in bm.verts:
            v.co.z += h / 2
    obj = _obj_from_bm(name, bm, material, parent, loc, rot, smooth=True)
    if bev > 0:
        bevel(obj, bev, 2)
    return obj


def sphere(name, r, loc=(0, 0, 0), material=None, parent=None, scale=(1, 1, 1), rot=(0, 0, 0), seg=32,
           rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    return _obj_from_bm(name, bm, material, parent, loc, rot, smooth=True)


def lathe(name, profile, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), seg=48, cap_top=True,
          cap_bottom=True, smooth=True):
    """Revolve a list of (radius, z) points around Z. Radius 0 points become poles.
    Good for cups, vases, lamp bases, turned table legs and knobs."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile:
        if r <= 1e-5:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            for i in range(seg):
                bm.faces.new((a[0], b[i], b[(i + 1) % seg]))
        elif len(b) == 1:
            for i in range(seg):
                bm.faces.new((a[i], b[0], a[(i + 1) % seg]))
        else:
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    if cap_bottom and len(rings[0]) > 1:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and len(rings[-1]) > 1:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj_from_bm(name, bm, material, parent, loc, rot, smooth)


def torus(name, R, r, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), seg=48, rseg=16,
          arc=2 * math.pi, scale=(1, 1, 1)):
    bm = bmesh.new()
    full = abs(arc - 2 * math.pi) < 1e-6
    n = seg if full else seg + 1
    rings = []
    for i in range(n):
        a = arc * i / seg
        c = Vector((R * math.cos(a), R * math.sin(a), 0))
        out = Vector((math.cos(a), math.sin(a), 0))
        ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            p = c + out * (r * math.cos(b)) + Vector((0, 0, r * math.sin(b)))
            ring.append(bm.verts.new((p.x * scale[0], p.y * scale[1], p.z * scale[2])))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:]))
    if full:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(rseg):
            bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
    if not full:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj_from_bm(name, bm, material, parent, loc, rot, smooth=True)


def tube(name, points, r, material=None, parent=None, loc=(0, 0, 0), rseg=12, closed=False, smooth_path=True):
    """A round tube along a polyline (frames, handles, antennas, wire, limbs). Built as a mesh directly.
    `r` is a radius, or a (start, end) pair for a tapered tube, or a function t -> radius (t in 0..1)."""
    pts = [Vector(p) for p in points]
    if smooth_path and len(pts) > 2:
        pts = _catmull(pts, 6, closed)
    bm = bmesh.new()
    rings = []
    n = len(pts)
    prev_side = None
    for i, p in enumerate(pts):
        if closed:
            t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
        else:
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.95 else Vector((1, 0, 0))
        side = t.cross(up).normalized() if prev_side is None else (prev_side - t * prev_side.dot(t)).normalized()
        prev_side = side
        up2 = side.cross(t).normalized()
        u = i / max(n - 1, 1)
        rr = r(u) if callable(r) else (r[0] + (r[1] - r[0]) * u if isinstance(r, tuple) else r)
        ring = []
        for j in range(rseg):
            a = 2 * math.pi * j / rseg
            ring.append(bm.verts.new(p + side * (rr * math.cos(a)) + up2 * (rr * math.sin(a))))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(rseg):
            bm.faces.new((a[j], a[(j + 1) % rseg], b[(j + 1) % rseg], b[j]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return _obj_from_bm(name, bm, material, parent, loc, (0, 0, 0), smooth=True)


def _catmull(pts, steps, closed):
    out = []
    n = len(pts)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = pts[(i - 1) % n] if closed else pts[max(i - 1, 0)]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if closed else pts[min(i + 2, n - 1)]
        for s in range(steps):
            t = s / steps
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(pts[-1])
    return out


def plane(name, w, h, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), cuts=0):
    """A vertical-by-default? No: a flat XY plane (w along X, h along Y) facing +Z."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=cuts + 1, y_segments=cuts + 1, size=0.5)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, 0))
    return _obj_from_bm(name, bm, material, parent, loc, rot, smooth=False)


def poly_extrude(name, outline, depth, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), bev=0.0):
    """Extrude a 2D outline [(x, y)...] along Z by depth (bottom at z=0)."""
    bm = bmesh.new()
    bot = [bm.verts.new((x, y, 0)) for (x, y) in outline]
    top = [bm.verts.new((x, y, depth)) for (x, y) in outline]
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    n = len(outline)
    for i in range(n):
        bm.faces.new((bot[i], bot[(i + 1) % n], top[(i + 1) % n], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = _obj_from_bm(name, bm, material, parent, loc, rot, smooth=False)
    if bev > 0:
        bevel(obj, bev, 2)
    return obj


def join(objs, name):
    """Join meshes into one object (keeps materials). Returns the joined object."""
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    apply_modifiers(objs)
    ctx = {"active_object": objs[0], "selected_editable_objects": objs, "selected_objects": objs}
    with bpy.context.temp_override(**ctx):
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def apply_modifiers(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type != "MESH" or not o.modifiers:
            continue
        ev = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev)
        old = o.data
        o.modifiers.clear()
        o.data = me
        if old.users == 0:
            bpy.data.meshes.remove(old)


def export_glb(path, objects=None):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_lights=False,
        export_cameras=False,
        export_extras=True,
        export_texcoords=True,
        export_normals=True,
    )
    print("EXPORTED", path)


def render_preview(path, cam_loc, cam_target, lens=35, res=(1280, 720), engine="BLENDER_EEVEE_NEXT"):
    """Quick lit preview so the model can be checked without opening Godot."""
    scn = bpy.context.scene
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scn.collection.objects.link(cam)
    cam.location = cam_loc
    d = Vector(cam_target) - Vector(cam_loc)
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    scn.camera = cam
    if "PreviewSun" not in bpy.data.objects:
        sun = bpy.data.lights.new("PreviewSun", "SUN")
        sun.energy = 3
        so = bpy.data.objects.new("PreviewSun", sun)
        so.rotation_euler = Euler((math.radians(50), math.radians(10), math.radians(30)))
        scn.collection.objects.link(so)
        world = bpy.data.worlds.new("W")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.33, 0.3, 1)
        world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
        scn.world = world
    try:
        scn.render.engine = engine
    except TypeError:
        scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    print("RENDERED", path)

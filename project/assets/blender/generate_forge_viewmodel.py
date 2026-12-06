"""Build the authoritative R-24 first-person view model (third refinement pass).

Run with Blender 5.2.4 LTS:
  blender --background --python assets/blender/generate_forge_viewmodel.py

Optional flags (after `--`):
  --greybox <path.png>   Render a clay greybox check using Source inspection camera and exit.
  --render <path.png>    Render the final textured model using Source inspection camera.
  --out-blend <path>     Override output .blend path (for temporary experiments).
  --out-glb <path>       Override output .glb path (for temporary experiments).

Blender source coordinates are metres: X right, +Y toward the muzzle, Z up.
The glTF exporter converts these to X right, -Z toward the muzzle, Y up.
The saved .blend is the editable master; static export meshes are joined only
in memory after that save. No downloaded or commercial game assets are used.

Third refinement pass (R-24):
  * crisp flat planar receiver faces with tight 45 deg machined chamfers, real
    charging-handle slot & ejection port cutouts, recessed socket-head side
    cover fasteners, and clean upper/lower parting seam;
  * vented handguard with real inner walls, upper-angled machined flutes, and
    lower accessory rail;
  * layered reflex optic with stepped steel clamp, rail undercut shadow, side
    control dials, rear +/- buttons, recessed dark anti-glare inner bezel, and
    ultra-clear anti-reflective lenses;
  * polymer waffle-grid magazine with real recessed pockets & locking baseplate;
  * unique packed UVs per material family with Cycles-baked inter-object Contact
    AO (exported to glTF occlusionTexture), Pointiness edge-burnish masks, and
    tangent-space micro-grain normal maps.
"""
from pathlib import Path
import json
import math
import struct
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def get_arg(flag, default=None):
    if flag in argv:
        idx = argv.index(flag)
        if idx + 1 < len(argv):
            return argv[idx + 1]
    return default


GREYBOX_PNG = get_arg("--greybox")
RENDER_PNG = get_arg("--render")
ROOT = Path(__file__).resolve().parents[2]
BLEND_PATH = Path(get_arg("--out-blend") or (ROOT / "assets" / "blender" / "forge-viewmodel.blend"))
GLB_PATH = Path(get_arg("--out-glb") or (ROOT / "web" / "public" / "models" / "forge" / "viewmodel.glb"))

UV_SPAN = 0.45

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1.0
asset_collection = bpy.data.collections.new("R24_ViewModel")
scene.collection.children.link(asset_collection)
bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[asset_collection.name]


def move_to_collection(obj, collection=asset_collection):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    collection.objects.link(obj)


def active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def recalc(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def metric_uv(obj, span=UV_SPAN):
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers[0]
    for poly in mesh.polygons:
        normal = poly.normal
        axis = max(range(3), key=lambda i: abs(normal[i]))
        for loop_index in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            if axis == 0:
                u, v = co.y, co.z
            elif axis == 1:
                u, v = co.x, co.z
            else:
                u, v = co.x, co.y
            uv.data[loop_index].uv = (u / span, v / span)


def bevel(obj, amount=0.002, segments=2, angle=30):
    if amount <= 0:
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True
    mod = obj.modifiers.new("Machined edge radii", "BEVEL")
    mod.width = amount
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    mod.harden_normals = True
    normal = obj.modifiers.new("Area weighted corner normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True
    normal.weight = 48


def finish_mesh(obj, name, material, parent, edge=0.002, segments=2):
    obj.name = name
    move_to_collection(obj)
    if material:
        obj.data.materials.append(material)
    obj.parent = parent
    metric_uv(obj)
    bevel(obj, edge, segments=segments)
    return obj


def box(name, loc, dims, material, parent, edge=0.002, rotation=None, segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rotation:
        obj.rotation_euler = rotation
    return finish_mesh(obj, name, material, parent, edge=edge, segments=segments)


def profile(name, points, width, material, parent, loc=(0, 0, 0), edge=0.002, segments=2):
    spread = width if callable(width) else (lambda y: width)
    count = len(points)
    verts = [(-spread(y) / 2, y, z) for y, z in points] + [(spread(y) / 2, y, z) for y, z in points]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    for i in range(count):
        j = (i + 1) % count
        faces.append((i, j, j + count, i + count))
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(verts, [], faces)
    recalc(mesh)
    obj = bpy.data.objects.new(name, mesh)
    asset_collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    if material:
        mesh.materials.append(material)
    metric_uv(obj)
    bevel(obj, edge, segments=segments)
    return obj


def chamfer_ring(hw, z0, z1, top=0.006, bottom=0.002):
    bottom = max(bottom, 0.0004)
    return [
        (-hw, z0 + bottom), (-hw, z1 - top), (-hw + top, z1), (hw - top, z1),
        (hw, z1 - top), (hw, z0 + bottom), (hw - bottom, z0), (-hw + bottom, z0),
    ]


def round_ring(hw, z0, z1, top=0.008, bottom=0.002, seg=3):
    pts = [(hw - bottom, z0)]
    for i in range(1, seg + 1):
        a = math.pi / 2 * i / seg
        pts.append((hw - bottom + math.sin(a) * bottom, z0 + bottom - math.cos(a) * bottom))
    pts.append((hw, z1 - top))
    for i in range(1, seg + 1):
        a = math.pi / 2 * i / seg
        pts.append((hw - top + math.sin(a) * top, z1 - top + math.cos(a) * top))
    pts.append((-hw + top, z1))
    for i in range(1, seg + 1):
        a = math.pi / 2 * i / seg
        pts.append((-hw + top - math.sin(a) * top, z1 - top + math.cos(a) * top))
    pts.append((-hw, z0 + bottom))
    for i in range(1, seg + 1):
        a = math.pi / 2 * i / seg
        pts.append((-hw + bottom - math.sin(a) * bottom, z0 + bottom - math.cos(a) * bottom))
    return pts


def loft(name, stations, material, parent, loc=(0, 0, 0), edge=0.002, segments=2):
    count = len(stations[0][1])
    verts = []
    for y, ring in stations:
        assert len(ring) == count, name + " section mismatch"
        verts.extend((x, y, z) for x, z in ring)
    faces = []
    for s in range(len(stations) - 1):
        a, b = s * count, (s + 1) * count
        for i in range(count):
            j = (i + 1) % count
            faces.append((a + i, a + j, b + j, b + i))
    faces.append(tuple(reversed(range(count))))
    last = (len(stations) - 1) * count
    faces.append(tuple(last + i for i in range(count)))
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(verts, [], faces)
    recalc(mesh)
    obj = bpy.data.objects.new(name, mesh)
    asset_collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    if material:
        mesh.materials.append(material)
    metric_uv(obj)
    bevel(obj, edge, segments=segments)
    return obj


def frame(name, y0, y1, outer, inner, material, parent, edge=0.0012, segments=2):
    count = len(outer)
    verts = ([(x, y0, z) for x, z in outer] + [(x, y1, z) for x, z in outer]
             + [(x, y0, z) for x, z in inner] + [(x, y1, z) for x, z in inner])
    o0, o1, i0, i1 = 0, count, 2 * count, 3 * count
    faces = []
    for i in range(count):
        j = (i + 1) % count
        faces.append((o0 + i, o0 + j, o1 + j, o1 + i))
        faces.append((i0 + j, i0 + i, i1 + i, i1 + j))
        faces.append((o0 + j, o0 + i, i0 + i, i0 + j))
        faces.append((o1 + i, o1 + j, i1 + j, i1 + i))
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(verts, [], faces)
    recalc(mesh)
    obj = bpy.data.objects.new(name, mesh)
    asset_collection.objects.link(obj)
    obj.parent = parent
    mesh.materials.append(material)
    metric_uv(obj)
    bevel(obj, edge, segments=segments)
    return obj


def cylinder(name, loc, radius, depth, material, parent, axis="Y", vertices=32, edge=0.001, segments=2):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, end_fill_type="NGON", location=loc)
    obj = bpy.context.object
    if axis == "Y":
        obj.rotation_euler.x = math.pi / 2
    elif axis == "X":
        obj.rotation_euler.y = math.pi / 2
    return finish_mesh(obj, name, material, parent, edge=edge, segments=segments)


def tube(name, loc, outer, inner, length, material, parent, sides=8, front_scale=1.0, edge=0.0015):
    verts = []
    for y, radius in [(-length / 2, outer), (length / 2, outer * front_scale),
                      (-length / 2, inner), (length / 2, inner * front_scale)]:
        for i in range(sides):
            a = 2 * math.pi * (i + 0.5) / sides
            verts.append((math.cos(a) * radius, y, math.sin(a) * radius))
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        faces.extend([
            (i, j, sides + j, sides + i),
            (2 * sides + j, 2 * sides + i, 3 * sides + i, 3 * sides + j),
            (j, i, 2 * sides + i, 2 * sides + j),
            (sides + i, sides + j, 3 * sides + j, 3 * sides + i),
        ])
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(verts, [], faces)
    recalc(mesh)
    obj = bpy.data.objects.new(name, mesh)
    asset_collection.objects.link(obj)
    obj.location = loc
    obj.parent = parent
    mesh.materials.append(material)
    metric_uv(obj)
    bevel(obj, edge)
    return obj


def curve_tube(name, points, radius, material, parent):
    data = bpy.data.curves.new(name + " curve", "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 3
    data.bevel_depth = radius
    data.bevel_resolution = 3
    spline = data.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for p, co in zip(spline.bezier_points, points):
        p.co = co
        p.handle_left_type = "AUTO"
        p.handle_right_type = "AUTO"
    obj = bpy.data.objects.new(name, data)
    asset_collection.objects.link(obj)
    obj.parent = parent
    data.materials.append(material)
    active(obj)
    bpy.ops.object.convert(target="MESH")
    metric_uv(obj)
    return obj


def empty(name, loc, parent, role):
    obj = bpy.data.objects.new(name, None)
    asset_collection.objects.link(obj)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.018
    obj.location = loc
    obj.parent = parent
    obj["role"] = role
    return obj


def cut(target, loc, dims, radius=0.0, rotation=None):
    cutter = box("temporary boolean cutter", loc, dims, None, viewmodel, edge=0, rotation=rotation)
    if radius:
        mod = cutter.modifiers.new("Rounded cutter", "BEVEL")
        mod.width = radius
        mod.segments = 3
        active(cutter)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    active(target)
    mod = target.modifiers.new("Machined recess", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    # Remove any empty material slot introduced by the untextured boolean cutter
    while len(target.data.materials) > 1:
        target.data.materials.pop()
    for poly in target.data.polygons:
        poly.material_index = 0


def simple_material(name, color, metallic, roughness, alpha=1, emission=None, coat_w=0.0, spec=0.5):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, alpha)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    bsdf.inputs["Specular IOR Level"].default_value = spec
    if coat_w:
        bsdf.inputs["Coat Weight"].default_value = coat_w
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission[0], 1)
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    return mat


# Initial material slots (4 PBR families will be baked & populated after geometry build)
coat = simple_material("Graphite ceramic-coated steel", (0.14, 0.145, 0.155), 0.0, 0.55)
steel = simple_material("Bead-blasted machined steel", (0.24, 0.25, 0.265), 0.0, 0.45)
polymer = simple_material("Charcoal matte polymer", (0.10, 0.105, 0.11), 0.0, 0.72)
rubber = simple_material("Soft black rubber", (0.07, 0.072, 0.076), 0.0, 0.85)
recess = simple_material("Deep mechanical recess", (0.008, 0.010, 0.012), 0.15, 0.85, spec=0.15)
glass = simple_material("Optic coated glass", (0.14, 0.30, 0.34), 0.04, 0.05, 0.08, coat_w=0.35, spec=0.55)
sight_dot = simple_material("Amber sight emitter", (0.95, 0.22, 0.03), 0.0, 0.22, emission=((1.0, 0.22, 0.025), 2.2))

viewmodel = empty("ViewModel", (0, 0, 0), None, "Root/origin: metres; Blender +Y forward exports to glTF -Z")
viewmodel["asset"] = "R-24 original compact rifle"
viewmodel["authoritative_source"] = "assets/blender/forge-viewmodel.blend"
viewmodel["generator"] = "assets/blender/generate_forge_viewmodel.py"
viewmodel["aim_node"] = "AimPoint"
viewmodel["muzzle_node"] = "Muzzle"
viewmodel["moving_parts"] = "Magazine, ChargingHandle, Bolt, Trigger"

# --------------------------------------------------------------------------
# 1. RECEIVER
# --------------------------------------------------------------------------
UPPER_STATIONS = [
    (-0.145, 0.0372, 0.0365, 0.1060, 0.0085, 0.0022),
    (-0.139, 0.0406, 0.0355, 0.1145, 0.0085, 0.0022),
    (-0.130, 0.0422, 0.0352, 0.1230, 0.0082, 0.0024),
    (-0.070, 0.0426, 0.0350, 0.1355, 0.0080, 0.0024),
    (0.010, 0.0426, 0.0350, 0.1385, 0.0080, 0.0024),
    (0.062, 0.0424, 0.0350, 0.1378, 0.0080, 0.0026),
    (0.100, 0.0412, 0.0358, 0.1342, 0.0082, 0.0028),
    (0.128, 0.0390, 0.0382, 0.1278, 0.0082, 0.0030),
    (0.152, 0.0364, 0.0455, 0.1170, 0.0080, 0.0030),
    (0.170, 0.0332, 0.0555, 0.1058, 0.0075, 0.0030),
]
upper_recv = loft("UpperReceiver", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in UPPER_STATIONS], coat, viewmodel, edge=0)
cut(upper_recv, (-0.039, -0.004, 0.1255), (0.022, 0.112, 0.0125), 0.0025)
cut(upper_recv, (0.039, 0.025, 0.085), (0.026, 0.072, 0.028), 0.0035)
cut(upper_recv, (-0.0425, -0.026, 0.085), (0.004, 0.176, 0.064), 0.002)
bevel(upper_recv, 0.0014, segments=2)

box("Charging slot floor", (-0.0305, -0.004, 0.1255), (0.004, 0.108, 0.011), recess, viewmodel, edge=0)
box("Ejection port cavity", (0.0310, 0.025, 0.085), (0.010, 0.068, 0.025), recess, viewmodel, edge=0)
profile("Brass deflector", [(-0.022, 0.072), (-0.011, 0.072), (-0.011, 0.098), (-0.020, 0.096)], 0.010, coat, viewmodel, loc=(0.0435, 0, 0), edge=0.0014)
box("Receiver parting seam", (0, -0.002, 0.0348), (0.082, 0.258, 0.0036), recess, viewmodel, edge=0)

LOWER_STATIONS = [
    (-0.118, 0.0334, 0.0280, 0.0352, 0.0035, 0.0020),
    (-0.112, 0.0366, -0.0100, 0.0358, 0.0035, 0.0022),
    (-0.105, 0.0374, -0.0360, 0.0362, 0.0035, 0.0022),
    (-0.072, 0.0380, -0.0555, 0.0365, 0.0035, 0.0024),
    (-0.035, 0.0384, -0.0700, 0.0368, 0.0035, 0.0024),
    (0.010, 0.0394, -0.0690, 0.0370, 0.0038, 0.0026),
    (0.050, 0.0402, -0.0635, 0.0370, 0.0038, 0.0026),
    (0.075, 0.0404, -0.0585, 0.0370, 0.0038, 0.0026),
    (0.110, 0.0380, -0.0380, 0.0368, 0.0038, 0.0026),
    (0.148, 0.0342, -0.0120, 0.0365, 0.0035, 0.0024),
    (0.152, 0.0302, 0.0190, 0.0360, 0.0030, 0.0020),
]
lower_recv = loft("LowerReceiver", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in LOWER_STATIONS], coat, viewmodel, edge=0.0016)
box("Magwell flared lip", (0, 0.058, -0.058), (0.078, 0.082, 0.011), coat, viewmodel, edge=0.0024)
box("Magwell inner recess", (0, 0.058, -0.064), (0.058, 0.070, 0.008), recess, viewmodel, edge=0)

for side in (-1, 1):
    profile(
        "Receiver side cover " + str(side),
        [(-0.1200, 0.0470), (-0.1120, 0.1095), (-0.0920, 0.1195),
         (0.0560, 0.1195), (0.0660, 0.1085), (0.0660, 0.0470)],
        0.0044, coat, viewmodel, loc=(side * 0.0414, 0, 0), edge=0.0010, segments=2)
    box("Side cover ridge " + str(side), (side * 0.0434, -0.028, 0.063), (0.0018, 0.162, 0.0045), steel, viewmodel, edge=0.0005)
    for py, pz in [(-0.104, 0.056), (0.050, 0.056), (-0.102, 0.107), (0.050, 0.107)]:
        cylinder("Fastener counterbore " + str(side), (side * 0.0434, py, pz), 0.0036, 0.0012, recess, viewmodel, axis="X", vertices=16, edge=0)
        cylinder("Cover fastener " + str(side), (side * 0.0438, py, pz), 0.0026, 0.0014, steel, viewmodel, axis="X", vertices=16, edge=0.0004)
        cylinder("Fastener hex " + str(side), (side * 0.0445, py, pz), 0.0013, 0.0006, recess, viewmodel, axis="X", vertices=6, edge=0)
    box("Lower receiver inset " + str(side), (side * 0.0384, -0.018, -0.005), (0.0036, 0.118, 0.032), polymer, viewmodel, edge=0.0016)
    box("Magwell reinforcement rib " + str(side), (side * 0.0402, 0.060, -0.020), (0.0036, 0.064, 0.036), coat, viewmodel, edge=0.0016)

for side in (-1, 1):
    for y, z, radius in [(-0.095, 0.039, 0.0042), (0.095, 0.042, 0.0042), (-0.048, -0.022, 0.0034), (0.078, -0.021, 0.0034)]:
        cylinder("Pin collar", (side * 0.0428, y, z), radius + 0.0008, 0.0012, recess, viewmodel, axis="X", vertices=20, edge=0)
        cylinder("Receiver captive pin", (side * 0.0432, y, z), radius, 0.0024, steel, viewmodel, axis="X", vertices=20, edge=0.0005)
        cylinder("Pin dimple", (side * 0.0444, y, z), radius * 0.42, 0.0006, recess, viewmodel, axis="X", vertices=12, edge=0)

box("Left port frame", (-0.0434, 0.025, 0.084), (0.0030, 0.066, 0.026), steel, viewmodel, edge=0.0009)
box("Left port recessed slot", (-0.0445, 0.025, 0.084), (0.0020, 0.056, 0.017), recess, viewmodel, edge=0.0006)
box("Left port internal rail", (-0.0440, 0.025, 0.084), (0.0018, 0.048, 0.006), steel, viewmodel, edge=0.0005)

bolt = box("Bolt", (0.0410, 0.025, 0.085), (0.010, 0.056, 0.019), steel, viewmodel, edge=0.0012)
charging = box("ChargingHandle", (-0.0550, -0.035, 0.1255), (0.0320, 0.015, 0.0085), steel, viewmodel, edge=0.0014)
box("Charging handle latch", (-0.0140, -0.003, 0.0), (0.0100, 0.024, 0.0135), rubber, charging, edge=0.0018)

cylinder("Selector boss", (-0.0402, -0.069, -0.012), 0.0075, 0.0032, steel, viewmodel, axis="X", vertices=20, edge=0.0006)
box("Selector lever", (-0.0432, -0.058, -0.004), (0.0042, 0.030, 0.0068), steel, viewmodel, edge=0.0010, rotation=(0.30, 0, 0))
box("Bolt catch fence", (-0.0420, -0.014, 0.030), (0.0035, 0.026, 0.032), coat, viewmodel, edge=0.0010)
box("Bolt catch", (-0.0446, -0.014, 0.031), (0.0052, 0.016, 0.024), steel, viewmodel, edge=0.0010)

# --------------------------------------------------------------------------
# 2. MILLED TOP RAIL
# --------------------------------------------------------------------------
RAIL_PITCH, RAIL_LUG, RAIL_RISE = 0.0100, 0.0048, 0.0007
RAIL_START, RAIL_END = -0.1330, 0.2700
RAIL_BASE, RAIL_TOP, RAIL_FLOOR = 0.1315, 0.1512, 0.1450
rail_stations = []
y = RAIL_START
while y < RAIL_END - 1e-6:
    for offset, top in ((0.0, RAIL_FLOOR), (RAIL_RISE, RAIL_TOP),
                        (RAIL_RISE + RAIL_LUG, RAIL_TOP), (RAIL_RISE + RAIL_LUG + RAIL_RISE, RAIL_FLOOR)):
        station = min(y + offset, RAIL_END)
        rail_stations.append((station, [
            (-0.0155, RAIL_BASE), (-0.0185, top - 0.0046), (-0.0142, top),
            (0.0142, top), (0.0185, top - 0.0046), (0.0155, RAIL_BASE),
        ]))
    y += RAIL_PITCH
loft("Top rail", rail_stations, steel, viewmodel, edge=0.0007, segments=2)

# --------------------------------------------------------------------------
# 3. VENTED FREE-FLOAT HANDGUARD
# --------------------------------------------------------------------------
handguard = tube("VentedHandguard", (0, 0.255, 0.076), 0.0580, 0.0445, 0.258, coat, viewmodel, sides=8, front_scale=0.94, edge=0)
for side in (-1, 1):
    for py in (0.168, 0.224, 0.280, 0.336):
        cut(handguard, (side * 0.052, py, 0.078), (0.040, 0.036, 0.016), 0.0055)
    for py in (0.196, 0.308):
        cut(handguard, (side * 0.043, py, 0.039), (0.032, 0.044, 0.012), 0.0038)
    for py in (0.172, 0.214, 0.256, 0.298, 0.340):
        cut(handguard, (side * 0.040, py, 0.114), (0.016, 0.030, 0.008), 0.0022, rotation=(0, side * 0.72, 0))
bevel(handguard, 0.0013, segments=2)

box("Handguard junction collar", (0, 0.136, 0.068), (0.078, 0.022, 0.066), steel, viewmodel, edge=0.0014)
for side in (-1, 1):
    for pz in (0.048, 0.068):
        cylinder("Handguard clamp bolt", (side * 0.040, 0.136, pz), 0.0030, 0.0030, steel, viewmodel, axis="X", vertices=14, edge=0.0004)

box("Lower accessory rail", (0, 0.320, 0.019), (0.026, 0.092, 0.009), steel, viewmodel, edge=0.0010)
for py in (0.285, 0.298, 0.311, 0.324, 0.337, 0.350):
    box("Lower rail lug", (0, py, 0.0135), (0.028, 0.0055, 0.0045), steel, viewmodel, edge=0.0005)

cylinder("Barrel", (0, 0.345, 0.076), 0.013, 0.382, steel, viewmodel, edge=0.0008)
cylinder("Gas tube", (0, 0.260, 0.104), 0.0038, 0.240, steel, viewmodel, vertices=16, edge=0.0004)
cylinder("Gas block", (0, 0.385, 0.076), 0.0215, 0.052, coat, viewmodel, edge=0.0016)
cylinder("Barrel shoulder", (0, 0.438, 0.076), 0.0165, 0.036, steel, viewmodel, edge=0.0012)
brake = cylinder("Ported muzzle brake", (0, 0.518, 0.076), 0.0255, 0.094, steel, viewmodel, edge=0)
for y in (0.491, 0.518, 0.545):
    cut(brake, (0, y, 0.076), (0.070, 0.012, 0.025), 0.0025)
bevel(brake, 0.0010, segments=2)
cylinder("Muzzle dark bore", (0, 0.566, 0.076), 0.0105, 0.004, recess, viewmodel, edge=0)
for y in (0.473, 0.563):
    cylinder("Muzzle rim", (0, y, 0.076), 0.0270, 0.0055, coat, viewmodel, edge=0.0008)
profile("Angled hand stop", [(0.222, 0.022), (0.266, 0.022), (0.248, -0.028), (0.216, -0.036)], 0.032, polymer, viewmodel, edge=0.0032)

# --------------------------------------------------------------------------
# 4. COMPACT REFLEX OPTIC
# --------------------------------------------------------------------------
clamp_stations = [
    (-0.0770, 0.0275, 0.1462, 0.1535, 0.0018, 0.0010),
    (-0.0735, 0.0315, 0.1460, 0.1655, 0.0026, 0.0010),
    (-0.0620, 0.0322, 0.1458, 0.1675, 0.0028, 0.0012),
    (-0.0250, 0.0322, 0.1458, 0.1675, 0.0028, 0.0012),
    (-0.0195, 0.0312, 0.1460, 0.1650, 0.0026, 0.0010),
    (-0.0160, 0.0275, 0.1462, 0.1560, 0.0018, 0.0010),
]
loft("Optic clamp", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in clamp_stations], steel, viewmodel, edge=0.0010, segments=2)
box("Optic base shadow seam", (0, -0.047, 0.1672), (0.056, 0.056, 0.0030), recess, viewmodel, edge=0)
for side in (-1, 1):
    box("Optic clamp jaw " + str(side), (side * 0.0218, -0.0465, 0.1452), (0.0062, 0.052, 0.0105), steel, viewmodel, edge=0.0010)
    cylinder("Optic jaw bolt " + str(side), (side * 0.0255, -0.034, 0.1452), 0.0032, 0.0032, steel, viewmodel, axis="X", vertices=16, edge=0.0004)
    cylinder("Optic jaw bolt2 " + str(side), (side * 0.0255, -0.059, 0.1452), 0.0032, 0.0032, steel, viewmodel, axis="X", vertices=16, edge=0.0004)
cylinder("Clamp cross bolt", (0.0272, -0.0465, 0.1452), 0.0044, 0.0070, steel, viewmodel, axis="X", vertices=20, edge=0.0006)
box("Clamp lever", (0.0308, -0.0465, 0.1400), (0.0042, 0.015, 0.025), steel, viewmodel, edge=0.0014)

body_stations = [
    (-0.0785, 0.0268, 0.1685, 0.1955, 0.0024, 0.0018),
    (-0.0760, 0.0304, 0.1680, 0.1975, 0.0032, 0.0020),
    (-0.0720, 0.0314, 0.1678, 0.1985, 0.0036, 0.0022),
    (-0.0240, 0.0314, 0.1678, 0.1985, 0.0036, 0.0022),
    (-0.0200, 0.0304, 0.1680, 0.1975, 0.0032, 0.0020),
    (-0.0175, 0.0268, 0.1685, 0.1950, 0.0024, 0.0018),
]
loft("Optic body", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in body_stations], coat, viewmodel, edge=0.0016, segments=2)

cylinder("Optic left dial housing", (-0.0318, -0.047, 0.1830), 0.0082, 0.0055, steel, viewmodel, axis="X", vertices=20, edge=0.0006)
cylinder("Optic left dial cap", (-0.0348, -0.047, 0.1830), 0.0068, 0.0025, coat, viewmodel, axis="X", vertices=16, edge=0.0004)
cylinder("Optic right battery cap", (0.0322, -0.047, 0.1830), 0.0095, 0.0060, steel, viewmodel, axis="X", vertices=20, edge=0.0006)

box("Optic rear control bezel", (0, -0.0785, 0.1825), (0.036, 0.0028, 0.015), recess, viewmodel, edge=0.0006)
box("Optic rear btn left", (-0.0085, -0.0796, 0.1825), (0.0095, 0.0024, 0.0085), rubber, viewmodel, edge=0.0009)
box("Optic rear btn right", (0.0085, -0.0796, 0.1825), (0.0095, 0.0024, 0.0085), rubber, viewmodel, edge=0.0009)
for sx in (-0.022, 0.022):
    cylinder("Optic rear screw", (sx, -0.0786, 0.1825), 0.0020, 0.0018, steel, viewmodel, axis="Y", vertices=12, edge=0.0003)

outer_hood = chamfer_ring(0.0332, 0.1965, 0.2465, 0.0072, 0.0022)
inner_hood = chamfer_ring(0.0290, 0.2008, 0.2422, 0.0048, 0.0018)
frame("Optic hood", -0.0772, -0.0190, outer_hood, inner_hood, coat, viewmodel, edge=0.0011, segments=2)

bezel_outer = chamfer_ring(0.0292, 0.2008, 0.2422, 0.0048, 0.0018)
bezel_inner = chamfer_ring(0.0268, 0.2030, 0.2398, 0.0036, 0.0014)
frame("Optic inner bezel", -0.0748, -0.0214, bezel_outer, bezel_inner, recess, viewmodel, edge=0.0005, segments=1)

for side in (-1, 1):
    box("Optic hood ear " + str(side), (side * 0.0334, -0.048, 0.221), (0.0024, 0.038, 0.026), steel, viewmodel, edge=0.0007)

rear_glass = box("Optic rear glass", (0, -0.0725, 0.2205), (0.0550, 0.0012, 0.0390), glass, viewmodel, edge=0.0002)
front_glass = box("Optic front glass", (0, -0.0235, 0.2205), (0.0550, 0.0012, 0.0390), glass, viewmodel, edge=0.0002)
rear_glass.visible_shadow = False
front_glass.visible_shadow = False

bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.0014, location=(0, -0.0752, 0.2205))
finish_mesh(bpy.context.object, "SightDot", sight_dot, viewmodel, edge=0)

for y in (-0.123, 0.275):
    profile("Folded backup sight", [(y - 0.014, 0.1512), (y - 0.011, 0.1615), (y + 0.009, 0.1628),
                                    (y + 0.013, 0.1512)], 0.038, polymer, viewmodel, edge=0.0016)
    cylinder("Backup sight pin", (0, y - 0.008, 0.1565), 0.0024, 0.041, steel, viewmodel, axis="X", vertices=12, edge=0.0004)

# --------------------------------------------------------------------------
# 5. MAGAZINE (cleaned flush waffle ribs)
# --------------------------------------------------------------------------
magazine = empty("Magazine", (0, 0.060, -0.026), viewmodel, "Reload moving root; glTF local -Y removes the magazine")
profile("Magazine body", [
    (-0.033, 0.018), (0.033, 0.018), (0.037, -0.051),
    (0.056, -0.143), (0.043, -0.176), (-0.021, -0.176), (-0.025, -0.097)
], 0.048, polymer, magazine, edge=0.0024)

for side in (-1, 1):
    # 4 flush swept longitudinal ribs
    for offset in (-0.016, -0.002, 0.012, 0.026):
        box("Mag vertical rib", (side * 0.0250, offset + 0.006, -0.096), (0.0038, 0.0044, 0.128), polymer, magazine, edge=0.0008, rotation=(-0.14, 0, 0))
    # 5 flush horizontal cross-ribs aligned to magazine curve
    for idx, z in enumerate((-0.038, -0.066, -0.094, -0.122, -0.150)):
        y_shift = 0.003 + idx * 0.0038
        box("Mag cross rib", (side * 0.0250, y_shift + 0.004, z), (0.0038, 0.052, 0.0046), polymer, magazine, edge=0.0008, rotation=(-0.03, 0, 0))
    box("Mag witness slot", (side * 0.0248, 0.020, -0.110), (0.0020, 0.0050, 0.044), recess, magazine, edge=0.0004, rotation=(-0.14, 0, 0))

box("Magazine baseplate", (0, 0.013, -0.1800), (0.060, 0.084, 0.0145), rubber, magazine, edge=0.0026)
box("Magazine baseplate lock", (0, 0.013, -0.1875), (0.042, 0.062, 0.0035), polymer, magazine, edge=0.0008)

# --------------------------------------------------------------------------
# 6. PISTOL GRIP, TRIGGER GUARD & TRIGGER
# --------------------------------------------------------------------------
profile("PistolGrip", [
    (-0.105, -0.029), (-0.043, -0.038), (-0.054, -0.151),
    (-0.096, -0.186), (-0.137, -0.166), (-0.120, -0.073)
], 0.049, polymer, viewmodel, edge=0.0042)
for side in (-1, 1):
    profile("Grip rubber inset", [
        (-0.108, -0.063), (-0.066, -0.067), (-0.074, -0.143), (-0.096, -0.160), (-0.119, -0.148)
    ], 0.0036, rubber, viewmodel, loc=(side * 0.0252, 0, 0), edge=0.0018)
for i in range(6):
    z = -0.071 - i * 0.015
    y = -0.112 - i * 0.0032
    box("Grip traction rib %02d" % i, (0, y, z), (0.051, 0.0085, 0.0052), rubber, viewmodel, edge=0.0014, rotation=(0.12, 0, 0))
curve_tube("TriggerGuard right", [(0.020, -0.054, -0.035), (0.020, -0.025, -0.091), (0.020, 0.037, -0.095), (0.020, 0.066, -0.049)], 0.0038, coat, viewmodel)
curve_tube("TriggerGuard left", [(-0.020, -0.054, -0.035), (-0.020, -0.025, -0.091), (-0.020, 0.037, -0.095), (-0.020, 0.066, -0.049)], 0.0038, coat, viewmodel)
curve_tube("TriggerGuard base", [(-0.020, -0.025, -0.091), (0, -0.026, -0.093), (0.020, -0.025, -0.091)], 0.0038, coat, viewmodel)
profile("Trigger", [(-0.017, -0.034), (0.001, -0.038), (0.012, -0.076), (0.003, -0.084), (-0.009, -0.064)], 0.010, steel, viewmodel, edge=0.0014)

# --------------------------------------------------------------------------
# 7. ADJUSTABLE STOCK & BUTTPAD
# --------------------------------------------------------------------------
cylinder("Stock buffer tube", (0, -0.194, 0.081), 0.0225, 0.155, steel, viewmodel, edge=0.0012)
STOCK_STATIONS = [
    (-0.3410, 0.0332, 0.0100, 0.1370, 0.0085, 0.0035),
    (-0.3320, 0.0342, 0.0085, 0.1420, 0.0092, 0.0038),
    (-0.3030, 0.0350, 0.0080, 0.1495, 0.0095, 0.0040),
    (-0.2700, 0.0348, 0.0090, 0.1500, 0.0095, 0.0040),
    (-0.2300, 0.0340, 0.0120, 0.1450, 0.0092, 0.0038),
    (-0.1900, 0.0332, 0.0180, 0.1350, 0.0090, 0.0036),
    (-0.1460, 0.0326, 0.0300, 0.1180, 0.0085, 0.0034),
]
stock = loft("AdjustableStock", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in STOCK_STATIONS], polymer, viewmodel, edge=0)
cut(stock, (0, -0.2680, 0.0640), (0.120, 0.1060, 0.0450), 0.012)
bevel(stock, 0.0032, segments=3)

box("Stock cheek rest", (0, -0.2530, 0.1488), (0.0675, 0.1400, 0.0215), rubber, viewmodel, edge=0.0075)
butt = loft("ButtPad", [
    (-0.3380, chamfer_ring(0.0314, 0.0135, 0.1375, 0.0095, 0.0040)),
    (-0.3470, chamfer_ring(0.0326, 0.0105, 0.1410, 0.0102, 0.0044)),
    (-0.3545, chamfer_ring(0.0316, 0.0125, 0.1385, 0.0096, 0.0040)),
    (-0.3580, chamfer_ring(0.0284, 0.0200, 0.1300, 0.0085, 0.0038)),
], rubber, viewmodel, edge=0.0018, segments=2)

for side in (-1, 1):
    cylinder("Stock QD cup rim", (side * 0.0342, -0.2290, 0.0930), 0.0088, 0.0032, steel, viewmodel, axis="X", vertices=20, edge=0.0007)
    cylinder("Stock QD cup bore", (side * 0.0355, -0.2290, 0.0930), 0.0056, 0.0020, recess, viewmodel, axis="X", vertices=16, edge=0)
    box("Stock adjustment rail", (side * 0.0342, -0.2140, 0.0320), (0.0040, 0.110, 0.011), steel, viewmodel, edge=0.0012)

muzzle = empty("Muzzle", (0, 0.574, 0.076), viewmodel, "Effects exit; forward axis follows glTF -Z")
aim_point = empty("AimPoint", (0, -0.0800, 0.2205), viewmodel, "Right-click sight centre projected to screen centre")
ejection = empty("EjectionPort", (0.064, 0.025, 0.085), viewmodel, "Spent casing origin")

# --------------------------------------------------------------------------
# Studio lighting & exact Source inspection camera (100% identical to baseline)
# --------------------------------------------------------------------------
studio = bpy.data.collections.new("Studio - not exported")
scene.collection.children.link(studio)
world = bpy.data.worlds.new("Neutral inspection world")
world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.11, 0.13, 0.15, 1)
world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.32
scene.world = world


def area(name, loc, power, color, size, target=(0, 0.08, 0.04)):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    studio.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


area("Key softbox", (-0.65, -0.30, 1.10), 300, (0.84, 0.91, 1.0), 0.90)
area("Warm edge", (0.55, 0.48, 0.62), 230, (1.0, 0.78, 0.56), 0.72)
area("Top strip", (0, 0.95, 1.15), 320, (0.82, 0.91, 1.0), 0.65)
cam_data = bpy.data.cameras.new("Source inspection camera")
cam = bpy.data.objects.new("Source inspection camera", cam_data)
studio.objects.link(cam)
cam.location = (-1.12, -1.28, 0.77)
target = Vector((0, 0.08, 0.035))
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
cam_data.lens = 52
scene.camera = cam
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.render.resolution_x = 1400
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.look = "AgX - Medium High Contrast"

if GREYBOX_PNG:
    scene.render.filepath = GREYBOX_PNG
    bpy.ops.render.render(write_still=True)
    print("GREYBOX_SAVED:", GREYBOX_PNG)
    sys.exit(0)


# --------------------------------------------------------------------------
# 8. CYCLES BAKING PIPELINE: Unique UVs, Contact AO, Edge Curvature & Normals
# --------------------------------------------------------------------------
def descendants(parent):
    result = []
    for child in parent.children:
        result.append(child)
        result.extend(descendants(child))
    return result


def evaluate(obj):
    if obj.type != "MESH":
        return
    active(obj)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:
            obj.modifiers.remove(mod)


def srgb_encode(value):
    value = np.clip(value, 0.0, 1.0)
    return np.where(value <= 0.0031308, value * 12.92, 1.055 * np.power(value, 1.0 / 2.4) - 0.055)


def get_or_create_gltf_output_group():
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    group = bpy.data.node_groups.new(name, "ShaderNodeTree")
    group.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return group


def make_packed_image(name, pixels_rgba, size, noncolor=False):
    img = bpy.data.images.new(name, width=size, height=size, alpha=True)
    img.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"
    img.pixels.foreach_set(np.asarray(pixels_rgba, dtype=np.float32).ravel())
    img.file_format = "PNG"
    img.pack()
    return img


def setup_bake_material(mat, mode, target_img, bump_scale=420.0, bump_dist=0.00018, aniso_x=1.0):
    """Temporarily configure `mat` node tree for one Cycles bake pass."""
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")

    img_node = nt.nodes.new("ShaderNodeTexImage")
    img_node.image = target_img
    img_node.select = True
    nt.nodes.active = img_node

    if mode == "AO":
        ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao_node.samples = 16
        ao_node.only_local = False
        ao_node.inputs["Distance"].default_value = 0.042
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(ao_node.outputs["AO"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    elif mode == "POS":
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(geom.outputs["Position"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    elif mode == "CURVATURE":
        geom = nt.nodes.new("ShaderNodeNewGeometry")
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.506
        ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
        ramp.color_ramp.elements[1].position = 0.548
        ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(geom.outputs["Pointiness"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    elif mode == "MOTTLE":
        # Bake seamless 3D world-space multi-scale noise (R=fine micro, G=mid mottle, B=macro)
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n_fine = nt.nodes.new("ShaderNodeTexNoise")
        n_fine.inputs["Scale"].default_value = bump_scale * 0.55
        n_fine.inputs["Detail"].default_value = 4.0
        n_fine.inputs["Roughness"].default_value = 0.55
        n_mid = nt.nodes.new("ShaderNodeTexNoise")
        n_mid.inputs["Scale"].default_value = 42.0
        n_mid.inputs["Detail"].default_value = 3.0
        n_mid.inputs["Roughness"].default_value = 0.50
        n_macro = nt.nodes.new("ShaderNodeTexNoise")
        n_macro.inputs["Scale"].default_value = 11.0
        n_macro.inputs["Detail"].default_value = 2.0
        comb = nt.nodes.new("ShaderNodeCombineColor")
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(tc.outputs["Object"], n_fine.inputs["Vector"])
        nt.links.new(tc.outputs["Object"], n_mid.inputs["Vector"])
        nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])
        nt.links.new(n_fine.outputs["Fac"], comb.inputs["Red"])
        nt.links.new(n_mid.outputs["Fac"], comb.inputs["Green"])
        nt.links.new(n_macro.outputs["Fac"], comb.inputs["Blue"])
        nt.links.new(comb.outputs["Color"], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    elif mode == "NORMAL":
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mapping = nt.nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (aniso_x, 1.0, aniso_x)
        noise1 = nt.nodes.new("ShaderNodeTexNoise")
        noise1.inputs["Scale"].default_value = bump_scale
        noise1.inputs["Detail"].default_value = 6.0
        noise1.inputs["Roughness"].default_value = 0.60
        noise2 = nt.nodes.new("ShaderNodeTexNoise")
        noise2.inputs["Scale"].default_value = bump_scale * 0.28
        noise2.inputs["Detail"].default_value = 3.0
        noise2.inputs["Roughness"].default_value = 0.50
        mix = nt.nodes.new("ShaderNodeMath")
        mix.operation = "MULTIPLY_ADD"
        mix.inputs[1].default_value = 0.72
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 1.0
        bump.inputs["Distance"].default_value = bump_dist
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], noise1.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], noise2.inputs["Vector"])
        nt.links.new(noise1.outputs["Fac"], mix.inputs[0])
        nt.links.new(noise2.outputs["Fac"], mix.inputs[2])
        nt.links.new(mix.outputs["Value"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def wire_final_pbr(mat, base_img, orm_img, normal_img, normal_strength=0.65, coat_w=0.0, spec=0.5):
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (650, 80)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (320, 80)
    bsdf.inputs["Specular IOR Level"].default_value = spec
    if coat_w:
        bsdf.inputs["Coat Weight"].default_value = coat_w
        bsdf.inputs["Coat Roughness"].default_value = 0.35
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    base = nt.nodes.new("ShaderNodeTexImage")
    base.image = base_img
    base.location = (-550, 260)
    nt.links.new(base.outputs["Color"], bsdf.inputs["Base Color"])

    orm = nt.nodes.new("ShaderNodeTexImage")
    orm.image = orm_img
    orm.location = (-550, -30)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-230, -30)
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # Wire ORM Red channel into glTF Material Output -> Occlusion so glTF exports occlusionTexture!
    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = get_or_create_gltf_output_group()
    gltf_out.location = (320, -260)
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    norm_tex = nt.nodes.new("ShaderNodeTexImage")
    norm_tex.image = normal_img
    norm_tex.location = (-550, -340)
    norm = nt.nodes.new("ShaderNodeNormalMap")
    norm.location = (40, -240)
    norm.inputs["Strength"].default_value = normal_strength
    nt.links.new(norm_tex.outputs["Color"], norm.inputs["Color"])
    nt.links.new(norm.outputs["Normal"], bsdf.inputs["Normal"])


# Evaluate bevel/weighted-normal modifiers on all mesh parts BEFORE UV packing & baking
# so every beveled chamfer gets real UVs, real pointiness curvature, and real AO!
all_meshes = [o for o in descendants(viewmodel) if o.type == "MESH"]
for obj in all_meshes:
    evaluate(obj)

# Group objects by the 4 baked PBR materials
BAKE_SPECS = [
    {
        "mat": coat,
        "prefix": "CoatedGraphite",
        "size": 1024,
        "color": (0.018, 0.020, 0.024),
        "edge_color": (0.200, 0.215, 0.232),
        "roughness": 0.58,
        "edge_roughness": 0.18,
        "crevice_roughness": 0.85,
        "metallic": 0.18,
        "edge_metallic": 0.90,
        "bump_scale": 560.0,
        "bump_dist": 0.00020,
        "aniso_x": 1.0,
        "normal_strength": 0.80,
        "ao_albedo_strength": 0.58,
        "edge_gain": 0.95,
        "coat_w": 0.0,
        "spec": 0.48,
        "stamps": True,
    },
    {
        "mat": steel,
        "prefix": "MachinedSteel",
        "size": 1024,
        "color": (0.155, 0.165, 0.178),
        "edge_color": (0.310, 0.325, 0.345),
        "roughness": 0.28,
        "edge_roughness": 0.16,
        "crevice_roughness": 0.65,
        "metallic": 0.92,
        "edge_metallic": 0.98,
        "bump_scale": 360.0,
        "bump_dist": 0.00012,
        "aniso_x": 5.0,
        "normal_strength": 0.58,
        "ao_albedo_strength": 0.60,
        "edge_gain": 0.70,
        "coat_w": 0.0,
        "spec": 0.58,
        "stamps": False,
    },
    {
        "mat": polymer,
        "prefix": "MattePolymer",
        "size": 1024,
        "color": (0.011, 0.012, 0.013),
        "edge_color": (0.032, 0.035, 0.039),
        "roughness": 0.78,
        "edge_roughness": 0.52,
        "crevice_roughness": 0.92,
        "metallic": 0.0,
        "edge_metallic": 0.0,
        "bump_scale": 480.0,
        "bump_dist": 0.00046,
        "aniso_x": 1.0,
        "normal_strength": 0.96,
        "ao_albedo_strength": 0.68,
        "edge_gain": 0.45,
        "coat_w": 0.0,
        "spec": 0.24,
        "stamps": False,
    },
    {
        "mat": rubber,
        "prefix": "SoftRubber",
        "size": 1024,
        "color": (0.007, 0.008, 0.009),
        "edge_color": (0.015, 0.017, 0.019),
        "roughness": 0.88,
        "edge_roughness": 0.76,
        "crevice_roughness": 0.96,
        "metallic": 0.0,
        "edge_metallic": 0.0,
        "bump_scale": 400.0,
        "bump_dist": 0.00050,
        "aniso_x": 1.0,
        "normal_strength": 0.95,
        "ao_albedo_strength": 0.55,
        "edge_gain": 0.22,
        "coat_w": 0.0,
        "spec": 0.16,
        "stamps": False,
    },
]

# Crisp 5x7 pixel font for subtle laser-etched original R-24 receiver markings
GLYPHS = {
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    "M": ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
}


def render_stamp_mask(pos_xyz, text, y_left, z0, char_w, char_h, x_min, x_max):
    """Project a crisp etched marking left-to-right onto left receiver side cover (-X face: +Y is left, -Y is right)."""
    mask = np.zeros(pos_xyz.shape[:2], dtype=np.float32)
    px, py, pz = pos_xyz[:, :, 0], pos_xyz[:, :, 1], pos_xyz[:, :, 2]
    on_face = (px >= x_min) & (px <= x_max)
    step = char_w * 1.25
    for idx, ch in enumerate(text):
        g = GLYPHS.get(ch)
        if not g:
            continue
        cy = y_left - idx * step
        u = (cy - py) / char_w
        v = 1.0 - (pz - z0) / char_h
        in_box = on_face & (u >= 0.0) & (u < 1.0) & (v >= 0.0) & (v < 1.0)
        if not np.any(in_box):
            continue
        col = np.clip((u[in_box] * 5).astype(int), 0, 4)
        row = np.clip((v[in_box] * 7).astype(int), 0, 6)
        grid = np.array([[1.0 if c == "1" else 0.0 for c in r] for r in g], dtype=np.float32)
        mask[in_box] = np.maximum(mask[in_box], grid[row, col])
    return mask


scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.render.bake.use_clear = True
scene.render.bake.margin = 6
scene.render.bake.margin_type = "EXTEND"

for spec in BAKE_SPECS:
    mat = spec["mat"]
    size = spec["size"]
    objs = [o for o in all_meshes if o.data.materials and o.data.materials[0] == mat]
    if not objs:
        continue

    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.010, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    def bake_pass(pass_type, samples, mode, noncolor=True):
        tmp = bpy.data.images.new(f"_tmp_{spec['prefix']}_{mode}", width=size, height=size, alpha=False, float_buffer=True)
        tmp.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"
        setup_bake_material(mat, mode, tmp, spec["bump_scale"], spec["bump_dist"], spec["aniso_x"])
        scene.cycles.samples = samples
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.bake(type=pass_type)
        arr = np.empty(size * size * 4, dtype=np.float32)
        tmp.pixels.foreach_get(arr)
        arr = arr.reshape((size, size, 4))
        bpy.data.images.remove(tmp)
        return arr

    # Local 4.2cm Contact AO via ShaderNodeAmbientOcclusion -> EMIT!
    ao_raw = bake_pass("EMIT", 12, "AO")[:, :, 0]
    curv_raw = bake_pass("EMIT", 4, "CURVATURE")[:, :, 0]
    mottle_raw = bake_pass("EMIT", 4, "MOTTLE")
    norm_raw = bake_pass("NORMAL", 4, "NORMAL")

    ao = np.clip((ao_raw - 0.10) / 0.90, 0.0, 1.0)
    ao = np.power(ao, 1.35)

    fine = mottle_raw[:, :, 0] - 0.5
    mid = mottle_raw[:, :, 1] - 0.5
    macro = mottle_raw[:, :, 2] - 0.5
    edge = np.clip((curv_raw - 0.20) / 0.70, 0.0, 1.0)
    edge = edge * np.clip((ao - 0.32) / 0.48, 0.0, 1.0)
    edge = np.clip(edge * (0.72 + 0.56 * (mid + 0.5)) * spec["edge_gain"], 0.0, 1.0)

    # Optional subtle laser-etched markings on left receiver side cover
    stamp = np.zeros((size, size), dtype=np.float32)
    if spec["stamps"]:
        pos_raw = bake_pass("EMIT", 2, "POS")[:, :, :3]
        stamp = np.maximum(
            render_stamp_mask(pos_raw, "R-24", -0.042, 0.082, 0.0085, 0.0125, -0.0460, -0.0415),
            render_stamp_mask(pos_raw, "5.56 IMU", -0.042, 0.070, 0.0046, 0.0068, -0.0460, -0.0415),
        )

    base_lin = np.empty((size, size, 3), dtype=np.float32)
    ao_tint = (1.0 - spec["ao_albedo_strength"]) + spec["ao_albedo_strength"] * ao
    for c in range(3):
        c_base = spec["color"][c] * (1.0 + mid * 0.16 + fine * 0.10 + macro * 0.06)
        c_edge = spec["edge_color"][c]
        val = (c_base * (1.0 - edge) + c_edge * edge) * ao_tint
        # Subtle pale laser-etched marking tint
        val = val * (1.0 - stamp * 0.55) + 0.11 * (stamp * 0.55)
        base_lin[:, :, c] = np.clip(val, 0.0, 1.0)

    base_rgba = np.ones((size, size, 4), dtype=np.float32)
    base_rgba[:, :, :3] = srgb_encode(base_lin)

    crevice = 1.0 - ao
    rough = spec["roughness"] + mid * 0.070 + fine * 0.045 + macro * 0.030
    rough = rough * (1.0 - edge) + spec["edge_roughness"] * edge
    rough = rough * (1.0 - crevice * 0.65) + spec["crevice_roughness"] * (crevice * 0.65)
    rough = rough * (1.0 - stamp * 0.40) + 0.72 * (stamp * 0.40)
    rough = np.clip(rough, 0.08, 0.97)

    metal = np.full((size, size), spec["metallic"], dtype=np.float32)
    metal = metal * (1.0 - edge) + spec["edge_metallic"] * edge
    if spec["metallic"] > 0.5:
        metal = metal * (1.0 - crevice * 0.40)
    metal = np.clip(metal, 0.0, 1.0)

    orm_rgba = np.ones((size, size, 4), dtype=np.float32)
    orm_rgba[:, :, 0] = np.clip(ao, 0.0, 1.0)
    orm_rgba[:, :, 1] = rough
    orm_rgba[:, :, 2] = metal

    norm_rgba = np.ones((size, size, 4), dtype=np.float32)
    norm_rgba[:, :, :3] = np.clip(norm_raw[:, :, :3], 0.0, 1.0)

    base_img = make_packed_image(spec["prefix"] + "_BaseColor", base_rgba, size, noncolor=False)
    orm_img = make_packed_image(spec["prefix"] + "_ORM", orm_rgba, size, noncolor=True)
    norm_img = make_packed_image(spec["prefix"] + "_Normal", norm_rgba, size, noncolor=True)

    wire_final_pbr(mat, base_img, orm_img, norm_img,
                   normal_strength=spec["normal_strength"],
                   coat_w=spec["coat_w"],
                   spec=spec["spec"])

# Restore Cycles render samples for studio close-up
scene.cycles.samples = 48

notes = bpy.data.texts.new("READ ME - R24 authority and hooks")
notes.write("""R-24 ORIGINAL VIEW MODEL (third refinement pass - Blender 5.2.4 LTS)

The saved scene is the editable authority. The generator recreates it without
external inputs. All geometry and all packed PBR images are original procedural
and Cycles-baked work for this project; no commercial game or third-party weapon assets.

Reproduction:
  blender --background --python assets/blender/generate_forge_viewmodel.py

Units: metres. Blender: X right, +Y forward, Z up.
glTF: X right, -Z forward, Y up. ViewModel is the unscaled origin.
Hooks: AimPoint, Muzzle, EjectionPort, Magazine, ChargingHandle, Bolt, Trigger.

Materials use unique packed UVs per material family with Cycles-baked Contact AO
(wired to glTF Material Output -> Occlusion so glTF exports occlusionTexture),
Pointiness edge-burnish masks, and tangent-space micro-grain normal maps.
""")

for screen in bpy.data.screens:
    for area_ui in screen.areas:
        if area_ui.type == "VIEW_3D":
            area_ui.spaces.active.overlay.show_overlays = False
            area_ui.spaces.active.shading.type = "MATERIAL"
            area_ui.spaces.active.region_3d.view_perspective = "CAMERA"

# Save the editable master .blend BEFORE export-only joining
active(viewmodel)
bpy.ops.file.pack_all()
BLEND_PATH.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH), compress=False)

if RENDER_PNG:
    scene.render.filepath = RENDER_PNG
    bpy.ops.render.render(write_still=True)
    print("RENDER_SAVED:", RENDER_PNG)


def join_meshes(objects, name):
    if len(objects) < 2:
        if objects:
            objects[0].name = name
        return
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    bpy.context.object.name = name


# Export compact material batches while preserving every animated hook
static = [o for o in viewmodel.children if o.type == "MESH" and o.name not in {"ChargingHandle", "Bolt", "Trigger"}]
static_groups = {}
for obj in static:
    static_groups.setdefault(obj.data.materials[0].name, []).append(obj)
for material_name, objects in static_groups.items():
    join_meshes(objects, "Static_" + material_name.replace(" ", "_").replace("-", "_"))

magazine_groups = {}
for obj in magazine.children:
    if obj.type == "MESH":
        magazine_groups.setdefault(obj.data.materials[0].name, []).append(obj)
for material_name, objects in magazine_groups.items():
    join_meshes(objects, "Magazine_" + material_name.replace(" ", "_").replace("-", "_"))

bpy.ops.object.select_all(action="DESELECT")
viewmodel.select_set(True)
for obj in descendants(viewmodel):
    obj.select_set(True)
bpy.context.view_layer.objects.active = viewmodel
GLB_PATH.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(GLB_PATH),
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_tangents=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_cameras=False,
    export_lights=False,
    export_extras=True,
    export_yup=True,
    export_animations=False,
    export_copyright="Original R-24 view model and procedural textures; Rainline project",
)

raw = GLB_PATH.read_bytes()
assert raw[:4] == b"glTF" and struct.unpack_from("<I", raw, 8)[0] == len(raw)
json_length = struct.unpack_from("<I", raw, 12)[0]
doc = json.loads(raw[20:20 + json_length])
names = {node.get("name") for node in doc.get("nodes", [])}
for required in ("ViewModel", "AimPoint", "Muzzle", "EjectionPort", "Magazine", "ChargingHandle", "Bolt", "Trigger"):
    assert required in names, required
assert all("uri" not in image for image in doc.get("images", []))
assert all("uri" not in buffer for buffer in doc.get("buffers", []))
triangles = sum(doc["accessors"][p["indices"]]["count"] // 3 for mesh in doc["meshes"] for p in mesh["primitives"])
occl_mats = [m["name"] for m in doc.get("materials", []) if "occlusionTexture" in m]
print(json.dumps({
    "blend": str(BLEND_PATH),
    "glb": str(GLB_PATH),
    "bytes": len(raw),
    "meshes": len(doc["meshes"]),
    "materials": len(doc["materials"]),
    "images": len(doc["images"]),
    "triangles": triangles,
    "occlusion_materials": occl_mats,
}, ensure_ascii=False))

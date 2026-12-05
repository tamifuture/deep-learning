"""Build the authoritative R-24 first-person view model.

Run with Blender 4.5:
  blender --background --python assets/blender/generate_forge_viewmodel.py

Blender source coordinates are metres: X right, +Y toward the muzzle, Z up.
The glTF exporter converts these to X right, -Z toward the muzzle, Y up.
The saved .blend is the editable master; static export meshes are joined only
in memory after that save. No downloaded or commercial game assets are used.

Second refinement pass (R-24):
  * shells are lofted with per-station width and top chamfer instead of one
    constant-width extrusion, so the section changes along the length;
  * the rail is one milled band with slots, the optic is a hollow hood on a
    real dovetail clamp, the butt is moulded with recessed grooves;
  * every part keeps its own bevel width: modifiers are evaluated per object
    before the material batches are joined (join would drop all but the first);
  * textures use a metric box projection (1 UV unit = 0.45 m) and tileable
    band-limited noise, with no periodic stripe and no per-pixel white noise.
"""
from pathlib import Path
import json
import math
import struct

import bpy
import bmesh
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
BLEND_PATH = ROOT / "assets" / "blender" / "forge-viewmodel.blend"
GLB_PATH = ROOT / "web" / "public" / "models" / "forge" / "viewmodel.glb"

UV_SPAN = 0.45  # metres covered by one texture repeat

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
    """Box projection in object space: one texture repeat per `span` metres.

    A smart-projected island normalises every part to 0..1, which is why a
    3 mm tread and a 400 mm receiver used to show the same texture at wildly
    different scales. A metric projection keeps sRGB base, roughness and
    normal detail at one physical size across the whole weapon.
    """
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


def bevel(obj, amount=0.003, segments=3, angle=30):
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
    normal.weight = 45


def finish_mesh(obj, name, material, parent, edge=0.003):
    obj.name = name
    move_to_collection(obj)
    if material:
        obj.data.materials.append(material)
    obj.parent = parent
    metric_uv(obj)
    bevel(obj, edge)
    return obj


def box(name, loc, dims, material, parent, edge=0.003, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if rotation:
        obj.rotation_euler = rotation
    return finish_mesh(obj, name, material, parent, edge=edge)


def profile(name, points, width, material, parent, loc=(0, 0, 0), edge=0.003):
    """Extrude a Y-Z silhouette. `width` is a number or f(y) -> full width."""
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
    bevel(obj, edge)
    return obj


def chamfer_ring(hw, z0, z1, top=0.006, bottom=0.002):
    """Eight point section: flat sides, a machined 45 deg break on the corners."""
    bottom = max(bottom, 0.0004)
    return [
        (-hw, z0 + bottom), (-hw, z1 - top), (-hw + top, z1), (hw - top, z1),
        (hw, z1 - top), (hw, z0 + bottom), (hw - bottom, z0), (-hw + bottom, z0),
    ]


def round_ring(hw, z0, z1, top=0.008, bottom=0.002, seg=3):
    """Sixteen point section with a rounded top and a broken bottom edge."""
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


def loft(name, stations, material, parent, loc=(0, 0, 0), edge=0.003):
    """Loft a list of (y, ring) sections along Y. Rings share a vertex count."""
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
    bevel(obj, edge)
    return obj


def frame(name, y0, y1, outer, inner, material, parent, edge=0.0015):
    """Closed wall between two nested sections, extruded from y0 to y1."""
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
    bevel(obj, edge)
    return obj


def cylinder(name, loc, radius, depth, material, parent, axis="Y", vertices=32, edge=0.0015):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, end_fill_type="NGON", location=loc)
    obj = bpy.context.object
    if axis == "Y":
        obj.rotation_euler.x = math.pi / 2
    elif axis == "X":
        obj.rotation_euler.y = math.pi / 2
    return finish_mesh(obj, name, material, parent, edge=edge)


def tube(name, loc, outer, inner, length, material, parent, sides=8, front_scale=1.0, edge=0.0018):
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


def torus(name, loc, major, minor, material, parent, axis="X"):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=32, minor_segments=10, location=loc)
    obj = bpy.context.object
    if axis == "X":
        obj.rotation_euler.y = math.pi / 2
    elif axis == "Y":
        obj.rotation_euler.x = math.pi / 2
    return finish_mesh(obj, name, material, parent, edge=0)


def curve_tube(name, points, radius, material, parent):
    data = bpy.data.curves.new(name + " curve", "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 2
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


def cut(target, loc, dims, radius):
    cutter = box("temporary boolean cutter", loc, dims, None, viewmodel, edge=0)
    if radius:
        mod = cutter.modifiers.new("Rounded cutter", "BEVEL")
        mod.width = radius
        mod.segments = 4
        active(cutter)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    active(target)
    mod = target.modifiers.new("Machined recess", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


# --------------------------------------------------------------------------
# Surfaces: tileable, band limited, no stripes and no per-pixel white noise.
# --------------------------------------------------------------------------

def tile_noise(rng, size, cells, octaves=3, persistence=0.5):
    """Value noise whose lattice wraps, so the texture repeats seamlessly."""
    total = np.zeros((size, size))
    amplitude, norm = 1.0, 0.0
    for octave in range(octaves):
        n = max(2, int(round(cells * (2 ** octave))))
        lattice = rng.random((n, n))
        coord = np.arange(size) * n / size
        base = np.floor(coord).astype(int)
        frac = coord - base
        frac = frac * frac * (3 - 2 * frac)
        a, b = base % n, (base + 1) % n
        v00, v01 = lattice[np.ix_(a, a)], lattice[np.ix_(a, b)]
        v10, v11 = lattice[np.ix_(b, a)], lattice[np.ix_(b, b)]
        upper = v00 + (v01 - v00) * frac[None, :]
        lower = v10 + (v11 - v10) * frac[None, :]
        total += amplitude * (upper + (lower - upper) * frac[:, None])
        norm += amplitude
        amplitude *= persistence
    return total / norm


def stretched_noise(rng, size, cells_across, cells_along, octaves=2):
    """Same wrapping noise, anisotropically sampled: drawn metal, not a stripe."""
    total = np.zeros((size, size))
    amplitude, norm = 1.0, 0.0
    for octave in range(octaves):
        n = max(2, int(round(cells_across * (2 ** octave))))
        lattice = rng.random((n, n))
        coord_y = np.arange(size) * n / size
        coord_x = np.arange(size) * max(2, int(round(cells_along * (2 ** octave)))) / size
        def axis(coord, count):
            base = np.floor(coord).astype(int)
            frac = coord - base
            frac = frac * frac * (3 - 2 * frac)
            return base % count, (base + 1) % count, frac
        ya, yb, yf = axis(coord_y, n)
        xa, xb, xf = axis(coord_x, n)
        v00, v01 = lattice[np.ix_(ya, xa)], lattice[np.ix_(ya, xb)]
        v10, v11 = lattice[np.ix_(yb, xa)], lattice[np.ix_(yb, xb)]
        upper = v00 + (v01 - v00) * xf[None, :]
        lower = v10 + (v11 - v10) * xf[None, :]
        total += amplitude * (upper + (lower - upper) * yf[:, None])
        norm += amplitude
        amplitude *= 0.5
    return total / norm


def surface(name, color, roughness, metallic, size, kind):
    """Return base colour, ORM and normal maps for one material family.

    Every family gets its own micro scale and its own roughness spread, so a
    turning camera sees a narrow coated-metal highlight, a wider polymer
    reflection and a rubber that still reads in shadow.
    """
    rng = np.random.default_rng(24017 + len(name) * 97)
    # One repeat is UV_SPAN metres, so a texel is UV_SPAN/size.
    texel = UV_SPAN / size
    if kind == "coat":
        mottle = tile_noise(rng, size, 15, 3) - .5        # ~30 mm: highlight width
        micro = tile_noise(rng, size, 30, 3) - .5         # ~15 mm: finish
        height = micro * .62 + mottle * .38
        rough_spread, tint, bump = 0.030, 0.006, 0.00006
        metal = metallic
    elif kind == "steel":
        mottle = tile_noise(rng, size, 17, 3) - .5
        micro = stretched_noise(rng, size, 80, 9, 2) - .5  # drawn along the part
        height = micro * .72 + mottle * .28
        rough_spread, tint, bump = 0.034, 0.007, 0.000035
        metal = metallic
    elif kind == "polymer":
        mottle = tile_noise(rng, size, 13, 3) - .5
        micro = tile_noise(rng, size, 18, 3) - .5         # moulded orange peel
        height = micro * .78 + mottle * .22
        rough_spread, tint, bump = 0.030, 0.004, 0.00014
        metal = 0.0
    else:
        mottle = tile_noise(rng, size, 11, 3) - .5
        micro = tile_noise(rng, size, 14, 3) - .5         # rubber pebble
        height = micro * .8 + mottle * .2
        rough_spread, tint, bump = 0.026, 0.003, 0.00020
        metal = 0.0

    # The byte PNG keeps the float buffer verbatim, so the sRGB transfer has to
    # be applied here. Writing linear numbers into an sRGB texture made every
    # albedo ~13x too dark and hid the whole diffuse response.
    def encode(value):
        value = np.clip(value, 0, 1)
        return np.where(value <= 0.0031308, value * 12.92, 1.055 * np.power(value, 1 / 2.4) - 0.055)
    base = np.empty((size, size, 4), dtype=np.float32)
    for c, value in enumerate(color):
        base[:, :, c] = encode(value + mottle * tint)
    base[:, :, 3] = 1
    rough = np.clip(roughness + mottle * rough_spread + micro * rough_spread * .22, 0.06, 0.97)

    # Bump is metric: slope = height change / texel width, so every material
    # keeps a physical micro relief instead of an arbitrary normal strength.
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * bump / (2 * texel)
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * bump / (2 * texel)
    normal = np.stack((-dx, -dy, np.ones_like(dx)), axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    normal = normal * 0.5 + 0.5
    normal_rgba = np.ones((size, size, 4), dtype=np.float32)
    normal_rgba[:, :, :3] = normal
    orm = np.ones((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = 1
    orm[:, :, 1] = rough
    orm[:, :, 2] = metal

    def image(suffix, pixels, noncolor=False):
        img = bpy.data.images.new(name + suffix, width=size, height=size, alpha=True)
        img.colorspace_settings.name = "Non-Color" if noncolor else "sRGB"
        img.pixels.foreach_set(np.asarray(pixels, dtype=np.float32).ravel())
        img.file_format = "PNG"
        img.pack()
        return img

    return {
        "base": image("_BaseColor", base),
        "orm": image("_ORM", orm, True),
        "normal": image("_Normal", normal_rgba, True),
    }


def pbr(name, maps, normal_strength=0.35, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.location = (350, 80)
    base = nodes.new("ShaderNodeTexImage")
    base.image = maps["base"]
    base.label = "Metric box projected base colour"
    base.location = (-550, 250)
    links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    orm = nodes.new("ShaderNodeTexImage")
    orm.image = maps["orm"]
    orm.label = "ORM: unused AO, roughness, metalness"
    orm.location = (-550, -40)
    separate = nodes.new("ShaderNodeSeparateColor")
    separate.location = (-250, -20)
    links.new(orm.outputs["Color"], separate.inputs["Color"])
    links.new(separate.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(separate.outputs["Blue"], bsdf.inputs["Metallic"])
    normal_tex = nodes.new("ShaderNodeTexImage")
    normal_tex.image = maps["normal"]
    normal_tex.location = (-550, -330)
    normal = nodes.new("ShaderNodeNormalMap")
    normal.location = (40, -210)
    normal.inputs["Strength"].default_value = normal_strength
    links.new(normal_tex.outputs["Color"], normal.inputs["Color"])
    links.new(normal.outputs["Normal"], bsdf.inputs["Normal"])
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def simple_material(name, color, metallic, roughness, alpha=1, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, alpha)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission[0], 1)
        bsdf.inputs["Emission Strength"].default_value = emission[1]
    return mat


# A ceramic coat over steel is a dielectric layer: keeping metalness low lets
# the sun and the bounce light describe the shell, while the clearcoat supplies
# the tight highlight that a coated metal actually shows.
coat = pbr("Graphite ceramic-coated steel", surface("CoatedSteel", (0.042, 0.052, 0.070), 0.300, 0.45, 1024, "coat"), 0.55, 0.75)
steel = pbr("Bead-blasted machined steel", surface("MachinedSteel", (0.290, 0.306, 0.322), 0.330, 0.92, 1024, "steel"), 0.65)
polymer = pbr("Charcoal matte polymer", surface("MattePolymer", (0.038, 0.042, 0.047), 0.640, 0.0, 1024, "polymer"), 0.85)
rubber = pbr("Soft black rubber", surface("Rubber", (0.030, 0.033, 0.037), 0.860, 0.0, 1024, "rubber"), 0.90)
polymer.node_tree.nodes.get("Principled BSDF").inputs["Specular IOR Level"].default_value = 0.34
rubber.node_tree.nodes.get("Principled BSDF").inputs["Specular IOR Level"].default_value = 0.20
recess = simple_material("Deep mechanical recess", (0.012, 0.016, 0.019), 0.25, 0.70)
glass = simple_material("Optic coated glass", (0.15, 0.29, 0.30), 0.12, 0.13, 0.20)
glass.node_tree.nodes.get("Principled BSDF").inputs["Coat Weight"].default_value = 0.8
sight_dot = simple_material("Amber sight emitter", (0.8, 0.19, 0.035), 0.0, 0.35, emission=((1.0, 0.19, 0.025), 1.5))

viewmodel = empty("ViewModel", (0, 0, 0), None, "Root/origin: metres; Blender +Y forward exports to glTF -Z")
viewmodel["asset"] = "R-24 original compact rifle"
viewmodel["authoritative_source"] = "assets/blender/forge-viewmodel.blend"
viewmodel["generator"] = "assets/blender/generate_forge_viewmodel.py"
viewmodel["aim_node"] = "AimPoint"
viewmodel["muzzle_node"] = "Muzzle"
viewmodel["moving_parts"] = "Magazine, ChargingHandle, Bolt, Trigger"

# --------------------------------------------------------------------------
# Receiver: a lofted shell. Width and the top chamfer change along the length,
# so the section reads at a glance while the original silhouette is kept.
# --------------------------------------------------------------------------
UPPER_STATIONS = [
    (-0.145, 0.0370, 0.0350, 0.1055, 0.0050, 0.0020),
    (-0.139, 0.0406, 0.0338, 0.1140, 0.0048, 0.0022),
    (-0.130, 0.0422, 0.0334, 0.1225, 0.0046, 0.0024),
    (-0.070, 0.0426, 0.0332, 0.1350, 0.0044, 0.0026),
    (0.010, 0.0426, 0.0330, 0.1385, 0.0044, 0.0026),
    (0.062, 0.0424, 0.0332, 0.1378, 0.0045, 0.0028),
    (0.100, 0.0412, 0.0340, 0.1342, 0.0048, 0.0030),
    (0.128, 0.0390, 0.0372, 0.1278, 0.0050, 0.0032),
    (0.152, 0.0364, 0.0455, 0.1170, 0.0052, 0.0034),
    (0.170, 0.0332, 0.0555, 0.1058, 0.0052, 0.0034),
]
loft("UpperReceiver", [(y, round_ring(hw, z0, z1, t + 0.004, b + 0.002, 4)) for y, hw, z0, z1, t, b in UPPER_STATIONS], coat, viewmodel, edge=0.0020)

LOWER_STATIONS = [
    (-0.118, 0.0332, 0.0300, 0.0402, 0.006, 0.0020),
    (-0.112, 0.0364, -0.0100, 0.0410, 0.006, 0.0022),
    (-0.105, 0.0372, -0.0360, 0.0415, 0.006, 0.0022),
    (-0.072, 0.0378, -0.0555, 0.0420, 0.006, 0.0024),
    (-0.035, 0.0382, -0.0710, 0.0425, 0.006, 0.0024),
    (0.010, 0.0390, -0.0700, 0.0430, 0.007, 0.0026),
    (0.050, 0.0396, -0.0645, 0.0432, 0.007, 0.0028),
    (0.075, 0.0398, -0.0590, 0.0432, 0.007, 0.0028),
    (0.110, 0.0378, -0.0380, 0.0430, 0.007, 0.0028),
    (0.148, 0.0340, -0.0120, 0.0428, 0.006, 0.0026),
    (0.152, 0.0300, 0.0190, 0.0422, 0.005, 0.0022),
]
loft("LowerReceiver", [(y, round_ring(hw, z0, z1, t + 0.003, b + 0.002, 4)) for y, hw, z0, z1, t, b in LOWER_STATIONS], coat, viewmodel, edge=0.0022)

# A fitted side cover: 0.8 mm proud with a thin machined break, so the edge
# reads as a joint rather than an outline drawn around a plate.
for side in (-1, 1):
    profile(
        "Receiver side cover " + str(side),
        [(-0.1210, 0.0510), (-0.1120, 0.1110), (-0.0900, 0.1218),
         (0.0540, 0.1218), (0.0660, 0.1100), (0.0660, 0.0510)],
        0.0050, steel, viewmodel, loc=(side * 0.0409, 0, 0), edge=0.0012)
    for py, pz in [(-0.100, 0.062), (0.046, 0.062), (-0.100, 0.108), (0.046, 0.108)]:
        cylinder("Cover fastener" + str(side), (side * 0.0432, py, pz), 0.0038, 0.0022, steel, viewmodel, axis="X", vertices=16, edge=0.0006)
    box("Lower receiver inset " + str(side), (side * 0.0369, -0.015, -0.006), (0.0045, 0.124, 0.036), polymer, viewmodel, edge=0.0032)

# Ambidextrous mechanical details, pins and a visible bolt behind a layered port.
for side in (-1, 1):
    for y, z, radius in [(-0.093, 0.071, 0.0045), (0.093, 0.071, 0.0045), (-0.048, -0.018, 0.004), (0.078, -0.021, 0.0038)]:
        cylinder("Receiver captive pin", (side * 0.0448, y, z), radius, 0.0042, steel, viewmodel, axis="X", vertices=24, edge=0.0006)
    box("Port bevel surround " + str(side), (side * 0.0445, 0.025, 0.084), (0.0044, 0.083, 0.038), steel, viewmodel, edge=0.0045)
    box("Port dark cavity " + str(side), (side * 0.0472, 0.025, 0.084), (0.0036, 0.071, 0.027), recess, viewmodel, edge=0.0028)
bolt = box("Bolt", (0.0490, 0.025, 0.085), (0.0044, 0.049, 0.017), steel, viewmodel, edge=0.0018)
box("Bolt left witness", (-0.0490, 0.025, 0.085), (0.0044, 0.049, 0.017), steel, viewmodel, edge=0.0018)
charging = box("ChargingHandle", (-0.0620, -0.035, 0.1280), (0.0400, 0.048, 0.0125), steel, viewmodel, edge=0.0034)
box("Charging handle latch", (-0.0150, 0, -0.003), (0.0140, 0.029, 0.021), rubber, charging, edge=0.0038)
cylinder("Selector pivot", (-0.0415, -0.069, -0.012), 0.008, 0.005, steel, viewmodel, axis="X", edge=0.001)
box("Selector lever", (-0.0460, -0.059, -0.003), (0.0055, 0.035, 0.008), steel, viewmodel, edge=0.0018, rotation=(0.30, 0, 0))
box("Bolt catch", (-0.0470, -0.014, 0.035), (0.0085, 0.021, 0.029), steel, viewmodel, edge=0.0018)

# --------------------------------------------------------------------------
# One milled top rail: a single band whose top height steps per lug, so the
# teeth are slots in a solid rather than boxes laid on a spine.
# --------------------------------------------------------------------------
RAIL_PITCH, RAIL_LUG, RAIL_RISE = 0.0100, 0.0048, 0.0007
RAIL_START, RAIL_END = -0.1330, 0.2700
RAIL_BASE, RAIL_TOP, RAIL_FLOOR = 0.1288, 0.1512, 0.1452
rail_stations = []
y = RAIL_START
while y < RAIL_END - 1e-6:
    for offset, top in ((0.0, RAIL_FLOOR), (RAIL_RISE, RAIL_TOP),
                        (RAIL_RISE + RAIL_LUG, RAIL_TOP), (RAIL_RISE + RAIL_LUG + RAIL_RISE, RAIL_FLOOR)):
        station = min(y + offset, RAIL_END)
        rail_stations.append((station, [
            (-0.0180, RAIL_BASE), (-0.0180, top - 0.0042), (-0.0138, top),
            (0.0138, top), (0.0180, top - 0.0042), (0.0180, RAIL_BASE),
        ]))
    y += RAIL_PITCH
loft("Top rail", rail_stations, steel, viewmodel, edge=0.0011)

# Vented free-float guard, tapered toward the muzzle.
handguard = tube("VentedHandguard", (0, 0.255, 0.076), 0.0585, 0.0455, 0.258, coat, viewmodel, front_scale=0.94, edge=0)
for side in (-1, 1):
    for py in (0.165, 0.223, 0.281, 0.339):
        cut(handguard, (side * 0.052, py, 0.078), (0.040, 0.039, 0.018), 0.007)
    for py in (0.196, 0.310):
        cut(handguard, (side * 0.043, py, 0.038), (0.032, 0.047, 0.013), 0.004)
bevel(handguard, 0.0018, 3)
cylinder("Barrel", (0, 0.345, 0.076), 0.013, 0.382, steel, viewmodel, edge=0.001)
cylinder("Gas block", (0, 0.385, 0.076), 0.022, 0.054, coat, viewmodel, edge=0.002)
cylinder("Barrel shoulder", (0, 0.438, 0.076), 0.017, 0.036, steel, viewmodel, edge=0.0015)
brake = cylinder("Ported muzzle brake", (0, 0.518, 0.076), 0.026, 0.094, steel, viewmodel, edge=0)
for y in (0.491, 0.518, 0.545):
    cut(brake, (0, y, 0.076), (0.070, 0.012, 0.026), 0.003)
bevel(brake, 0.0012, 3)
cylinder("Muzzle dark bore", (0, 0.566, 0.076), 0.011, 0.002, recess, viewmodel, edge=0)
for y in (0.473, 0.563):
    cylinder("Muzzle rim", (0, y, 0.076), 0.0275, 0.006, coat, viewmodel, edge=0.001)
profile("Angled hand stop", [(0.225, 0.022), (0.267, 0.022), (0.250, -0.030), (0.218, -0.038)], 0.033, polymer, viewmodel, edge=0.005)

# --------------------------------------------------------------------------
# Compact reflex optic: dovetail clamp, machined body and a hollow hood with
# real wall thickness. AimPoint stays on the rear glass axis.
# --------------------------------------------------------------------------
clamp_stations = [
    (-0.0765, 0.0304, 0.1452, 0.1528, 0.0016, 0.0010),
    (-0.0735, 0.0322, 0.1450, 0.1655, 0.0026, 0.0010),
    (-0.0620, 0.0326, 0.1448, 0.1690, 0.0030, 0.0012),
    (-0.0250, 0.0326, 0.1448, 0.1690, 0.0030, 0.0012),
    (-0.0195, 0.0318, 0.1450, 0.1660, 0.0028, 0.0010),
    (-0.0165, 0.0296, 0.1452, 0.1580, 0.0018, 0.0010),
]
loft("Optic clamp", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in clamp_stations], steel, viewmodel, edge=0.0016)
# Clamp jaws pinch the rail from both sides: a visible contact layer.
for side in (-1, 1):
    box("Optic clamp jaw " + str(side), (side * 0.0212, -0.046, 0.1452), (0.0060, 0.050, 0.0100), steel, viewmodel, edge=0.0016)
cylinder("Clamp cross bolt", (0.0268, -0.046, 0.1452), 0.0046, 0.0070, steel, viewmodel, axis="X", vertices=20, edge=0.0008)
box("Clamp lever", (0.0300, -0.046, 0.1400), (0.0044, 0.016, 0.026), steel, viewmodel, edge=0.0022)

body_stations = [
    (-0.0780, 0.0270, 0.1660, 0.1965, 0.0022, 0.0018),
    (-0.0765, 0.0300, 0.1650, 0.1985, 0.0030, 0.0022),
    (-0.0730, 0.0312, 0.1645, 0.1995, 0.0034, 0.0024),
    (-0.0230, 0.0312, 0.1645, 0.1995, 0.0034, 0.0024),
    (-0.0195, 0.0300, 0.1650, 0.1985, 0.0030, 0.0022),
    (-0.0180, 0.0268, 0.1660, 0.1960, 0.0022, 0.0018),
]
loft("Optic body", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in body_stations], coat, viewmodel, edge=0.0026)

outer_hood = round_ring(0.0328, 0.1955, 0.2462, 0.0075, 0.0022, 3)
inner_hood = round_ring(0.0288, 0.2010, 0.2418, 0.0050, 0.0016, 3)
frame("Optic hood", -0.0770, -0.0192, outer_hood, inner_hood, coat, viewmodel, edge=0.0014)
box("Optic rear glass", (0, -0.0730, 0.2205), (0.0620, 0.0024, 0.0480), glass, viewmodel, edge=0.0006)
box("Optic front glass", (0, -0.0230, 0.2205), (0.0620, 0.0024, 0.0480), glass, viewmodel, edge=0.0006)
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.0016, location=(0, -0.0752, 0.2205))
finish_mesh(bpy.context.object, "SightDot", sight_dot, viewmodel, edge=0)
for y in (-0.123, 0.275):
    profile("Folded backup sight", [(y - 0.014, 0.1512), (y - 0.011, 0.1620), (y + 0.009, 0.1632),
                                    (y + 0.013, 0.1512)], 0.040, polymer, viewmodel, edge=0.0022)

# --------------------------------------------------------------------------
# Magazine, grip and stock keep their hooks; the stock is now moulded with a
# rounded butt and recessed grooves instead of protruding treads.
# --------------------------------------------------------------------------
magazine = empty("Magazine", (0, 0.060, -0.026), viewmodel, "Reload moving root; glTF local -Y removes the magazine")
profile("Magazine body", [(-0.034, 0.018), (0.034, 0.018), (0.038, -0.051), (0.058, -0.143), (0.044, -0.177), (-0.022, -0.177), (-0.025, -0.097)], 0.052, polymer, magazine, edge=0.0042)
box("Magazine baseplate", (0, 0.012, -0.1800), (0.064, 0.089, 0.0155), rubber, magazine, edge=0.0042)
for side in (-1, 1):
    for offset in (-0.015, 0.004, 0.023):
        box("Magazine moulded rib", (side * 0.0268, offset, -0.083), (0.0048, 0.008, 0.126), coat, magazine, edge=0.0018, rotation=(-0.12, 0, 0))
    for z in (-0.036, -0.064, -0.092):
        box("Magazine witness rib", (side * 0.0272, 0.012, z), (0.0036, 0.049, 0.005), steel, magazine, edge=0.0008)

profile("PistolGrip", [(-0.105, -0.029), (-0.043, -0.038), (-0.054, -0.151), (-0.096, -0.186), (-0.137, -0.166), (-0.120, -0.073)], 0.051, polymer, viewmodel, edge=0.0062)
for side in (-1, 1):
    profile("Grip rubber inset", [(-0.108, -0.063), (-0.066, -0.067), (-0.074, -0.143), (-0.096, -0.160), (-0.119, -0.148)], 0.0040, rubber, viewmodel, loc=(side * 0.0265, 0, 0), edge=0.0030)
for i in range(6):
    z = -0.071 - i * 0.015
    y = -0.112 - i * 0.0032
    box("Grip traction rib %02d" % i, (0, y, z), (0.054, 0.010, 0.006), rubber, viewmodel, edge=0.0020, rotation=(0.12, 0, 0))
curve_tube("TriggerGuard right", [(0.021, -0.054, -0.035), (0.021, -0.025, -0.092), (0.021, 0.037, -0.096), (0.021, 0.068, -0.049)], 0.0042, coat, viewmodel)
curve_tube("TriggerGuard left", [(-0.021, -0.054, -0.035), (-0.021, -0.025, -0.092), (-0.021, 0.037, -0.096), (-0.021, 0.068, -0.049)], 0.0042, coat, viewmodel)
curve_tube("TriggerGuard base", [(-0.021, -0.025, -0.092), (0, -0.026, -0.094), (0.021, -0.025, -0.092)], 0.0042, coat, viewmodel)
profile("Trigger", [(-0.017, -0.034), (0.001, -0.038), (0.012, -0.076), (0.003, -0.084), (-0.009, -0.064)], 0.012, steel, viewmodel, edge=0.002)

cylinder("Stock buffer tube", (0, -0.194, 0.081), 0.023, 0.155, steel, viewmodel, edge=0.0015)
STOCK_STATIONS = [
    (-0.3410, 0.0334, 0.0100, 0.1370, 0.009, 0.0035),
    (-0.3320, 0.0344, 0.0085, 0.1420, 0.010, 0.0038),
    (-0.3030, 0.0352, 0.0080, 0.1495, 0.010, 0.0040),
    (-0.2700, 0.0350, 0.0090, 0.1500, 0.010, 0.0040),
    (-0.2300, 0.0342, 0.0120, 0.1450, 0.010, 0.0038),
    (-0.1900, 0.0334, 0.0180, 0.1350, 0.010, 0.0036),
    (-0.1460, 0.0328, 0.0300, 0.1180, 0.009, 0.0034),
]
stock = loft("AdjustableStock", [(y, chamfer_ring(hw, z0, z1, t, b)) for y, hw, z0, z1, t, b in STOCK_STATIONS], polymer, viewmodel, edge=0)
cut(stock, (0, -0.2680, 0.0640), (0.120, 0.1080, 0.0470), 0.013)
bevel(stock, 0.0048, 4)

# A moulded cheek pad: a soft slab that sits on the comb, not a bulge that
# intersects the shell sides and leaves a crease across the stock.
box("Stock cheek rest", (0, -0.2530, 0.1488), (0.0690, 0.1420, 0.0225), rubber, viewmodel, edge=0.0095)

butt = loft("ButtPad", [
    (-0.3380, round_ring(0.0316, 0.0135, 0.1375, 0.0110, 0.0042, 4)),
    (-0.3470, round_ring(0.0328, 0.0105, 0.1410, 0.0118, 0.0046, 4)),
    (-0.3545, round_ring(0.0318, 0.0125, 0.1385, 0.0112, 0.0042, 4)),
    (-0.3580, round_ring(0.0286, 0.0200, 0.1300, 0.0100, 0.0040, 4)),
], rubber, viewmodel, edge=0.0024)
for side in (-1, 1):
    torus("Stock sling ring", (side * 0.0355, -0.2290, 0.0930), 0.010, 0.0023, steel, viewmodel)
    box("Stock adjustment rail", (side * 0.0345, -0.2140, 0.0320), (0.0046, 0.112, 0.012), steel, viewmodel, edge=0.0018)

muzzle = empty("Muzzle", (0, 0.574, 0.076), viewmodel, "Effects exit; forward axis follows glTF -Z")
aim_point = empty("AimPoint", (0, -0.0800, 0.2205), viewmodel, "Right-click sight centre projected to screen centre")
ejection = empty("EjectionPort", (0.064, 0.025, 0.085), viewmodel, "Spent casing origin")

notes = bpy.data.texts.new("READ ME - R24 authority and hooks")
notes.write("""R-24 ORIGINAL VIEW MODEL (second refinement pass)\n\nThe saved scene is the editable authority. The generator recreates it without\nexternal inputs. All geometry and all packed PBR images are original procedural\nwork for this project; no commercial game or third-party weapon assets.\n\nUnits: metres. Blender: X right, +Y forward, Z up.\nglTF: X right, -Z forward, Y up. ViewModel is the unscaled origin.\nAimPoint: rear optic axis, aligned to screen centre by weapon.ts.\nMuzzle: flash and world tracer origin.\nEjectionPort: spent casing origin.\nMagazine: animation root at the magazine well.\nChargingHandle / Bolt / Trigger: independent moving mesh nodes.\n\nUVs are a metric box projection: one texture repeat per 0.45 m on every part,\nwhich keeps base colour, roughness and normal detail at one physical scale.\nTexture maps are tileable band-limited noise; there is no periodic stripe and\nno per-pixel white noise, so large faces stay quiet.\n\nEach part keeps its own bevel width. Modifiers are evaluated per object before\nthe material batches are joined, because join drops all but the first stack.\nThe studio camera/lights/ground are not exported.\n""")

# A non-exported studio makes the master pleasant to inspect and permits local
# close-up checks, while the only gameplay evidence remains the Windows EXE.
studio = bpy.data.collections.new("Studio - not exported")
scene.collection.children.link(studio)
world = bpy.data.worlds.new("Neutral inspection world")
world.use_nodes = True
world.node_tree.nodes.get("Background").inputs["Color"].default_value = (0.11, 0.13, 0.15, 1)
world.node_tree.nodes.get("Background").inputs["Strength"].default_value = 0.32
scene.world = world


def studio_move(obj):
    move_to_collection(obj, studio)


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
scene.cycles.samples = 48
scene.render.resolution_x = 1400
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.look = "AgX - Medium High Contrast"
for screen in bpy.data.screens:
    for area_ui in screen.areas:
        if area_ui.type == "VIEW_3D":
            area_ui.spaces.active.overlay.show_overlays = False
            area_ui.spaces.active.shading.type = "MATERIAL"
            area_ui.spaces.active.region_3d.view_perspective = "CAMERA"

# Save the fully separated, editable master before any export-only joining.
active(viewmodel)
bpy.ops.file.pack_all()
BLEND_PATH.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))


def descendants(parent):
    result = []
    for child in parent.children:
        result.append(child)
        result.extend(descendants(child))
    return result


def evaluate(obj):
    """Bake this object's own modifier stack. Joining later drops every stack
    except the active object's, which is what flattened all edge radii to one
    width in the first pass."""
    if obj.type != "MESH":
        return
    active(obj)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:
            obj.modifiers.remove(mod)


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


# Export a small number of material batches while preserving every animated hook.
static = [o for o in viewmodel.children if o.type == "MESH" and o.name not in {"ChargingHandle", "Bolt", "Trigger"}]
for obj in static:
    evaluate(obj)
static_groups = {}
for obj in static:
    static_groups.setdefault(obj.data.materials[0].name, []).append(obj)
for material_name, objects in static_groups.items():
    join_meshes(objects, "Static_" + material_name.replace(" ", "_").replace("-", "_"))
for obj in magazine.children:
    evaluate(obj)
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
print(json.dumps({"blend": str(BLEND_PATH), "glb": str(GLB_PATH), "bytes": len(raw), "meshes": len(doc["meshes"]), "materials": len(doc["materials"]), "images": len(doc["images"]), "triangles": triangles}, ensure_ascii=False))

"""Run prepare_zhuoyue.mjs first. Append -- --verify --glb when reopening the saved file."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web/test-results/campus-blender"
MODEL = ROOT / "assets/blender/zhuoyue-white.blend"
if "--output" in sys.argv:
    MODEL = Path(sys.argv[sys.argv.index("--output") + 1]).resolve()
PARAMETERS = ROOT / "web/src/campus/building.ts"
REGIONS = {
    "01 Main block and wind passage", "02 West annex", "03 East annex", "04 South portico and stairs",
    "05 Facade medallions", "06 Roof structures", "07 Road-side portico and stairs",
}


def region_for(x, y, z, finish):
    if abs(x) <= 3 and y > 40 and (0.25 <= z < 1.2 or -27.2 < z <= -26.25):
        return "05 Facade medallions"
    if finish == "crown" or y > 48 or (abs(x) > 46 and y > 38.4 and -23 <= z <= -2):
        return "06 Roof structures"
    if z > 0 and abs(x) <= 24 and y < 7.91:
        return "04 South portico and stairs"
    if z < -26 and abs(x) <= 27 and y < 9.26:
        return "07 Road-side portico and stairs"
    if z > 2 or (abs(x) >= 39 and z < -28):
        return "03 East annex" if x > 0 else "02 West annex"
    return "01 Main block and wind passage"


def make_material(batch):
    mat = bpy.data.materials.new(batch["finish"])
    rgba = (*batch["rgb"], batch.get("opacity", 1))
    mat.diffuse_color = rgba
    if mat.node_tree is None:
        mat.use_nodes = True
    inputs = mat.node_tree.nodes["Principled BSDF"].inputs
    inputs["Base Color"].default_value = rgba
    inputs["Roughness"].default_value = batch["roughness"]
    inputs["Metallic"].default_value = batch["metalness"]
    inputs["Alpha"].default_value = rgba[3]
    if files := batch.get("textureFiles"):
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        def picture(name, colour_space):
            node = nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(str(ROOT/"web/src/campus/surfaces"/files[name]), check_existing=True)
            node.image.colorspace_settings.name = colour_space
            node.image.pack()
            return node.outputs["Color"]
        links.new(picture("colour", "sRGB"), inputs["Base Color"])
        channels = nodes.new("ShaderNodeSeparateColor")
        links.new(picture("finish", "Non-Color"), channels.inputs["Color"])
        links.new(channels.outputs["Green"], inputs["Roughness"])
        links.new(channels.outputs["Blue"], inputs["Metallic"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value = files["bumpScale"]
        links.new(channels.outputs["Red"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], inputs["Normal"])
    return mat


def generate(manifest):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Yuquan - Zhuoyue white model"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.unit_settings.scale_length = 1
    scene["canonical_parametric_source"] = "web/src/campus/building.ts"
    scene["parametric_source_sha256"] = manifest["sourceSHA256"]
    scene["axes"] = "X along the east wing; -Y faces the south forecourt; Z up, metres."
    materials = {}
    parts = defaultdict(lambda: {"vertices": [], "faces": [], "uv": [], "instances": 0})
    for batch in manifest["batches"]:
        finish = batch["finish"]
        if finish not in materials:
            materials[finish] = make_material(batch)
        primitive = manifest["primitives"][batch["shape"]]
        for m in batch["transforms"]:
            region = region_for(m[12], m[13], m[14], finish)
            part = parts[region, finish]
            first = len(part["vertices"])
            # Three stores column-major matrices. A right-handed X-axis rotation
            # maps Three (x, y, z) to Blender (x, -z, y), preserving winding.
            for x, y, z in primitive["vertices"]:
                px = m[0]*x + m[4]*y + m[8]*z + m[12]
                py = m[1]*x + m[5]*y + m[9]*z + m[13]
                pz = m[2]*x + m[6]*y + m[10]*z + m[14]
                part["vertices"].append((px, -pz, py))
            part["faces"].extend(tuple(first + i for i in face) for face in primitive["faces"])
            for face_uv in primitive.get("faceUV", []):
                part["uv"].extend(face_uv)
            part["instances"] += 1
    for (region, finish), part in sorted(parts.items()):
        collection = bpy.data.collections.get(region)
        if collection is None:
            collection = bpy.data.collections.new(region)
            scene.collection.children.link(collection)
        name = f"{region.split(' ', 1)[1]} - {finish}"
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(part["vertices"], [], part["faces"])
        mesh.update()
        if part["uv"]:
            assert len(part["uv"]) == len(mesh.loops)
            uv = mesh.uv_layers.new(name="Surface").data
            for loop, coords in zip(uv, part["uv"]):
                loop.uv = coords
        mesh.materials.append(materials[finish])
        obj = bpy.data.objects.new(name, mesh)
        obj["source_instances"] = part["instances"]
        collection.objects.link(obj)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.color_type = "MATERIAL"
                space.region_3d.view_rotation = Vector((0.32, -1, 0.20)).to_track_quat("Z", "Y")
                space.region_3d.view_location = (0, 1, 23)
                space.region_3d.view_distance = 215
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = "NONE"
    if bpy.ops.wm.save_as_mainfile(filepath=str(MODEL), compress=True) != {"FINISHED"}:
        raise RuntimeError("Could not save white model")


def verify(manifest):
    if Path(bpy.data.filepath).resolve() != MODEL:
        raise ValueError("Open the saved zhuoyue-white.blend to verify")
    scene = bpy.context.scene
    objects = list(scene.objects)
    assert scene["parametric_source_sha256"] == manifest["sourceSHA256"]
    assert scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1
    assert {collection.name for collection in scene.collection.children} == REGIONS
    for name in ("04 South portico and stairs", "07 Road-side portico and stairs"):
        assert any(obj.data.materials[0].name == "step" for obj in bpy.data.collections[name].objects)
    # Positive and negative Blender Y correspond to the two opposite Three Z faces.
    medallions = bpy.data.collections["05 Facade medallions"].objects
    textured, = [obj for obj in medallions if obj.data.uv_layers.active]
    assert max(v.co.y for v in textured.data.vertices) < 0
    assert all(p.normal.y < -.999 for p in textured.data.polygons)
    crest_mat = textured.data.materials[0]
    images = [n.image for n in crest_mat.node_tree.nodes if n.type == "TEX_IMAGE"]
    assert len(images) == 2 and all(img.packed_file and tuple(img.size) == (1024, 1024) for img in images)
    # UV origin at bottom left, with +U toward the eastern wing and +V up.
    uv = textured.data.uv_layers.active.data
    extremes = [(v.co.x, v.co.z, *uv[loop.index].uv) for loop in textured.data.loops
                for v in [textured.data.vertices[loop.vertex_index]]]
    assert min(extremes)[2] < .001 and max(extremes)[2] > .999
    assert max(extremes, key=lambda value: value[1])[3] > .999
    assert any(obj.data.materials[0].name == "seal" and min(v.co.y for v in obj.data.vertices) > 26
               for obj in medallions)
    for finish in ("shadow", "pier"):
        depths = [v.co.y for obj in medallions if obj.data.materials[0].name == finish for v in obj.data.vertices]
        assert min(depths) < 0 and max(depths) > 26
    lo, hi = [float("inf")] * 3, [float("-inf")] * 3
    faces = triangles = 0
    for obj in objects:
        assert obj.type == "MESH" and obj.data.materials
        for vert in obj.data.vertices:
            p = obj.matrix_world @ vert.co
            for axis in range(3):
                lo[axis] = min(lo[axis], p[axis])
                hi[axis] = max(hi[axis], p[axis])
        faces += len(obj.data.polygons)
        triangles += sum(poly.loop_total - 2 for poly in obj.data.polygons)
    expected = manifest["bounds"]
    to_three = [lo[0], lo[2], -hi[1], hi[0], hi[2], -lo[1]]
    error = max(abs(a-b) for a,b in zip(to_three, expected["min"] + expected["max"]))
    count = sum(obj["source_instances"] for obj in objects)
    assert count == sum(len(batch["transforms"]) for batch in manifest["batches"])
    assert error < 0.0001, error
    result = {"blender": bpy.app.version_string, "model": MODEL.name, "sourceSHA256": manifest["sourceSHA256"],
              "blendSHA256": hashlib.sha256(MODEL.read_bytes()).hexdigest(), "blendBytes": MODEL.stat().st_size,
              "units": "metres", "blenderMin": lo, "blenderMax": hi, "maxBoundsErrorMetres": error,
              "collections": len(scene.collection.children), "objects": len(objects), "sourceInstances": count,
              "materials": len({obj.data.materials[0].name for obj in objects}), "faces": faces, "triangles": triangles}
    if "--glb" in sys.argv:
        glb = OUT / "zhuoyue-validation.glb"
        if bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", export_yup=True) != {"FINISHED"}:
            raise RuntimeError("Validation GLB export failed")
        result["validationGlbBytes"] = glb.stat().st_size
    (OUT / "reopened.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    print("ZHUOYUE_VERIFIED=" + json.dumps(result))


manifest = json.loads((OUT / "source.json").read_text(encoding="utf8"))
for name, expected_hash in manifest.get("sourceFiles", {}).items():
    dependency = PARAMETERS.parent / name
    data = dependency.read_text(encoding="utf8").encode("utf8") if name.endswith(".ts") else dependency.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected_hash:
        raise RuntimeError(f"Run prepare_zhuoyue.mjs after changing {name}")
if hashlib.sha256(PARAMETERS.read_text(encoding="utf8").encode("utf8")).hexdigest() != manifest["sourceSHA256"]:
    raise RuntimeError("Run node assets/blender/prepare_zhuoyue.mjs after changing the parametric source")
if "--verify" in sys.argv:
    verify(manifest)
else:
    generate(manifest)

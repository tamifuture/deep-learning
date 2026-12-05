"""Generate with blender --background --factory-startup --python-exit-code 1 --python <this file>.

For measured evidence, open the saved .blend instead of --factory-startup and append -- --verify-source.
"""

import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector


SOURCE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = SOURCE_DIR.parents[1]
MODEL_DIR = PROJECT_DIR / "web" / "public" / "models"
BLEND_PATH = SOURCE_DIR / "neutral-building.blend"
GLB_PATH = MODEL_DIR / "neutral-building.glb"


def material(name, rgb, roughness, metalness=0.0):
    mat = bpy.data.materials.new(name)
    rgba = (*rgb, 1.0)  # Scene-linear RGB, shared by viewport and exported PBR.
    mat.diffuse_color = rgba
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metalness
    return mat


def box(name, center, size, mat, bevel):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    obj = bpy.context.object
    obj.name = obj.data.name = name
    obj.data.transform(Matrix.Diagonal(Vector((*size, 1.0))))
    obj.data.materials.append(mat)
    edge = obj.modifiers.new("Edge radius", "BEVEL")
    edge.width = bevel
    edge.segments = 2
    return obj


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Neutral Kiosk"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    scene.unit_settings.scale_length = 1.0

    wall = material("WallPlaster", (0.52, 0.59, 0.51), 0.82)
    door = material("DoorBlue", (0.035, 0.19, 0.28), 0.45)
    panel = material("EastAmber", (0.81, 0.30, 0.055), 0.55)
    roof = material("RoofGraphite", (0.10, 0.14, 0.14), 0.48, 0.25)
    frame = material("DarkFrame", (0.044, 0.068, 0.070), 0.61)
    glass = material("SmokedGlass", (0.14, 0.27, 0.29), 0.20)
    cast = material("CastConcrete", (0.31, 0.34, 0.32), 0.88)
    hardware = material("LightHardware", (0.62, 0.68, 0.65), 0.44)

    box("Plinth", (0, 0, 0.06), (2.87, 1.86, 0.12), cast, 0.012)
    box("Body", (0, 0, 1.35), (2.80, 1.66, 2.48), wall, 0.015)
    box("RoofShadowGap", (0, 0, 2.604), (2.81, 1.68, 0.055), frame, 0.004)
    box("Roof", (0, 0, 2.71), (3.0, 2.0, 0.18), roof, 0.016)

    # Front is -Y in Blender. The door sits left of the two-pane ribbon window.
    box("DoorFrame", (-0.55, -0.843, 1.18), (0.94, 0.074, 2.14), frame, 0.011)
    box("FrontDoor", (-0.55, -0.887, 1.165), (0.84, 0.034, 2.06), door, 0.006)
    box("DoorPull", (-0.245, -0.925, 1.10), (0.028, 0.056, 0.25), hardware, 0.007)
    box("WindowFrame", (0.62, -0.843, 1.66), (1.19, 0.086, 0.83), frame, 0.011)
    box("WindowGlass", (0.62, -0.884, 1.66), (1.105, 0.021, 0.74), glass, 0.004)
    box("WindowMullion", (0.79, -0.897, 1.66), (0.026, 0.017, 0.75), frame, 0.003)
    box("WindowSill", (0.62, -0.873, 1.24), (1.23, 0.162, 0.052), cast, 0.006)

    # An amber service hatch with ventilation slots identifies the +X side.
    box("HatchFrame", (1.405, 0.03, 1.51), (0.057, 0.77, 1.04), frame, 0.010)
    box("EastPanel", (1.440, 0.03, 1.51), (0.030, 0.70, 0.97), panel, 0.007)
    for i in range(4):
        box(f"VentSlot{i + 1}", (1.455, 0.03, 1.78 - i * 0.062),
            (0.012, 0.44, 0.022), frame, 0.004)

    bpy.ops.object.select_all(action="DESELECT")
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.shading.color_type = "MATERIAL"
                space.region_3d.view_rotation = Vector((5, -7, 3)).to_track_quat("Z", "Y")
                space.region_3d.view_location = (0, 0, 1.30)
                space.region_3d.view_distance = 7.5


def rounded(values):
    return [round(float(value), 6) for value in values]


def summarize():
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    axes = {"FrontDoor": (0, -1, 0), "EastPanel": (1, 0, 0), "Roof": (0, 0, 1)}
    points = []
    landmarks = {}
    mesh_materials = {}
    materials = {}
    for source in scene.objects:
        if source.type != "MESH":
            continue
        obj = source.evaluated_get(depsgraph)
        matrix = obj.matrix_world
        vertices = [matrix @ vert.co for vert in obj.data.vertices]
        points.extend(vertices)
        used_slots = sorted({face.material_index for face in obj.data.polygons})
        assigned = [obj.material_slots[index].material for index in used_slots]
        mesh_materials[obj.name] = [mat.name for mat in assigned]
        for mat in assigned:
            if mat.name not in materials:
                bsdf = mat.node_tree.nodes.get("Principled BSDF").inputs
                rgb = list(bsdf["Base Color"].default_value)[:3]
                materials[mat.name] = {
                    "linearRGBA": rounded([*rgb, bsdf["Alpha"].default_value]),
                    "roughness": round(bsdf["Roughness"].default_value, 6),
                    "metalness": round(bsdf["Metallic"].default_value, 6),
                }
        if obj.name not in {*axes, "Body"}:
            continue
        lo = Vector([min(p[i] for p in vertices) for i in range(3)])
        hi = Vector([max(p[i] for p in vertices) for i in range(3)])
        mat = assigned[0]
        result = {"min": rounded(lo), "max": rounded(hi), "center": rounded((lo + hi) / 2),
                  "material": mat.name, **materials[mat.name]}
        if obj.name in axes:
            axis = Vector(axes[obj.name])
            normal_matrix = matrix.to_3x3().inverted().transposed()
            faces = [(face.area, (normal_matrix @ face.normal).normalized()) for face in obj.data.polygons]
            _, normal = max((entry for entry in faces if axis.dot(entry[1]) > 0.999), key=lambda e: e[0])
            result["outerFaceNormal"] = rounded(normal)
        landmarks[obj.name] = result
    lo = rounded(min(p[i] for p in points) for i in range(3))
    hi = rounded(max(p[i] for p in points) for i in range(3))
    if lo != [-1.5, -1.0, 0.0] or hi != [1.5, 1.0, 2.8]:
        raise ValueError(f"Unexpected Blender bounds: {lo} to {hi}")
    return {"blender": bpy.app.version_string, "buildHash": bpy.app.build_hash.decode(),
            "coordinates": "Blender world space, +Z up, -Y front, +X east",
            "unitSystem": scene.unit_settings.system, "metersPerUnit": scene.unit_settings.scale_length,
            "min": lo, "max": hi, "dimensions": rounded(hi[i] - lo[i] for i in range(3)),
            "meshObjects": len(mesh_materials), "landmarks": landmarks,
            "meshMaterials": mesh_materials, "materials": materials}


def verify_source():
    if Path(bpy.data.filepath).resolve() != BLEND_PATH:
        raise ValueError(f"Open the saved {BLEND_PATH.name} to measure its contents.")
    report = summarize()
    report["measurement"] = "Evaluated mesh vertices, polygon normals and Principled BSDF inputs from reopened .blend"
    report["files"] = {path.relative_to(PROJECT_DIR).as_posix(): {
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "bytes": path.stat().st_size
    } for path in (BLEND_PATH, GLB_PATH)}
    destination = PROJECT_DIR / "docs" / "evidence" / "asset-pipeline" / "blender-source.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Source evidence: {destination}")


def generate():
    build()
    report = summarize()
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.preferences.filepaths.file_preview_type = "NONE"
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    outcome = bpy.ops.export_scene.gltf(filepath=str(GLB_PATH), export_format="GLB", export_yup=True,
                                        export_apply=True, export_materials="EXPORT", export_normals=True)
    if outcome != {"FINISHED"}:
        raise RuntimeError(f"Export failed: {outcome}")
    print("BLENDER_MODEL_REPORT=" + json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    if "--verify-source" in sys.argv:
        verify_source()
    else:
        generate()

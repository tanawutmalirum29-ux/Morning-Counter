#!/usr/bin/env python3
"""Rebuild the runtime scene from the owner's original Morning Counter kit.

Run with Blender 4.3 or later, not with ordinary Python::

    blender --background --python scripts/export-scene.py -- \
      --design-kit /absolute/path/Morning-Counter-Design-Kit.zip

The input may also be the unpacked kit directory or its .blend file. The source
is never overwritten. Procedural material swatches and extracted source bytes
live in a temporary directory; only the two runtime GLBs and scene metadata are
written to the project. No network, downloadable art, or private credentials
are required. See docs/ASSET-PROVENANCE.md for the original source hashes.
"""

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile

try:
    import bpy
    from mathutils import Matrix
except ImportError as exc:
    raise SystemExit("Run this script through Blender --background --python.") from exc

BLEND_NAME = "03-counter-contact-study.blend"
PROPS_NAME = "04-breakfast-props.glb"
MATERIALS = [
    ("White oak | edge grain", "oak", 1024),
    ("Seasoned carbon steel", "carbon-steel", 512),
    ("Brushed stainless", "stainless", 512),
    ("Oiled walnut | handle", "walnut", 512),
]
CONVERT = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def sha256(path):
    with open(path, "rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def resolve_input(source, scratch):
    """Read only the two known input assets; never extract arbitrary ZIP paths."""
    source = source.expanduser().resolve()
    if source.is_file() and source.suffix.lower() == ".zip":
        found = {}
        with zipfile.ZipFile(source) as archive:
            for name in (BLEND_NAME, PROPS_NAME):
                matches = [info for info in archive.infolist()
                           if not info.is_dir() and Path(info.filename).name == name]
                if len(matches) != 1:
                    raise ValueError(f"Expected exactly one {name} in the supplied archive.")
                dest = scratch / name
                with archive.open(matches[0]) as src, dest.open("wb") as target:
                    shutil.copyfileobj(src, target)
                found[name] = dest
        return found[BLEND_NAME], found[PROPS_NAME]
    if source.is_file() and source.suffix.lower() == ".blend":
        props = source.with_name(PROPS_NAME)
        return source, props if props.is_file() else None
    if source.is_dir():
        matches = list(source.rglob(BLEND_NAME))
        if len(matches) != 1:
            raise ValueError(f"Expected exactly one {BLEND_NAME} under the supplied directory.")
        props = matches[0].with_name(PROPS_NAME)
        return matches[0], props if props.is_file() else None
    raise ValueError("--design-kit must be an existing ZIP, unpacked directory, or .blend file.")


def open_source(path):
    # Embedded scripts are not required for this source scene.
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)


def bake_materials(directory):
    """Sample the supplied procedural materials into embedded glTF textures."""
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    scene.render.bake.margin = 8
    scene.render.image_settings.quality = 90
    for obj in scene.objects:
        obj.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, 5))
    plane = bpy.context.object
    plane.name = "Material bake swatch"
    plane.hide_render = False
    manifest = {}
    for source_name, slug, resolution in MATERIALS:
        mat = bpy.data.materials[source_name].copy()
        plane.data.materials.clear()
        plane.data.materials.append(mat)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
        output = next(node for node in nodes if node.type == "OUTPUT_MATERIAL")
        emission = nodes.new("ShaderNodeEmission")
        base = bsdf.inputs["Base Color"]
        if base.is_linked:
            links.new(base.links[0].from_socket, emission.inputs["Color"])
        else:
            emission.inputs["Color"].default_value = base.default_value
        links.new(emission.outputs[0], output.inputs["Surface"])
        manifest[source_name] = {}
        for kind in ("color", "normal"):
            image = bpy.data.images.new(f"{slug}-{kind}", width=resolution,
                                        height=resolution, alpha=False)
            image.colorspace_settings.name = "sRGB" if kind == "color" else "Non-Color"
            target = nodes.new("ShaderNodeTexImage")
            target.image = image
            nodes.active = target
            if kind == "normal":
                links.new(bsdf.outputs[0], output.inputs["Surface"])
            bpy.ops.object.select_all(action="DESELECT")
            plane.select_set(True)
            bpy.context.view_layer.objects.active = plane
            bpy.ops.object.bake(type="EMIT" if kind == "color" else "NORMAL", use_clear=True)
            path = directory / f"{slug}-{kind}{'.jpg' if kind == 'color' else '.png'}"
            image.filepath_raw = str(path)
            image.file_format = "JPEG" if kind == "color" else "PNG"
            image.save()
            manifest[source_name][kind] = path
            nodes.remove(target)
    return manifest


def transformed(obj):
    position, rotation, scale = (CONVERT @ obj.matrix_world).decompose()
    return {"position": list(position),
            "quaternion": [rotation.x, rotation.y, rotation.z, rotation.w],
            "scale": list(scale)}


def inspect_scene(blend_path):
    scene = bpy.context.scene
    scene.frame_set(1)
    report = {
        "coordinateSystem": "glTF Y-up meters: Blender (x,y,z) becomes (x,z,-y).",
        "source": {"filename": blend_path.name, "sha256": sha256(blend_path),
                   "blenderVersion": bpy.app.version_string},
        "fps": scene.render.fps, "frameStart": scene.frame_start,
        "frameEnd": scene.frame_end, "sceneObjects": len(scene.objects),
        "cameras": [], "objects": [], "materials": [], "samples": {},
    }
    for obj in scene.objects:
        report["objects"].append({"name": obj.name, "type": obj.type,
            "parent": obj.parent.name if obj.parent else None,
            "constraintTypes": [c.type for c in obj.constraints],
            "animated": bool(obj.animation_data), **transformed(obj)})
        if obj.type == "CAMERA":
            report["cameras"].append({"name": obj.name, "lens": obj.data.lens,
                "angle": obj.data.angle, "sensorWidth": obj.data.sensor_width,
                "sensorFit": obj.data.sensor_fit, **transformed(obj)})
    for mat in bpy.data.materials:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.use_nodes else None
        report["materials"].append({"name": mat.name, "diffuse": list(mat.diffuse_color),
            "base": list(bsdf.inputs["Base Color"].default_value) if bsdf else None,
            "baseLinked": bsdf.inputs["Base Color"].is_linked if bsdf else None,
            "roughness": bsdf.inputs["Roughness"].default_value if bsdf else None,
            "metallic": bsdf.inputs["Metallic"].default_value if bsdf else None})
    for frame in (1, 27, 47, 53, 79, 104, 119, 132):
        scene.frame_set(frame)
        report["samples"][str(frame)] = {
            obj.name: transformed(obj) for obj in scene.objects
            if obj.name.startswith(("HAND.", "TURNER |", "EGG |", "CAM 01", "Camera gaze"))}
    scene.frame_set(1)
    return report


def prepare_materials(baked):
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        for key in ("Base Color", "Roughness", "Metallic", "Normal"):
            socket = bsdf.inputs.get(key)
            if not socket or not socket.is_linked:
                continue
            if any(link.from_node.type == "TEX_IMAGE" for link in socket.links):
                continue
            for link in list(socket.links):
                links.remove(link)
        if mat.name not in baked:
            continue
        maps = baked[mat.name]
        color = nodes.new("ShaderNodeTexImage")
        color.image = bpy.data.images.load(str(maps["color"]))
        color.image.pack()
        links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
        normal = nodes.new("ShaderNodeTexImage")
        normal.image = bpy.data.images.load(str(maps["normal"]))
        normal.image.colorspace_settings.name = "Non-Color"
        normal.image.pack()
        decode = nodes.new("ShaderNodeNormalMap")
        links.new(normal.outputs["Color"], decode.inputs["Color"])
        links.new(decode.outputs["Normal"], bsdf.inputs["Normal"])


def convert_geometry(baked):
    for obj in list(bpy.context.scene.objects):
        if obj.type not in {"CURVE", "FONT", "SURFACE"}:
            continue
        if obj.name.startswith("Timer face | "):
            # The runtime draws the actual countdown, not the study's old digits.
            name = obj.name
            empty = bpy.data.objects.new(name + " anchor", None)
            bpy.context.collection.objects.link(empty)
            empty.parent = obj.parent
            empty.matrix_parent_inverse = obj.matrix_parent_inverse.copy()
            empty.matrix_basis = obj.matrix_basis.copy()
            if obj.animation_data and obj.animation_data.action:
                empty.animation_data_create()
                empty.animation_data.action = obj.animation_data.action
            bpy.data.objects.remove(obj, do_unlink=True)
            empty.name = name
            continue
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.convert(target="MESH")
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or len(obj.data.uv_layers):
            continue
        if not any(mat and mat.name in baked for mat in obj.data.materials):
            continue
        mesh = obj.data
        uv = mesh.uv_layers.new(name="SurfaceUV")
        lows = [min(v.co[a] for v in mesh.vertices) for a in range(3)]
        spans = [max(v.co[a] for v in mesh.vertices) - lows[a] for a in range(3)]
        for polygon in mesh.polygons:
            axis = max(range(3), key=lambda a: abs(polygon.normal[a]))
            axes = [a for a in range(3) if a != axis]
            for loop_index in polygon.loop_indices:
                point = mesh.vertices[mesh.loops[loop_index].vertex_index].co
                uv.data[loop_index].uv = tuple(
                    (point[a] - lows[a]) / max(spans[a], .00001) for a in axes)


def join_group(objects, name):
    if len(objects) < 2:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    bpy.context.object.name = name


def optimize_static_geometry():
    preserved = {"COUNTER | oak worktop", "Counter base", "Prep board",
        "Service pass | butcher block", "Toast griddle", "Cut butter",
        "Round cafe table", "Round cafe table.001"}
    groups = defaultdict(list)
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH" or obj.parent or obj.animation_data or obj.name in preserved:
            continue
        groups[tuple(mat.name if mat else "" for mat in obj.data.materials)].append(obj)
    for materials, objects in groups.items():
        join_group(objects, "Cafe static | " + (" + ".join(materials) or "default"))
    for prefix in ("Egg | lacy blister", "Egg | pepper fleck", "Toast | open crumb"):
        join_group([obj for obj in bpy.context.scene.objects
                    if obj.type == "MESH" and obj.name.startswith(prefix)], prefix)


def main():
    project = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--design-kit", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=project / "public" / "assets")
    parser.add_argument("--metadata", type=Path, default=project / "docs" / "scene-layout.json")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    args.output_dir = args.output_dir.expanduser().resolve()
    args.metadata = args.metadata.expanduser().resolve()
    args.output_dir.mkdir(parents=True, exist_ok=True)
    args.metadata.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="morning-counter-assets-") as temporary:
        scratch = Path(temporary)
        blend_path, props_path = resolve_input(args.design_kit, scratch)
        open_source(blend_path)
        baked = bake_materials(scratch / "baked")
        open_source(blend_path)
        report = inspect_scene(blend_path)
        prepare_materials(baked)
        convert_geometry(baked)
        optimize_static_geometry()
        report["optimization"] = {"originalObjects": report["sceneObjects"],
            "exportObjects": len(bpy.context.scene.objects),
            "staticMerge": "Root environment by material, egg blisters, pepper and toast crumbs; interactive roots, anchors, actors and hands retained.",
            "bakedMaterials": list(baked)}
        bpy.ops.object.select_all(action="SELECT")
        scene_path = args.output_dir / "morning-counter-scene.glb"
        bpy.ops.export_scene.gltf(filepath=str(scene_path), export_format="GLB",
            export_cameras=True, export_lights=False, export_apply=True,
            export_animations=True, export_animation_mode="SCENE",
            export_anim_scene_split_object=False, export_force_sampling=True,
            export_frame_range=True, export_frame_step=1, export_extras=True)
        if props_path:
            props_output = args.output_dir / "breakfast-props.glb"
            if props_path.resolve() != props_output.resolve():
                shutil.copyfile(props_path, props_output)
        report["export"] = {"filename": scene_path.name, "sizeBytes": scene_path.stat().st_size,
                            "sha256": sha256(scene_path)}
        args.metadata.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print("Asset export complete:", scene_path)
        print("Scene metadata:", args.metadata)


if __name__ == "__main__":
    main()

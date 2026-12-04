#!/usr/bin/env python3
"""Render GPU-independent game backplates from the owner's actual 3D source.

    blender --background --python scripts/render-fallback.py -- \
      --design-kit /absolute/path/Morning-Counter-Design-Kit.zip

The primary game remains WebGL 3D. These clean café renders support a live
Canvas2D simulation on browsers where a WebGL context cannot be created.
Actors, hands, food, tickets and countdowns are drawn dynamically by the game.
No reference photograph is used as the playable scene.
"""

import argparse
import importlib.util
import json
import math
from pathlib import Path
import sys
import tempfile

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

spec = importlib.util.spec_from_file_location("mc_assets", Path(__file__).with_name("export-scene.py"))
assets = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assets)

COMPOSITIONS = {
    "portrait": {"size": [720, 1280], "position": [-.12, 1.98, 1.12], "target": [-.12, 1.01, -.37], "fov": 58},
    "landscape": {"size": [1280, 720], "position": [-.12, 1.62, .40], "target": [-.12, .99, -.38], "fov": 52},
    "square": {"size": [900, 900], "position": [-.12, 1.78, .66], "target": [-.12, .99, -.38], "fov": 58},
}
POINTS = {
    "pan": [-.12, .971, -.274], "plate": [.231, .94, -.31],
    "grill": [-.51, .948, -.33], "ticket": [-.067, 1.156, -.53],
    "ticketTop": [-.067, 1.228, -.53], "timer": [.035, 1.165, -.5195],
    "pass": [.84, .952, -.40], "table1": [-.94, .747, -2.63],
    "table2": [.64, .747, -2.56], "table3": [0, .747, -2.97],
    "chair3": [-.04, .458, -2.43],
    "queue1": [-.78, 0, -1.09], "queue2": [-1.06, 0, -1.84],
    "customer1Head": [-.78, 1.55, -1.09], "customer2Head": [-1.06, 1.55, -1.84],
    "server": [.91, 0, -1.22], "serverHead": [.91, 1.55, -1.22],
    "serverPickup": [.85, 1.03, -.76], "butter": [-.275, .94, -.507],
    "board": [.246, .928, -.29],
}


def blender_point(point):
    return Vector((point[0], -point[2], point[1]))


def project(scene, camera, point):
    p = world_to_camera_view(scene, camera, blender_point(point))
    return [round(p.x, 6), round(1 - p.y, 6)]


def radius(scene, camera, point, world_radius):
    points = []
    for index in range(48):
        angle = index * math.tau / 48
        points.append(project(scene, camera, [point[0] + math.cos(angle) * world_radius,
                                               point[1], point[2] + math.sin(angle) * world_radius]))
    return [round((max(p[0] for p in points) - min(p[0] for p in points)) / 2, 6),
            round((max(p[1] for p in points) - min(p[1] for p in points)) / 2, 6)]


def configure_camera(scene, camera, composition):
    scene.render.resolution_x, scene.render.resolution_y = composition["size"]
    camera.location = blender_point(composition["position"])
    target = blender_point(composition["target"])
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "PERSP"
    camera.data.sensor_fit = "VERTICAL"
    camera.data.sensor_height = 32
    camera.data.lens = 16 / math.tan(math.radians(composition["fov"]) / 2)
    camera.data.dof.use_dof = False
    bpy.context.view_layer.update()


def main():
    project_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--design-kit", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=project_root / "public" / "assets")
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--only", choices=list(COMPOSITIONS))
    parser.add_argument("--keep-plate", action="store_true", help="Include a static plate for an art-only still; game backgrounds omit it.")
    parser.add_argument("--metadata-only", action="store_true", help="Recalculate projection data without rendering images.")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    output = args.output_dir.expanduser().resolve()
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="morning-counter-render-") as temporary:
        source, _ = assets.resolve_input(args.design_kit, Path(temporary))
        assets.open_source(source)
        scene = bpy.context.scene
        scene.frame_set(1)
        hide = ["EGG | cooked, liftable", "TOAST | browned slice", "TURNER | slotted, 27 cm",
                "HAND.L | closed grip volume", "HAND.R | closed grip volume", "ORDER | ticket 01",
                "Guest 01 | queue front", "Guest 02 | queue rear", "Server | pass side"]
        if not args.keep_plate:
            hide.append("PLATE | olive line, 23 cm")
        for name in hide:
            root = bpy.data.objects.get(name)
            if root:
                root.hide_render = True
                for child in root.children_recursive:
                    child.hide_render = True
        for obj in scene.objects:
            if obj.name.startswith("Timer face | "):
                obj.hide_render = True
        camera = bpy.data.objects.new("Fallback composition camera", bpy.data.cameras.new("Fallback camera"))
        scene.collection.objects.link(camera)
        scene.camera = camera
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = max(1, args.samples)
        # CPU Blender builds may omit OpenImageDenoise. Native sampling keeps
        # this offline pipeline functional without a GPU or extra packages.
        scene.cycles.use_denoising = False
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.adaptive_threshold = .045
        scene.cycles.max_bounces = 4
        scene.cycles.diffuse_bounces = 2
        scene.cycles.glossy_bounces = 2
        scene.render.use_persistent_data = True
        scene.render.threads_mode = "FIXED"
        scene.render.threads = max(1, args.threads)
        scene.render.resolution_percentage = 100
        scene.render.film_transparent = False
        scene.render.use_sequencer = False
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.quality = 90
        scene.render.image_settings.color_mode = "RGB"
        layout = {}
        for name, composition in COMPOSITIONS.items():
            configure_camera(scene, camera, composition)
            layout[name] = {"image": f"assets/kitchen-{name}.webp",
                "width": composition["size"][0], "height": composition["size"][1],
                "drawPlateDynamically": not args.keep_plate,
                "points": {key: project(scene, camera, point) for key, point in POINTS.items()},
                "panRadius": radius(scene, camera, POINTS["pan"], .13),
                "plateRadius": radius(scene, camera, POINTS["plate"], .115),
                "grillRadius": radius(scene, camera, POINTS["grill"], .115),
                "table3Radius": radius(scene, camera, POINTS["table3"], .26),
                "camera": composition}
        (output / "fallback-layout.json").write_text(json.dumps(layout, indent=2) + "\n", encoding="utf-8")
        print("FALLBACK_LAYOUT", json.dumps(layout), flush=True)
        if args.metadata_only:
            return
        for name, composition in COMPOSITIONS.items():
            if args.only and name != args.only:
                continue
            configure_camera(scene, camera, composition)
            path = output / f"kitchen-{name}.webp"
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            print("FALLBACK_RENDER_READY", path, path.stat().st_size, flush=True)


if __name__ == "__main__":
    main()

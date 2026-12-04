"""Render exported live game poses with Blender on CPU, without a browser/GPU."""
import argparse,json,math,sys
from pathlib import Path
import bpy
from mathutils import Vector

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input',type=Path,required=True)
parser.add_argument('--samples',type=int,default=24)
parser.add_argument('--scale',type=float,default=1)
parser.add_argument('--threads',type=int,default=8)
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
items=json.loads(args.input.read_text())
if isinstance(items,dict):items=[items]
for item in items:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=item['file'])
    scene=bpy.context.scene
    # The exported viewpoint is already in world coordinates. Do not retain
    # an imported camera's parent transform when applying that viewpoint.
    camera=bpy.data.objects.new('Review camera',bpy.data.cameras.new('Review camera'))
    scene.collection.objects.link(camera)
    convert=lambda p:Vector((p[0],-p[2],p[1]))
    camera.location=convert(item['camera']['position'])
    target=convert(item['camera']['target'])
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='PERSP';camera.data.sensor_fit='VERTICAL';camera.data.sensor_height=32
    camera.data.lens=16/math.tan(math.radians(item['camera']['fov'])/2)
    camera.data.clip_start=.025;camera.data.clip_end=50;scene.camera=camera
    world=bpy.data.worlds.new('Morning sky');world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(.78,.81,.75,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45;scene.world=world
    # glTF punctual intensities are photometric; Blender's SUN uses W/m².
    # Restore the scene's numeric direct intensities for geometric review and
    # approximate Three's unoccluded hemisphere/PMREM fill with ceiling areas.
    for light in [o for o in scene.objects if o.type=='LIGHT']:
        if light.data.type=='SUN':
            light.data.energy=2.6 if 'sunlight' in light.name else .55
            light.data.angle=math.radians(7)
    for position,power,size in [((0,2.70,-.1),300,3.5),((0,2.70,-5.2),600,5)]:
        data=bpy.data.lights.new('Hemisphere approximation','AREA');data.energy=power;data.shape='DISK';data.size=size
        area=bpy.data.objects.new(data.name,data);scene.collection.objects.link(area)
        area.location=convert(position);area.rotation_euler=(convert((position[0],0,position[2]))-area.location).to_track_quat('-Z','Y').to_euler()
    scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=args.samples
    scene.cycles.use_denoising=False;scene.cycles.use_adaptive_sampling=True;scene.cycles.adaptive_threshold=.07
    scene.cycles.max_bounces=5;scene.cycles.diffuse_bounces=2;scene.cycles.glossy_bounces=3
    scene.render.threads_mode='FIXED';scene.render.threads=args.threads
    scene.render.resolution_x=int(item['width']*args.scale);scene.render.resolution_y=int(item['height']*args.scale)
    scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
    scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=0
    scene.render.filepath=str(Path(item['file']).with_suffix('.png'))
    bpy.ops.render.render(write_still=True)
    print('REVIEW_RENDER',scene.render.filepath,flush=True)

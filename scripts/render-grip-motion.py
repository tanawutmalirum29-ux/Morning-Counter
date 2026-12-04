"""Render exported grip motion on CPU; camera comes from the live game frames."""
import argparse,json,math,sys
from pathlib import Path
import bpy
from mathutils import Vector

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--input',type=Path,required=True)
parser.add_argument('--samples',type=int,default=8)
parser.add_argument('--scale',type=float,default=.5)
parser.add_argument('--threads',type=int,default=8)
parser.add_argument('--stride',type=int,default=1)
parser.add_argument('--validate-only',action='store_true')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
data=json.loads(args.input.read_text());out=args.input.parent/'frames';out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;scene.render.fps=data['fps']
bpy.ops.import_scene.gltf(filepath=data['file'])
joint_nodes={bone.name:(obj,bone) for obj in bpy.context.scene.objects if obj.type=='ARMATURE' for bone in obj.pose.bones}
convert=lambda p:Vector((p[0],-p[2],p[1]))
camera=bpy.data.objects.new('Review camera',bpy.data.cameras.new('Review camera'))
scene.collection.objects.link(camera);scene.camera=camera
camera.data.type='PERSP';camera.data.sensor_fit='VERTICAL';camera.data.sensor_height=32
camera.data.clip_start=.025;camera.data.clip_end=50
world=bpy.data.worlds.new('Morning sky');world.use_nodes=True
world.node_tree.nodes['Background'].inputs['Color'].default_value=(.78,.81,.75,1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45;scene.world=world
for light in [o for o in scene.objects if o.type=='LIGHT']:
    if light.data.type=='SUN':light.data.energy=data.get('lightIntensities',{}).get(light.name,.55);light.data.angle=math.radians(7)
for position,power,size in [((0,2.70,-.1),300,3.5),((0,2.70,-5.2),600,5)]:
    lamp=bpy.data.lights.new('Hemisphere approximation','AREA');lamp.energy=power;lamp.shape='DISK';lamp.size=size
    area=bpy.data.objects.new(lamp.name,lamp);scene.collection.objects.link(area);area.location=convert(position)
    area.rotation_euler=(convert((position[0],0,position[2]))-area.location).to_track_quat('-Z','Y').to_euler()
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=args.samples
scene.cycles.use_denoising=False;scene.cycles.use_adaptive_sampling=True;scene.cycles.adaptive_threshold=.1
scene.cycles.max_bounces=4;scene.cycles.diffuse_bounces=2;scene.cycles.glossy_bounces=2
scene.render.use_persistent_data=True;scene.render.threads_mode='FIXED';scene.render.threads=args.threads
scene.render.resolution_x=int(data['width']*args.scale);scene.render.resolution_y=int(data['height']*args.scale)
scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast'
checked=0;checked_joints=0;checked_nails=0;checked_surfaces=0;max_error=0;max_nail_angle=0
for item in data['frames'] if args.validate_only else data['frames'][::args.stride]:
    # glTF time zero is Blender frame zero. Output filenames remain one-based.
    scene.frame_set(item['frame']-1)
    for side,probe in item.get('hands',{}).items():
        if not probe['visible']:continue
        node=bpy.data.objects.get(data['handNodes'][side])
        if node is None:raise RuntimeError('Imported hand transform is missing: '+side)
        error=(node.matrix_world.translation-convert(probe['position'])).length
        if error>.001:raise RuntimeError(f'Imported hand frame differs from the live scene by {error} m')
        checked+=1;max_error=max(max_error,error)
    for name,position in item.get('joints',{}).items():
        if name not in joint_nodes:raise RuntimeError('Imported finger joint is missing: '+name)
        obj,bone=joint_nodes[name]
        error=((obj.matrix_world@bone.matrix).translation-convert(position)).length
        if error>.001:raise RuntimeError(f'Imported finger joint differs from the live scene by {error} m')
        checked_joints+=1;max_error=max(max_error,error)
    for name,probe in item.get('nails',{}).items():
        obj=bpy.data.objects.get(name)
        if obj is None:raise RuntimeError('Imported thumbnail is missing: '+name)
        error=(obj.matrix_world.translation-convert(probe['position'])).length
        # glTF's local +Y is Blender's local +Z after axis conversion.
        normal=(obj.matrix_world.to_3x3()@Vector((0,0,1))).normalized()
        angle=normal.angle(convert(probe['normal']))
        if error>.001 or angle>.002:raise RuntimeError(f'Imported thumbnail differs from the live scene: {error} m, {angle} rad')
        checked_nails+=1;max_error=max(max_error,error);max_nail_angle=max(max_nail_angle,angle)
    for name,probes in item.get('surfaces',{}).items():
        obj=bpy.data.objects.get(name)
        if obj is None:raise RuntimeError('Imported dynamic wrist is missing: '+name)
        evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        for probe in probes:
            point=evaluated.matrix_world@evaluated.data.vertices[probe['index']].co
            error=(point-convert(probe['position'])).length
            if error>.001:raise RuntimeError(f'Imported wrist surface differs from the live scene by {error} m')
            checked_surfaces+=1;max_error=max(max_error,error)
    if args.validate_only:continue
    camera.location=convert(item['camera']['position']);target=convert(item['camera']['target'])
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.lens=16/math.tan(math.radians(item['camera']['fov'])/2)
    scene.render.filepath=str(out/f"{item['frame']:05d}.png")
    bpy.ops.render.render(write_still=True)
    print('GRIP_REVIEW_FRAME',item['frame'],item['phase'],flush=True)
result={'frames':len(data['frames']),'checkedHandTransforms':checked,'checkedFingerJoints':checked_joints,'checkedThumbnailFrames':checked_nails,'checkedWristSurfacePoints':checked_surfaces,'maxWorldErrorMeters':max_error,'maxThumbnailAngleRadians':max_nail_angle,'validationOnly':args.validate_only}
(args.input.parent/('motion-validation.json' if args.validate_only else 'motion-render.json')).write_text(json.dumps(result,indent=2)+'\n')
print('GRIP_REVIEW_RESULT',json.dumps(result),flush=True)

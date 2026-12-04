/** Export one continuous live grip sequence, including every hand-bone pose.
 * Offline review only: the game does not import this module or its Canvas shim.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MorningSimulation } from '../src/simulation.js';

const require=createRequire(import.meta.url);
let canvasPackage;
try{canvasPackage=require('@napi-rs/canvas');}
catch{canvasPackage=require(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'@napi-rs/canvas'));}
const{createCanvas,Image,ImageData}=canvasPackage;
globalThis.document={createElement:()=>{const c=createCanvas(1,1);Object.defineProperty(c,'data',{value:undefined});return c;}};
globalThis.HTMLCanvasElement=createCanvas(1,1).constructor;
globalThis.HTMLImageElement=Image;globalThis.ImageData=ImageData;
globalThis.FileReader=class{
  readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onload?.({target:this});this.onloadend?.({target:this});});}
  readAsDataURL(blob){blob.arrayBuffer().then(data=>{this.result=`data:${blob.type};base64,${Buffer.from(data).toString('base64')}`;this.onload?.({target:this});this.onloadend?.({target:this});});}
};
const{createKitchenStage}=await import('../src/scene.js');
const args=process.argv.slice(2),value=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
const out=path.resolve(value('--output','./test-results/grip-motion'));
const fps=Number(value('--fps','12')),menu=value('--menu','egg');
const phases=value('--phases','accept_order,read_recipe,clip_ticket,heat_pan,oil_pan,butter_pan,crack_egg').split(',');
if(!(fps>=1&&fps<=60))throw new Error('Review FPS must be between 1 and 60');
await fs.mkdir(out,{recursive:true});
const sim=new MorningSimulation({seed:Number(value('--seed','29'))}),stage=createKitchenStage({aspect:9/16});
let pose=stage.update(sim.state,0,{snap:true});sim.launch();
for(let i=0;i<100000&&!(sim.state.currentOrder.menu===menu&&sim.state.phase.id===phases[0]);i++){
  sim.update(1/60);pose=stage.update(sim.state,1/60);
  if(sim.state.status==='complete')throw new Error('Requested motion was not reached');
}
const records=[];
stage.scene.traverse(node=>{
  node.userData.reviewOriginalName=node.name;node.name=`review_${records.length}`;
  if(node.isDirectionalLight)node.lookAt(node.target.position);
  const dynamic=node.isMesh&&node.geometry?.attributes.position.usage===THREE.DynamicDrawUsage;
  records.push({node,positions:[],quaternions:[],scales:[],weights:[],size:node.morphTargetInfluences?.length||0,
    dynamicPositions:dynamic?[]:null,dynamicNormals:dynamic?[]:null});
});
const frames=[],times=[],start=sim.state.time;
const handNodes={left:stage.kitchen.objects.leftHand.name,right:stage.kitchen.objects.rightHand.name},probe=new THREE.Vector3();
const jointNodes=Object.fromEntries(['left','right'].map(side=>[side,stage.kitchen.objects[side+'Hand'].userData.skeleton.bones.filter(bone=>['thumb-tip','finger-0-2','finger-1-2'].includes(bone.userData.reviewOriginalName))]));
const nailNodes=Object.fromEntries(['left','right'].map(side=>{const nodes=[];stage.kitchen.objects[side+'Hand'].traverse(node=>{if(node.userData.reviewOriginalName==='Thumbnail · dorsal surface')nodes.push(node);});return[side,nodes];}));
while(sim.state.currentOrder.menu===menu&&phases.includes(sim.state.phase.id)){
  const i=frames.length;
  times.push(i/fps);
  const hands=Object.fromEntries(['left','right'].map(side=>[side,{visible:stage.kitchen.objects[side+'Arm'].visible,position:stage.kitchen.objects[side+'Hand'].getWorldPosition(probe).toArray()}]));
  const joints=Object.fromEntries(['left','right'].flatMap(side=>hands[side].visible?jointNodes[side].map(bone=>[bone.name,bone.getWorldPosition(probe).toArray()]):[]));
  const nails=Object.fromEntries(['left','right'].flatMap(side=>hands[side].visible?nailNodes[side].map(node=>[node.name,{position:node.getWorldPosition(probe).toArray(),normal:probe.set(0,1,0).transformDirection(node.matrixWorld).toArray()}]):[]));
  const surfaces={};
  for(const r of records.filter(r=>r.dynamicPositions)){
    let visible=true;for(let n=r.node;n;n=n.parent)if(!n.visible){visible=false;break;}
    if(visible){const count=r.node.geometry.attributes.position.count;
      surfaces[r.node.name]=[0,Math.floor(count/2),count-1].map(index=>({index,position:r.node.getVertexPosition(index,probe).applyMatrix4(r.node.matrixWorld).toArray()}));}
  }
  frames.push({frame:i+1,time:sim.state.time-start,phase:sim.state.phase.id,progress:sim.state.phase.progress,hands,joints,nails,surfaces,camera:{position:stage.camera.position.toArray(),target:pose.cameraTarget.toArray(),fov:stage.camera.fov}});
  for(const r of records){
    const n=r.node;r.positions.push(...n.position.toArray());
    const q=n.quaternion.toArray(),previous=r.quaternions.slice(-4);
    if(previous.length&&q.reduce((v,x,k)=>v+x*previous[k],0)<0)q.forEach((x,k)=>q[k]=-x);
    r.quaternions.push(...q);r.scales.push(...(n.visible?n.scale.toArray():[0,0,0]));
    if(r.size)r.weights.push(...n.morphTargetInfluences);
    if(r.dynamicPositions){r.dynamicPositions.push(n.geometry.attributes.position.array.slice());r.dynamicNormals.push(n.geometry.attributes.normal.array.slice());}
  }
  // Sample a 60 Hz live replay without advancing the scene again merely to
  // export a frame. Stateful elbow/camera motion must retain its real history.
  const next=start+frames.length/fps;
  while(sim.state.time<next-1e-9){const dt=Math.min(1/60,next-sim.state.time);sim.update(dt);pose=stage.update(sim.state,dt);}
  if(frames.length>fps*120)throw new Error('Review sequence exceeded two minutes');
}
const changed=(values,size)=>values.some((v,i)=>i>=size&&Math.abs(v-values[i%size])>1e-8);
const tracks=[];
for(const r of records){
  // A curved wrist bridge deforms its reused vertex buffer in the runtime.
  // Preserve those samples as offline-only morphs; a transform-only export
  // would otherwise freeze both wrists at the final frame of the sequence.
  if(r.dynamicPositions){
    const g=r.node.geometry,base=r.dynamicPositions[0],baseNormals=r.dynamicNormals[0],count=frames.length-1;
    g.attributes.position.array.set(base);g.attributes.normal.array.set(baseNormals);
    g.morphTargetsRelative=true;
    g.morphAttributes.position=r.dynamicPositions.slice(1).map(values=>new THREE.Float32BufferAttribute(values.map((x,i)=>x-base[i]),3));
    g.morphAttributes.normal=r.dynamicNormals.slice(1).map(values=>new THREE.Float32BufferAttribute(values.map((x,i)=>x-baseNormals[i]),3));
    r.node.updateMorphTargets();r.size=count;r.weights=[];
    for(let frame=0;frame<frames.length;frame++)for(let target=0;target<count;target++)r.weights.push(frame===target+1?1:0);
  }
  for(const[property,key,size,Track]of[['position','positions',3,THREE.VectorKeyframeTrack],['quaternion','quaternions',4,THREE.QuaternionKeyframeTrack],['scale','scales',3,THREE.VectorKeyframeTrack],['morphTargetInfluences','weights',r.size,THREE.NumberKeyframeTrack]]){
    if(size&&changed(r[key],size))tracks.push(new Track(`${r.node.uuid}.${property}`,times,r[key]).optimize());
  }
  r.node.position.fromArray(r.positions);r.node.quaternion.fromArray(r.quaternions);r.node.scale.fromArray(r.scales);r.node.visible=true;
  if(r.size)r.node.morphTargetInfluences=r.weights.slice(0,r.size);
}
stage.scene.updateMatrixWorld(true);
const clip=new THREE.AnimationClip('Grip review',times.at(-1),tracks);
const glb=await new GLTFExporter().parseAsync(stage.scene,{binary:true,onlyVisible:false,maxTextureSize:1024,animations:[clip]});
const file=path.join(out,'grip-motion.glb');await fs.writeFile(file,Buffer.from(glb));
const lightIntensities=Object.fromEntries(records.filter(r=>r.node.isDirectionalLight).map(r=>[r.node.name,r.node.intensity]));
await fs.writeFile(path.join(out,'motion.json'),JSON.stringify({file,fps,simulationHz:60,width:720,height:1280,handNodes,lightIntensities,scope:'Actual live Three.js transforms and skeletons; offline geometry review, not browser FPS evidence',frames},null,2)+'\n');
console.log(JSON.stringify({frames:frames.length,fps,tracks:tracks.length,bytes:glb.byteLength,phases}));

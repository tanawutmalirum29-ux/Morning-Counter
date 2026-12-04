/** Export the live Three.js graph, including simultaneous chef/service poses. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MorningSimulation, serviceStateForOrder } from '../src/simulation.js';

const require=createRequire(import.meta.url);
const nativeRoot=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
let canvasPackage;
try{canvasPackage=require('@napi-rs/canvas');}catch{if(!nativeRoot)throw new Error('Offline inspection needs @napi-rs/canvas; it is not a game dependency.');canvasPackage=require(path.join(nativeRoot,'@napi-rs/canvas'));}
const {createCanvas,Image,ImageData}=canvasPackage;
globalThis.document={createElement:tag=>{if(tag!=='canvas')throw new Error(`Unsupported offline element: ${tag}`);const canvas=createCanvas(1,1);Object.defineProperty(canvas,'data',{value:undefined});return canvas;}};
globalThis.HTMLCanvasElement=createCanvas(1,1).constructor;globalThis.HTMLImageElement=Image;globalThis.ImageData=ImageData;
globalThis.FileReader=class{readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onload?.({target:this});this.onloadend?.({target:this});});}readAsDataURL(blob){blob.arrayBuffer().then(data=>{this.result=`data:${blob.type};base64,${Buffer.from(data).toString('base64')}`;this.onload?.({target:this});this.onloadend?.({target:this});});}};
const {createKitchenStage}=await import('../src/scene.js');
const args=process.argv.slice(2),value=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
const out=path.resolve(value('--output','./test-results/3d-review'));await fs.mkdir(out,{recursive:true});
const ratio=value('--ratio','portrait');const sizes={portrait:[720,1280],landscape:[1280,720],square:[900,900]};
const size=sizes[ratio];if(!size)throw new Error('Unknown ratio');
const selections=value('--shots','ready,egg:oil_pan:0.57,egg:transfer_egg:0.45,egg:customer_receive:0.52,cheese:cut_cheese:0.70,tomato:slice_tomato:0.66,tomato:garnish:0.80').split(',');
const all=[];
for(const selected of selections){
 const [menu,phase,progressText]=selected.split(':'),progress=Number(progressText||0);
 const sim=new MorningSimulation({seed:Number(value('--seed','29')),serviceDurationScale:Number(value('--service-scale','1'))});
 const selectedState=()=>{
  if(sim.state.currentOrder.menu===menu&&sim.state.phase.id===phase)return sim.state;
  const job=sim.state.services.find(job=>sim.state.orders[job.index].menu===menu&&job.phase.id===phase);
  return job?serviceStateForOrder(sim.state,job.index):null;
 };
 if(selected!=='ready'){
  sim.launch();let guard=0;
  while(!selectedState()&&sim.state.status!=='complete'&&guard++<100000)sim.update(1/60);
  if(!selectedState())throw new Error(`Shot not found: ${selected}`);
  const current=selectedState(),remaining=current.phase.duration*progress-current.phase.elapsed;if(remaining>0)sim.update(remaining);
 }
 const stage=createKitchenStage({aspect:size[0]/size[1]});const pose=stage.update(sim.state,1,{snap:true});
 const view=value('--view','chef');
 if(view==='room'){stage.camera.position.set(2.75,2.5,-1.5);stage.camera.lookAt(-.7,.8,-4.8);stage.camera.fov=62;stage.camera.updateProjectionMatrix();pose.cameraTarget.set(-.7,.8,-4.8);}
 if(view==='fallback'){
  const views={portrait:{position:[.10,2.1,3.5],target:[.10,1.08,-1.0],fov:74},square:{position:[.05,1.9,1.85],target:[.05,1.06,-.9],fov:65},landscape:{position:[.05,1.9,1.85],target:[.05,1.06,-.9],fov:52}};
  const v=views[ratio];stage.camera.position.fromArray(v.position);pose.cameraTarget.fromArray(v.target);stage.camera.lookAt(pose.cameraTarget);stage.camera.fov=v.fov;stage.camera.updateProjectionMatrix();
 }
 if(args.includes('--background')){stage.world.group.traverse(o=>{if(o.userData.dynamic)o.visible=false;});stage.desk.ticket.visible=false;if(stage.kitchen.movableGroup)stage.kitchen.movableGroup.children.forEach(o=>o.visible=o===stage.kitchen.objects.pan);else stage.kitchen.group.traverse(o=>{if(o.userData.movable||o.userData.dynamic)o.visible=false;});}
 stage.scene.traverse(object=>{
  if(object.isHemisphereLight)object.visible=false;
  if(object.isDirectionalLight)object.lookAt(object.target.position);
  if(object.isMesh&&object.geometry?.attributes.normal)object.geometry.normalizeNormals();
 });
 stage.scene.updateMatrixWorld(true);
 const name=selected.replaceAll(':','-').replaceAll('.','_')+'-'+ratio+(view!=='chef'?'-'+view:'')+(args.includes('--background')?'-background':'');
 const destination=path.join(out,name+'.glb');
 const glb=await new GLTFExporter().parseAsync(stage.scene,{binary:true,onlyVisible:true,maxTextureSize:1024,animations:[]});await fs.writeFile(destination,Buffer.from(glb));
 const project=p=>{const v=(p.isVector3?p.clone():new THREE.Vector3(...p)).project(stage.camera);return[(v.x+1)/2,(1-v.y)/2];};
 const points=Object.fromEntries(Object.entries(stage.kitchen.anchors).map(([k,p])=>[k,project(p)]));
 points.ticket=project(stage.desk.home);points.timer=project([.38,1.02,-.54]);points.pass=project(stage.world.layout.pass);
 for(let i=0;i<3;i++){points['table'+(i+1)]=project(stage.world.plateAtTable(i));points['seat'+(i+1)]=project([stage.world.layout.tables[i][0],1.29,stage.world.layout.tables[i][2]-1.02]);}
 const radius=(p,r)=>{const a=project(p),x=project(p.clone().add(new THREE.Vector3(r,0,0))),z=project(p.clone().add(new THREE.Vector3(0,0,r)));return[Math.abs(x[0]-a[0]),Math.abs(z[1]-a[1])];};
 const projection={schemaVersion:2,image:`assets/kitchen-${ratio}.webp`,width:size[0],height:size[1],drawPlateDynamically:true,points,panRadius:radius(stage.kitchen.anchors.pan,.14),plateRadius:radius(stage.kitchen.anchors.plate,.129),grillRadius:radius(stage.kitchen.anchors.grill,.15)};
 const entry={name,file:destination,width:size[0],height:size[1],state:{time:sim.state.time,menu:sim.state.currentOrder.menu,phase:sim.state.phase.id,progress:sim.state.phase.progress,score:sim.state.score,service:sim.state.service?{menu:sim.state.orders[sim.state.service.index].menu,phase:sim.state.service.phase.id,progress:sim.state.service.phase.progress}:null},camera:{position:stage.camera.position.toArray(),target:pose.cameraTarget.toArray(),fov:stage.camera.fov},projection,diagnostics:stage.diagnostics()};
 projection.camera=entry.camera;
 await fs.writeFile(path.join(out,name+'.json'),JSON.stringify(entry,null,2)+'\n');all.push(entry);console.log(JSON.stringify({name,bytes:glb.byteLength,phase:entry.state.phase}));
}
await fs.writeFile(path.join(out,'shots.json'),JSON.stringify(all,null,2)+'\n');

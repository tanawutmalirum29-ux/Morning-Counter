import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createChefHand,HAND_POSE_NAMES} from '../src/hand-rig.js';

function dispose(hand){hand.traverse(object=>{object.geometry?.dispose();if(Array.isArray(object.material))object.material.forEach(m=>m.dispose());else object.material?.dispose();});}
const precision={paper:.0026,basil:.003,plate:.003,cheese:.006,slice:.006,pinch:.018,butter:.018,bread:.022,knob:.028};

test('the two anatomical rigs mirror real pad contacts and use object-sized precision gaps',t=>{
 const left=createChefHand(-1),right=createChefHand(1);t.after(()=>{dispose(left);dispose(right);});
 assert.deepEqual(right.userData.anatomy.thumb,[1,0,0]);assert.deepEqual(left.userData.anatomy.thumb,[-1,0,0]);
 for(const kind of HAND_POSE_NAMES){
  const a=left.userData.contactFrames[kind],b=right.userData.contactFrames[kind];
  for(const key of ['anchor','indexPad','thumbPad']){assert.ok(Math.abs(a[key].x+b[key].x)<1e-8,`${kind} ${key} is mirrored`);assert.ok(Math.abs(a[key].y-b[key].y)<1e-8);assert.ok(Math.abs(a[key].z-b[key].z)<1e-8);}
  if(kind in precision){assert.ok(Math.abs(a.gap-precision[kind])<.00002,`${kind} pinches its intended thickness`);assert.ok(a.pinchAxis.y>.99999&&b.pinchAxis.y>.99999,`${kind} thumb and index oppose across the palm normal`);}
  for(const hand of [left,right]){
   hand.userData.pose(kind,1);hand.updateMatrixWorld(true);const skin=hand.children[0],p=new THREE.Vector3();
   for(let i=0;i<skin.geometry.attributes.position.count;i+=9){skin.getVertexPosition(i,p);assert.ok(p.toArray().every(Number.isFinite),`${kind} has finite skin`);}
   for(const bone of hand.userData.skeleton.bones)for(const nail of bone.children.filter(child=>child.isMesh))assert.ok(nail.position.y>0,'Nails remain on the dorsal side of each digit');
  }
 }
});

test('finger skin spans every joint as a continuous ring instead of three bead-like capsules',t=>{
 const hand=createChefHand(1);t.after(()=>dispose(hand));const skin=hand.children[0],attributes=skin.geometry.attributes;
 for(let finger=0;finger<4;finger++)for(let joint=1;joint<3;joint++){
  const previous=hand.userData.skeleton.bones.findIndex(b=>b.name===`finger-${finger}-${joint-1}`),current=hand.userData.skeleton.bones.findIndex(b=>b.name===`finger-${finger}-${joint}`),points=new Map();
  for(let i=0;i<attributes.position.count;i++){
   if(attributes.skinIndex.getX(i)!==previous||attributes.skinIndex.getY(i)!==current)continue;
   const weight=attributes.skinWeight.getX(i);if(weight<.2||weight>.8)continue;
   const p=[attributes.position.getX(i),attributes.position.getY(i),attributes.position.getZ(i)];points.set(p.map(n=>n.toFixed(6)).join(','),p);
  }
  const values=[...points.values()];assert.ok(values.length>=10,`Finger ${finger} joint ${joint} needs a full bridge ring`);
  assert.ok(Math.max(...values.map(p=>p[0]))-Math.min(...values.map(p=>p[0]))>.010,'The bridge keeps the finger thickness');
 }
 const arrays=Object.fromEntries(Object.entries(attributes).map(([key,attribute])=>[key,attribute.array])),geometry=skin.geometry;
 for(const kind of HAND_POSE_NAMES)for(const amount of [0,.25,.5,.75,1])hand.userData.pose(kind,amount);
 assert.equal(skin.geometry,geometry);for(const [key,array]of Object.entries(arrays))assert.equal(skin.geometry.attributes[key].array,array,'Animation reuses skin buffers');
});

test('a released hand returns to a relaxed pose and cached contacts remain local after placement',t=>{
 const hand=createChefHand(1);t.after(()=>dispose(hand));const bones=hand.userData.skeleton.bones;
 hand.userData.pose('rest',1);const rest=bones.map(b=>b.quaternion.toArray());
 for(const kind of HAND_POSE_NAMES){hand.userData.pose(kind,0);bones.forEach((bone,i)=>bone.quaternion.toArray().forEach((n,j)=>assert.ok(Math.abs(n-rest[i][j])<1e-12,'Release never snaps into a rigid flat hand')));}
 for(const bone of bones.filter(b=>b.name.startsWith('finger-')))assert.ok(bone.rotation.x>.05,'Rest fingers retain a small natural bend');
 const expected=hand.userData.gripAnchors.paper.clone();hand.position.set(1.4,1.2,-.8);hand.quaternion.setFromEuler(new THREE.Euler(.4,.6,-.3));hand.updateMatrixWorld(true);
 hand.userData.configurePose('paper',{pinchGap:.0026});assert.ok(hand.userData.gripAnchors.paper.distanceTo(expected)<.000001,'Configuring an already-placed hand does not bake world coordinates into its grip');
});

test('a precision release can retain the three spare fingers until the wrist clears the counter',t=>{
 const hand=createChefHand(1);t.after(()=>dispose(hand));const bones=hand.userData.skeleton.bones;
 hand.userData.pose('plate',1);const held=bones.map(b=>b.quaternion.clone());
 hand.userData.pose('plate',0,1);
 for(let i=0;i<bones.length;i++){
  const bone=bones[i];
  if(/^finger-[123]-/.test(bone.name))assert.ok(bone.quaternion.angleTo(held[i])<1e-7,'Spare fingers retain their safe tuck during thumb/index release');
  else if(bone.name==='finger-0-0'||bone.name==='thumb-opposition')assert.ok(bone.quaternion.angleTo(held[i])>.1,'The loaded precision fingers release independently');
 }
 hand.userData.pose('plate',0);const relaxed=bones.map(b=>b.quaternion.clone());hand.userData.pose('rest',1);
 bones.forEach((bone,i)=>assert.ok(bone.quaternion.angleTo(relaxed[i])<1e-7,'Omitting the third argument preserves the ordinary full-hand release'));
});

test('the paper index can wrap the sheet edge while both wrists remain below and outside the corners',t=>{
 const sheet=new THREE.Box3(new THREE.Vector3(-.083,-.117,-.0011),new THREE.Vector3(.083,.117,.0011)),triangle=new THREE.Triangle();
 for(const side of[-1,1]){
  const hand=createChefHand(side);t.after(()=>dispose(hand));
  for(const profile of Object.values(hand.userData.poseProfiles))assert.deepEqual(profile.abduction,[0,0,0,0],'Existing grip profiles retain their measured poses');
  hand.userData.configurePose('paper',{abduction:[-.70,0,0,0]});hand.userData.pose('paper',1);hand.updateMatrixWorld(true);
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,side*.08)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI/2,0,Math.PI))),anchor=hand.userData.gripAnchors.paper,contact=new THREE.Vector3(side*.081,-.084,0),wrist=contact.clone().sub(anchor.clone().applyQuaternion(q));
  assert.ok(wrist.x*side>.10&&wrist.y<-.13,'The palm stays outside and below the paper corner');
  assert.ok(Math.abs(hand.userData.contactFrames.paper.gap-.0026)<.00002,'The pads still bracket the sheet');
  let crossings=0;
  hand.traverse(mesh=>{if(!mesh.isMesh)return;const g=mesh.geometry,index=g.index,count=index?.count??g.attributes.position.count;for(let i=0;i<count;i+=3){[triangle.a,triangle.b,triangle.c].forEach((p,j)=>mesh.getVertexPosition(index?index.getX(i+j):i+j,p).applyMatrix4(mesh.matrixWorld).sub(anchor).applyQuaternion(q).add(contact));if(sheet.intersectsTriangle(triangle))crossings++;}});
  assert.equal(crossings,0,'Complete posed skin and nail triangles must stay outside the physical paper volume');
 }
});

test('the wrist end is closed skin when a bent cuff exposes the palm base',t=>{
 const hand=createChefHand(1);t.after(()=>dispose(hand));hand.quaternion.setFromEuler(new THREE.Euler(.4,-.3,.8));hand.userData.pose('egg',1);hand.updateMatrixWorld(true);
 const skin=hand.children[0],origin=new THREE.Vector3(.004,.002,-.060).applyMatrix4(hand.matrixWorld),direction=new THREE.Vector3(0,0,1).applyQuaternion(hand.quaternion),ray=new THREE.Ray(origin,direction),triangle=new THREE.Triangle(),hit=new THREE.Vector3();let nearest=Infinity;
 for(let i=0;i<skin.geometry.attributes.position.count;i+=3){[triangle.a,triangle.b,triangle.c].forEach((p,j)=>skin.getVertexPosition(i+j,p).applyMatrix4(skin.matrixWorld));if(ray.intersectTriangle(triangle.a,triangle.b,triangle.c,true,hit))nearest=Math.min(nearest,hit.distanceTo(origin));}
 assert.ok(nearest>.021&&nearest<.025,'A ray through the cuff seam must meet the rounded, outward-facing wrist cap');
});

test('the thumb can prepare its opposition during approach before the index closes',t=>{
 const hand=createChefHand(-1);t.after(()=>dispose(hand));const bones=hand.userData.skeleton.bones;
 hand.userData.pose('oil',1);const closedThumb=bones.filter(b=>b.name.startsWith('thumb')).map(b=>b.quaternion.clone());
 hand.userData.pose('oil',0);const openFingers=bones.filter(b=>b.name.startsWith('finger-')).map(b=>b.quaternion.clone());
 hand.userData.pose('oil',0,0,1);
 bones.filter(b=>b.name.startsWith('thumb')).forEach((bone,i)=>assert.ok(bone.quaternion.angleTo(closedThumb[i])<1e-7,'The thumb prepares its opposed grip independently'));
 bones.filter(b=>b.name.startsWith('finger-')).forEach((bone,i)=>assert.ok(bone.quaternion.angleTo(openFingers[i])<1e-7,'The index and spare fingers remain relaxed until contact'));
});

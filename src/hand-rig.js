import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=n=>Math.max(0,Math.min(1,n));
const fingerLengths=[[.034,.023,.018],[.037,.025,.019],[.035,.023,.018],[.028,.020,.016]];
const thumbLengths=[.037,.026];
const fingerRadii=[.0074,.0071,.0068,.0064];
const qEuler=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const triple=(curl)=>[curl*.67,curl*.95,curl*.95];
const curls=(values)=>values.map(triple);
const rest={fingers:[[.12,.16,.11],[.15,.19,.13],[.18,.22,.15],[.22,.25,.17]],spread:[.035,.012,-.015,-.04],thumb:[.16,.74,-.08,.16]};
const precision=gap=>{const opening=clamp((gap-.0026)/.0254);return{fingers:[[.87-.18*opening,1.32-.30*opening,Math.PI-.87-1.32-.28*opening],[.38,.58,.36],[.48,.67,.40],[.57,.72,.43]],spread:[.22,.025,-.025,-.06],thumb:[.30,-.12,-.08,.80],pinchGap:gap};};

/** Joint angles are anatomical poses, independent of object/world orientation.
 * Canonical +Z points towards fingertips, +Y is the back/nail side. The right
 * thumb is on +X; the left rig is mirrored without any negative object scale.
 */
export const HAND_POSE_NAMES=Object.freeze(['rest','pinch','butter','bread','cheese','slice','basil','plate','paper','knob','egg','oil','salt','pepper','turner','knife','tongs','grip','support']);
const defaults={
 rest,
 pinch:precision(.018),butter:precision(.018),bread:precision(.022),cheese:precision(.006),slice:precision(.006),basil:precision(.003),plate:precision(.003),paper:precision(.0026),knob:precision(.028),
 egg:{fingers:[[.40,.76,.52],[.48,.85,.59],[.55,.92,.62],[.62,.98,.65]],spread:[-.34,-.12,.02,.10],thumb:[.72,-.52,-.18,.65],anchor:[-.015,-.034,.076]},
 oil:{fingers:curls([.46,.52,.49,.42]),thumb:[.88,-.12,-.13,1.10],anchor:[0,-.062,.082]},
 salt:{fingers:curls([.56,.65,.60,.49]),thumb:[.90,-.12,-.13,.85],anchor:[0,-.050,.078]},
 pepper:{fingers:curls([.59,.77,.75,.59]),thumb:[.75,-.12,-.13,1.05],anchor:[0,-.047,.078]},
 turner:{fingers:curls([.98,1.20,1.05,.82]),thumb:[.30,-.12,-.13,.125],anchor:[0,-.038,.071]},
 knife:{fingers:curls([.93,1.04,.98,.85]),thumb:[.20,-.12,-.13,.35],anchor:[0,-.040,.071]},
 tongs:{fingers:curls([.92,.92,.74,.54]),thumb:[.30,-.12,-.13,.425],anchor:[0,-.041,.074]},
 grip:{fingers:curls([.90,1.18,1.22,1.20]),thumb:[.24,-.12,-.13,.28],anchor:[0,-.036,.078]},
 support:{fingers:curls([.12,.16,.20,.24]),thumb:[.14,.92,.25,.12],anchor:[0,-.018,.072]},
};
// The free fingers gather beside the lower corner instead of pointing up
// alongside the recipe. Only thumb/index pinch; these three carry no load.
defaults.paper.fingers[1]=[.65,1.05,.75];
defaults.paper.fingers[2]=[.75,1.12,.78];
defaults.paper.fingers[3]=[.85,1.20,.80];
const copyProfile=p=>({...p,fingers:p.fingers.map(x=>[...x]),spread:[...(p.spread||[.0308,.0088,-.0132,-.0352])],abduction:[...(p.abduction||[0,0,0,0])],thumb:[...p.thumb],anchor:p.anchor?[...p.anchor]:undefined});

function surfaceGeometry(rings,segments=18){
 const positions=[],indices=[];
 rings.forEach(({z,x=0,y=0,width,depth,power=1})=>{
  for(let j=0;j<segments;j++){
   const a=j/segments*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
   positions.push(x+Math.sign(c)*Math.abs(c)**power*width,y+Math.sign(s)*Math.abs(s)**power*depth,z);
  }
 });
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<segments;j++){
  const a=i*segments+j,b=i*segments+(j+1)%segments,c=a+segments,d=b+segments;
  indices.push(a,b,c,b,d,c);
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function radiusAt(s,total,radius){
 const tip=radius*.87;
 if(s>total-tip)return Math.max(.00006,Math.sqrt(Math.max(0,tip*tip-(s-total+tip)**2)));
 return radius*(1-.13*Math.max(0,s)/total);
}
function fingerGeometry(lengths,radius,base,bindRotation,boneIndices,parentIndex){
 const total=lengths.reduce((a,b)=>a+b,0),joints=[0];for(let i=0;i<lengths.length-1;i++)joints.push(joints.at(-1)+lengths[i]);
 const samples=[-.005,0];for(let s=.004;s<total-.002;s+=.004)samples.push(s);for(const j of joints.slice(1))samples.push(j-.004,j,j+.004);samples.push(total-radius*.87,total-radius*.5,total-.001,total);
 const zs=[...new Set(samples.map(x=>Number(x.toFixed(8))))].sort((a,b)=>a-b);
 const segments=12,positions=[],weights=[],skinIndices=[],indices=[];
 for(let k=0;k<zs.length;k++){
  const s=zs[k],radiusHere=radiusAt(s,total,radius);let j=0;while(j<joints.length-1&&s>=joints[j+1])j++;
  let ia=boneIndices[j],ib=ia,w=1;
  for(let n=1;n<joints.length;n++)if(Math.abs(s-joints[n])<.0041){ia=boneIndices[n-1];ib=boneIndices[n];w=1-clamp((s-joints[n]+.004)/.008);break;}
  if(s<.004){ia=boneIndices[0];ib=parentIndex;w=.70+.30*clamp((s+.005)/.009);}
  for(let r=0;r<segments;r++){
   const angle=r/segments*Math.PI*2,local=V(Math.cos(angle)*radiusHere,Math.sin(angle)*radiusHere*.95,s).applyQuaternion(bindRotation).add(base);
   positions.push(...local.toArray());skinIndices.push(ia,ib,0,0);weights.push(w,1-w,0,0);
  }
 }
 for(let k=0;k<zs.length-1;k++)for(let r=0;r<segments;r++){const a=k*segments+r,b=k*segments+(r+1)%segments,c=a+segments,d=b+segments;indices.push(a,b,c,b,d,c);}
 for(const end of [false,true]){const z=end?total:zs[0],center=positions.length/3,p=V(0,0,z).applyQuaternion(bindRotation).add(base),bone=end?boneIndices.at(-1):boneIndices[0];positions.push(...p.toArray());skinIndices.push(bone,bone,0,0);weights.push(1,0,0,0);const offset=end?(zs.length-1)*segments:0;for(let r=0;r<segments;r++){const a=offset+r,b=offset+(r+1)%segments;indices.push(center,...(end?[a,b]:[b,a]));}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skinIndices,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));g.setIndex(indices);g.computeVertexNormals();return g.toNonIndexed();
}
function rigidSkin(geometry,boneIndex){
 const g=geometry.index?geometry.toNonIndexed():geometry;g.deleteAttribute('uv');const indices=new Uint16Array(g.attributes.position.count*4),weights=new Float32Array(indices.length);
 for(let i=0;i<g.attributes.position.count;i++){indices[i*4]=boneIndex;weights[i*4]=1;}
 g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));return g;
}
function thumbPadSupport(position,rotation){
 const radius=.0094*.87,normal=V(0,-1,0).applyQuaternion(rotation.clone().invert()),radii=[radius,radius*.95,radius],d=Math.hypot(normal.x*radii[0],normal.y*radii[1],normal.z*radii[2]);
 const point=V(normal.x*radii[0]**2/d,normal.y*radii[1]**2/d,normal.z*radii[2]**2/d);point.z+=thumbLengths[1]-radius;return point.applyQuaternion(rotation).add(position);
}
function fitThumb(target,initial){
 const lengths=thumbLengths,base=V(.035,-.004,.027),tmp=V(),rotation=new THREE.Quaternion(),tipRotation=new THREE.Quaternion();
 const point=a=>{rotation.setFromEuler(new THREE.Euler(a[0],a[1],a[2]));tmp.set(0,0,lengths[0]).applyQuaternion(rotation).add(base);tipRotation.copy(rotation).multiply(qEuler(a[3]));return thumbPadSupport(tmp,tipRotation);};
 const objective=a=>point(a).distanceToSquared(target);
 const lower=[-.15,-.95,-.65,0],upper=[1.35,.75,.65,1.60];let angles=[...initial],best=objective(angles),step=.28;
 for(let n=0;n<220;n++){
  let improved=false;
  for(let i=0;i<4;i++)for(const direction of [-1,1]){
   const candidate=[...angles];candidate[i]=THREE.MathUtils.clamp(candidate[i]+step*direction,lower[i],upper[i]);const error=objective(candidate);
   if(error<best){angles=candidate;best=error;improved=true;}
  }
  if(!improved)step*=.72;if(step<1e-7||best<1e-16)break;
 }
 return angles;
}

export function createChefHand(armSide,overrides={}){
 const side=armSide<0?-1:1,root=new THREE.Group();root.name=side<0?'Chef left hand · skinned':'Chef right hand · skinned';
 const skin=new THREE.MeshPhysicalMaterial({color:'#b98768',roughness:.64,metalness:0,clearcoat:.025}),nailMaterial=new THREE.MeshStandardMaterial({color:'#c9a48e',roughness:.52});
 const bones=[],parts=[],fingerJoints=[];const wrist=new THREE.Bone();wrist.name='wrist';bones.push(wrist);
 const palm=surfaceGeometry([
  {z:-.038,width:0,depth:0},{z:-.037,width:.014,depth:.009},
  {z:-.035,width:.018,depth:.0125},{z:-.025,width:.021,depth:.0125},{z:-.010,width:.024,depth:.013},
  {z:.006,width:.029,depth:.0128},{z:.025,width:.0345,depth:.0132,power:.79},{z:.044,width:.0367,depth:.0127,power:.74},
  {z:.060,width:.0360,depth:.0115,power:.78},{z:.072,width:.033,depth:.0098,power:.84},{z:.079,width:.028,depth:.0070,power:.9},{z:.080,width:.0001,depth:.0001},
 ]);parts.push(rigidSkin(palm,0));
 const thenar=new THREE.SphereGeometry(1,16,10);thenar.applyMatrix4(new THREE.Matrix4().compose(V(side*.024,-.004,.027),qEuler(0,side*.17,0),V(.019,.012,.027)));parts.push(rigidSkin(thenar,0));
 const makeNail=(bone,radius,length,thumb=false)=>{const g=new THREE.SphereGeometry(1,12,8),m=new THREE.Mesh(g,nailMaterial);m.scale.set(radius*(thumb?.74:.70),.0008,length*.28);m.position.set(0,radius+.00005,length*.58);m.name=thumb?'Thumbnail · dorsal surface':'Fingernail · dorsal surface';bone.add(m);return m;};
 for(let i=0;i<4;i++){
  let parent=wrist;const chain=[];const base=V((.027-i*.018)*side,-.001,.069-Math.abs(i-1.25)*.003);
  fingerLengths[i].forEach((length,j)=>{const bone=new THREE.Bone();bone.name=`finger-${i}-${j}`;bone.position.copy(j?V(0,0,fingerLengths[i][j-1]):base);parent.add(bone);bones.push(bone);chain.push(bone);parent=bone;const radius=fingerRadii[i]*(1-.13*(fingerLengths[i].slice(0,j+1).reduce((a,b)=>a+b,0)/fingerLengths[i].reduce((a,b)=>a+b,0)));bone.userData.contactCapsule={radius,from:[0,0,radius*.8],to:[0,0,length-radius*.8]};if(j===2)makeNail(bone,radius,length);});
  fingerJoints.push(chain);parts.push(fingerGeometry(fingerLengths[i],fingerRadii[i],base,new THREE.Quaternion(),chain.map(b=>bones.indexOf(b)),0));
 }
 const thumb=new THREE.Bone();thumb.name='thumb-opposition';thumb.position.set(side*.035,-.004,.027);thumb.rotation.y=side*.90;wrist.add(thumb);bones.push(thumb);
 const thumbTip=new THREE.Bone();thumbTip.name='thumb-tip';thumbTip.position.z=thumbLengths[0];thumb.add(thumbTip);bones.push(thumbTip);wrist.updateMatrixWorld(true);
 thumb.userData.contactCapsule={radius:.0091,from:[0,0,.008],to:[0,0,thumbLengths[0]-.008]};thumbTip.userData.contactCapsule={radius:.0081,from:[0,0,.007],to:[0,0,thumbLengths[1]-.007]};
 parts.push(fingerGeometry(thumbLengths,.0094,thumb.position,thumb.quaternion,[bones.indexOf(thumb),bones.indexOf(thumbTip)],0));makeNail(thumbTip,.0081,thumbLengths[1],true);
 const geometry=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());const hand=new THREE.SkinnedMesh(geometry,skin);hand.name='Continuous skinned hand surface';hand.add(wrist);hand.bind(new THREE.Skeleton(bones));hand.castShadow=true;hand.receiveShadow=true;hand.frustumCulled=false;root.add(hand);
 const profiles=Object.fromEntries(HAND_POSE_NAMES.map(name=>[name,copyProfile({...defaults[name],...overrides[name]})]));
 const anchors={},frames={};
 const applyPose=(profile,amount,freeFingerAmount=amount,thumbAmount=amount)=>{
  amount=clamp(amount);freeFingerAmount=clamp(freeFingerAmount);thumbAmount=clamp(thumbAmount);
  fingerJoints.forEach((chain,i)=>chain.forEach((bone,j)=>{const curl=i===0?amount:freeFingerAmount,flex=THREE.MathUtils.lerp(rest.fingers[i][j],profile.fingers[i][j],curl),spread=j===0?THREE.MathUtils.lerp(rest.spread[i],profile.spread[i],curl)*side:0,abduction=j===0?(profile.abduction?.[i]||0)*curl*side:0;bone.rotation.set(flex,abduction,spread,'ZYX');}));
  const a=profile.thumb,b=rest.thumb;thumb.rotation.set(THREE.MathUtils.lerp(b[0],a[0],thumbAmount),THREE.MathUtils.lerp(b[1],a[1],thumbAmount)*side,THREE.MathUtils.lerp(b[2],a[2],thumbAmount)*side);thumbTip.rotation.x=THREE.MathUtils.lerp(b[3],a[3],thumbAmount);
 };
 const indexPad=()=>{const i=0,length=fingerLengths[0][2],s=length*.61,total=fingerLengths[0].reduce((a,b)=>a+b,0),radius=radiusAt(total-length+s,total,fingerRadii[0]);return V(0,-radius*.95,s).applyMatrix4(fingerJoints[0][2].matrixWorld);};
 const localFrame=name=>{
  const profile=profiles[name];applyPose(profile,1);root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(),index=indexPad().applyMatrix4(inverse),localThumb=new THREE.Matrix4().multiplyMatrices(inverse,thumbTip.matrixWorld),thumbPoint=thumbPadSupport(V().setFromMatrixPosition(localThumb),new THREE.Quaternion().setFromRotationMatrix(localThumb)),anchor=profile.anchor?V(profile.anchor[0]*side,profile.anchor[1],profile.anchor[2]):index.clone().add(thumbPoint).multiplyScalar(.5);
  anchors[name]=anchor;frames[name]={indexPad:index,thumbPad:thumbPoint,pinchAxis:thumbPoint.clone().sub(index).normalize(),gap:index.distanceTo(thumbPoint),anchor,thumbDirection:V(side,0,0),dorsal:V(0,1,0),fingers:V(0,0,1)};
 };
 const configure=(name,config)=>{
  profiles[name]=copyProfile({...profiles[name]||defaults.pinch,...config});const profile=profiles[name];
  if(profile.pinchGap!=null){applyPose(profile,1);root.updateMatrixWorld(true);const target=indexPad().applyMatrix4(root.matrixWorld.clone().invert());target.x*=side;target.y+=profile.pinchGap;profile.thumb=fitThumb(target,profile.thumb);}
  localFrame(name);return anchors[name];
 };
 for(const name of HAND_POSE_NAMES)configure(name,profiles[name]);
 // Precision releases open thumb/index before the unloaded fingers leave a
 // countertop. Callers can retain their tuck until the wrist has lifted.
 root.userData.pose=(kind='rest',amount=1,freeFingerAmount=amount,thumbAmount=amount)=>{root.userData.poseKind=kind;applyPose(profiles[kind]||profiles.pinch,amount,freeFingerAmount,thumbAmount);};
 root.userData.configurePose=configure;root.userData.poseProfiles=profiles;root.userData.gripAnchors=anchors;root.userData.contactFrames=frames;root.userData.skeleton=hand.skeleton;
 root.userData.anatomy=Object.freeze({side,forward:Object.freeze([0,0,1]),dorsal:Object.freeze([0,1,0]),thumb:Object.freeze([side,0,0])});
 root.userData.pose();root.updateMatrixWorld(true);return root;
}

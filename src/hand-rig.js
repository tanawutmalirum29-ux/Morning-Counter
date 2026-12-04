import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=n=>Math.max(0,Math.min(1,n));
const fingerLengths=[[.034,.023,.018],[.037,.025,.019],[.035,.023,.018],[.028,.020,.016]];
// A thumb has a metacarpal, a proximal phalanx and a distal phalanx. Keeping
// the CMC at the heel lets opposition move the entire thenar column instead
// of twisting a two-link finger through a half turn at the side of the palm.
const thumbLengths=[.035,.031,.024];
const thumbBase=V(.016,-.004,-.005);
const THUMB_BIND_ROLL=-1.10;
export const THUMB_JOINT_LIMITS=Object.freeze([
 Object.freeze([-.20,1.20]), // CMC palmar abduction
 Object.freeze([-.85,1.20]), // CMC sweep across the palm
 Object.freeze([-.65,1.00]), // opposition relative to the thumb's oblique bind
 Object.freeze([0,1.15]),    // MCP flexion: never bend through the back
 Object.freeze([0,1.35]),    // IP flexion: never bend through the back
]);
const fingerRadii=[.0074,.0071,.0068,.0064];
const qEuler=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const triple=(curl)=>[curl*.67,curl*.95,curl*.95];
const curls=(values)=>values.map(triple);
const rest={fingers:[[.12,.16,.11],[.15,.19,.13],[.18,.22,.15],[.22,.25,.17]],spread:[.035,.012,-.015,-.04],thumb:[.12,.76,.12,.18,.12]};
const precision=gap=>{const opening=clamp((gap-.0026)/.0254);return{fingers:[[.87-.18*opening,1.32-.30*opening,Math.PI-.87-1.32-.28*opening],[.38,.58,.36],[.48,.67,.40],[.57,.72,.43]],spread:[.22,.025,-.025,-.06],thumb:[.08,.35,.80,.50,.12],pinchGap:gap};};

/** Joint angles are anatomical poses, independent of object/world orientation.
 * Canonical +Z points towards fingertips, +Y is the back/nail side. The right
 * thumb is on +X; the left rig is mirrored without any negative object scale.
 */
export const HAND_POSE_NAMES=Object.freeze(['rest','pinch','butter','bread','cheese','slice','basil','plate','paper','knob','egg','oil','salt','pepper','turner','knife','tongs','grip','support']);
const defaults={
 rest,
 pinch:precision(.018),butter:precision(.018),bread:precision(.022),cheese:precision(.006),slice:precision(.006),basil:precision(.003),plate:precision(.003),paper:precision(.0026),knob:precision(.028),
 egg:{fingers:[[.40,.76,.52],[.48,.85,.59],[.55,.92,.62],[.62,.98,.65]],spread:[-.34,-.12,.02,.10],thumb:[.60,.45,-.15,.65,.35],anchor:[-.015,-.034,.076]},
 oil:{fingers:curls([.46,.52,.49,.42]),thumb:[.35,.65,.18,.45,.30],anchor:[0,-.062,.082]},
 salt:{fingers:curls([.56,.65,.60,.49]),thumb:[.35,.65,.18,.50,.35],anchor:[0,-.050,.078]},
 pepper:{fingers:curls([.59,.77,.75,.59]),thumb:[.40,.60,.18,.55,.35],anchor:[0,-.047,.078]},
 turner:{fingers:curls([.98,1.20,1.05,.82]),thumb:[.20,.30,.65,.20,.10],anchor:[0,-.038,.071]},
 knife:{fingers:curls([.93,1.04,.98,.85]),thumb:[.20,.35,.65,.25,.10],anchor:[0,-.040,.071]},
 tongs:{fingers:curls([.92,.92,.74,.54]),thumb:[.30,.35,.55,.35,.20],anchor:[0,-.041,.074]},
 grip:{fingers:curls([.90,1.18,1.22,1.20]),thumb:[.20,.35,.65,.30,.15],anchor:[0,-.036,.078]},
 support:{fingers:curls([.12,.16,.20,.24]),thumb:[.08,.90,.05,.12,.08],anchor:[0,-.018,.072]},
};
// The free fingers gather beside the lower corner instead of pointing up
// alongside the recipe. Only thumb/index pinch; these three carry no load.
defaults.paper.fingers[1]=[.65,1.05,.75];
defaults.paper.fingers[2]=[.75,1.12,.78];
defaults.paper.fingers[3]=[.85,1.20,.80];
// Wider pinches make room at the proximal index instead of putting the thumb
// pulp through that knuckle. A dial uses lateral contact; its exact cylinder
// fit belongs to the kitchen's measured profile, not a flat-sheet gap solver.
for(const name of ['pinch','butter']){defaults[name].fingers[0][0]+=.20;defaults[name].fingers[0][1]-=.15;}
defaults.bread.fingers[0][0]+=.30;defaults.bread.fingers[0][1]-=.20;
defaults.knob={fingers:[[.50,.90,.55],[.65,1.05,.75],[.75,1.12,.78],[.85,1.2,.80]],spread:[.22,.025,-.025,-.06],thumb:[.10,.55,.25,.35,.15],anchor:[.028,-.025,.080]};
const copyProfile=p=>({...p,fingers:p.fingers.map(x=>[...x]),spread:[...(p.spread||[.0308,.0088,-.0132,-.0352])],abduction:[...(p.abduction||[0,0,0,0])],thumb:[...p.thumb],openFingers:p.openFingers?.map(x=>[...x]),openThumb:p.openThumb?[...p.openThumb]:undefined,approachFingers:p.approachFingers?.map(x=>[...x]),approachThumb:p.approachThumb?[...p.approachThumb]:undefined,anchor:p.anchor?[...p.anchor]:undefined});

function surfaceGeometry(rings,segments=28){
 const positions=[],indices=[];
 rings.forEach(({z,x=0,y=0,width,depth,power=1})=>{
  for(let j=0;j<segments;j++){
   const a=j/segments*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
   const px=x+Math.sign(c)*Math.abs(c)**power*width;
   // Four low metacarpal ridges and rounded MCP heads are part of the skin,
   // rather than beads laid over a featureless rectangular palm.
   const dorsal=Math.max(0,s)**3,knuckles=[.027,.009,-.009,-.027].reduce((sum,cx)=>sum+Math.exp(-Math.pow((px-cx)/.0065,2)),0);
   const contour=dorsal*knuckles*(.00115*Math.exp(-Math.pow((z-.045)/.025,2))+.0011*Math.exp(-Math.pow((z-.066)/.009,2)));
   positions.push(px,y+Math.sign(s)*Math.abs(s)**power*depth+contour,z);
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
function fingerGeometry(lengths,radius,base,bindRotation,boneIndices,parentIndex,thumb=false){
 const total=lengths.reduce((a,b)=>a+b,0),joints=[0];for(let i=0;i<lengths.length-1;i++)joints.push(joints.at(-1)+lengths[i]);
 const samples=[-.005,0];for(let s=.004;s<total-.002;s+=.004)samples.push(s);for(const j of joints.slice(1))samples.push(j-.004,j,j+.004);samples.push(total-radius*.87,total-radius*.5,total-.001,total);
 const zs=[...new Set(samples.map(x=>Number(x.toFixed(8))))].sort((a,b)=>a-b);
 const segments=12,positions=[],weights=[],skinIndices=[],indices=[];
 for(let k=0;k<zs.length;k++){
  const s=zs[k],radiusHere=radiusAt(s,total,radius)+(thumb?.0030*Math.exp(-Math.pow((s-.012)/.019,2)):0);let j=0;while(j<joints.length-1&&s>=joints[j+1])j++;
  let ia=boneIndices[j],ib=ia,w=1;
  for(let n=1;n<joints.length;n++)if(Math.abs(s-joints[n])<.0041){ia=boneIndices[n-1];ib=boneIndices[n];w=1-clamp((s-joints[n]+.004)/.008);break;}
  if(s<.004){ia=boneIndices[0];ib=parentIndex;w=.70+.30*clamp((s+.005)/.009);}
  for(let r=0;r<segments;r++){
   const angle=r/segments*Math.PI*2,sin=Math.sin(angle),knuckle=joints.slice(1).reduce((height,z)=>height+.00065*Math.exp(-Math.pow((s-z)/.006,2)),0);
   const local=V(Math.cos(angle)*radiusHere,sin*radiusHere*.95+Math.max(0,sin)**3*knuckle,s).applyQuaternion(bindRotation).add(base);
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
 // The distal pulp is rounded, but only its palmar hemisphere carries a load.
 const radius=.0094*.87,normal=V(0,-1,0).applyQuaternion(rotation.clone().invert()),radii=[radius,radius*.95,radius],d=Math.hypot(normal.x*radii[0],normal.y*radii[1],normal.z*radii[2]);
 const point=V(normal.x*radii[0]**2/d,normal.y*radii[1]**2/d,normal.z*radii[2]**2/d);point.z+=thumbLengths[2]-radius;return point.applyQuaternion(rotation).add(position);
}
function thumbKinematics(a){
 const cmc=qEuler(a[0],a[1],THUMB_BIND_ROLL+a[2]);
 const mcp=cmc.clone().multiply(qEuler(a[3])),ip=mcp.clone().multiply(qEuler(a[4]));
 const position=V(0,0,thumbLengths[0]).applyQuaternion(cmc).add(thumbBase).add(V(0,0,thumbLengths[1]).applyQuaternion(mcp));
 return {position,rotation:ip,point:thumbPadSupport(position,ip),dorsal:V(0,1,0).applyQuaternion(ip)};
}
function segmentDistance(a,b,c,d){
 const u=b.clone().sub(a),v=d.clone().sub(c),r=a.clone().sub(c),aa=u.lengthSq(),ee=v.lengthSq(),f=v.dot(r),cc=u.dot(r),bb=u.dot(v),den=aa*ee-bb*bb;
 let s=den?THREE.MathUtils.clamp((bb*f-cc*ee)/den,0,1):0,t=(bb*s+f)/ee;
 if(t<0){t=0;s=THREE.MathUtils.clamp(-cc/aa,0,1);}else if(t>1){t=1;s=THREE.MathUtils.clamp((bb-cc)/aa,0,1);}
 return r.addScaledVector(u,s).addScaledVector(v,-t).length();
}
function fitThumb(target,initial,indexBase){
 // Precision pinches fit the skin pulp, with the thumbnail kept on the outer
 // side. All search variables are anatomical joint coordinates, not Euler
 // branches that can silently add 180 degrees or reverse the IP hinge.
 const objective=a=>{
  const k=thumbKinematics(a),from=V(0,0,.007).applyQuaternion(k.rotation).add(k.position),to=V(0,0,.017).applyQuaternion(k.rotation).add(k.position);
  const overlap=indexBase?Math.max(0,.0081+indexBase.radius-.00035-segmentDistance(from,to,indexBase.from,indexBase.to)):0;
  return k.point.distanceToSquared(target)+Math.max(0,.30-k.dorsal.y)**2*.002+overlap*overlap*20;
 };
 const seeds=[initial,[.02,.35,.90,.55,.10],[.18,.48,.75,.35,.25],[-.08,.32,.95,.70,.05]];
 let winner=null;
 for(const seed of seeds){
  let angles=seed.map((v,i)=>THREE.MathUtils.clamp(v, ...THUMB_JOINT_LIMITS[i])),best=objective(angles),step=.22;
  for(let n=0;n<320;n++){
   let improved=false;
   for(let i=0;i<5;i++)for(const direction of [-1,1]){
    const candidate=[...angles];candidate[i]=THREE.MathUtils.clamp(candidate[i]+step*direction,...THUMB_JOINT_LIMITS[i]);const error=objective(candidate);
    if(error<best){angles=candidate;best=error;improved=true;}
   }
   if(!improved)step*=.67;if(step<1e-8||best<1e-18)break;
  }
  if(!winner||best<winner.best)winner={best,angles};
 }
 return winner.angles;
}

export function createChefHand(armSide,overrides={}){
 const side=armSide<0?-1:1,root=new THREE.Group();root.name=side<0?'Chef left hand · skinned':'Chef right hand · skinned';
 const skin=new THREE.MeshPhysicalMaterial({color:'#b98768',roughness:.66,metalness:0,clearcoat:.018,vertexColors:true}),nailMaterial=new THREE.MeshStandardMaterial({color:'#c9a48e',roughness:.48});
 const bones=[],parts=[],fingerJoints=[];const wrist=new THREE.Bone();wrist.name='wrist';bones.push(wrist);
 const palm=surfaceGeometry([
  {z:-.038,width:0,depth:0},{z:-.037,width:.014,depth:.009},
  {z:-.035,width:.018,depth:.0125},{z:-.025,width:.021,depth:.0125},{z:-.010,width:.024,depth:.013},
  {z:.006,width:.029,depth:.0128},{z:.025,width:.0345,depth:.0132,power:.79},{z:.035,width:.0360,depth:.0130,power:.75},{z:.044,width:.0367,depth:.0127,power:.74},
  {z:.052,width:.0365,depth:.0122,power:.76},{z:.060,width:.0360,depth:.0115,power:.78},{z:.066,width:.035,depth:.0108,power:.81},{z:.072,width:.033,depth:.0098,power:.84},{z:.079,width:.028,depth:.0070,power:.9},{z:.080,width:.0001,depth:.0001},
 ]);parts.push(rigidSkin(palm,0));
 const thenar=new THREE.SphereGeometry(1,16,10);thenar.applyMatrix4(new THREE.Matrix4().compose(V(side*.024,-.004,.027),qEuler(0,side*.17,0),V(.019,.012,.027)));parts.push(rigidSkin(thenar,0));
 const nailGeometry=new THREE.SphereGeometry(1,16,10);
 const makeNail=(bone,radius,length,thumb=false)=>{const m=new THREE.Mesh(nailGeometry,nailMaterial);m.scale.set(radius*(thumb?.74:.70),.00065,length*.28);m.position.set(0,radius+.00005,length*.58);m.name=thumb?'Thumbnail · dorsal surface':'Fingernail · dorsal surface';bone.add(m);return m;};
 for(let i=0;i<4;i++){
  let parent=wrist;const chain=[];const base=V((.027-i*.018)*side,-.001,.069-Math.abs(i-1.25)*.003);
  fingerLengths[i].forEach((length,j)=>{const bone=new THREE.Bone();bone.name=`finger-${i}-${j}`;bone.position.copy(j?V(0,0,fingerLengths[i][j-1]):base);parent.add(bone);bones.push(bone);chain.push(bone);parent=bone;const radius=fingerRadii[i]*(1-.13*(fingerLengths[i].slice(0,j+1).reduce((a,b)=>a+b,0)/fingerLengths[i].reduce((a,b)=>a+b,0)));bone.userData.contactCapsule={radius,from:[0,0,radius*.8],to:[0,0,length-radius*.8]};if(j===2)makeNail(bone,radius,length);});
  fingerJoints.push(chain);parts.push(fingerGeometry(fingerLengths[i],fingerRadii[i],base,new THREE.Quaternion(),chain.map(b=>bones.indexOf(b)),0));
 }
 const thumb=new THREE.Bone();thumb.name='thumb-opposition';thumb.position.copy(thumbBase);thumb.position.x*=side;thumb.rotation.set(rest.thumb[0],rest.thumb[1]*side,(THUMB_BIND_ROLL+rest.thumb[2])*side);wrist.add(thumb);bones.push(thumb);
 const thumbMcp=new THREE.Bone();thumbMcp.name='thumb-mcp';thumbMcp.position.z=thumbLengths[0];thumb.add(thumbMcp);bones.push(thumbMcp);
 const thumbTip=new THREE.Bone();thumbTip.name='thumb-tip';thumbTip.position.z=thumbLengths[1];thumbMcp.add(thumbTip);bones.push(thumbTip);wrist.updateMatrixWorld(true);
 thumb.userData.contactCapsule={radius:.0104,from:[0,0,.010],to:[0,0,thumbLengths[0]-.008]};thumbMcp.userData.contactCapsule={radius:.0091,from:[0,0,.008],to:[0,0,thumbLengths[1]-.008]};thumbTip.userData.contactCapsule={radius:.0081,from:[0,0,.007],to:[0,0,thumbLengths[2]-.007]};
 parts.push(fingerGeometry(thumbLengths,.0094,thumb.position,thumb.quaternion,[bones.indexOf(thumb),bones.indexOf(thumbMcp),bones.indexOf(thumbTip)],0,true));makeNail(thumbTip,.0081,thumbLengths[2],true);
 const geometry=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());
 const colors=new Float32Array(geometry.attributes.position.count*3),position=geometry.attributes.position;
 for(let i=0;i<position.count;i++){
  const y=position.getY(i),z=position.getZ(i),warm=.018*Math.exp(-Math.pow((z-.067)/.014,2))*clamp((y+.003)/.018);
  colors[i*3]=1;colors[i*3+1]=1-warm;colors[i*3+2]=1-warm*1.6;
 }
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 const hand=new THREE.SkinnedMesh(geometry,skin);hand.name='Continuous skinned hand surface';hand.add(wrist);hand.bind(new THREE.Skeleton(bones));hand.castShadow=true;hand.receiveShadow=true;hand.frustumCulled=false;root.add(hand);
 const profiles=Object.fromEntries(HAND_POSE_NAMES.map(name=>[name,copyProfile({...defaults[name],...overrides[name]})]));
 const anchors={},frames={},jointState={thumb:[0,0,0,0,0],thumbAmount:0};root.userData.jointState=jointState;
 const sampleFlex=(relaxed,approach,open,closed,amount,approachAt,start)=>{
  if(approach!=null){
   if(amount<=approachAt)return THREE.MathUtils.lerp(relaxed,approach,amount/approachAt);
   if(open==null)return THREE.MathUtils.lerp(approach,closed,(amount-approachAt)/(1-approachAt));
   if(amount<=start)return THREE.MathUtils.lerp(approach,open,(amount-approachAt)/(start-approachAt));
  }
  return open==null?THREE.MathUtils.lerp(relaxed,closed,amount):amount<=start?THREE.MathUtils.lerp(relaxed,open,amount/start):THREE.MathUtils.lerp(open,closed,(amount-start)/(1-start));
 };
 const applyPose=(profile,amount,freeFingerAmount=amount,thumbAmount=amount)=>{
  amount=clamp(amount);freeFingerAmount=clamp(freeFingerAmount);thumbAmount=clamp(thumbAmount);
  fingerJoints.forEach((chain,i)=>chain.forEach((bone,j)=>{const curl=i===0?amount:freeFingerAmount,flex=sampleFlex(rest.fingers[i][j],profile.approachFingers?.[i][j],profile.openFingers?.[i][j],profile.fingers[i][j],curl,profile.approachAt,profile.squeezeStart),spread=j===0?THREE.MathUtils.lerp(rest.spread[i],profile.spread[i],curl)*side:0,abduction=j===0?(profile.abduction?.[i]||0)*curl*side:0;bone.rotation.set(flex,abduction,spread,'ZYX');}));
  const a=profile.thumb,b=rest.thumb,t=jointState.thumb;for(let i=0;i<5;i++)t[i]=sampleFlex(b[i],profile.approachThumb?.[i],profile.openThumb?.[i],a[i],thumbAmount,profile.approachAt,profile.squeezeStart);
  thumb.rotation.set(t[0],t[1]*side,(THUMB_BIND_ROLL+t[2])*side);
  thumbMcp.rotation.x=t[3];thumbTip.rotation.x=t[4];
  jointState.thumbAmount=thumbAmount;
 };
 const indexPad=()=>{const i=0,length=fingerLengths[0][2],s=length*.61,total=fingerLengths[0].reduce((a,b)=>a+b,0),radius=radiusAt(total-length+s,total,fingerRadii[0]);return V(0,-radius*.95,s).applyMatrix4(fingerJoints[0][2].matrixWorld);};
 const localFrame=name=>{
  const profile=profiles[name];applyPose(profile,1);root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(),index=indexPad().applyMatrix4(inverse),localThumb=new THREE.Matrix4().multiplyMatrices(inverse,thumbTip.matrixWorld),thumbPoint=thumbPadSupport(V().setFromMatrixPosition(localThumb),new THREE.Quaternion().setFromRotationMatrix(localThumb)),anchor=profile.anchor?V(profile.anchor[0]*side,profile.anchor[1],profile.anchor[2]):index.clone().add(thumbPoint).multiplyScalar(.5);
  anchors[name]=anchor;frames[name]={indexPad:index,thumbPad:thumbPoint,pinchAxis:thumbPoint.clone().sub(index).normalize(),gap:index.distanceTo(thumbPoint),anchor,thumbDirection:V(side,0,0),dorsal:V(0,1,0),fingers:V(0,0,1)};
 };
 const configure=(name,config)=>{
  const profile=copyProfile({...profiles[name]||defaults.pinch,...config});
  for(const thumb of [profile.thumb,...(profile.openThumb?[profile.openThumb]:[]),...(profile.approachThumb?[profile.approachThumb]:[])])if(thumb.length!==5||thumb.some((value,i)=>!Number.isFinite(value)||value<THUMB_JOINT_LIMITS[i][0]-1e-8||value>THUMB_JOINT_LIMITS[i][1]+1e-8))throw new RangeError(`Invalid anatomical thumb profile: ${name}`);
  if((profile.openThumb||profile.openFingers)&&!(profile.squeezeStart>0&&profile.squeezeStart<1))throw new RangeError(`Invalid squeeze range: ${name}`);
  if((profile.approachThumb||profile.approachFingers)&&!(profile.approachAt>0&&profile.approachAt<(profile.squeezeStart||1)))throw new RangeError(`Invalid preshape range: ${name}`);
  profiles[name]=profile;
  if(profile.pinchGap!=null){
   applyPose(profile,1);root.updateMatrixWorld(true);const inverse=root.matrixWorld.clone().invert(),target=indexPad().applyMatrix4(inverse);target.x*=side;target.y+=profile.pinchGap;
   const base=fingerJoints[0][0],capsule=base.userData.contactCapsule,indexBase={radius:capsule.radius,from:V(...capsule.from).applyMatrix4(base.matrixWorld).applyMatrix4(inverse),to:V(...capsule.to).applyMatrix4(base.matrixWorld).applyMatrix4(inverse)};indexBase.from.x*=side;indexBase.to.x*=side;
   profile.thumb=fitThumb(target,profile.thumb,indexBase);
  }
  localFrame(name);return anchors[name];
 };
 for(const name of HAND_POSE_NAMES)configure(name,profiles[name]);
 // Precision releases open thumb/index before the unloaded fingers leave a
 // countertop. Callers can retain their tuck until the wrist has lifted.
 root.userData.pose=(kind='rest',amount=1,freeFingerAmount=amount,thumbAmount=amount)=>{root.userData.poseKind=kind;applyPose(profiles[kind]||profiles.pinch,amount,freeFingerAmount,thumbAmount);};
 root.userData.configurePose=configure;root.userData.poseProfiles=profiles;root.userData.gripAnchors=anchors;root.userData.contactFrames=frames;root.userData.skeleton=hand.skeleton;
 root.userData.anatomy=Object.freeze({side,forward:Object.freeze([0,0,1]),dorsal:Object.freeze([0,1,0]),thumb:Object.freeze([side,0,0]),thumbLengths:Object.freeze([...thumbLengths]),thumbJointNames:Object.freeze(['CMC abduction','CMC sweep','CMC opposition','MCP flexion','IP flexion'])});
 root.userData.pose();root.updateMatrixWorld(true);return root;
}

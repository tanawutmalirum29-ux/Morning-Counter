import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { activeServiceState } from './simulation.js';

const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
const smooth = v => { v=clamp(v); return v*v*(3-2*v); };
const down = V(0,-1,0), up=V(0,1,0);
const lerp = (a,b,t) => a+(b-a)*t;
const yawToward = (from,to) => Math.atan2(to.x-from.x,to.z-from.z);
const angleMix = (a,b,p) => a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*p;

/** Metres. Every route, chair, actor and dish uses these same coordinates. */
export const CAFE = Object.freeze({
  pan: [-.35,1.005,-.12], grill: [-1,1.005,-.15], board: [.50,.975,-.10],
  plate: [.48,.977,.02], pass: [1.45,.952,-.38], ticket: [-.1,1.47,-.65],
  tables: [[-1.9,.76,-4.25],[1.75,.76,-4.75],[-1.8,.76,-6.9]],
  tableRadius: .60, tableHeight: .76, seatHeight: .49,
  surfaces: {counter:.950,board:.975,table:.760,chairCushion:.5095,plateBottomOffset:-.002},
  seatedOffset: -1.02, openChairOffset: -1.29, standingSeatOffset: -.83,
  pickup: [1.45,0,-.99], serverIdle: [1.45,0,-1.65], order: [-.50,0,-1.00],
  entrance: [-2.95,0,-1.85], room: { left:-3.4,right:3.4,back:-8.5,front:.45 },
  counter: { minX:-2.2,maxX:2.2,minZ:-.65,maxZ:.35,top:.95 },
  actorRadius: .20,
});

const tableVector = index => new THREE.Vector3(...CAFE.tables[clamp(index,0,2)]);
const innerSide = index => CAFE.tables[index][0]<0?1:-1;
export function plateAtTable(index) {
  const p=tableVector(index);p.x+=innerSide(index)*.20;p.y=.762;p.z-=.28;return p;
}
export function chairPosition(index,scoot=1) {
  const p=tableVector(index);p.y=0;p.z+=lerp(CAFE.openChairOffset,CAFE.seatedOffset,smooth(scoot));return p;
}
export function queuePosition(index) { return V(-2.95,0,-1.85-index*.70); }

const curve = points => {
  const result = new THREE.CatmullRomCurve3(points.map(p=>p.isVector3?p.clone():new THREE.Vector3(...p)),false,'centripetal');
  result.arcLengthDivisions=160;result.updateArcLengths();return result;
};
const arrivalRoutes=CAFE.tables.map((_,i)=>curve([queuePosition(i),V(-2.65,0,-1.62),V(-1.65,0,-1.31),new THREE.Vector3(...CAFE.order)]));
const seatRoutes=CAFE.tables.map((t,i)=>{
  const side=innerSide(i),inner=t[0]+side*1.04,z=t[2]+CAFE.standingSeatOffset;
  // Guests and the waiter use separate sides of the central aisle. This is
  // actual metre-space circulation, so concurrent orders never share a rail.
  return curve([new THREE.Vector3(...CAFE.order),V(-.20,0,-1.90),V(-.20,0,t[2]-.30),V(inner,0,z),V(t[0],0,z)]);
});
const servicePoints=CAFE.tables.map((t,i)=>[
  new THREE.Vector3(...CAFE.pickup),new THREE.Vector3(...CAFE.serverIdle),V(.50,0,-2.10),
  V(.50,0,t[2]-.28),V(t[0]+innerSide(i)*.91,0,t[2]-.28),
]);
const serviceRoutes=servicePoints.map(curve);
// Leave the table toward its front before rejoining the service side. Simply
// reversing the delivery bend would meet the next guest at that same corner.
const returnRoutes=CAFE.tables.map((t,i)=>curve([
  servicePoints[i].at(-1),V(t[0]+innerSide(i)*.96,0,t[2]+.26),
  V(.50,0,t[2]+1.05),V(.50,0,-2.10),new THREE.Vector3(...CAFE.serverIdle),
]));

export function routeMetrics() {
  return { arrival:arrivalRoutes.map(r=>r.getLength()), seating:seatRoutes.map(r=>r.getLength()),
    service:serviceRoutes.map(r=>r.getLength()), returning:returnRoutes.map(r=>r.getLength()) };
}
export function sampleRoute(kind,index,progress) {
  const r=({arrival:arrivalRoutes,seating:seatRoutes,service:serviceRoutes,returning:returnRoutes})[kind]?.[index];
  if(!r)throw new Error(`Unknown cafe route: ${kind}/${index}`);
  const p=clamp(progress),position=r.getPointAt(p),tangent=r.getTangentAt(p);
  return {position,tangent,yaw:Math.atan2(tangent.x,tangent.z),distance:r.getLength()*p,length:r.getLength()};
}

/** Clearance for walking bodies; feet can safely extend under a tabletop. */
export function routeClearance(point,{radius=CAFE.actorRadius,chairs=true}={}) {
  let clearance=Math.min(point.x-CAFE.room.left,CAFE.room.right-point.x,point.z-CAFE.room.back)-radius;
  for(let i=0;i<CAFE.tables.length;i++){
    const t=CAFE.tables[i];clearance=Math.min(clearance,Math.hypot(point.x-t[0],point.z-t[2])-CAFE.tableRadius-radius);
    if(chairs){
      const c=chairPosition(i,0),dx=Math.max(Math.abs(point.x-c.x)-.235,0),dz=Math.max(Math.abs(point.z-c.z)-.235,0);
      clearance=Math.min(clearance,Math.hypot(dx,dz)-radius);
    }
  }
  const c=CAFE.counter,dx=Math.max(c.minX-point.x,0,point.x-c.maxX),dz=Math.max(c.minZ-point.z,0,point.z-c.maxZ);
  return Math.min(clearance,Math.hypot(dx,dz)-radius);
}

export function sampleGuestPose(state,index) {
  const order=state.orders?.[index],current=index===state.index,phase=state.phase?.id,p=state.phase?.progress||0;
  const ready=state.status==='ready',time=state.time||0;
  let position=queuePosition(index),yaw=0,sit=0,scoot=0,walk=0,distance=0,seatAge=0;
  if(ready||!order) return {position,yaw,sit,scoot,walk,distance,visible:true,seatAge,ordering:false};
  if(current&&phase==='arrival') {
    const a=sampleRoute('arrival',index,smooth(p));position=a.position;yaw=angleMix(a.yaw,0,smooth((p-.76)/.24));
    walk=smooth(p/.08)*(1-smooth((p-.92)/.08));distance=a.distance;
  } else if(order.acceptedAt===null) {
    if(current){position=new THREE.Vector3(...CAFE.order);yaw=0;}
  } else {
    const leaveAt=order.acceptedAt+2.4,age=time-leaveAt,walkSeconds=seatRoutes[index].getLength()/1.04;
    if(age<=0){position=new THREE.Vector3(...CAFE.order);yaw=0;}
    else if(age<walkSeconds){
      const a=sampleRoute('seating',index,age/walkSeconds);position=a.position;distance=a.distance;
      yaw=angleMix(a.yaw,0,smooth((age/walkSeconds-.82)/.18));walk=smooth(age/.28)*smooth((walkSeconds-age)/.35);
    }else{
      seatAge=age-walkSeconds;const settling=clamp(seatAge/2.6);sit=smooth(settling/.60);scoot=smooth((settling-.60)/.40);
      const table=CAFE.tables[index],z=lerp(table[2]+CAFE.standingSeatOffset,table[2]+CAFE.openChairOffset,sit);
      position=V(table[0],0,z+(CAFE.seatedOffset-CAFE.openChairOffset)*scoot);yaw=0;
    }
  }
  let visible=true;
  if(order.outcome==='expired') {
    // Stand first, then retrace the clear aisle. This continues across order changes.
    const expiredAt=order.expiredAt??state.events?.find(e=>e.type==='order_expired'&&e.orderId===order.id)?.time??order.expiresAt??time;
    const age=Math.max(0,time-expiredAt),departureState={...state,time:expiredAt,orders:state.orders.map((o,i)=>i===index?{...o,outcome:null}:o)};
    const atExpiry=sampleGuestPose(departureState,index),stand=V(CAFE.tables[index][0],0,CAFE.tables[index][2]+CAFE.standingSeatOffset);
    const standSeconds=atExpiry.sit*1.8,startP=clamp((expiredAt-order.acceptedAt-2.4)/(seatRoutes[index].getLength()/1.04));
    if(age<standSeconds){const u=smooth(age/standSeconds);position=atExpiry.position.clone().lerp(stand,u);sit=atExpiry.sit*(1-u);scoot=atExpiry.scoot;walk=0;}
    else{
      const reverse=sampleRoute('seating',index,clamp(startP-(age-standSeconds)/(seatRoutes[index].getLength()/1.05)));
      position=reverse.position;yaw=reverse.yaw+Math.PI;walk=1;sit=0;scoot=atExpiry.scoot;distance=age*1.05;
      const leaving=(age-standSeconds)-startP*seatRoutes[index].getLength()/1.05;
      if(leaving>0){const a=sampleRoute('arrival',index,1-clamp(leaving/(arrivalRoutes[index].getLength()/1.05)));position=a.position;yaw=a.yaw+Math.PI;visible=leaving<arrivalRoutes[index].getLength()/1.05+.2;}
    }
  }
  // The paper remains pinched until the chef's contact event, not until an
  // arbitrary early point in the reach. Opening the fingers and lowering the
  // arm follow the handoff rather than pulling the ticket out of the chef's hand.
  const ordering=current?(phase==='arrival'?smooth((p-.74)/.26):phase==='accept_order'?1-smooth((p-.58)/.42):0):0;
  const paperRelease=current&&phase==='accept_order'?smooth((p-.55)/.035)*(1-smooth((p-.68)/.25)):0;
  return {position,yaw,sit,scoot,walk,distance,visible,seatAge,ordering,paperRelease,lean:.12*ordering,order};
}

const PALM_LOCAL=V(0,-.035,0);
// The gap between the right index pad and thumb pad is 2.4 mm. Paper's local
// +Y points upward and +Z toward the chef; this is its lower-right pinch point.
const TICKET_PINCH=V(-.0225,-.08165,.020775);
const offerRotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.26,-.08,-.13));
function guestOfferArm(pose) {
  const stride=pose.distance*11.6,hipY=lerp(.93,.595,pose.sit)+(pose.walk?Math.sin(stride*2)*.009:0);
  const wrist=V(.225,hipY-.10,Math.sin(stride)*.095*pose.walk+.025).lerp(V(.17,1.23,.54),pose.ordering||0);
  // Lift before crossing the counter edge, and withdraw above it before
  // lowering an opened hand. A straight diagonal return cuts through wood.
  wrist.y+=Math.sin((pose.ordering||0)*Math.PI)*.17;
  const quaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,.05)).slerp(offerRotation,pose.ordering||0);
  // Clear the paper's outside edge in its own plane before uncurling the
  // donor index. A body-axis retreat can push a pad through the tilted page.
  wrist.add(V(.026*(pose.paperRelease||0),0,0).applyQuaternion(quaternion));
  return {wrist,quaternion};
}
export function sampleOrderGrip(state={index:0,status:'running',phase:{id:'accept_order',progress:0},orders:[{acceptedAt:null}]},index=state?.index??0) {
  const pose=sampleGuestPose(state,index),arm=guestOfferArm(pose),rootQ=new THREE.Quaternion().setFromAxisAngle(up,pose.yaw);
  const quaternion=rootQ.clone().multiply(arm.quaternion),wrist=arm.wrist.applyQuaternion(rootQ).add(pose.position);
  const phase=state.phase?.id,p=state.phase?.progress||0;
  const held=index===state.index&&state.status!=='ready'&&(phase==='arrival'||(phase==='accept_order'&&p<.55));
  return {position:TICKET_PINCH.clone().applyQuaternion(quaternion).add(wrist),quaternion,held,
    palm:PALM_LOCAL.clone().applyQuaternion(quaternion).add(wrist)};
}

const serverState = state => state.serviceView?state:Array.isArray(state.services)?activeServiceState(state):state;

export function sampleServerPose(rootState) {
  const state=serverState(rootState)||{status:'ready'};
  const id=state.phase?.id,p=state.phase?.progress||0,index=clamp(state.index||0,0,2),valid=state.currentOrder?.outcome!=='expired';
  let position=new THREE.Vector3(...CAFE.serverIdle),yaw=0,walk=0,distance=0,lean=0,crouch=0;
  if(state.status!=='ready'&&valid) {
    if(id==='server_pickup'){
      position.lerp(new THREE.Vector3(...CAFE.pickup),smooth(p/.42));distance=.66*clamp(p/.42);walk=smooth(p/.10)*(1-smooth((p-.30)/.12));
      const reach=smooth((p-.38)/.14)*(1-smooth((p-.76)/.24));lean=.30*reach;crouch=.035*reach;
    }else if(id==='server_walk'){
      const a=sampleRoute('service',index,clamp((p-.13)/.87));position=a.position;distance=a.distance;walk=smooth((p-.13)/.05)*(1-smooth((p-.95)/.05));
      yaw=angleMix(0,a.yaw,smooth(p/.13));
    }else if(id==='server_reroute'){
      position=new THREE.Vector3(...CAFE.pickup);yaw=0;
    }else if(id==='customer_receive'){
      const a=sampleRoute('service',index,1);position=a.position;yaw=innerSide(index)>0?-Math.PI/2:Math.PI/2;
      const reach=smooth(p/.42)*(1-smooth((p-.58)/.42));lean=.42*reach;crouch=.30*reach;
    }else if(id==='server_return'){
      const a=sampleRoute('returning',index,clamp((p-.12)/.88));position=a.position;distance=a.distance;walk=smooth((p-.12)/.05)*(1-smooth((p-.95)/.05));
      const startYaw=innerSide(index)>0?-Math.PI/2:Math.PI/2;
      yaw=angleMix(startYaw,a.yaw,smooth(p/.12));yaw=angleMix(yaw,0,smooth((p-.88)/.12));
    }else if(id==='cleanup'){
      // Older simulation versions have no explicit return phase.
      const hasReturn=state.events?.some(e=>e.type==='phase_changed'&&e.detail?.next==='server_return'&&e.orderId===state.currentOrder?.id);
      if(!hasReturn&&state.currentOrder?.deliveredAt!=null){
        const elapsed=Math.max(0,(state.time-state.currentOrder.deliveredAt)-.8),a=sampleRoute('returning',index,elapsed/(returnRoutes[index].getLength()/1.15));
        position=a.position;distance=a.distance;walk=elapsed<returnRoutes[index].getLength()/1.15?1:0;yaw=walk?a.yaw:0;
      }
    }
  }
  const plate=position.clone().add(V(0,1.05,.39).applyAxisAngle(up,yaw));
  return {position,yaw,plate,walk,distance,lean,crouch,orderId:state.currentOrder?.id??null};
}

function material(color,roughness=.65,metalness=0) { return new THREE.MeshStandardMaterial({color,roughness,metalness}); }
function mesh(geometry,mat,parent,position=[0,0,0]) { const m=new THREE.Mesh(geometry,mat);m.position.set(...position);m.castShadow=m.receiveShadow=true;parent?.add(m);return m; }
function box(parent,w,h,d,mat,position,r=.015) { return mesh(new RoundedBoxGeometry(w,h,d,3,Math.min(r,w/3,h/3,d/3)),mat,parent,position); }
function cylinder(parent,rt,rb,h,mat,position,segments=20) { return mesh(new THREE.CylinderGeometry(rt,rb,h,segments),mat,parent,position); }
function sphere(parent,r,mat,position,sx=1,sy=1,sz=1) { const m=mesh(new THREE.SphereGeometry(r,16,12),mat,parent,position);m.scale.set(sx,sy,sz);return m; }
function rod(parent,a,b,r,mat){const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),m=cylinder(parent,r,r,av.distanceTo(bv),mat,av.clone().add(bv).multiplyScalar(.5).toArray(),10);m.quaternion.setFromUnitVectors(up,bv.sub(av).normalize());return m;}

function woodTexture() {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const c=canvas.getContext('2d'),data=c.createImageData(256,256);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const i=(y*256+x)*4,grain=Math.sin(y*.47+Math.sin(x*.025)*2.1)+Math.sin(y*2.31+x*.014)*.20;
    const fleck=(Math.sin((x*12.9898+y*78.233))*43758.5453)%1;
    data.data[i]=191+grain*9+fleck*3;data.data[i+1]=151+grain*8+fleck*3;data.data[i+2]=99+grain*5+fleck*3;data.data[i+3]=255;
  }c.putImageData(data,0,0);const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.repeat.set(2,2);map.anisotropy=4;return map;
}
function lettering(text,subtext='',{width=1024,height=256,background='#eae4cd',color='#35523e'}={}) {
  if(typeof document==='undefined')return material(background);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const c=canvas.getContext('2d');
  c.fillStyle=background;c.fillRect(0,0,width,height);c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.font=`500 ${subtext?65:76}px Georgia, serif`;c.fillText(text,width/2,height*(subtext?.40:.52));
  if(subtext){c.font='22px Arial, sans-serif';c.fillText(subtext,width/2,height*.76);}
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshStandardMaterial({map,roughness:.8});
}

function makeChair(mat) {
  const g=new THREE.Group();g.name='Solid oak dining chair';
  box(g,.46,.055,.44,mat,[0,.4625,0],.025);
  const linen=material('#c5c7a6',.98);box(g,.395,.025,.365,linen,[0,.497,-.015],.025);
  for(const x of [-.175,.175])for(const z of [-.17,.17])rod(g,[x,.44,z],[x*1.13,.0015,z*1.13],.019,mat);
  for(const x of [-.175,.175])rod(g,[x,.43,-.175],[x,.91,-.195],.019,mat);
  box(g,.40,.11,.034,mat,[0,.88,-.195],.027);
  for(const x of [-.11,0,.11])rod(g,[x,.55,-.19],[x,.825,-.19],.012,mat);
  return g;
}

function makeMug(mat) {
  const g=new THREE.Group();g.name='Reusable ceramic coffee cup';
  const points=[[.028,0],[.035,.006],[.039,.018],[.043,.074],[.041,.079],[.036,.077],[.034,.015],[.028,.008]].map(([x,y])=>new THREE.Vector2(x,y));
  mesh(new THREE.LatheGeometry(points,28),mat,g);
  const handle=mesh(new THREE.TorusGeometry(.023,.005,8,20,Math.PI*1.8),mat,g,[-.046,.043,0]);handle.rotation.z=Math.PI*.1;
  cylinder(g,.035,.035,.002,material('#503525',.24),[0,.069,0]);return g;
}

function makePlant(group,position,scale,mats) {
  const g=new THREE.Group();g.position.set(...position);g.scale.setScalar(scale);group.add(g);
  cylinder(g,.18,.135,.31,mats.pottery,[0,.155,0],24);cylinder(g,.162,.162,.014,mats.soil,[0,.31,0],20);
  for(let i=0;i<11;i++){
    const a=i*2.399,r=.06+(i%3)*.035,h=.40+(i%4)*.08,end=[Math.cos(a)*r,h,Math.sin(a)*r];
    rod(g,[0,.30,0],end,.004,mats.leaf);
    const leaf=sphere(g,.11,i%2?mats.leaf:mats.leafLight,end,.43,.10,1.5);leaf.rotation.set(.2+i*.1,a,.25);
  }
}

function mergeStatic(group) {
  group.updateMatrixWorld(true);const batches=new Map(),remove=[];
  group.traverse(o=>{
    if(!o.isMesh||Array.isArray(o.material)||o.userData.keepSeparate)return;
    const k=`${o.material.uuid}/${o.castShadow}/${o.receiveShadow}`;if(!batches.has(k))batches.set(k,{material:o.material,cast:o.castShadow,receive:o.receiveShadow,parts:[]});
    let geo=o.geometry.clone();if(geo.index)geo=geo.toNonIndexed();geo.applyMatrix4(o.matrixWorld);batches.get(k).parts.push(geo);remove.push(o);
  });
  for(const o of remove)o.removeFromParent();
  for(const batch of batches.values()){
    const geometry=mergeGeometries(batch.parts,false);batch.parts.forEach(g=>g.dispose());
    if(!geometry)continue;const m=new THREE.Mesh(geometry,batch.material);m.castShadow=batch.cast;m.receiveShadow=batch.receive;m.name='Batched cafe architecture';group.add(m);
  }
}

function createHand(skin,nails,side) {
  const g=new THREE.Group();g.name=side<0?'Left hand':'Right hand';
  // Two draw calls per hand, with continuous finger morphs. A rim grip is not
  // the hanging open hand rotated through a plate; the finger pads curl at its
  // outside edge, while thumb and palm stay above the table surface.
  function build(mode) {
    const pose=new THREE.Group();
    const bead=(r,mat,position,sx=1,sy=1,sz=1)=>{const part=mesh(new THREE.SphereGeometry(r,10,7),mat,pose,position);part.scale.set(sx,sy,sz);return part;};
    box(pose,.062,.068,.025,skin,[0,-.035,0],.012);
    for(let i=0;i<4;i++){
      const lengths=[[.016,.012,.009],[.018,.014,.010],[.017,.013,.010],[.014,.011,.008]][i];
      const angles=mode==='rim'?[.08,1.40,2.05]:mode==='ticket'?(i===0?[.39,1.48,1.94]:[.35,.72,1.18]):[.07,.15,.25];
      let at=V(-.0225+i*.015,-.069,0);const radius=i===3?.0051:.0057;
      for(let j=0;j<3;j++){
        const next=at.clone().add(V(0,-Math.cos(angles[j])*lengths[j],Math.sin(angles[j])*lengths[j]));
        // The index hooks around the paper's side edge. Its pad retains the
        // measured pinch point; the middle joint stays outside the sheet
        // instead of cutting through it on the way back to that pad.
        if(mode==='ticket'&&i===0&&side>0){next.x=-.0225+[.005,.010,0][j];next.z+=[0,.010,-.010][j];}
        rod(pose,at.toArray(),next.toArray(),radius*(1-j*.11),skin);
        bead(radius*(1-j*.11),skin,at.toArray());at=next;
      }
      bead(radius*.84,skin,at.toArray());
      const nail=bead(.0042,nails,at.clone().add(V(0,.0005,.0039)).toArray(),.78,1.10,.22);nail.castShadow=false;
    }
    const thumb=mode==='ticket'?
      [[-side*.034,-.030,.005],[-side*.039,-.050,.010],[-side*.031,-.069,.013],[-side*.0225,-.08165,.014]]:
      mode==='rim'?[[-side*.034,-.030,.005],[-side*.040,-.049,.014],[-side*.032,-.067,.026],[-side*.019,-.079,.034]]:
      [[-side*.034,-.030,.005],[-side*.043,-.046,.010],[-side*.039,-.062,.015],[-side*.029,-.074,.019]];
    for(let j=0;j<3;j++){rod(pose,thumb[j],thumb[j+1],.0077-j*.001,skin);bead(.0077-j*.001,skin,thumb[j]);}
    bead(.006,skin,thumb[3]);
    const nail=bead(.0048,nails,V(...thumb[3]).add(V(-side*.003,.002,-.002)).toArray(),.20,1,.75);nail.castShadow=false;
    mergeStatic(pose);return pose;
  }
  const neutral=build('neutral'),rim=build('rim'),ticket=build('ticket');
  for(let i=0;i<neutral.children.length;i++){
    const m=neutral.children[i],r=rim.children[i],t=ticket.children[i];
    m.geometry.morphAttributes.position=[r.geometry.attributes.position.clone(),t.geometry.attributes.position.clone()];
    m.geometry.morphAttributes.normal=[r.geometry.attributes.normal.clone(),t.geometry.attributes.normal.clone()];
    m.updateMorphTargets();m.name=i?'Fingernails':'Palm and articulated finger pads';g.add(m.clone());
  }
  // clone shares neutral geometry/material; only the temporary alternatives
  // need disposal. Morph data are owned by the final skin/nail geometry.
  for(const pose of [rim,ticket])pose.children.forEach(m=>m.geometry.dispose());
  g.setGrip=(mode,weight=1)=>{for(const m of g.children){m.morphTargetInfluences[0]=mode==='rim'?weight:0;m.morphTargetInfluences[1]=mode==='ticket'?weight:0;}};
  return g;
}

function faceSurface(x,y) {
  const lower=clamp((-y-.025)/.10),width=.112*(1-.18*lower),depth=.112*.98;
  return depth*Math.sqrt(Math.max(.001,1-(x/width)**2-(y/(.112*1.25))**2));
}
function eyeSocket(x,y) {
  return .0045*Math.max(...[-.037,.037].map(cx=>Math.exp(-(((x-cx)/.022)**2+((y-.024)/.016)**2))));
}
function facePatch(cx,cy,width,height,zOffset,material,parent,{almond=false}={}) {
  const points=[cx,cy,faceSurface(cx,cy)-eyeSocket(cx,cy)+zOffset],indices=[],segments=32;
  for(let i=0;i<=segments;i++){
    const a=i/segments*Math.PI*2,x=cx+Math.cos(a)*width,y=cy+Math.sin(a)*height*(almond?Math.abs(Math.sin(a))**.32:1);
    points.push(x,y,faceSurface(x,y)-eyeSocket(x,y)+zOffset);if(i<segments)indices.push(0,i+1,i+2);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  return mesh(geometry,material,parent);
}
function createFace(head,index,isServer,skin,hair) {
  const shape=new THREE.SphereGeometry(.112,36,28),position=shape.attributes.position;
  for(let i=0;i<position.count;i++){
    let x=position.getX(i),y=position.getY(i)*1.25,z=position.getZ(i)*.98;
    x*=1-.18*clamp((-y-.025)/.10);
    if(z>0)z-=eyeSocket(x,y)*clamp(z/.075);
    position.setXYZ(i,x,y,z);
  }
  shape.computeVertexNormals();const skull=mesh(shape,skin,head);skull.name='Sculpted face and jaw';
  const earInner=material(['#aa7561','#c58f72','#855c49','#b7866f'][index],.88);
  for(const side of [-1,1]){
    const ear=sphere(head,.018,skin,[side*.108,-.008,-.004],.56,1.12,.68);ear.name='Ear';
    sphere(head,.009,earInner,[side*.115,-.008,.003],.22,1,.61);
  }
  // The hairline rises above the eyebrows at the front, then descends around
  // the temples and nape. A hemisphere cutoff at eye height hid half the face.
  const vertices=[],indices=[],columns=48,rows=18;
  for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
    const phi=col/columns*Math.PI*2,front=Math.max(0,Math.sin(phi));
    const edge=1.87-.79*front**1.8+(index===0?.045*Math.cos(phi)*front:0),theta=row/rows*edge;
    const r=.1165+(index===2?.0022*Math.sin(phi*9+theta*5)*Math.sin(theta)**2:0);
    vertices.push(-r*Math.cos(phi)*Math.sin(theta),.008+r*1.255*Math.cos(theta),-.007+r*.98*Math.sin(phi)*Math.sin(theta));
    if(row<rows&&col<columns){const a=row*(columns+1)+col,b=a+columns+1;indices.push(a,b,a+1,b,b+1,a+1);}
  }
  const hairGeometry=new THREE.BufferGeometry();hairGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));hairGeometry.setIndex(indices);hairGeometry.computeVertexNormals();
  const cap=mesh(hairGeometry,hair,head);cap.name='Hair cap with open forehead';
  if(index===0){
    const sweep=sphere(head,.072,hair,[-.025,.112,.034],1.19,.41,.83);sweep.rotation.z=-.20;sweep.name='Swept side part';
    const hairHighlight=material('#423326',.98);
    for(let i=0;i<3;i++){const curve=new THREE.QuadraticBezierCurve3(V(-.079+i*.014,.105,.066),V(-.025,.151+i*.002,.047),V(.075,.111,-.008-i*.012));const part=mesh(new THREE.TubeGeometry(curve,16,.0018,4,false),hairHighlight,head);part.name='Combed hair strand';}
  }else if(index===1){
    for(const side of [-1,1]){const lock=sphere(head,.041,hair,[side*.086,-.007,-.051],.62,1.48,.88);lock.rotation.z=side*.12;lock.name='Hair tucked behind ear';}
    sphere(head,.052,hair,[0,.017,-.101],1,.94,.56);
  }else if(index===2){
    cap.userData.style='Short textured crop';hair.roughness=.96;
  }else{
    sphere(head,.049,hair,[0,.034,-.105],1,.86,.63);const bun=sphere(head,.039,hair,[.028,.070,-.123],1,1,.86);bun.name='Tied hair bun';
    const tie=mesh(new THREE.TorusGeometry(.029,.0042,6,24),material('#74846b',.90),head,[.028,.067,-.121]);tie.rotation.x=.4;
  }
  const white=material('#e7dfcc',.78),iris=material(index===1?'#637367':'#534333',.70),pupil=material('#272b25',.74),catchlight=material('#f2efdf',.48);
  const lid=material(['#b5856b','#c89e7e','#8b624e','#be9477'][index],.86),eyes=[];
  for(const side of [-1,1]){
    const cx=side*.037,cy=.024,eye=new THREE.Group();eye.name=side<0?'Left inset eye':'Right inset eye';head.add(eye);
    // Curved almond patches follow the actual socket. No floating eyeball or
    // pupil spheres can peek through the hair or silhouette of the head.
    const sclera=facePatch(cx,cy,.0155,.0064,.00085,white,eye,{almond:true});sclera.name='Recessed eye white';
    facePatch(cx,cy-.0002,.0050,.0054,.00115,iris,eye);facePatch(cx,cy-.0002,.0025,.0032,.00145,pupil,eye);
    facePatch(cx-.0014,cy+.0018,.0011,.0012,.00165,catchlight,eye);
    for(const upper of [true,false]){
      const pts=[];for(let n=0;n<=16;n++){const t=n/16,x=cx+lerp(-.0155,.0155,t),y=cy+(upper?1:-1)*Math.sin(t*Math.PI)**1.32*.0064;pts.push(V(x,y,faceSurface(x,y)-eyeSocket(x,y)+.0013));}
      const eyelid=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),20,upper?.0018:.0011,5,false),upper?lid:skin,eye);eyelid.name=upper?'Upper eyelid':'Lower eyelid';
    }
    const browCurve=new THREE.QuadraticBezierCurve3(V(cx-.017,.047,faceSurface(cx-.017,.047)+.0009),V(cx,.055,faceSurface(cx,.055)+.0011),V(cx+.017,.048,faceSurface(cx+.017,.048)+.0009));
    const brow=mesh(new THREE.TubeGeometry(browCurve,14,.0023,5,false),hair,head);brow.name='Eyebrow below hairline';
    eye.userData.center=[cx,cy];eyes.push(eye);
  }
  const bridge=sphere(head,.010,skin,[0,.006,.108],.73,1.95,.69);bridge.name='Nose bridge';
  const tip=sphere(head,.011,skin,[0,-.013,.117],.96,.72,.82);tip.name='Nose tip';
  for(const side of [-1,1])sphere(head,.0058,skin,[side*.008,-.017,.112],1,.66,.76);
  const lips=material(['#986b58','#ad7d67','#785344','#a57864'][index],.84);
  const smile=new THREE.QuadraticBezierCurve3(V(-.021,-.044,faceSurface(-.021,-.044)+.001),V(0,-.051,.100),V(.021,-.044,faceSurface(.021,-.044)+.001));
  const mouth=mesh(new THREE.TubeGeometry(smile,18,.0017,5,false),lips,head);mouth.name='Soft smile';
  if(index===2)for(const side of [-1,1]){
    const moustache=new THREE.QuadraticBezierCurve3(V(side*.003,-.029,.109),V(side*.014,-.028,.107),V(side*.025,-.036,.100));
    mesh(new THREE.TubeGeometry(moustache,12,.0027,5,false),hair,head);
  }
  return {eyes,skull,cap};
}

function makeLimb(parent,lengthA,lengthB,topRadius,bottomRadius,mat,hand=null) {
  const a=new THREE.Group(),b=new THREE.Group(),end=new THREE.Group();parent.add(a);a.add(b);b.add(end);b.position.y=-lengthA;end.position.y=-lengthB;
  cylinder(a,topRadius,topRadius*.86,lengthA,mat,[0,-lengthA/2,0],14);
  sphere(a,topRadius*.94,mat,[0,0,0]);sphere(b,bottomRadius*1.02,mat,[0,0,0]);
  cylinder(b,bottomRadius,bottomRadius*.76,lengthB,mat,[0,-lengthB/2,0],14);if(hand)end.add(hand);
  return {a,b,end,lengthA,lengthB};
}
function solveJoint(start,end,l1,l2,pole) {
  const delta=end.clone().sub(start),length=clamp(delta.length(),.0001,l1+l2-.0001),direction=delta.normalize();
  const normal=pole.clone().addScaledVector(direction,-pole.dot(direction)).normalize();
  const along=(l1*l1-l2*l2+length*length)/(2*length),height=Math.sqrt(Math.max(0,l1*l1-along*along));
  return start.clone().addScaledVector(direction,along).addScaledVector(normal,height);
}
function poseLimb(limb,start,target,pole,endQuaternion=new THREE.Quaternion()) {
  const joint=solveJoint(start,target,limb.lengthA,limb.lengthB,pole),qa=new THREE.Quaternion().setFromUnitVectors(down,joint.clone().sub(start).normalize()),qb=new THREE.Quaternion().setFromUnitVectors(down,target.clone().sub(joint).normalize());
  limb.a.position.copy(start);limb.a.quaternion.copy(qa);limb.b.quaternion.copy(qa).invert().multiply(qb);limb.end.quaternion.copy(qb).invert().multiply(endQuaternion);
  return joint;
}

function createPerson(index,isServer=false) {
  const root=new THREE.Group();root.name=isServer?'Mara, the server':`Guest ${index+1}`;root.userData.dynamic=true;root.userData.customerId=isServer?null:`customer-${index+1}`;
  const skin=material(['#be9277','#d4ab87','#946b52','#c99f7e'][index],.65),nails=material('#d1ac95',.52),hair=material(['#33291f','#72513b','#282a25','#4b3325'][index],.9);
  const shirt=material(isServer?'#f2ecdb':['#6d8791','#b7a36e','#a46952'][index],.95),pants=material(isServer?'#344d3f':['#4f5a50','#5c6064','#5c5148'][index],.92),shoes=material(isServer?'#463f32':'#4a4137',.73),sole=material('#c8b99c',.8);
  const spine=new THREE.Group();spine.name='Spine';root.add(spine);const hips=box(root,.29,.17,.20,pants,[0,.93,0],.06);hips.name='Pelvis';
  const body=mesh(new THREE.LatheGeometry([[.138,.055],[.150,.10],[.158,.21],[.176,.35],[.194,.425],[.185,.466],[.148,.497],[.078,.520]].map(([x,y])=>new THREE.Vector2(x,y)),32),shirt,spine);body.scale.z=.64;body.name='Tailored shirt';
  cylinder(spine,.050,.061,.10,skin,[0,.55,0],18);
  const collarMat=material(isServer?'#e1d9c6':'#d2c8b3',.9);const collar=mesh(new THREE.TorusGeometry(.060,.012,6,22),collarMat,spine,[0,.515,0]);collar.rotation.x=Math.PI/2;
  const head=new THREE.Group();head.name='Head and expression';head.position.set(0,.65,0);spine.add(head);
  head.scale.fromArray([[1,1,1],[.96,1.025,.97],[1.035,.98,1.01],[.97,1.015,.98]][index]);
  const face=createFace(head,index,isServer,skin,hair);
  if(isServer){
    const apron=material('#365642',.92);box(spine,.30,.40,.018,apron,[0,.25,.117],.045);box(spine,.24,.18,.019,apron,[0,-.02,.116],.025);
    box(spine,.115,.090,.012,material('#48664d',.95),[.04,.20,.131],.009);
    for(const x of [-.09,.09])rod(spine,[x,.48,.071],[x,.32,.12],.010,apron);
    for(const x of [-.083,.083])sphere(spine,.009,material('#ad9367',.40,.45),[x,.342,.134]);
    const badge=box(spine,.055,.020,.007,material('#dfd4ac',.40,.4),[-.078,.34,.139],.003);badge.name='Server name badge';
  }else{
    box(spine,.071,.071,.008,shirt,[-.095,.35,.112],.008);
    const placket=box(spine,.017,.295,.006,shirt,[0,.285,.117],.004);placket.name='Shirt placket';
    for(const y of [.16,.25,.34,.43])sphere(spine,.0034,collarMat,[0,y,.122]);
    for(const side of [-1,1]){const fold=box(spine,.060,.055,.012,shirt,[side*.043,.487,.072],.007);fold.rotation.z=side*.34;fold.rotation.x=.4;}
  }
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=makeLimb(root,.435,.425,.082,.061,pants);const shoe=new THREE.Group();leg.end.add(shoe);
    leg.a.name=side<0?'Left hip':'Right hip';leg.b.name=side<0?'Left knee':'Right knee';leg.end.name=side<0?'Left ankle':'Right ankle';
    box(shoe,.116,.065,.238,shoes,[0,-.034,.063],.027);box(shoe,.119,.014,.244,sole,[0,-.063,.063],.008);
    for(const z of [.033,.058,.083])rod(shoe,[-.032,-.002,z],[.032,-.002,z+.007],.0028,sole);
    legs.push({...leg,side});
    const hand=createHand(skin,nails,side),arm=makeLimb(spine,isServer?.32:.30,isServer?.30:.28,.047,.033,skin,hand);
    arm.a.name=side<0?'Left shoulder':'Right shoulder';arm.b.name=side<0?'Left elbow':'Right elbow';arm.end.name=side<0?'Left wrist':'Right wrist';
    const shoulderCap=sphere(arm.a,.071,shirt,[0,.007,0],1,.76,1);shoulderCap.name='Closed fabric shoulder';
    const sleeve=cylinder(arm.a,.071,.058,.19,shirt,[0,-.070,0],16);sleeve.name='Shirt sleeve';
    const cuff=cylinder(arm.a,.060,.060,.023,collarMat,[0,-.161,0],16);cuff.name='Sleeve cuff';
    arms.push({...arm,side,hand});
  }
  const palms=[new THREE.Vector3(),new THREE.Vector3()];
  function update({position,yaw=0,walk=0,distance=0,sit=0,scoot=0,lean=0,crouch=0,time=0,handTargets=null,ordering=0,paperRelease=0,drinking=false,ticketGrip=0,rimGrip=0}) {
    root.position.copy(position);root.rotation.y=yaw;
    const stride=distance*11.6,hipY=lerp(.93,.595,sit)-crouch+(walk?Math.sin(stride*2)*.009:0);
    hips.position.y=hipY;spine.position.y=hipY;spine.rotation.x=lean+(sit>.98?.025:0);
    head.rotation.x=ordering*.065+(drinking?.10:0)+lean*.08;
    head.rotation.y=Math.sin(time*.33+index)*.035*(1-walk)-ordering*.025;head.rotation.z=Math.sin(time*.41+index)*.009;
    const blinkAge=(time+index*1.31)%4.9,blink=blinkAge<.18?Math.sin(blinkAge/.18*Math.PI)**2:0;
    face.eyes.forEach(eye=>{eye.scale.y=1-.88*blink;eye.position.y=eye.userData.center[1]*(1-eye.scale.y);});
    for(const leg of legs){
      const wave=Math.sin(stride+(leg.side>0?Math.PI:0)),lift=Math.max(0,Math.cos(stride+(leg.side>0?Math.PI:0)))*walk;
      const seatedFoot=lerp(.50,.40,scoot),target=V(leg.side*.108,.070+lift*.065,lerp(wave*.145*walk,seatedFoot,sit));
      poseLimb(leg,V(leg.side*.10,hipY,0),target,V(0,0,1));
    }
    const invRoot=new THREE.Matrix4().compose(root.position,root.quaternion,V(1,1,1)).invert();
    const invSpine=spine.quaternion.clone().invert();
    arms.forEach((arm,i)=>{
      const shoulder=V(arm.side*.215,.43,0);let target;
      let handRotation=new THREE.Quaternion();
      arm.hand.setGrip(isServer?'rim':'ticket',isServer?rimGrip:arm.side>0?ticketGrip:0);
      if(handTargets?.[i]){
        const palm=handTargets[i].clone().applyMatrix4(invRoot);
        if(isServer)handRotation.setFromEuler(new THREE.Euler(0,0,arm.side*.05)).slerp(new THREE.Quaternion().setFromAxisAngle(up,arm.side<0?Math.PI/2:-Math.PI/2),rimGrip);
        else handRotation.setFromEuler(new THREE.Euler(drinking?-.10:0,arm.side<0?-.3:.3,arm.side*.10));
        // Derive the wrist from the actual palm offset, not an approximate arm endpoint.
        const wrist=palm.clone().sub(PALM_LOCAL.clone().applyQuaternion(handRotation));
        target=wrist.sub(spine.position).applyQuaternion(invSpine);
        handRotation.premultiply(invSpine);
      }else if(ordering&&arm.side>0){
        const offer=guestOfferArm({distance,sit,walk,ordering,paperRelease});
        target=offer.wrist.sub(spine.position).applyQuaternion(invSpine);handRotation.copy(offer.quaternion).premultiply(invSpine);
      }else if(sit>.02){target=V(arm.side*.16,lerp(.64,.69,sit)-hipY,lerp(.04,.20,sit)).applyQuaternion(invSpine);handRotation.setFromEuler(new THREE.Euler(-.65,0,-arm.side*.08));}
      else{target=V(arm.side*.225,-.10,Math.sin(stride+(arm.side>0?0:Math.PI))*.095*walk+.025);handRotation.setFromEuler(new THREE.Euler(0,0,arm.side*.05));}
      const pole=V(arm.side*.85,-.35,-.15);poseLimb(arm,shoulder,target,pole,handRotation);
    });
    root.updateMatrixWorld(true);
    arms.forEach((arm,i)=>{palms[i].copy(PALM_LOCAL).applyMatrix4(arm.end.matrixWorld);});
    return palms;
  }
  return {root,update,palms,spine,legs,arms,head};
}

export function createCafeWorld() {
  const group=new THREE.Group();group.name='Morning Counter — spacious cafe';const architecture=new THREE.Group();group.add(architecture);
  const oak=material('#c1a477',.58);oak.map=woodTexture();
  const darkOak=material('#7d6247',.68),sage=material('#9aa58d',.91),deepGreen=material('#405e49',.86),plaster=material('#e8e5d4',.95),brass=material('#b89c62',.34,.70),stone=material('#dbd5c2',.8),black=material('#4c5043',.51,.45),ceramic=material('#efe5ce',.29);
  const mats={oak,darkOak,sage,deepGreen,plaster,brass,stone,black,ceramic,pottery:material('#c2a88e',.9),soil:material('#554a39',1),leaf:material('#496247',.86),leafLight:material('#73815d',.88)};
  box(architecture,6.8,.08,10.5,stone,[0,-.045,-3.2],.008);
  // Long oak boards with deliberately subtle joints, not a flat brown plane.
  for(let i=0;i<18;i++){const plank=box(architecture,.369,.012,10.4,i%3?oak:darkOak,[-3.18+i*.374,-.006,-3.2],.003);if(i%3===0)plank.material=oak;}
  box(architecture,.14,2.8,8.95,plaster,[3.47,1.4,-4.025],.004);box(architecture,6.8,2.8,.14,plaster,[0,1.4,-8.57],.004);
  // Continue the same ceiling above the chef's workspace and overview camera.
  // Dining circulation bounds remain unchanged; this is room architecture only.
  box(architecture,6.8,.10,12.5,plaster,[0,2.85,-2.25],.006);
  // Real openings along the window wall let the sun illuminate the floor.
  box(architecture,.14,1.00,6.4,sage,[-3.47,.5,-5.0],.004);box(architecture,.14,.43,8.95,plaster,[-3.47,2.60,-4.025],.004);
  box(architecture,.14,2.35,1.1,plaster,[-3.47,1.175,-.10],.004);box(architecture,.14,2.35,.45,plaster,[-3.47,1.175,-8.2],.004);
  for(const z of [-2.0,-3.95,-5.9,-7.85])box(architecture,.18,1.44,.085,oak,[-3.41,1.70,z],.004);
  const outside=material('#cad6c5',1);outside.emissive=new THREE.Color('#8d9f88');outside.emissiveIntensity=.26;
  for(const z of [-2.97,-4.92,-6.87]){
    const view=box(architecture,.045,1.36,1.84,outside,[-3.54,1.70,z],.001);view.castShadow=false;view.receiveShadow=false;
    for(const y of [1.02,1.70,2.38])box(architecture,.16,.045,1.94,oak,[-3.39,y,z],.003);
    box(architecture,.16,1.36,.045,oak,[-3.39,1.7,z],.003);
  }
  box(architecture,.30,.065,6.1,oak,[-3.30,1.015,-4.95],.009);
  // Entrance is an open doorway, clear of the guest route.
  for(const z of [-1.64,-.72])box(architecture,.19,2.36,.07,darkOak,[-3.40,1.18,z],.004);
  box(architecture,.19,.08,.99,darkOak,[-3.40,2.35,-1.18],.004);
  const threshold=box(architecture,.25,.018,.92,black,[-3.38,.018,-1.18],.002);
  const wallSign=mesh(new THREE.PlaneGeometry(2.9,.72),lettering('MORNING COUNTER','SLOWLY MADE, WARMLY SERVED'),architecture,[0,2.00,-8.485]);wallSign.castShadow=false;
  box(architecture,3.03,.85,.045,darkOak,[0,2,-8.53],.012);
  for(const x of [-2.6,2.6]){const art=mesh(new THREE.PlaneGeometry(.65,.86),lettering(x<0?'GOOD':'MORNINGS',x<0?'COFFEE & COMPANY':'BREAD & BUTTER',{width:512,height:640,background:'#ded8c3'}),architecture,[x,1.76,-8.48]);art.castShadow=false;}
  for(const x of [-2.75,2.75]){rod(architecture,[x,2.8,-4.85],[x,2.17,-4.85],.008,black);cylinder(architecture,.08,.20,.14,deepGreen,[x,2.10,-4.85],24);cylinder(architecture,.18,.18,.012,material('#ede1ba',.4),[x,2.03,-4.85]);}
  box(architecture,4.4,.055,1.00,oak,[0,.9225,-.15],.024);
  box(architecture,4.31,.83,.90,sage,[0,.485,-.15],.014);
  box(architecture,4.36,.14,.94,darkOak,[0,.07,-.15],.005);
  for(let i=0;i<6;i++){
    const x=-1.81+i*.724;box(architecture,.687,.70,.025,deepGreen,[x,.51,.315],.009);
    box(architecture,.615,.63,.014,sage,[x,.51,.335],.005);rod(architecture,[x-.09,.72,.359],[x+.09,.72,.359],.008,brass);
  }
  for(const x of [-1.95,1.95])rod(architecture,[x,.95,CAFE.ticket[2]],[x,CAFE.ticket[1]+.03,CAFE.ticket[2]],.010,brass);
  rod(architecture,[-1.95,CAFE.ticket[1]+.03,CAFE.ticket[2]],[1.95,CAFE.ticket[1]+.03,CAFE.ticket[2]],.008,brass);
  for(const x of [-.15,.0,.15]){const hook=mesh(new THREE.TorusGeometry(.014,.0024,5,13,Math.PI*1.6),brass,architecture,[x,CAFE.ticket[1]+.009,CAFE.ticket[2]]);hook.rotation.y=Math.PI/2;}
  // Tables are separated by generous aisles; each occupied seat has its own chair.
  const chairs=[],mugs=[],mugHomes=[];
  CAFE.tables.forEach((t,i)=>{
    cylinder(architecture,.60,.60,.045,oak,[t[0],.7375,t[2]],48);
    cylinder(architecture,.055,.073,.68,black,[t[0],.36,t[2]],20);cylinder(architecture,.27,.31,.045,black,[t[0],.0225,t[2]],28);
    const chair=makeChair(oak);chair.position.copy(chairPosition(i,0));chair.userData.dynamicFurniture=true;group.add(chair);chairs.push(chair);
    const napkin=box(architecture,.20,.006,.24,material('#e8e1cc',1),[t[0]+.30,.767,t[2]-.42],.005);napkin.rotation.y=.10;
    for(const x of [t[0]+.27,t[0]+.32]){rod(architecture,[x,.774,t[2]-.50],[x,.774,t[2]-.34],.003,brass);}
    const coaster=cylinder(architecture,.076,.076,.009,ceramic,[t[0]-.28,.765,t[2]-.43],28);
    const home=V(t[0]-.28,.772,t[2]-.43);const mug=makeMug(ceramic);mug.position.copy(home);group.add(mug);mugs.push(mug);mugHomes.push(home);
    cylinder(architecture,.040,.032,.115,mats.pottery,[t[0],.817,t[2]+.25],18);
    for(let n=0;n<3;n++){rod(architecture,[t[0],.86,t[2]+.25],[t[0]+(n-1)*.025,.99+n*.025,t[2]+.25],.002,mats.leaf);sphere(architecture,.025,mats.leafLight,[t[0]+(n-1)*.025,.99+n*.025,t[2]+.25],1,.15,1.8);}
    const number=mesh(new THREE.PlaneGeometry(.08,.05),lettering(`0${i+1}`,'',{width:256,height:160}),architecture,[t[0]+.15,.799,t[2]+.22]);number.rotation.x=-.20;
  });
  makePlant(architecture,[-2.93,0,-7.65],1.10,mats);makePlant(architecture,[2.94,0,-7.75],1.30,mats);makePlant(architecture,[2.95,0,-2.35],.93,mats);
  // A tidy wall shelf and actual ceramic vessels give the deeper room scale.
  for(const y of [1.05,1.55]){
    box(architecture,.30,.045,2.15,oak,[3.22,y,-6.50],.008);
    for(let n=0;n<5;n++){cylinder(architecture,.055,.045,.15,n%2?ceramic:mats.pottery,[3.20,y+.10,-7.28+n*.37],16);}
  }
  mergeStatic(architecture);
  const guests=[0,1,2].map(i=>createPerson(i)),server=createPerson(3,true);guests.forEach(p=>group.add(p.root));group.add(server.root);
  const lastPoses=[];let lastServerPose=null,contactError=0,cupContactError=0;
  function update(state,dt=1/60,options={}) {
    const time=state.time||0;cupContactError=0;
    guests.forEach((person,i)=>{
      const pose=sampleGuestPose(state,i);lastPoses[i]=pose;person.root.visible=pose.visible;
      chairs[i].position.copy(chairPosition(i,pose.scoot));
      const mug=mugs[i],home=mugHomes[i];mug.position.copy(home);mug.rotation.set(0,0,0);
      let handTargets=null,drinking=false,lean=0;
      // The same cup leaves its saucer, touches a hand, is sipped, and returns.
      if(pose.sit>.999&&pose.scoot>.999&&pose.visible&&pose.seatAge>4&&pose.order?.outcome!=='expired'){
        const cycle=(pose.seatAge-4+i*2.1)%18;
        if(cycle<6){
          const reach=smooth(cycle/1.2),lift=smooth((cycle-1.2)/1.0)*(1-smooth((cycle-3.7)/1.1)),withdraw=1-smooth((cycle-4.9)/1.1);
          const sip=pose.position.clone().add(V(-.025,1.10,.19));mug.position.lerp(sip,lift);mug.rotation.x=-.22*lift;
          const handle=V(-.052,.043,0).applyEuler(mug.rotation).add(mug.position),rest=pose.position.clone().add(V(-.16,.69,.20));
          handTargets=[rest.lerp(handle,Math.min(reach,withdraw)),null];drinking=true;lean=.12*reach*withdraw;
        }
      }
      const phase=state.phase?.id,p=state.phase?.progress||0;
      const ticketGrip=i!==state.index?0:phase==='arrival'?1:phase==='accept_order'?1-smooth((p-.58)/.13):0;
      const palms=person.update({...pose,time,handTargets,drinking,lean:lean+(pose.lean||0),ticketGrip});
      if(handTargets?.[0])cupContactError=Math.max(cupContactError,palms[0].distanceTo(handTargets[0]));
    });
    const service=serverState(state),pose=sampleServerPose(state);lastServerPose=pose;
    const id=service?.phase?.id,p=service?.phase?.progress||0;
    const supporting=Boolean(service&&service.status!=='ready'&&service.currentOrder?.outcome!=='expired'&&
      (options.serverCarrying??((id==='server_pickup'&&p>=.52)||['server_walk','server_reroute'].includes(id)||(id==='customer_receive'&&p<.54))));
    // The chef may already be working on a different plate. Support the
    // outgoing service plate, never the current chef's preparation plate.
    let plate=(options.servicePlatePosition??(!Array.isArray(state.services)?options.platePosition:null))?.clone();
    if(!plate){plate=pose.plate.clone();if(id==='server_pickup')plate=new THREE.Vector3(...CAFE.pass).lerp(plate,smooth((p-.76)/.24));if(id==='customer_receive')plate.lerp(plateAtTable(service.index),smooth(p/.54));}
    const across=V(.153,0,0).applyAxisAngle(up,pose.yaw);
    const rimTargets=[-1,1].map(side=>plate.clone().addScaledVector(across,side).add(V(0,.0705,0)));
    const restPalms=[-1,1].map(side=>{
      const stride=pose.distance*11.6,hipY=.93-pose.crouch+(pose.walk?Math.sin(stride*2)*.009:0),spineQ=new THREE.Quaternion().setFromAxisAngle(V(1,0,0),pose.lean);
      const wrist=V(side*.225,-.10,Math.sin(stride+(side>0?0:Math.PI))*.095*pose.walk+.025);
      const restQ=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,side*.05));
      return wrist.add(PALM_LOCAL.clone().applyQuaternion(restQ)).applyQuaternion(spineQ).add(V(0,hipY,0)).applyAxisAngle(up,pose.yaw).add(pose.position);
    });
    let targets=supporting?rimTargets:null,rimGrip=supporting?1:0;
    if(id==='server_pickup'&&p<.52){
      const reach=smooth((p-.28)/.24);rimGrip=smooth((p-.28)/.20);
      targets=restPalms.map((rest,i)=>rest.clone().lerp(rimTargets[i],reach).add(V(0,Math.sin(reach*Math.PI)*.16,0)));
    }else if(id==='customer_receive'&&p>=.54){
      const retreat=smooth((p-.54)/.46);rimGrip=1-smooth((p-.75)/.25);
      targets=restPalms.map((rest,i)=>rimTargets[i].clone().lerp(rest,retreat)
        .add(V(0,Math.sin(retreat*Math.PI)*.12,0)).addScaledVector(across,(i?1:-1)*Math.sin(retreat*Math.PI)*.36));
    }
    const actual=server.update({...pose,time,handTargets:targets,rimGrip});
    contactError=supporting&&targets?Math.max(...targets.map((target,i)=>target.distanceTo(actual[i]))):0;
    group.updateMatrixWorld(true);return {guests:lastPoses,server:pose,serverHandError:contactError,cupHandError:cupContactError};
  }
  function diagnostics(){
    let meshes=0,triangles=0;group.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;}});
    return {roomWidth:6.8,roomDepth:8.95,meshes,triangles,serverHandError:contactError,cupHandError:cupContactError,routes:routeMetrics(),guests:lastPoses,server:lastServerPose};
  }
  return {group,layout:CAFE,guests:guests.map(p=>p.root),server:server.root,chairs,mugs,
    update,serverPose:sampleServerPose,plateAtTable,diagnostics,
    orderHand:state=>sampleOrderGrip(state).palm,orderGrip:sampleOrderGrip,
    dispose(){const geometries=new Set(),materials=new Set();group.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);materials.add(o.material);}});geometries.forEach(g=>g.dispose());materials.forEach(m=>{m.map?.dispose();m.dispose();});},
  };
}

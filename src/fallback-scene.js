import { loadAsset } from './studio.js';
import { Vector3 } from 'three';
import { gameMenu, customerName } from './game-copy.js';
import { CAFE, sampleGuestPose, sampleServerPose, sampleOrderGrip, plateAtTable } from './cafe-world.js';
import { KITCHEN_ANCHORS, oilSweepPoint } from './chef-kitchen.js';
import { computePlatePose } from './scene.js';
import { activeServiceState, serviceStateForOrder } from './simulation.js';
import { sampleTicketPose, TICKET_READING, TICKET_SIZE } from './ticket-motion.js';
import { sampleBasilBundle, BASIL_PLACEMENTS } from './ingredient-motion.js';

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
const lerp=(a,b,p)=>a+(b-a)*smooth(p);
const point=(a,b,p)=>[lerp(a[0],b[0],p),lerp(a[1],b[1],p)];
const ellipse=(c,x,y,rx,ry,fill,stroke)=>{c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};
const round=(c,x,y,w,h,r,fill,stroke)=>{c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};
const arcPoint=(a,b,p,height=0)=>{const v=point(a,b,p);v[1]-=Math.sin(clamp(p)*Math.PI)*height;return v;};
const range=(p,a,b)=>clamp((p-a)/(b-a));
const path=(c,points,fill,stroke)=>{c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};

// Projection is shared with the camera that rendered the static café. Source
// images are fitted without distortion; animation remains in source pixels.
function projection(layout,width,height) {
  const camera=layout.camera;
  if(!camera?.position||!camera?.target)return null;
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((v,n,i)=>v+n*b[i],0);
  const norm=a=>{const n=Math.hypot(...a);return a.map(v=>v/n);};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const forward=norm(sub(camera.target,camera.position)),right=norm(cross(forward,[0,1,0])),up=cross(right,forward);
  const tangent=Math.tan(camera.fov*Math.PI/360),aspect=width/height;
  const project=value=>{const v=sub(value.toArray?value.toArray():value,camera.position),depth=Math.max(.01,dot(v,forward));return[width*(.5+dot(v,right)/(2*depth*tangent*aspect)),height*(.5-dot(v,up)/(2*depth*tangent))];};
  project.radius=(value,r)=>{const a=value.toArray?value.toArray():value,p=project(a),q=project([a[0]+r,a[1],a[2]]);return Math.hypot(q[0]-p[0],q[1]-p[1]);};
  return project;
}

/**
 * Canvas fallback for browsers that cannot create a WebGL context. The same
 * simulation, timers, audio, contacts and recording canvas remain in use.
 * Backgrounds are offline renders of the supplied 3D café, not reference photos.
 */
export class CanvasKitchenScene {
  constructor(){
    this.canvas=document.createElement('canvas');this.canvas.width=720;this.canvas.height=1280;
    this.ctx=this.canvas.getContext('2d',{alpha:false});this.backgrounds={};this.layout={};this.loaded=false;this.mode='canvas';
    this.baseCanvas=document.createElement('canvas');this.lastSize='';this.lastRun=-1;
  }
  async load(){
    try{this.layout=JSON.parse(new TextDecoder().decode(await loadAsset('assets/fallback-layout.json')));}catch{}
    await Promise.all(['portrait','landscape','square'].map(async name=>{
      try{const bytes=await loadAsset(this.layout[name]?.image||`assets/kitchen-${name}.webp`);const blob=new Blob([bytes],{type:'image/webp'});const url=URL.createObjectURL(blob);const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});URL.revokeObjectURL(url);this.backgrounds[name]=img;}catch{}
    }));this.loaded=true;return this;
  }
  resize(w,h,quality='auto'){const scale=Math.min(1,quality==='low'?480/w:1);const width=Math.round(w*scale),height=Math.round(h*scale);if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;this.lastSize='';}}
  diagnostics(){return{loaded:this.loaded,renderer:'Canvas fallback',backgrounds:Object.keys(this.backgrounds),width:this.canvas.width,height:this.canvas.height,frame:this.lastFrame};}
  dispose(){}

  _base(w,h){
    const c=this.baseCanvas.getContext('2d');this.baseCanvas.width=w;this.baseCanvas.height=h;
    const sky=c.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#acb28d');sky.addColorStop(.37,'#d8cda9');sky.addColorStop(1,'#b78c5b');c.fillStyle=sky;c.fillRect(0,0,w,h);
    const wallHeight=h*.42,tile=w/8;
    for(let y=0;y<wallHeight;y+=tile*.72)for(let x=0;x<w;x+=tile){c.fillStyle=`hsl(${89+(Math.sin(x*12+y)*.5+.5)*15} 13% ${48+(Math.sin(x*.47+y*.9)*.5+.5)*13}%)`;round(c,x+1,y+1,tile-3,tile*.72-3,3,c.fillStyle);}
    c.fillStyle='#c6ab7a';c.fillRect(0,h*.05,w*.13,h*.29);c.fillStyle='#f4e5b9';c.fillRect(0,h*.055,w*.11,h*.28);c.fillStyle='#c9ad78';c.fillRect(w*.05,h*.05,w*.012,h*.29);c.fillRect(0,h*.20,w*.12,h*.009);
    for(const x of [.24,.72]){ellipse(c,w*x,h*.33,w*.15,h*.025,'#a88760');path(c,[[w*(x-.09),h*.32],[w*(x-.1),h*.44],[w*(x-.07),h*.44],[w*(x-.065),h*.33]],'#7e674c');path(c,[[w*(x+.09),h*.32],[w*(x+.1),h*.44],[w*(x+.07),h*.44],[w*(x+.065),h*.33]],'#7e674c');this._plant(c,w*x,h*.30,w*.045);}
    c.fillStyle='#9b8c63';c.fillRect(0,h*.40,w,h*.026);c.fillStyle='#68795a';c.fillRect(0,h*.426,w,h*.06);
    for(let x=0;x<w;x+=w*.1){c.strokeStyle='#99a587';c.lineWidth=2;c.strokeRect(x,h*.427,w*.1,h*.058);}
    const wood=c.createLinearGradient(0,h*.48,w,h);wood.addColorStop(0,'#d6b582');wood.addColorStop(.45,'#d5ad78');wood.addColorStop(1,'#aa7b4d');c.fillStyle=wood;c.fillRect(0,h*.486,w,h*.514);
    c.save();c.globalAlpha=.11;for(let i=0;i<700;i++){const y=h*.486+(i/700)*h*.514;c.strokeStyle=i%3?'#805a32':'#fff1be';c.lineWidth=.6+(i%4)*.35;c.beginPath();for(let x=0;x<=w;x+=w/20){const yy=y+Math.sin(x*.011+i*.17)*2;c.lineTo(x,yy);}c.stroke();}c.restore();
    // Morning light through the left window, softly reflected on the worktop.
    const glow=c.createLinearGradient(0,h*.4,w,h);glow.addColorStop(0,'rgba(255,239,183,.30)');glow.addColorStop(1,'rgba(255,239,183,0)');path(c,[[0,h*.48],[w*.16,h*.48],[w*.8,h],[w*.35,h]],glow);
    c.strokeStyle='#b89851';c.lineWidth=w*.014;c.beginPath();c.moveTo(0,h*.39);c.lineTo(w,h*.39);c.stroke();c.strokeStyle='#ead39b';c.lineWidth=w*.004;c.beginPath();c.moveTo(0,h*.387);c.lineTo(w,h*.387);c.stroke();
  }

  _plant(c,x,y,r){round(c,x-r*.5,y,r,r*.65,r*.1,'#d7d5b9');c.strokeStyle='#6a8053';c.lineWidth=r*.09;c.beginPath();c.moveTo(x,y);c.lineTo(x+r*.1,y-r);c.stroke();for(let i=0;i<5;i++){c.save();c.translate(x+Math.sin(i*3)*r*.4,y-i*r*.22);c.rotate(i*1.3);ellipse(c,0,0,r*.26,r*.09,i%2?'#657d47':'#809257');c.restore();}}

  _pan(c,x,y,r,ry){
    c.save();c.shadowColor='#2e281c60';c.shadowBlur=r*.1;c.shadowOffsetY=r*.07;
    round(c,x-r*1.2,y-r*.48,r*2.4,ry*1.8,r*.09,'#8b9286');round(c,x-r*1.08,y-r*.45,r*2.16,ry*1.6,r*.08,'#313b32');c.restore();
    c.strokeStyle='#41473b';c.lineWidth=r*.27;c.lineCap='round';c.beginPath();c.moveTo(x-r*.58,y+ry*.65);c.lineTo(x-r*1.17,y+ry*1.95);c.stroke();c.strokeStyle='#798475';c.lineWidth=r*.08;c.beginPath();c.moveTo(x-r*.58,y+ry*.65);c.lineTo(x-r*1.17,y+ry*1.95);c.stroke();
    ellipse(c,x,y+ry*.12,r,ry,'#30382e');const g=c.createRadialGradient(x-r*.25,y-ry*.2,r*.1,x,y,r);g.addColorStop(0,'#555b49');g.addColorStop(.65,'#30392d');g.addColorStop(1,'#79806a');ellipse(c,x,y,r,ry,g,'#89917b');c.lineWidth=1;
    for(let i=0;i<90;i++){const a=i*2.399,rn=Math.sqrt((i+.5)/90)*r*.95;ellipse(c,x+Math.cos(a)*rn,y+Math.sin(a)*rn*ry/r,r*.004,r*.002,i%3?'#70725b':'#292f26');}
  }
  _plate(c,x,y,r){
    c.save();c.shadowColor='#4d3b2444';c.shadowBlur=r*.12;c.shadowOffsetY=r*.06;ellipse(c,x,y,r,r*.48,'#c8c3a2');c.restore();ellipse(c,x,y-r*.025,r,r*.47,'#f5ebcc','#d7cbab');c.lineWidth=r*.017;ellipse(c,x,y-r*.025,r*.89,r*.41,null,'#7d8862');c.lineWidth=r*.007;ellipse(c,x,y-r*.025,r*.85,r*.385,null,'#84906a');ellipse(c,x,y+r*.015,r*.67,r*.28,'#e4ddbd');
  }
  _toast(c,x,y,r,done=0,flip=0){
    c.save();c.translate(x,y);c.scale(1,Math.max(.15,Math.abs(Math.cos(flip*Math.PI))));c.rotate(-.09);
    const h=r*.78;c.shadowColor='#3c301d50';c.shadowBlur=r*.06;c.shadowOffsetY=r*.08;
    round(c,-r,-h,r*2,h*2,r*.25,`hsl(30 52% ${47-done*16}%)`);c.shadowColor='transparent';round(c,-r*.88,-h*.88,r*1.76,h*1.7,r*.18,`hsl(${39-done*5} ${65-done*12}% ${78-done*22}%)`);
    for(let i=0;i<62;i++){const xx=Math.sin(i*12.31)*r*.81,yy=Math.cos(i*32.44)*h*.8;ellipse(c,xx,yy,r*(.015+i%4*.006),r*.016,`rgba(126,81,34,${.10+done*.18})`);}
    if(done>.25){c.globalAlpha=done*.18;c.strokeStyle='#955a28';c.lineWidth=r*.03;for(let i=0;i<4;i++){c.beginPath();c.moveTo(-r*.6+i*r*.4,-h*.75);c.lineTo(-r*.4+i*r*.4,h*.7);c.stroke();}}
    c.restore();
  }
  _egg(c,x,y,r,done=1){
    c.save();c.translate(x,y);c.scale(1,.67);c.shadowColor='#342d2044';c.shadowBlur=r*.07;c.shadowOffsetY=r*.055;
    c.beginPath();for(let i=0;i<64;i++){const a=i/64*Math.PI*2,rr=r*(1+Math.sin(i*2.9)*.047+Math.sin(i*1.8)*.04);c.lineTo(Math.cos(a)*rr,Math.sin(a)*rr*.8);}c.closePath();c.fillStyle=done>.65?'#d7ad56':'#c5b87b';c.fill();c.shadowColor='transparent';c.save();c.scale(.97,.97);c.fillStyle=`rgba(255,248,214,${.33+clamp(done)*.67})`;c.fill();c.restore();
    const yolk=c.createRadialGradient(-r*.12,-r*.16,r*.02,r*.05,-r*.06,r*.42);yolk.addColorStop(0,'#ffe39a');yolk.addColorStop(.4,'#f7bd42');yolk.addColorStop(1,'#e29a22');ellipse(c,r*.05,-r*.06,r*.39,r*.37,yolk,'#dda73b');ellipse(c,-r*.04,-r*.18,r*.12,r*.054,'#fff1b67a');
    if(done>.5)for(let i=0;i<17;i++){const a=i*3.1,rr=r*(.48+(i%4)*.12);ellipse(c,Math.cos(a)*rr,Math.sin(a)*rr*.69,r*.012,r*.008,'#5f5a38');}c.restore();
  }
  _tomato(c,x,y,r){c.save();c.translate(x,y);c.scale(1,.58);ellipse(c,0,0,r,r,'#bd4931','#a83e2b');ellipse(c,0,0,r*.83,r*.83,'#d86241');for(let i=0;i<6;i++){const a=i/6*Math.PI*2;ellipse(c,Math.cos(a)*r*.55,Math.sin(a)*r*.55,r*.12,r*.08,'#e9bb71');}ellipse(c,0,0,r*.18,r*.18,'#ed9e66');c.restore();}
  _leaf(c,x,y,r,a){c.save();c.translate(x,y);c.rotate(a);const g=c.createLinearGradient(-r,0,r,0);g.addColorStop(0,'#3e653a');g.addColorStop(1,'#8da353');ellipse(c,0,0,r*.45,r,g);c.strokeStyle='#abc176';c.lineWidth=r*.045;c.beginPath();c.moveTo(0,-r*.8);c.lineTo(0,r*.9);c.stroke();c.restore();}
  _hand(c,x,y,r,side=1,pose='grip',server=false){
    c.save();c.translate(x,y);c.rotate(side*(server?-.25:.38));if(server)c.rotate(Math.PI);c.scale(side,1);
    c.shadowColor='#5c412332';c.shadowBlur=r*.12;c.shadowOffsetY=r*.04;
    const skin=c.createLinearGradient(-r*.3,0,r*.5,0);skin.addColorStop(0,'#c48d69');skin.addColorStop(.65,'#ddb18b');skin.addColorStop(1,'#bd835f');
    path(c,[[-r*.28,r*.36],[r*.26,r*.30],[r*.50,r*2.5],[-r*.43,r*2.5]],'#e6ddbd');
    path(c,[[-r*.25,-r*.25],[r*.25,-r*.27],[r*.29,r*.75],[-r*.27,r*.8]],skin);
    round(c,-r*.36,-r*.58,r*.7,r*.95,r*.25,skin);
    for(let i=0;i<4;i++){const fx=-r*.27+i*r*.16;round(c,fx,-r*(pose==='pinch'&&i===0?1.10:.82-i*.03),r*.16,r*(pose==='pinch'&&i===0?.73:.55),r*.08,skin);c.strokeStyle='#b6806044';c.lineWidth=.7;c.beginPath();c.moveTo(fx+r*.02,-r*.35);c.lineTo(fx+r*.11,-r*.38);c.stroke();}
    c.save();c.translate(-r*.31,-r*.2);c.rotate(-.45);round(c,-r*.06,-r*.19,r*.23,r*.53,r*.11,skin);c.restore();
    path(c,[[-r*.33,r*.58],[r*.34,r*.55],[r*.38,r*.83],[-r*.35,r*.86]],'#e8dfbf');c.strokeStyle='#b3ab92';c.lineWidth=1;c.beginPath();c.moveTo(-r*.3,r*.66);c.lineTo(r*.3,r*.63);c.stroke();c.restore();
  }

  _stock(c,name,x,y,r) {
    // Uncooked pantry stock has its own drawing path, separate from plated food.
    c.save();c.translate(x,y);
    if(name==='bread'){
      c.rotate(-.12);round(c,-r,-r*.33,r*2,r*.72,r*.22,'#a67b4c');round(c,-r*.90,-r*.39,r*1.8,r*.62,r*.18,'#ead8aa');
      for(let i=0;i<11;i++)ellipse(c,Math.sin(i*2.7)*r*.70,Math.cos(i*4.1)*r*.19,r*.028,r*.019,'#c5ac7e');
    } else if(name==='egg'){
      const g=c.createRadialGradient(-r*.18,-r*.35,r*.1,0,0,r);g.addColorStop(0,'#f3e7cf');g.addColorStop(1,'#c4aa86');ellipse(c,0,-r*.2,r*.63,r*.85,g);
    } else if(name==='butter'){
      path(c,[[-r,-r*.25],[r*.70,-r*.25],[r,r*.05],[-r*.70,r*.05]],'#f8e2a0');path(c,[[-r*.70,r*.05],[r,r*.05],[r,r*.38],[-r*.70,r*.38]],'#e9c878');
    } else if(name==='cheese'){
      path(c,[[-r,-r*.25],[r*.85,-r*.22],[r,r*.30],[-r*.80,r*.35]],'#f1c25e','#dbad4c');
    } else if(name==='tomato'){
      const g=c.createRadialGradient(-r*.25,-r*.35,r*.1,0,0,r);g.addColorStop(0,'#e67c4d');g.addColorStop(1,'#ac3d2b');ellipse(c,0,-r*.15,r,r*.83,g);for(let i=0;i<5;i++){c.save();c.rotate(i*Math.PI*2/5);path(c,[[0,-r*.82],[r*.13,-r*.50],[0,-r*.31],[-r*.10,-r*.53]],'#65784b');c.restore();}
    } else if(name==='basil')this._leaf(c,0,-r*.1,r,Math.sin(x+y));
    c.restore();
  }
  _bottle(c,name,x,y,r,rotation=0) {
    c.save();c.translate(x,y);c.rotate(rotation);c.shadowColor='#4c40252b';c.shadowBlur=r*.18;c.shadowOffsetY=r*.1;
    const oil=name==='oil',height=oil?r*2.9:r*1.8;
    const g=c.createLinearGradient(-r*.5,0,r*.5,0);g.addColorStop(0,oil?'#6e783c':name==='salt'?'#b6bba8':'#695342');g.addColorStop(.45,oil?'#a3ab60':name==='salt'?'#eee6d0':'#98795c');g.addColorStop(1,oil?'#596333':name==='salt'?'#c1c3ad':'#513e32');
    round(c,-r*.45,-height,r*.9,height,r*.16,g);round(c,-r*.23,-height-r*.30,r*.46,r*.42,r*.06,oil?'#a7a16a':'#778074');c.shadowColor='transparent';
    round(c,-r*.37,-height*.65,r*.74,height*.30,r*.03,'#e9e1bd');c.fillStyle='#46543c';c.textAlign='center';c.textBaseline='middle';c.font=`600 ${r*.24}px sans-serif`;c.fillText(name.toUpperCase(),0,-height*.49,r*.66);c.textBaseline='alphabetic';
    c.strokeStyle='#f9efd744';c.lineWidth=Math.max(.5,r*.07);c.beginPath();c.moveTo(-r*.24,-height*.87);c.lineTo(-r*.24,-height*.70);c.stroke();c.restore();
  }
  _utensil(c,name,x,y,r,rotation=0) {
    c.save();c.translate(x,y);c.rotate(rotation);c.lineCap='round';c.lineWidth=Math.max(.8,r*.14);c.strokeStyle='#728077';
    if(name==='tongs'){
      for(const sign of [-1,1]){c.beginPath();c.moveTo(r*.78,sign*r*.09);c.lineTo(-r*.60,sign*r*.18);c.lineTo(-r*.86,sign*r*.26);c.stroke();}round(c,r*.39,-r*.14,r*.54,r*.28,r*.09,'#8d7654');
    } else if(name==='turner'){
      round(c,-r*.82,-r*.29,r*.65,r*.58,r*.08,'#b1b7a7','#6b776a');for(let i=0;i<4;i++)round(c,-r*.72+i*r*.12,-r*.21,r*.055,r*.42,r*.02,'#526148');round(c,-r*.18,-r*.05,r*.54,r*.10,r*.02,'#a8ae9f');round(c,r*.29,-r*.11,r*.70,r*.22,r*.06,'#8d6840');
    } else {
      path(c,[[-r*.94,r*.18],[-r*.86,-r*.22],[r*.23,-r*.16],[r*.25,r*.16]],'#b6c1b3','#84927f');round(c,r*.22,-r*.14,r*.76,r*.28,r*.07,'#755438');for(const dx of [.4,.73])ellipse(c,r*dx,0,r*.028,r*.028,'#c2b696');
    }c.restore();
  }
  _actor(c,pose,project,index,{server=false,platePosition=null,carrying=false,orderGrip=null}={}) {
    const base=pose.position,sy=Math.sin(pose.yaw),cy=Math.cos(pose.yaw),sit=pose.sit||0,walk=pose.walk||0;
    const hip=.93+(.595-.93)*sit-(pose.crouch||0),stride=(pose.distance||0)*11.6;
    const world=(x,y,z)=>[base.x+x*cy+z*sy,base.y+y,base.z-x*sy+z*cy],at=(x,y,z)=>project(world(x,y,z));
    const scale=Math.max(.35,project.radius(world(0,hip+.65,0),.112)),shirt=server?'#ebe6d5':['#6d8791','#b7a36e','#a46952'][index],skin=['#be9277','#d4ab87','#946b52','#c99f7e'][server?3:index],pants=server?'#344d3f':'#53594f';
    const stroke=(points,color,width)=>{c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.stroke();};
    c.save();
    for(const side of [-1,1]){
      const wave=Math.sin(stride+(side>0?Math.PI:0)),footZ=(1-sit)*wave*.145*walk+sit*.40,footY=.07+Math.max(0,Math.cos(stride+(side>0?Math.PI:0)))*walk*.065;
      const kneeY=hip*.51+footY*.49+sit*.22,kneeZ=footZ*.52+sit*.22;
      stroke([at(side*.10,hip,0),at(side*.105,kneeY,kneeZ),at(side*.108,footY,footZ)],pants,scale*1.03);
      stroke([at(side*.108,footY-.037,footZ-.025),at(side*.108,footY-.037,footZ+.15)],'#514639',scale*.90);
    }
    const lean=pose.lean||0,torsoShift=Math.sin(lean)*.43;
    path(c,[at(-.15,hip+.08,0),at(-.20,hip+.42,torsoShift),at(-.08,hip+.52,torsoShift),at(.08,hip+.52,torsoShift),at(.20,hip+.42,torsoShift),at(.15,hip+.08,0)],shirt);
    if(server){path(c,[at(-.145,hip+.05,.13),at(-.12,hip+.39,.13+torsoShift),at(.12,hip+.39,.13+torsoShift),at(.145,hip+.05,.13)],'#3d604a');stroke([at(-.09,hip+.43,.12+torsoShift),at(-.09,hip+.48,.09+torsoShift)],'#3d604a',scale*.14);}
    for(const side of [-1,1]){
      const shoulder=at(side*.215,hip+.43,torsoShift),elbow=at(side*.26,hip+.17,.02),wrist=!server&&side===1&&orderGrip?project(orderGrip.palm):carrying&&platePosition?project([platePosition.x+side*.105*cy,platePosition.y-.018,platePosition.z-side*.105*sy]):sit>.3?at(side*.16,.69,.20):at(side*.225,hip-.10,Math.sin(stride+(side>0?0:Math.PI))*.095*walk+.025);
      stroke([shoulder,elbow,wrist],skin,scale*.53);stroke([shoulder,[(shoulder[0]+elbow[0])/2,(shoulder[1]+elbow[1])/2]],shirt,scale*.75);ellipse(c,wrist[0],wrist[1],scale*.29,scale*.37,skin);
    }
    const head=at(0,hip+.65,Math.sin(lean)*.61);
    for(const side of [-1,1])ellipse(c,head[0]+side*scale*.93,head[1]+scale*.10,scale*.16,scale*.26,skin);
    ellipse(c,head[0],head[1],scale,scale*1.24,skin);
    // The hairline stays above the brow/eye plane, including profile views.
    ellipse(c,head[0],head[1]-scale*.78,scale*1.02,scale*.53,index===1?'#76543e':'#423629');
    const facing=Math.cos(pose.yaw);
    if(facing>-.35){const shift=Math.sin(pose.yaw)*scale*.30;for(const side of [-1,1]){const ex=head[0]+shift+side*scale*.33;ellipse(c,ex,head[1]-scale*.02,scale*.105,scale*.065,'#eee4d1');ellipse(c,ex,head[1]-scale*.02,scale*.048,scale*.052,'#3d3a31');stroke([[ex-scale*.10,head[1]-scale*.19],[ex+scale*.10,head[1]-scale*.20]],'#6b4e39',Math.max(.4,scale*.04));}stroke([[head[0]+shift,head[1]+scale*.05],[head[0]+shift+scale*.07,head[1]+scale*.24],[head[0]+shift-scale*.02,head[1]+scale*.26]],'#ad7b60',Math.max(.4,scale*.035));stroke([[head[0]+shift-scale*.18,head[1]+scale*.43],[head[0]+shift,head[1]+scale*.47],[head[0]+shift+scale*.18,head[1]+scale*.41]],'#94664f',Math.max(.4,scale*.045));}
    c.restore();return {head,scale,seated:sit>.98,position:base.toArray(),visible:pose.visible!==false};
  }

  render(s,dt=1/60){
    const c=this.ctx,screenW=this.canvas.width,screenH=this.canvas.height,ratio=screenW/screenH,key=ratio<.8?'portrait':ratio>1.3?'landscape':'square';
    const bg=this.backgrounds[key],l=this.layout[key]||{},w=l.width||screenW,h=l.height||screenH,fit=Math.min(screenW/w,screenH/h);
    const project=projection(l,w,h),ref=(name,fb)=>{const q=l.points?.[name]||fb;return[q[0]*w,q[1]*h];};
    const id=s.phase.id,p=s.phase.progress,ready=s.status==='ready',food=s.food,o=s.currentOrder,t=s.time,terminal=o.outcome==='expired';
    const pan=ref('pan',[.42,.66]),plateBase=ref('plate',[.65,.66]),grill=ref('grill',[.27,.66]),ticket=ref('ticket',[.48,.48]);
    const r=(l.panRadius?.[0]||.08)*w,ry=(l.panRadius?.[1]||.026)*h,plateR=(l.plateRadius?.[0]||.075)*w;
    const cookingSurface=o.menu==='egg'?pan:grill;
    const homes={bread:[.14,.58],egg:[.29,.58],butter:[.38,.58],oil:[.47,.58],salt:[.54,.58],pepper:[.59,.58],cheese:[.66,.58],tomato:[.74,.58],basil:[.82,.56],turner:[.55,.73],knife:[.71,.73],tongs:[.20,.73],sparePlates:[.88,.69]};
    const home=name=>ref(name,homes[name]);
    const donorGrip=sampleOrderGrip(s),handoffGrip=sampleOrderGrip({...s,time:s.currentOrder.acceptedAt??s.time,phase:{...s.phase,id:'accept_order',progress:.55}});
    const paper=sampleTicketPose(s,{donorGrip,handoffGrip});
    let zoom=ready?1:key==='portrait'?2.25:key==='square'?1.5:1.1,focusX=.5,focusY=.5;
    // Only the chef's task chooses a camera target. Background deliveries never
    // replace the working shot or move the lens away from the next order.
    const overview=['arrival','accept_order','clip_ticket','read_recipe','serve_plate','server_pickup','server_walk','server_reroute','customer_receive','server_return','cleanup','waiting_service','closing'].includes(id);
    if(overview)zoom=1;
    if(!ready&&id==='read_recipe'){const focus=project?project(TICKET_READING):[w*.49,h*.46];zoom=key==='portrait'?3.2:key==='square'?2.6:2.1;focusX=focus[0]/w;focusY=focus[1]/h;}
    if(!overview&&!ready){let focus=cookingSurface;if(['toast_down','flip_toast','add_cheese'].includes(id))focus=grill;else if(['assemble_cheese','toast_plate','cut_cheese','slice_tomato','assemble_tomato','garnish','lift_plate','wait_for_pass'].includes(id))focus=plateBase;
      const pickup={oil_pan:'oil',butter_pan:'butter',crack_egg:'egg',toast_down:'bread',add_cheese:'cheese',slice_tomato:'tomato'}[id];
      if(pickup){const local=id==='toast_down'&&o.menu==='cheese'&&p>.44?range(p,.44,1):p;focus=point(home(pickup),focus,range(local,.10,.48));}
      focusX=focus[0]/w;focusY=focus[1]/h;}
    if(!ready&&['transfer_egg','toast_plate'].includes(id)){zoom=key==='portrait'?1.45:key==='square'?1.20:1;focusX=(grill[0]+plateBase[0])/2/w;focusY=(pan[1]+plateBase[1])/2/h;}
    if(!ready&&id==='garnish'&&p>.59){zoom=Math.min(zoom,1.8);focusX=(plateBase[0]+home('basil')[0])/2/w;}
    if(!bg){zoom=1;focusX=focusY=.5;}
    if(this.lastRun!==s.run){this.zoom=zoom;this.focusX=focusX;this.focusY=focusY;this.lastRun=s.run;}
    const blend=1-Math.exp(-Math.max(.001,dt)*5);this.zoom=(this.zoom??zoom)+(zoom-(this.zoom??zoom))*blend;this.focusX=(this.focusX??focusX)+(focusX-(this.focusX??focusX))*blend;this.focusY=(this.focusY??focusY)+(focusY-(this.focusY??focusY))*blend;
    const bound=1/(2*this.zoom),safeX=clamp(this.focusX,bound,1-bound),safeY=clamp(this.focusY,bound,1-bound);
    c.fillStyle='#e6dfcc';c.fillRect(0,0,screenW,screenH);c.save();c.translate((screenW-w*fit)/2,(screenH-h*fit)/2);c.scale(fit,fit);c.beginPath();c.rect(0,0,w,h);c.clip();
    c.translate(w/2-safeX*w*this.zoom,h/2-safeY*h*this.zoom);c.scale(this.zoom,this.zoom);
    if(bg)c.drawImage(bg,0,0,w,h);else{if(this.lastSize!==`${w},${h}`){this._base(w,h);this.lastSize=`${w},${h}`;}c.drawImage(this.baseCanvas,0,0);}
    const world={serverPose:sampleServerPose,plateAtTable},service=activeServiceState(s),currentService=serviceStateForOrder(s,s.index);
    const sharedPlate=computePlatePose(currentService||s,world),servicePlate=service?computePlatePose(service,world):null,serverPose=sampleServerPose(s);
    const tablePoint=i=>project?project(plateAtTable(i)):ref(`table${i+1}`,[[.26,.35],[.75,.33],[.31,.24]][i]);
    const tableRadius=i=>project?project.radius(plateAtTable(i),.129):w*.026;
    this.lastFrame={schemaVersion:l.schemaVersion||1,zoom:this.zoom,fit,camera:{focusX:safeX,focusY:safeY},guests:[],inventory:[],tools:[],plates:[],breads:[],herbs:[],ticket:null,oilStream:false,oilTarget:null,seasoning:false,
      service:service?{orderId:service.currentOrder.id,phase:service.phase.id,carrying:servicePlate.serverCarrying}:null};
    // The fallback samples the same collision-checked routes and seated joint
    // states as WebGL. A customer's logical order status never teleports them.
    const actors=s.customers.map((_,i)=>({pose:sampleGuestPose(s,i),index:i,server:false}));actors.push({pose:serverPose,index:3,server:true});
    actors.sort((a,b)=>a.pose.position.z-b.pose.position.z);
    for(const actor of actors){
      const {pose,index,server}=actor;if(pose.visible===false)continue;
      if(project){
        // A single foreground cutoff cannot reopen the overlap between two
        // occluders, as an even-odd counter/table mask can. Keep upper bodies
        // visible while the already-rendered worktop hides everything below.
        let cutoff=h*2;const counter=CAFE.counter;
        if(pose.position.z<counter.minZ&&pose.position.x>=counter.minX-.24&&pose.position.x<=counter.maxX+.24){cutoff=project([pose.position.x,counter.top,counter.minZ])[1];}
        if(!server&&(pose.sit||0)>.05){const table=CAFE.tables[index];cutoff=Math.min(cutoff,project([table[0],table[1],table[2]-CAFE.tableRadius])[1]);}
        c.save();c.beginPath();c.rect(-w,-h,w*3,Math.max(0,h+cutoff));c.clip();
        const detail=this._actor(c,pose,project,index,{server,platePosition:servicePlate?.position,carrying:server&&Boolean(servicePlate?.serverCarrying),orderGrip:!server&&index===s.index&&['arrival','accept_order'].includes(id)?donorGrip:null});c.restore();if(!server)this.lastFrame.guests[index]=detail;
      }else if(!server){
        // Legacy or missing layout: seated customers only appear after settling.
        const seat=ref(`seat${index+1}`,[[.26,.29],[.75,.27],[.31,.19]][index]);
        if(pose.sit>.98){const fallbackProject=xyz=>[seat[0]+(xyz[0]-pose.position.x)*w*.035,seat[1]-(xyz[1]-1.245)*h*.06];fallbackProject.radius=(_,rr)=>rr*w*.035;this.lastFrame.guests[index]=this._actor(c,pose,fallbackProject,index);}
      }
    }
    if(!bg)this._pan(c,...pan,r,ry);
    const delivered=order=>order.status==='delivered'||order.food?.plateLocation==='customer'||(order.index===s.index&&food.plateLocation==='customer');
    const completedDish=(order,center,radius,owner='customer')=>{
      const served=order.finalFood||order.food,doneness=index=>clamp(served.toasts[index].sides.reduce((sum,value)=>sum+value,0)/2);
      this._plate(c,...center,radius);this._toast(c,center[0],center[1]-radius*.025,radius*.46,doneness(0));
      if(order.menu==='egg')this._egg(c,center[0],center[1]-radius*.045,radius*.43,served.eggDoneness);
      else if(order.menu==='cheese'){round(c,center[0]-radius*.39,center[1]-radius*.07,radius*.78,radius*.16,radius*.025,'#ebbe59');this._toast(c,center[0],center[1]-radius*.11,radius*.46,doneness(1));}
      else{for(let i=0;i<served.tomatoCuts;i++)this._tomato(c,center[0]+(i%2-.5)*radius*.36,center[1]+(Math.floor(i/2)-1)*radius*.12,radius*.18);for(let i=0;i<served.basilLeaves;i++)this._leaf(c,center[0]+(i-1)*radius*.17,center[1],radius*.14,i*2);}
      this.lastFrame.plates.push({id:order.plateId,owner,table:owner==='customer'?order.table:null,position:center,radius});
    };
    s.orders.forEach((order,i)=>{
      const view=serviceStateForOrder(s,i);
      if(delivered(order)){completedDish(order,tablePoint(i),tableRadius(i));return;}
      if(!view)return;
      const outgoing=computePlatePose(view,world),phase=view.phase.id,progress=view.phase.progress;
      let center=project?project(outgoing.position):home('sparePlates'),radius=project?project.radius(outgoing.position,.129):plateR;
      if(!project&&['server_walk','customer_receive','server_return','service_complete'].includes(phase)){
        center=point(home('sparePlates'),tablePoint(i),phase==='server_walk'?progress:1);
        radius=lerp(plateR,tableRadius(i),phase==='server_walk'?progress:1);
      }
      completedDish(order,center,radius,view.food.plateLocation);
      if(!project&&outgoing.serverCarrying){this._hand(c,center[0]-radius*.8,center[1],r*.30,-1,'plate',true);this._hand(c,center[0]+radius*.8,center[1],r*.30,1,'plate',true);}
    });
    let dish=project?project(sharedPlate.position):[...plateBase],dishR=project?project.radius(sharedPlate.position,.129):plateR;
    if(!project){const pass=home('sparePlates');if(['lift_plate','serve_plate'].includes(id))dish=arcPoint(plateBase,pass,id==='lift_plate'?0:range(p,0,.68),h*.025);if(['server_pickup','server_reroute'].includes(id))dish=pass;if(id==='server_walk')dish=point(pass,tablePoint(s.index),p);if(id==='customer_receive'){dish=tablePoint(s.index);dishR=tableRadius(s.index);}}
    // Cleaning the dish takes 2.2 seconds; the longer failure phase also waits
    // for the guest to leave. Keep the discard complete when a background
    // service extends the shift, even though waiting_service.progress is zero.
    const discardElapsed=terminal?(o.expiredAt!=null?Math.max(0,t-o.expiredAt):id==='cleanup'?(s.phase.elapsed||0):2.2):0;
    const discardProgress=clamp(discardElapsed/2.2),discardVisible=!terminal||discardProgress<.72;
    if(terminal){
      const amount=smooth(range(discardProgress,.10,.65));
      if(project){const position=sharedPlate.position.clone().lerp({x:1.88,y:.96,z:.20},amount);position.y+=Math.sin(amount*Math.PI)*.08;dish=project(position);dishR=project.radius(position,.129);}
      else{dish=[plateBase[0]+(w*.94-plateBase[0])*amount,plateBase[1]+(h*.75-plateBase[1])*amount-Math.sin(amount*Math.PI)*r*.55];}
    }
    const currentDelivered=delivered(o);
    if(!currentDelivered&&!currentService&&discardVisible){
      if(terminal&&food.plated)completedDish(o,dish,dishR,'discard');
      else{this._plate(c,...dish,dishR);this.lastFrame.plates.push({id:o.plateId,owner:terminal?'discard':food.plateLocation,table:null,position:dish,radius:dishR});}
    }
    if(l.points?.sparePlates){for(let i=s.index+1;i<s.orders.length;i++){const q=home('sparePlates'),pr=project?project.radius(KITCHEN_ANCHORS.sparePlates,.129):plateR*.85;this._plate(c,q[0],q[1]-(s.orders.length-1-i)*r*.045,pr);this.lastFrame.plates.push({id:s.orders[i].plateId,owner:'stack',table:null,position:q,radius:pr});}}
    if(!ready&&!terminal&&!currentDelivered&&!currentService&&['lift_plate','serve_plate'].includes(id)&&!(id==='serve_plate'&&p>.86)){this._hand(c,dish[0]-dishR*.85,dish[1]+dishR*.09,r*.32,-1,'plate');this._hand(c,dish[0]+dishR*.85,dish[1]+dishR*.09,r*.32,1,'plate');}
    if(!project&&!currentService&&sharedPlate.serverCarrying){this._hand(c,dish[0]-dishR*.8,dish[1],r*.30,-1,'plate',true);this._hand(c,dish[0]+dishR*.8,dish[1],r*.30,1,'plate',true);}

    // Four slices, three butter portions and one of each fresh ingredient are
    // allocated to the shift. The item leaves its own home when picked up.
    const active=!ready&&!terminal&&!currentDelivered&&!currentService;
    const breadBefore=s.index===0?0:s.index===1?1:3;
    const picked=(order,index)=>order.food.toasts[index].location!=='basket'||(!ready&&order.index===s.index&&id==='toast_down'&&p>=(order.menu==='cheese'?(index===0?.12:.56):.16));
    const breadHomes=Array.from({length:4},(_,i)=>project?project([KITCHEN_ANCHORS.bread[0]+(i%2?1:-1)*.018,KITCHEN_ANCHORS.bread[1]+(3-i)*.023,KITCHEN_ANCHORS.bread[2]]):[home('bread')[0]+(i%2-.5)*r*.08,home('bread')[1]-(3-i)*r*.10]);
    const recordStock=(name,id,pos,size)=>{this._stock(c,name,...pos,size);this.lastFrame.inventory.push({name,id,position:pos});};
    for(let i=0;i<4;i++){const order=s.orders[i===0?0:i<3?1:2],slice=i===2?1:0;if(!order||!picked(order,slice))recordStock('bread',`bread-${i}`,breadHomes[i],project?project.radius(KITCHEN_ANCHORS.bread,.0555):r*.40);}
    const currentButterTaken=!ready&&(food.butterFilm>0||food.butter>0||(id==='butter_pan'&&p>=.18)||food.toastLocation!=='board');
    for(let i=s.index+(currentButterTaken?1:0);i<3;i++){const q=home('butter');q[0]+=(i-1)*r*.23;recordStock('butter',`butter-${i}`,q,r*.105);}
    const eggTaken=s.index>0||(!ready&&o.menu==='egg'&&(food.eggLocation!=='none'||(id==='crack_egg'&&p>=.17)));
    if(!eggTaken)recordStock('egg','whole-egg',home('egg'),r*.15);
    const shellsReturned=s.index>0||(!ready&&o.menu==='egg'&&food.eggLocation!=='none'&&(id!=='crack_egg'||p>=.86));
    if(shellsReturned&&l.points?.shells){const q=ref('shells',[.37,.61]);for(const side of [-1,1])ellipse(c,q[0]+side*r*.10,q[1],r*.12,r*.07,'#dfc5a3','#bda382');}
    if(s.index<1||(s.index===1&&!food.cheeseAdded&&!(id==='add_cheese'&&p>=.20)))recordStock('cheese','cheddar',home('cheese'),r*.31);
    if(s.index<2||(!food.tomatoTaken&&!(id==='slice_tomato'&&p>=.18)))recordStock('tomato','whole-tomato',home('tomato'),r*.23);
    const basilPicked=o.menu==='tomato'&&(food.basilPicked||(!ready&&id==='garnish'&&p>=.65));
    if(!basilPicked)for(let i=0;i<3;i++){
      const q=project?project([KITCHEN_ANCHORS.basil[0]+(i-1)*.024,KITCHEN_ANCHORS.basil[1]+.015+i*.012,KITCHEN_ANCHORS.basil[2]+(i%2)*.020]):[home('basil')[0]+(i-1)*r*.12,home('basil')[1]-i*r*.09];
      const leafR=(project?project.radius(sharedPlate.position,.0555):plateR*.43)*.35;
      this._leaf(c,...q,leafR,i*1.7);this.lastFrame.inventory.push({name:'basil',id:`basil-${i}`,position:q});
    }

    // Each persistent bottle is either at its shelf position or in the hand;
    // there is never a spare copy left behind while a stream comes from it.
    const oilCenter=KITCHEN_ANCHORS[o.menu==='egg'?'pan':'grill'],oilWorldTarget=oilSweepPoint(o.menu,p).add(new Vector3(0,.0002,0)).toArray();
    const oilTarget=project?project(oilWorldTarget):[cookingSurface[0]+(oilWorldTarget[0]-oilCenter[0])*r/.15,cookingSurface[1]+(oilWorldTarget[2]-oilCenter[2])*ry/.15];
    for(const name of ['oil','salt','pepper']){
      const source=home(name),bottleR=project?project.radius(KITCHEN_ANCHORS[name],name==='oil'?.060:.045):r*(name==='oil'?.42:.32);
      let pos=source,amount=0,angle=0,held=false,stream=false;
      if(active&&name==='oil'&&id==='oil_pan'){
        amount=p<.17?0:p<.42?range(p,.17,.42):p<.68?1:1-range(p,.68,.90);
        pos=arcPoint(source,[oilTarget[0]-bottleR*2.0,oilTarget[1]-ry*.80],amount,r*.48);angle=1.12*smooth(amount);held=p>=.17&&p<.90;stream=p>=.46&&p<=.66;
      }else if(active&&id==='garnish'&&((name==='salt'&&p>=.12&&p<.37)||(name==='pepper'&&p>=.40&&p<.58))){
        const take=name==='salt'?.12:.40,over=name==='salt'?.23:.46,back=name==='salt'?.30:.50,returned=name==='salt'?.37:.58;
        amount=p<over?range(p,take,over):p<back?1:1-range(p,back,returned);
        pos=arcPoint(source,[dish[0]+(name==='salt'?-1:1)*dishR*.22,dish[1]-dishR*.42],amount,r*.22);angle=.18*smooth(amount)+Math.sin(t*16)*.11*smooth(amount);held=true;stream=name==='salt'?p>=.235&&p<=.31:p>=.46&&p<=.515;
      }
      this._bottle(c,name,...pos,bottleR,angle);this.lastFrame.tools.push({name,owner:held?'chef':'counter',position:pos});
      if(held){this._hand(c,pos[0]+bottleR*.52,pos[1]-bottleR*.5,r*.32,1,'grip');}
      if(stream){
        if(name==='oil'){const spout=[pos[0]+Math.sin(angle)*bottleR*3.2,pos[1]-Math.cos(angle)*bottleR*3.2],fall=range(p,.46,.52),end=spout.map((value,i)=>value+(oilTarget[i]-value)*fall);c.strokeStyle='#cdb866cc';c.lineWidth=Math.max(1,r*.025);c.beginPath();c.moveTo(...spout);c.lineTo(...end);c.stroke();this.lastFrame.oilStream=true;this.lastFrame.oilTarget=end;this.lastFrame.oilWorldTarget=oilWorldTarget;this.lastFrame.oilContact=p>=.52;}
        else{for(let i=0;i<12;i++){const q=(t*3+i*.083)%1;ellipse(c,pos[0]+Math.sin(i*6.7)*dishR*.19,pos[1]+q*(dish[1]-pos[1]),Math.max(.45,r*.009),Math.max(.45,r*.009),name==='salt'?'#f7f1d4':'#4b4434');}this.lastFrame.seasoning=true;}
      }
    }
    if(active&&food.oilFilm>0){
      const spread=id==='oil_pan'?.15+.85*smooth(range(p,.52,.72)):1;
      if(o.menu!=='egg'&&project){path(c,[[-.139,-.111],[.139,-.111],[.139,.111],[-.139,.111]].map(([x,z])=>project([oilCenter[0]+x*spread,oilCenter[1]+.0003,oilCenter[2]+z])),'#c6a94d21');}
      else ellipse(c,cookingSurface[0],cookingSurface[1],r*.75*spread,ry*.75*spread,'#c6a94d21');
    }

    const paired=o.menu==='cheese',toastR=project?project.radius(sharedPlate.position,.0555):plateR*.43;
    const slots=paired?[-.064,.064].map(x=>project?project([KITCHEN_ANCHORS.grill[0]+x,KITCHEN_ANCHORS.grill[1],KITCHEN_ANCHORS.grill[2]]):[grill[0]+x/.0555*toastR,grill[1]]):[grill];
    const staging=project?project(KITCHEN_ANCHORS.toastStaging||[.725,.9755,-.10]):[plateBase[0]+plateR*1.72,plateBase[1]-plateR*.45];
    const toastPoints=food.toasts.map((slice,i)=>{
      const source=breadHomes[breadBefore+i],slot=slots[i],destination=i===1?staging:dish;
      let pos=slice.location==='basket'?source:slice.location==='grill'?slot:slice.location==='board'?staging:slice.location==='plate'?dish:slot,flip=0;
      if(paired&&food.cheeseAssembled&&i===1)pos=[dish[0]+(food.cheeseCut?toastR*.20:0),dish[1]-toastR*.23];
      if(id==='toast_down')pos=arcPoint(source,slot,range(p,paired?(i===0?.12:.56):.16,paired?(i===0?.34:.78):.60),r*.60);
      if(id==='flip_toast'){
        const lift=paired?(i===0?.16:.62):.30,land=paired?(i===0?.32:.78):.57;
        flip=range(p,lift,land);pos=[slot[0],slot[1]-Math.sin(flip*Math.PI)*r*.62];
      }
      if(id==='toast_plate')pos=arcPoint(slot,destination,range(p,paired?(i===0?.18:.62):.34,paired?(i===0?.38:.84):.78),r*.70);
      if(id==='assemble_cheese'&&i===1)pos=arcPoint(staging,[dish[0],dish[1]-toastR*.23],range(p,.18,.78),r*.54);
      return {pos,flip};
    });
    const toast=toastPoints[0].pos;
    if(active){
      food.toasts.forEach((slice,i)=>{
        if(!picked(o,i))return;
        const {pos,flip}=toastPoints[i],done=clamp((slice.sides[0]+slice.sides[1])/2);
        this._toast(c,...pos,toastR,done,flip);
        this.lastFrame.breads.push({id:`bread-${breadBefore+i}`,slice:i,position:[...pos],side:slice.side,owner:slice.location,slot:slice.location==='grill'?i:null,radius:toastR});
        if(paired&&i===0&&food.cheeseAdded)round(c,pos[0]-toastR*.91,pos[1]-toastR*.30,toastR*1.82,toastR*.85,toastR*.11,'#e5b64c');
      });
      if(paired&&food.cheeseCut&&id==='cut_cheese'&&p>.65&&p<.87){c.strokeStyle='#e6b847';c.lineWidth=toastR*.04;for(let i=0;i<3;i++){c.beginPath();c.moveTo(toast[0]-toastR*.15,toast[1]+i*toastR*.13);c.lineTo(toast[0]+toastR*.2,toast[1]+i*toastR*.13);c.stroke();}}
      if(o.menu==='tomato'){for(let i=0;i<food.tomatoCuts;i++){const source=[plateBase[0]+plateR*.35,plateBase[1]-plateR*.62+i*plateR*.025],destination=[toast[0]+(i%2-.5)*toastR*.9,toast[1]+(Math.floor(i/2)-1)*toastR*.35],q=food.tomatoPlated?1:id==='assemble_tomato'?range(p,.07+i*.135,.185+i*.135):0;this._tomato(c,...arcPoint(source,destination,q,r*.35),toastR*.48);}}
    }
    if(active&&id==='add_cheese'&&p>=.20&&p<.66){const q=arcPoint(home('cheese'),toast,range(p,.20,.66),r*.42);this._stock(c,'cheese',...q,toastR*.86);this._hand(c,q[0]+r*.17,q[1]+r*.07,r*.32,1,'pinch');}
    const butterFloor=oilCenter[1]+(o.menu==='egg'?-.003:0),butterLanding=project?project([oilCenter[0]-.020,butterFloor+.009*Math.max(.04,food.butter||1),oilCenter[2]+.010]):[cookingSurface[0]-r*.12,cookingSurface[1]];
    const butterRelease=project?project([oilCenter[0]-.020,butterFloor+.084,oilCenter[2]+.010]):[butterLanding[0],butterLanding[1]-r*.50];
    if(active&&id==='butter_pan'&&p>=.18&&p<.94){
      const source=project?project([KITCHEN_ANCHORS.butter[0]+(s.index-1)*.037,KITCHEN_ANCHORS.butter[1],KITCHEN_ANCHORS.butter[2]]):home('butter');
      const q=p<.50?arcPoint(source,butterRelease,range(p,.18,.50),r*.42):butterRelease.map((value,i)=>value+(butterLanding[i]-value)*range(p,.50,.58)**2);
      if(p<.58)this._stock(c,'butter',...q,r*.105);
      const hand=p<.50?q:point(butterRelease,[butterRelease[0]+r*.8,butterRelease[1]+r*.9],range(p,.50,.94));
      this._hand(c,hand[0]+r*.20,hand[1]+r*.12,r*.28,1,'pinch');
    }
    if(active&&food.butter>0)this._stock(c,'butter',...butterLanding,r*.105*Math.sqrt(food.butter));
    if(active&&id==='crack_egg'){
      const crack=[pan[0],pan[1]-ry*1.7],rim=[pan[0]-r*.72,pan[1]-ry*.36];
      if(p<.17){const reach=arcPoint([home('egg')[0]+r*.16,h*1.12],[home('egg')[0]+r*.16,home('egg')[1]+r*.06],range(p,0,.17),r*.12);this._hand(c,...reach,r*.32,1,'pinch');}
      if(p>=.17&&p<.38){
        const q=p<.32?arcPoint(home('egg'),[rim[0],rim[1]-r*.15],range(p,.17,.32),r*.25):[rim[0],rim[1]-r*.15*(1-smooth(range(p,.32,.38)))];
        this._stock(c,'egg',...q,r*.15);this._hand(c,q[0]+r*.16,q[1]+r*.06,r*.32,1,'pinch');
      }
      if(p>=.38&&p<1){
        const center=point(rim,crack,range(p,.38,.49)),split=smooth(range(p,.41,.68))*r*.27;
        const discard=range(p,.68,.86),shellHome=ref('shells',[.37,.61]);
        for(const side of [-1,1]){
          const shell=arcPoint([center[0]+side*split,center[1]],[shellHome[0]+side*r*.10,shellHome[1]],discard,r*.25);
          if(p<.86)ellipse(c,...shell,r*.12,r*.16,'#dfc5a3','#bda382');
          const hand=point([shell[0]+side*r*.12,shell[1]+r*.10],[shell[0]+side*r*.24,h*1.12],range(p,.86,1));this._hand(c,...hand,r*.32,side,'pinch');
        }
      }
      if(p>=.57&&p<.62){const q=point(crack,pan,range(p,.57,.62));this._egg(c,...q,r*.41*(.35+.65*range(p,.57,.62)),0);}
    }
    let egg=[...pan];
    if(food.eggLocation==='toast')egg=dish;
    if(id==='transfer_egg'){const q=range(p,(53-1)/24/5.5,(104-1)/24/5.5);egg=arcPoint(pan,dish,q,r*.75);}
    if(active&&o.menu==='egg'&&food.eggLocation!=='none')this._egg(c,...egg,food.eggLocation==='toast'?toastR*.96:r*.41,food.eggDoneness);
    if(active&&id==='slice_tomato'&&p>=.18&&food.tomatoCuts<6){const q=arcPoint(home('tomato'),[plateBase[0]+plateR*.35,plateBase[1]-plateR*.58],range(p,.18,.30),r*.40);this._stock(c,'tomato',...q,r*.23*(1-food.tomatoCuts*.09));}
    if(active&&id==='toast_down'){
      const index=paired&&p>=.44?1:0,take=paired?(index===0?.12:.56):.16,land=paired?(index===0?.34:.78):.60,q=toastPoints[index].pos;
      if(p>=take-.08&&p<land+.12){const away=smooth(range(p,land,land+.12));this._hand(c,q[0]+toastR*.95+away*r*.38,q[1]+toastR*.20+away*r*.62,r*.28,1,'pinch');}
    }
    if(active&&id==='assemble_tomato'&&p>=.16&&p<.90)this._hand(c,toast[0]+plateR*.45,toast[1]+plateR*.12,r*.32,1,'pinch');
    if(active&&o.menu==='tomato'){
      const bundle=sampleBasilBundle(id==='garnish'?p:basilPicked?1:0,sharedPlate.position,KITCHEN_ANCHORS.basil);
      const leafPoint=world=>project?project(world):[dish[0]+(world[0]-sharedPlate.position.x)*r/.15,dish[1]-(world[1]-sharedPlate.position.y)*r/.15+(world[2]-sharedPlate.position.z)*ry/.15];
      if(basilPicked)bundle.positions.forEach((world,i)=>{
        const q=leafPoint(world),rotation=id==='garnish'?i*(1.7+.1*smooth(range(p,.65,BASIL_PLACEMENTS[i]))):i*1.8;this._leaf(c,...q,toastR*.35,rotation);
        this.lastFrame.herbs.push({id:`basil-${i}`,owner:i<food.basilLeaves?'plate':'chef',position:q,worldPosition:world});
      });
      if(id==='garnish'&&p>=.58&&p<.995){
        const contact=leafPoint(bundle.handContact),source=leafPoint(sampleBasilBundle(.65,sharedPlate.position,KITCHEN_ANCHORS.basil).handContact);
        const hand=p<.65?arcPoint(home('pepper'),source,range(p,.58,.65),r*.42):p<=.93?contact:arcPoint(contact,[contact[0]+r*.8,contact[1]+r*1.3],range(p,.93,1),r*.15);
        this._hand(c,hand[0]+r*.12,hand[1]+r*.07,r*.28,1,'pinch');
      }
    }

    // The resting tools are always visible. Pickup replaces the resting pose.
    for(const name of ['knife','tongs','turner']){
      const source=home(name);let q=source,angle=0,held=false;
      if(active&&name==='knife'&&['cut_cheese','slice_tomato'].includes(id)&&p>=.13&&p<.96){
        const stroke=id==='cut_cheese'?1-smooth(range(p,.25,.45)):p<.26?1:p<.36?1-smooth(range(p,.26,.36)):p<=.86?Math.abs(Math.sin((p-.36)/.10*Math.PI)):smooth(range(p,.86,.96));
        const target=[plateBase[0]+plateR*.20,plateBase[1]-plateR*.35-stroke*plateR*.30],reach=p<.26?range(p,.13,.26):p<.86?1:1-range(p,.86,.96);q=arcPoint(source,target,reach,r*.20);held=true;
      }else if(active&&name==='tongs'&&['flip_toast','toast_plate','assemble_cheese'].includes(id)&&p>=.05&&p<.97){
        const index=paired?(id==='assemble_cheese'||p>=(id==='flip_toast'?.47:.50)?1:0):0,tip=toastPoints[index].pos;
        const contact=id==='assemble_cheese'?.18:id==='flip_toast'?(paired?.16:.30):(paired?.18:.34);
        const amount=p<contact?range(p,.05,contact):p<.88?1:1-range(p,.88,.97);
        q=arcPoint(source,[tip[0]+r*.35,tip[1]-r*.12],amount,r*.18);angle=-.18*smooth(amount);held=true;
      }
      else if(active&&name==='turner'&&['grip_turner','grip_retry','transfer_egg'].includes(id)){
        const amount=id==='transfer_egg'?(p<.90?1:1-range(p,.90,1)):range(p,.15,.65);q=arcPoint(source,[egg[0]+r*.30,egg[1]+r*.14],amount,r*.18);angle=.27*smooth(amount);held=amount>.01;if(id==='transfer_egg'&&p<.90)this._hand(c,pan[0]-r*.94,pan[1]+ry*1.55,r*.32,-1);
      }
      this._utensil(c,name,...q,r*(name==='turner'?.60:name==='knife'?.74:.67),angle);this.lastFrame.tools.push({name,owner:held?'chef':'counter',position:q});
      if(held)this._hand(c,q[0]+r*.48,q[1]+r*.14,r*.32,1,'grip');
    }
    if(active&&food.sizzle>.04){c.save();for(let i=0;i<12;i++){const life=(t*.26+i/12)%1;c.strokeStyle=`rgba(255,246,212,${Math.sin(life*Math.PI)*food.sizzle*.21})`;c.lineWidth=r*.025;c.beginPath();c.moveTo(cookingSurface[0]+Math.sin(i*2.5)*r*.6,cookingSurface[1]-ry*.3-life*ry*1.5);c.bezierCurveTo(cookingSurface[0]+Math.sin(i*2.5)*r*.6+r*.08,cookingSurface[1]-ry*.8-life*ry*1.5,cookingSurface[0]+Math.sin(i*2.5)*r*.6-r*.1,cookingSurface[1]-ry*.9-life*ry*1.5,cookingSurface[0]+Math.sin(i*2.5)*r*.6,cookingSurface[1]-ry*1.2-life*ry*1.5);c.stroke();}c.restore();}
    if(l.points?.timer){const q=ref('timer',[.64,.39]),tw=project?project.radius([.38,1.02,-.54],.055)*2:w*.054,th=tw*.44;round(c,q[0]-tw/2,q[1]-th/2,tw,th,1,'#315447');c.textAlign='center';c.textBaseline='middle';c.fillStyle=s.timerWarning?'#f3bf61':'#fff4d9';c.font=`500 ${tw*.33}px monospace`;const n=Math.ceil(o.timer);c.fillText(ready?'--:--':`${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`,q[0],q[1]);c.textBaseline='alphabetic';}
    if(paper.visible){
      const q=project?project(paper.position):id==='read_recipe'?[w*.49,h*.46]:ticket,tw=TICKET_SIZE[0]*1000,th=TICKET_SIZE[1]*1000;
      const paperNormal=new Vector3(0,0,1).applyQuaternion(paper.quaternion),back=id==='read_recipe'&&paperNormal.z<0;
      const axis=(x,y)=>project?project(new Vector3(x,y,0).applyQuaternion(paper.quaternion).add(paper.position)):[q[0]+x*r*.88/TICKET_SIZE[0],q[1]-y*r*.88/TICKET_SIZE[0]];
      const right=axis(TICKET_SIZE[0]/2,0),left=axis(-TICKET_SIZE[0]/2,0),top=axis(0,TICKET_SIZE[1]/2),bottom=axis(0,-TICKET_SIZE[1]/2);
      const xAxis=[(right[0]-left[0])/tw,(right[1]-left[1])/tw],yAxis=[(bottom[0]-top[0])/th,(bottom[1]-top[1])/th].map(value=>back?-value:value);
      if(paper.held){
        const reach=id==='accept_order'?smooth(range(p,.08,.55)):id==='clip_ticket'?1-smooth(range(p,.64,.78)):1;
        for(const [name,side]of [['left',-1],['right',1]]){
          const edge=project?project(paper.grips[name]):[q[0]+side*r*.41,q[1]],handR=r*.24;
          const hand=point([edge[0]+side*r*.30,edge[1]+r*1.7],[edge[0]+side*handR*.16,edge[1]+handR*.5],reach);
          this._hand(c,...hand,handR,side,'pinch');
        }
      }
      c.save();c.transform(xAxis[0],xAxis[1],yAxis[0],yAxis[1],q[0],q[1]);
      c.shadowColor='#55432335';c.shadowBlur=5;c.shadowOffsetY=2;round(c,-tw/2,-th/2,tw,th,3,'#f1e5c7');c.shadowColor='transparent';
      c.strokeStyle='#c5b58a';c.lineWidth=1;c.strokeRect(-tw*.43,-th*.45,tw*.86,th*.90);c.fillStyle='#53614b';c.textAlign='center';c.textBaseline='middle';
      if(back){
        c.font='600 14px sans-serif';c.fillText('RECIPE',0,-th*.36);c.textAlign='left';c.font='500 12px sans-serif';
        let lineY=-th*.23;
        for(const [index,step]of gameMenu(o.menu).steps.entries()){
          const words=`${index+1}. ${step}`.split(' '),lines=[];let line='';
          for(const word of words){if(line&&`${line} ${word}`.length>22){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);
          for(const text of lines){c.fillText(text,-tw*.36,lineY,tw*.74);lineY+=14;}
          lineY+=7;
        }
      }else{
        c.font='500 16px Georgia';c.fillText(gameMenu(o.menu).name,0,-th*.26,tw*.82);
        this._toast(c,0,th*.03,tw*.25,.7);if(o.menu==='egg')this._egg(c,0,0,tw*.23,1);else if(o.menu==='tomato')this._tomato(c,0,-th*.01,tw*.18);
        c.font='500 12px sans-serif';c.fillText(`TABLE ${String(o.table).padStart(2,'0')} · ${customerName(o.index)}`,0,th*.33,tw*.82);
      }
      if(paper.owner==='rail')round(c,-tw*.13,-th*.535,tw*.26,th*.085,2,'#b39757');
      c.restore();this.lastFrame.ticket={owner:paper.owner,held:paper.held,side:back?'recipe':'front',position:q,worldPosition:paper.position.toArray()};
    }
    c.restore();
    return this.canvas;
  }
}

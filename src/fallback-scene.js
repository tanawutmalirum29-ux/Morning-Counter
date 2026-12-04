import { loadAsset } from './studio.js';

const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
const lerp=(a,b,p)=>a+(b-a)*smooth(p);
const point=(a,b,p)=>[lerp(a[0],b[0],p),lerp(a[1],b[1],p)];
const ellipse=(c,x,y,rx,ry,fill,stroke)=>{c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};
const round=(c,x,y,w,h,r,fill,stroke)=>{c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};
const path=(c,points,fill,stroke)=>{c.beginPath();points.forEach((p,i)=>i?c.lineTo(...p):c.moveTo(...p));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.stroke();}};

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
  diagnostics(){return{loaded:this.loaded,renderer:'Canvas fallback',backgrounds:Object.keys(this.backgrounds),width:this.canvas.width,height:this.canvas.height};}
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

  _person(c,x,y,scale,color,seated=false){
    c.save();c.translate(x,y);c.scale(scale,scale);if(seated)c.translate(0,17);
    c.fillStyle='#4e5547';round(c,-13,55,11,seated?27:55,4,c.fillStyle);round(c,2,55,11,seated?27:55,4,c.fillStyle);
    round(c,-22,12,44,54,13,color);c.strokeStyle=color;c.lineWidth=12;c.lineCap='round';c.beginPath();c.moveTo(-20,22);c.lineTo(-25,57);c.moveTo(20,22);c.lineTo(25,57);c.stroke();
    ellipse(c,0,-3,16,21,'#cda07d');ellipse(c,-1,-15,17,11,'#4c4537');c.fillStyle='#453f31';c.fillRect(-8,-3,3,2);c.fillRect(5,-3,3,2);c.strokeStyle='#967052';c.lineWidth=1;c.beginPath();c.arc(0,5,4,.1,Math.PI-.1);c.stroke();c.restore();
  }

  render(s,dt=1/60){
    const c=this.ctx,w=this.canvas.width,h=this.canvas.height,ratio=w/h,key=ratio<.8?'portrait':ratio>1.3?'landscape':'square';
    const bg=this.backgrounds[key],l=this.layout[key]||{};
    const phase=s.phase.id,preview=s.status==='ready';
    let zoom=key==='portrait'?1.75:key==='square'?1.3:1.12,focusX=.64,focusY=.45;
    if(['arrival','accept_order','clip_ticket','read_recipe'].includes(phase)&&!preview){zoom=key==='portrait'?1.35:1.05;focusX=.50;focusY=.43;}
    if(['heat_pan','butter_pan','crack_egg','cook_front','cook_back','grip_turner','grip_retry'].includes(phase)){focusX=.5;focusY=.45;}
    if(['toast_down','flip_toast'].includes(phase)){focusX=key==='portrait'?.26:.40;focusY=.46;}
    if(['assemble_cheese','toast_plate','cut_cheese','slice_tomato','assemble_tomato','garnish','lift_plate'].includes(phase)){focusX=key==='portrait'?.77:.64;focusY=.45;}
    if(['serve_plate','server_pickup','server_walk','server_reroute','customer_receive','cleanup','closing'].includes(phase)){zoom=1;focusX=.5;focusY=.5;}
    if(key==='landscape')focusY=.5;
    if(!bg){zoom=1;focusX=.5;focusY=.5;}
    if(this.lastRun!==s.run){this.zoom=zoom;this.focusX=focusX;this.focusY=focusY;this.lastRun=s.run;}
    const blend=1-Math.exp(-Math.max(.001,dt)*5);this.zoom=lerp(this.zoom??zoom,zoom,blend);this.focusX=lerp(this.focusX??focusX,focusX,blend);this.focusY=lerp(this.focusY??focusY,focusY,blend);
    const bound=1/(2*this.zoom);const safeX=clamp(this.focusX,bound,1-bound),safeY=clamp(this.focusY,bound,1-bound);
    c.save();c.translate(w/2-safeX*w*this.zoom,h/2-safeY*h*this.zoom);c.scale(this.zoom,this.zoom);
    if(bg)c.drawImage(bg,0,0,w,h);else{if(this.lastSize!==`${w},${h}`){this._base(w,h);this.lastSize=`${w},${h}`;}c.drawImage(this.baseCanvas,0,0);}
    const ref=(name,fb)=>{const p=l.points?.[name]||fb;return [p[0]*w,p[1]*h];};
    const pan=ref('pan',[.34,.67]),plateBase=ref('plate',[.77,.58]),grill=ref('grill',[.14,.52]),ticket=ref('ticket',[.5,.35]);
    const r=(l.panRadius?.[0]||.25)*w,ry=(l.panRadius?.[1]||.085)*h,plateR=(l.plateRadius?.[0]||.19)*w;
    const ready=s.status==='ready',id=s.phase.id,p=s.phase.progress,food=s.food,o=s.currentOrder,t=s.time;
    // Seated customers are kept in their own numbered positions after delivery.
    if(!bg){s.customers.forEach((person,i)=>this._person(c,w*(.23+i*.25),h*.21,w/720*.7,['#a78352','#6d8584','#8c9a68'][i],person.status!=='queued'));}
    else{
      s.customers.forEach((person,i)=>{
        const table=ref(`table${i+1}`,[.24+i*.25,.26]);
        if(i===2){const tr=(l.table3Radius?.[0]||.07)*w;ellipse(c,table[0],table[1],tr,tr*.31,'#ba986d','#977650');}
        const head=[table[0]+(i===0?-.025:i===1?.025:0)*w,table[1]-.035*h];
        c.save();c.beginPath();c.rect(head[0]-w*.08,0,w*.16,table[1]-h*.009);c.clip();this._person(c,...head,Math.min(w,h)/720*.75,['#a78352','#6d8584','#8c9a68'][i],false);c.restore();
        if(s.orders[i]?.status==='delivered'){this._plate(c,table[0],table[1]-.002*h,w*.026);this._toast(c,table[0],table[1]-.004*h,w*.013,.8);if(s.orders[i].menu==='egg')this._egg(c,table[0],table[1]-.005*h,w*.012,1);else if(s.orders[i].menu==='tomato')this._tomato(c,table[0],table[1]-.005*h,w*.009);}
      });
    }
    if(!bg)this._pan(c,...pan,r,ry);
    let dish=[...plateBase];
    let movedPlate=false;
    if(['lift_plate','serve_plate','server_pickup','server_walk','customer_receive','cleanup','closing'].includes(id)&&o.outcome!=='expired'){
      const pass=ref('pass',[.78,.46]);pass[0]=clamp(pass[0],w*.68,w*.88);pass[1]=clamp(pass[1],h*.43,h*.55);
      if(id==='lift_plate')dish=[plateBase[0],plateBase[1]-smooth(p)*h*.025];
      if(id==='serve_plate')dish=point([plateBase[0],plateBase[1]-h*.025],pass,clamp(p/.68));
      if(['server_pickup','server_walk','customer_receive','cleanup','closing'].includes(id))dish=pass;
      if(id==='server_walk')dish=point(pass,[w*.5,h*.28],p);
      if(['customer_receive','cleanup','closing'].includes(id))dish=[w*.5,h*.28];
      // A carried plate is rendered at its real action position, with support hands.
      this._plate(c,...dish,plateR*(id==='server_walk'?1-p*.35:1));
      movedPlate=true;
      if(['lift_plate','serve_plate'].includes(id))this._hand(c,dish[0]+plateR*.85,dish[1]+plateR*.17,r*.45,1,'plate');
      if(['server_pickup','server_walk'].includes(id)){this._hand(c,dish[0]-plateR*.8,dish[1]-plateR*.08,r*.39,-1,'plate',true);this._hand(c,dish[0]+plateR*.8,dish[1]-plateR*.08,r*.39,1,'plate',true);}
    }
    if(!movedPlate)this._plate(c,...plateBase,plateR);
    const terminal=o.outcome==='expired';let toast=food.toastLocation==='grill'?grill:dish;
    if(id==='toast_down')toast=point(dish,grill,clamp(p/.6));
    if(id==='toast_plate')toast=point(grill,dish,clamp((p-.34)/.44));
    if(!terminal){
      const toastR=plateR*.46,done=ready?.82:clamp((food.toastSides[0]+food.toastSides[1])/2);
      this._toast(c,toast[0],toast[1],toastR,done,id==='flip_toast'?p:0);
      if(o.menu==='cheese'&&food.cheeseAssembled){round(c,toast[0]-toastR*.91,toast[1]-toastR*.30,toastR*1.82,toastR*.85,toastR*.11,'#e5b64c');this._toast(c,toast[0]+(food.cheeseCut?toastR*.20:0),toast[1]-toastR*.23,toastR,done);if(id==='cut_cheese'){c.strokeStyle='#e6b847';c.lineWidth=toastR*.04;for(let i=0;i<3;i++){c.beginPath();c.moveTo(toast[0]-toastR*.15,toast[1]+i*toastR*.13);c.lineTo(toast[0]+toastR*.2,toast[1]+i*toastR*.13);c.stroke();}}}
      if(o.menu==='tomato'){for(let i=0;i<food.tomatoCuts;i++){const start=[plateBase[0]+plateR*.35,plateBase[1]-plateR*.62+i*plateR*.025],end=[toast[0]+(i%2-.5)*toastR*.9,toast[1]+(Math.floor(i/2)-1)*toastR*.35];const q=food.tomatoPlated?1:id==='assemble_tomato'?clamp((p-i*.09)/.24):0;const pos=point(start,end,q);this._tomato(c,...pos,toastR*.48);}for(let i=0;i<food.basilLeaves;i++)this._leaf(c,toast[0]+(i-1)*toastR*.3,toast[1]-toastR*.1,toastR*.35,i*2);}
      if(ready||(o.menu==='egg'&&food.eggLocation!=='none')){
        let egg=[...pan];if(food.eggLocation==='toast')egg=dish;
        if(id==='transfer_egg'){const q=clamp((p*5.5-2.1667)/(4.2917-2.1667));egg=point(pan,dish,q);egg[1]-=Math.sin(q*Math.PI)*h*.09;}
        const eggR=food.eggLocation==='toast'?toastR*.96:r*.41;
        this._egg(c,...egg,eggR,ready?1:food.eggDoneness);
        if(id==='transfer_egg'||ready){const turn=ready?[pan[0]+r*.35,pan[1]+ry*.25]:[egg[0]+eggR*.45,egg[1]+eggR*.25];c.save();c.translate(...turn);c.rotate(.27);round(c,-r*.18,-r*.03,r*.48,r*.13,r*.025,'#9aa294');c.fillStyle='#465343';for(let i=0;i<4;i++)round(c,-r*.14+i*r*.06,-r*.015,r*.025,r*.095,r*.01,c.fillStyle);round(c,r*.23,-r*.005,r*.48,r*.095,r*.025,'#805833');c.restore();this._hand(c,turn[0]+r*.57,turn[1]+r*.25,r*.48,1);this._hand(c,pan[0]-r*.92,pan[1]+ry*1.7,r*.45,-1);}
      }
      if(id==='butter_pan'){const butter=point([pan[0]-r*.65,pan[1]-ry],pan,clamp(p/.58));round(c,butter[0]-r*.1,butter[1]-r*.07,r*.2,r*.14,r*.02,'#f8da7b');this._hand(c,butter[0]+r*.3,butter[1]+r*.1,r*.42,1,'pinch');}
      if(id==='crack_egg'){const split=smooth(clamp((p-.32)/.34))*r*.28;for(const side of [-1,1]){ellipse(c,pan[0]+side*split,pan[1]-ry*.6,r*.12,r*.16,'#e1c09e','#c6a585');this._hand(c,pan[0]+side*(split+r*.16),pan[1]-ry*.2,r*.42,side,'pinch');}}
      if(['toast_down','flip_toast','toast_plate','assemble_cheese','assemble_tomato','garnish'].includes(id))this._hand(c,toast[0]+plateR*.52,toast[1]+plateR*.20,r*.42,1,'pinch');
      if(['cut_cheese','slice_tomato'].includes(id)){const stroke=id==='cut_cheese'?1-smooth(clamp(p/.45)):p<.18?1-clamp(p/.18):Math.abs(Math.sin((p-.18)/.135*Math.PI));const x=plateBase[0]+plateR*.2,y=plateBase[1]-plateR*.35-stroke*plateR*.3;path(c,[[x-plateR*.7,y],[x+plateR*.1,y-plateR*.06],[x+plateR*.15,y+plateR*.1],[x-plateR*.68,y+plateR*.12]],'#b9c0ad','#889880');round(c,x+plateR*.10,y-plateR*.04,plateR*.56,plateR*.14,plateR*.03,'#74563a');this._hand(c,x+plateR*.48,y+plateR*.18,r*.42,1);}
    }
    // Quiet steam and surface bubbles use the exact cooking state.
    if(ready||food.sizzle>.04){const strength=ready?.5:food.sizzle;c.save();for(let i=0;i<12;i++){const life=(t*.26+i/12)%1;c.strokeStyle=`rgba(255,246,212,${Math.sin(life*Math.PI)*strength*.21})`;c.lineWidth=r*.025;c.beginPath();c.moveTo(pan[0]+Math.sin(i*2.5)*r*.6,pan[1]-ry*.3-life*ry*1.5);c.bezierCurveTo(pan[0]+Math.sin(i*2.5)*r*.6+r*.08,pan[1]-ry*.8-life*ry*1.5,pan[0]+Math.sin(i*2.5)*r*.6-r*.1,pan[1]-ry*.9-life*ry*1.5,pan[0]+Math.sin(i*2.5)*r*.6,pan[1]-ry*1.2-life*ry*1.5);c.stroke();}c.restore();}
    if(bg&&l.points?.timer){
      const timer=ref('timer',[.64,.39]),tw=w*(key==='portrait'?.054:key==='square'?.043:.036),th=tw*.44;
      round(c,timer[0]-tw/2,timer[1]-th/2,tw,th,1,'#315447');
      c.textAlign='center';c.textBaseline='middle';c.fillStyle=s.timerWarning?'#f3bf61':'#fff4d9';c.font=`500 ${tw*.24}px "Noto Sans Thai"`;
      const n=Math.ceil(o.timer);c.fillText(`${Math.floor(n/60).toString().padStart(2,'0')}:${(n%60).toString().padStart(2,'0')}`,timer[0],timer[1]+1);c.textBaseline='alphabetic';
    }
    // Physical ticket remains readable and refers to the same current order.
    if(ready||s.ticket.visible){const tw=bg?r*.88:Math.min(w*.22,h*.13),th=tw*1.44;let tx=ticket[0]-tw/2,ty=ticket[1]-th/2;
      c.save();c.translate(tx+tw/2,ty);if(id==='read_recipe')c.scale(Math.max(.08,Math.abs(Math.cos(p*Math.PI*2))),1);c.shadowColor='#55432335';c.shadowBlur=8;c.shadowOffsetY=4;round(c,-tw/2,0,tw,th,2,'#f1e5c7');c.shadowColor='transparent';c.strokeStyle='#c5b58a';c.lineWidth=1;c.strokeRect(-tw*.43,th*.05,tw*.86,th*.9);c.fillStyle='#5d694f';c.textAlign='center';c.font=`500 ${tw*.12}px "Cormorant Garamond"`;c.fillText(o.menu==='egg'?'Egg Toast':o.menu==='cheese'?'Grilled Cheese':'Tomato & Basil',0,th*.24);this._toast(c,0,th*.53,tw*.25,.7);if(o.menu==='egg')this._egg(c,0,th*.50,tw*.23,1);else if(o.menu==='tomato')this._tomato(c,0,th*.49,tw*.18);c.font=`400 ${tw*.085}px "Noto Sans Thai"`;c.fillStyle='#697357';c.fillText(`TABLE ${String(o.table).padStart(2,'0')}`,0,th*.83);round(c,-tw*.13,-th*.035,tw*.26,th*.085,2,'#b39757');c.restore();
    }
    c.restore();
    if(['server_walk','customer_receive','cleanup'].includes(id)&&o.outcome==='success'){
      const bw=Math.min(w*.66,390),bx=(w-bw)/2,by=h*.27;
      round(c,bx,by,bw,h*.08,8,'#f7f0d7e8');c.fillStyle='#45613e';c.textAlign='center';c.font=`500 ${Math.min(w*.036,25)}px "Noto Sans Thai"`;c.fillText(id==='customer_receive'||id==='cleanup'?`เสิร์ฟถึงโต๊ะ ${o.table} · ${o.customerName}`:`กำลังนำจานไปโต๊ะ ${o.table}`,w/2,by+h*.048);
    }
    return this.canvas;
  }
}

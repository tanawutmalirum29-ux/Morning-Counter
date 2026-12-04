import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCafeWorld, CAFE } from './cafe-world.js';
import { createChefKitchen } from './chef-kitchen.js';
import { gameMenu, customerName } from './game-copy.js';
import { activeServiceState, serviceStateForOrder } from './simulation.js';
import { sampleTicketPose, TICKET_READING, TICKET_HOME, TICKET_SIZE } from './ticket-motion.js';
import { createChefReachFitter } from './chef-view.js';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const vec=p=>new THREE.Vector3(...p);
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const blend=(a,b,t)=>a.clone().lerp(b,ease(t));
const surface=(w,h,d,color,r=.008)=>new THREE.Mesh(new RoundedBoxGeometry(w,h,d,3,r),new THREE.MeshStandardMaterial({color,roughness:.55}));

function lines(ctx,text,x,y,width,step){let line='';for(const word of text.split(' ')){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width&&line){ctx.fillText(line,x,y);line=word;y+=step;}else line=next;}if(line)ctx.fillText(line,x,y);return y+step;}

function createOrderDesk(world){
  const group=new THREE.Group();group.name='Order desk · English';
  const ticket=new THREE.Group();ticket.name='One physical order ticket';ticket.userData.dynamic=true;group.add(ticket);
  const paper=surface(...TICKET_SIZE,.0014,'#f7edda',.004);ticket.add(paper);
  const canvases=[document.createElement('canvas'),document.createElement('canvas')];
  const textures=canvases.map(c=>{c.width=512;c.height=720;const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;});
  textures.forEach((map,i)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(.161,.227),new THREE.MeshStandardMaterial({map,roughness:.92,side:THREE.FrontSide}));p.position.z=i?-.0011:.0011;p.rotation.x=i?Math.PI:0;ticket.add(p);});
  const clip=surface(.025,.014,.012,'#ad8c4f',.003);clip.position.copy(vec(CAFE.ticket)).add(V(0,-.008,.016));clip.material.metalness=.7;clip.material.roughness=.3;group.add(clip);
  const timer=new THREE.Group();timer.name='Physical kitchen timer';timer.position.set(.38,1.015,-.57);timer.rotation.x=-.15;group.add(timer);
  const housing=surface(.13,.085,.045,'#eee9da',.012);timer.add(housing);
  const screen=surface(.11,.053,.004,'#283e35',.004);screen.position.set(0,.005,.025);timer.add(screen);
  const timerCanvas=document.createElement('canvas');timerCanvas.width=384;timerCanvas.height=160;
  const timerTexture=new THREE.CanvasTexture(timerCanvas);timerTexture.colorSpace=THREE.SRGBColorSpace;
  const screenText=new THREE.Mesh(new THREE.PlaneGeometry(.105,.044),new THREE.MeshBasicMaterial({map:timerTexture}));screenText.position.set(0,.005,.0275);timer.add(screenText);
  const button=surface(.024,.006,.01,'#bca97e',.002);button.position.set(0,-.031,.025);timer.add(button);
  group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  let previousOrder='',previousTime='';
  const home=vec(TICKET_HOME);
  function paint(order){
    const recipe=gameMenu(order?.menu||'egg'),index=order?.index||0;
    canvases.forEach((canvas,side)=>{
      const c=canvas.getContext('2d');c.fillStyle='#f5ecda';c.fillRect(0,0,512,720);c.strokeStyle='#bfaa7f';c.lineWidth=2;c.strokeRect(24,24,464,672);c.fillStyle='#405b45';c.textAlign='center';c.font='600 22px sans-serif';c.fillText('MORNING COUNTER',256,74);c.font='italic 19px Georgia';c.fillStyle='#837550';c.fillText('made slowly, served warmly',256,105);
      c.strokeStyle='#d1c2a0';c.beginPath();c.moveTo(55,127);c.lineTo(457,127);c.stroke();
      if(!side){c.font='36px Georgia';c.fillStyle='#284b35';let y=lines(c,recipe.name,256,180,400,42);c.font='19px sans-serif';c.fillStyle='#716b52';c.fillText(`TABLE ${String(index+1).padStart(2,'0')}  ·  ${customerName(index)}`,256,y+28);
        c.fillStyle='#e2d7bc';c.beginPath();c.ellipse(256,410,154,80,0,0,Math.PI*2);c.fill();c.fillStyle='#faf3df';c.beginPath();c.ellipse(256,401,148,78,0,0,Math.PI*2);c.fill();
        c.fillStyle='#a66632';c.beginPath();c.roundRect(162,338,187,112,22);c.fill();c.fillStyle='#e8ba73';c.beginPath();c.roundRect(169,342,171,99,18);c.fill();
        if(order?.menu==='cheese'){c.fillStyle='#efbc4c';c.fillRect(172,398,166,22);c.fillStyle='#ce974f';c.beginPath();c.roundRect(163,328,181,79,21);c.fill();c.strokeStyle='#9b632d';c.lineWidth=4;c.beginPath();c.moveTo(249,333);c.lineTo(249,440);c.stroke();}
        else if(order?.menu==='tomato'){for(let i=0;i<6;i++){c.fillStyle=i%2?'#ce5435':'#db6740';c.beginPath();c.ellipse(203+i%2*94,358+Math.floor(i/2)*26,37,20,0,0,Math.PI*2);c.fill();}c.fillStyle='#648445';for(let i=0;i<3;i++){c.beginPath();c.ellipse(215+i*41,365+i%2*24,11,23,.7,0,Math.PI*2);c.fill();}}
        else{c.fillStyle='#fffae7';c.beginPath();c.ellipse(253,387,72,43,-.12,0,Math.PI*2);c.fill();c.fillStyle='#efb335';c.beginPath();c.ellipse(257,382,30,24,0,0,Math.PI*2);c.fill();}
        c.fillStyle='#8b7d5c';c.font='20px sans-serif';c.fillText('FRESHLY PREPARED',256,565);c.font='italic 28px Georgia';c.fillText('A little breakfast.',256,610);
      }else{c.fillStyle='#284b35';c.font='34px Georgia';let y=lines(c,recipe.name,256,175,430,39);c.textAlign='left';c.fillStyle='#788265';c.font='21px sans-serif';y=lines(c,recipe.ingredients.join(' · '),49,y+19,414,28);c.fillStyle='#284b35';c.font='600 19px sans-serif';c.fillText('METHOD',49,y+20);c.font='30px sans-serif';y+=57;recipe.steps.forEach((step,i)=>{y=lines(c,`${i+1}. ${step}`,49,y,414,38)+12;});}
      textures[side].needsUpdate=true;
    });
  }
  function update(s){
    const id=s.currentOrder?.id||'preview',phase=s.phase.id,p=s.phase.progress;
    if(id!==previousOrder){paint(s.currentOrder);previousOrder=id;}
    const time=s.status==='ready'?'--:--':`${String(Math.floor(Math.ceil(s.currentOrder.timer)/60)).padStart(2,'0')}:${String(Math.ceil(s.currentOrder.timer)%60).padStart(2,'0')}`;
    if(time!==previousTime){const c=timerCanvas.getContext('2d');c.fillStyle='#263f34';c.fillRect(0,0,384,160);c.fillStyle=s.timerWarning?'#eab966':'#f9efcd';c.textAlign='center';c.textBaseline='middle';c.font='500 105px monospace';c.fillText(time,192,87);timerTexture.needsUpdate=true;previousTime=time;}
    const donorGrip=world.orderGrip(s),handoffState=phase==='accept_order'?{...s,time:s.currentOrder.acceptedAt??s.time,phase:{...s.phase,progress:.55,elapsed:s.phase.duration*.55}}:s;
    const pose=sampleTicketPose(s,{donorGrip,handoffGrip:world.orderGrip(handoffState)});
    ticket.visible=pose.visible;ticket.position.copy(pose.position);ticket.quaternion.copy(pose.quaternion);ticket.userData.owner=pose.owner;
    return{ticketPosition:pose.position,ticketHeld:pose.held,ticketQuaternion:pose.quaternion,ticketGrips:pose.grips};
  }
  return{group,ticket,update,home};
}

export function computePlatePose(s,world){
  const id=s.phase.id,p=s.phase.progress,base=vec(CAFE.plate),pass=vec(CAFE.pass),server=world.serverPose(s);
  let position=base.clone(),serverCarrying=false;
  if(id==='lift_plate'){position.y+=.115*ease(clamp((p-.62)/.38));}
  else if(id==='serve_plate'){const q=clamp(p/.68);position.copy(blend(base.clone().add(V(0,.115,0)),pass,q));position.y+=Math.sin(q*Math.PI)*.055;}
  else if(['pass','server','customer'].includes(s.food.plateLocation))position.copy(pass);
  if(id==='server_pickup'){position.copy(blend(pass,server.plate,clamp((p-.76)/.24)));serverCarrying=p>=.52;}
  else if(['server_reroute','server_walk'].includes(id)){position.copy(server.plate);serverCarrying=true;}
  else if(id==='customer_receive'&&s.currentOrder.outcome==='success'){position.copy(blend(server.plate,world.plateAtTable(s.index),clamp(p/.54)));serverCarrying=p<.54;}
  else if(s.food.plateLocation==='customer'||s.currentOrder.status==='delivered'){position.copy(world.plateAtTable(s.index));}
  if(s.currentOrder.outcome==='expired'){position.copy(base);serverCarrying=false;}
  return{position,serverCarrying};
}

/** All poses are shared by WebGL, offline 3D inspection and contact tests. */
export function createKitchenStage({aspect=9/16}={}){
  const scene=new THREE.Scene();scene.name='Morning Counter · spacious café';scene.background=new THREE.Color('#e8e1d2');scene.fog=new THREE.Fog('#e9e2d3',12,25);
  const world=createCafeWorld(),kitchen=createChefKitchen(),desk=createOrderDesk(world);scene.add(world.group,kitchen.group,desk.group);
  const camera=new THREE.PerspectiveCamera(66,aspect,.025,40);camera.name='Chef viewpoint';scene.add(camera);
  const hemi=new THREE.HemisphereLight('#fff4db','#7e866c',1.25);hemi.name='Soft skylight';scene.add(hemi);
  const sun=new THREE.DirectionalLight('#ffe4b2',2.6);sun.name='Morning window sunlight';sun.position.set(-6,3.4,-1);sun.target.position.set(0,.65,-3);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-5,right:5,top:5.5,bottom:-5,near:.1,far:20});sun.shadow.bias=-.00012;sun.shadow.normalBias=.002;sun.shadow.radius=3;scene.add(sun,sun.target);
  const bounce=new THREE.DirectionalLight('#f1f1e2',.55);bounce.position.set(3,3.7,.2);bounce.target.position.set(0,.8,-2);scene.add(bounce,bounce.target);
  let lastRun=-1,lastPhase='',cameraOrigin=null,targetOrigin=null,fovOrigin=66,lastResult=null;
  const fitReach=createChefReachFitter(),contactTarget=V(),contactDelta=V();
  const cameraTarget=V(-.18,1.04,-.25);
  const standing=V(-.12,1.74,1.35);
  const lookPath=(p,points)=>{
    if(p<=points[0][0])return points[0][1].clone();
    for(let i=1;i<points.length;i++)if(p<=points[i][0])return blend(points[i-1][1],points[i][1],(p-points[i-1][0])/(points[i][0]-points[i-1][0]));
    return points.at(-1)[1].clone();
  };
  function framing(s){
    const id=s.phase.id,p=s.phase.progress;let position=standing.clone(),target=V(-.18,1.04,-.25),fov=66;
    const reading=vec(TICKET_READING),readingCamera=V(-.14,1.47,.40),anchors=kitchen.anchors;
    if(s.status==='ready'){position.set(-.13,1.78,1.45);target.set(-.18,1.06,-.35);fov=68;}
    else if(['arrival','accept_order'].includes(id)){
      const receiptCamera=V(-.40,1.48,-.17),receiptTarget=V(-.425,1.162,-.455);
      if(id==='arrival'){const q=ease(clamp((p-.62)/.38));position.set(-.2,1.69,1.12).lerp(receiptCamera,q);target.set(-.4,1.22,-.9).lerp(receiptTarget,q);fov=THREE.MathUtils.lerp(60,74,q);}
      else{const q=ease(clamp((p-.55)/.45));position.copy(receiptCamera).lerp(readingCamera,q);target.copy(receiptTarget).lerp(reading,q);fov=THREE.MathUtils.lerp(74,70,q);}
    }
    else if(id==='read_recipe'){position.copy(readingCamera);target.copy(reading);fov=70;}
    else if(id==='clip_ticket'){target.copy(blend(reading,vec(TICKET_HOME),p/.76));position.copy(blend(readingCamera,V(TICKET_HOME[0],1.48,TICKET_HOME[2]+.38),p/.76));fov=70;}
    else if(['heat_pan','oil_pan','butter_pan','crack_egg','cook_front','cook_back','grip_turner','grip_retry'].includes(id)){const station=s.currentOrder.menu==='egg'?-.35:-1;position.set(station+.06,1.55,.68);target.set(station,1.025,-.14);fov=58;}
    else if(['toast_down','flip_toast'].includes(id)){position.set(-.88,1.55,.70);target.set(-.96,1.03,-.16);fov=58;}
    else if(id==='toast_plate'){position.set(-.16,1.72,1.12);target.set(-.22,1.035,-.10);fov=73;}
    else if(id==='transfer_egg'){position.set(-.02,1.64,.98);target.copy(blend(V(-.29,1.045,-.12),V(.34,1.045,-.04),clamp((p-.23)/.6)));fov=68;}
    else if(['assemble_cheese','cut_cheese','slice_tomato','assemble_tomato','garnish','lift_plate'].includes(id)){position.set(.50,1.55,.68);target.set(.51,1.035,-.10);fov=58;}
    else if(id==='add_cheese'){position.set(-.16,1.72,1.14);target.set(-.3,1.04,-.17);fov=74;}
    else if(['serve_plate','wait_for_pass'].includes(id)){position.set(1.02,1.77,1.24);target.set(1.36,1.08,-.50);fov=66;}
    else if(['cleanup','waiting_service','server_pickup','server_reroute','server_walk','customer_receive','server_return'].includes(id)){position.set(-.13,1.78,1.45);target.set(-.18,1.06,-.35);fov=68;}
    if(id==='closing'||s.status==='complete'){position.set(-.13,1.78,1.45);target.set(-.18,1.06,-.35);fov=68;}
    // Turn toward the ingredient before the hand reaches it, follow the work,
    // then look toward its return spot. This depends only on the chef's task.
    if(id==='arrival'&&s.index>0){
      target.copy(lookPath(p,[[0,anchors.sparePlates],[.18,anchors.sparePlates],[.66,anchors.plate],[1,anchors.plate]]));target.y+=.06;
      position.set(target.x,1.48,target.z+.38);fov=74;
    }else if(id==='oil_pan'||id==='butter_pan'){
      const source=id==='oil_pan'?anchors.oil:anchors.butter,work=s.currentOrder.menu==='egg'?anchors.pan:anchors.grill;
      position.set((source.x+work.x)/2,1.60,.80);fov=62;
      target.copy(lookPath(p,id==='oil_pan'?[[0,source],[.17,source],[.42,work],[.68,work],[.90,source],[1,source]]:[[0,source],[.29,source],[.50,work],[1,work]]));target.y+=.06;
    }else if(id==='crack_egg'){
      target.copy(lookPath(p,[[0,anchors.egg],[.17,anchors.egg],[.32,anchors.pan],[.68,anchors.pan],[.86,anchors.shells],[1,anchors.shells]]));target.y+=.07;
    }else if(id==='toast_down'){
      const two=s.currentOrder.menu==='cheese';
      target.copy(lookPath(p,two?[[0,anchors.bread],[.12,anchors.bread],[.32,anchors.grill],[.44,anchors.grill],[.56,anchors.bread],[.76,anchors.grill],[1,anchors.grill]]:[[0,anchors.bread],[.16,anchors.bread],[.50,anchors.grill],[1,anchors.grill]]));target.y+=.04;position.x=-1.10;fov=62;
    }else if(id==='add_cheese'){
      target.copy(lookPath(p,[[0,anchors.cheese],[.24,anchors.cheese],[.60,anchors.grill],[1,anchors.grill]]));target.y+=.06;
    }else if(id==='toast_plate'){
      target.copy(lookPath(p,s.currentOrder.menu==='cheese'?[[0,anchors.tongs],[.07,anchors.tongs],[.18,anchors.grillLeft],[.38,anchors.plate],[.48,anchors.plate],[.62,anchors.grillRight],[.84,anchors.toastStaging],[.94,anchors.tongs],[1,anchors.tongs]]:[[0,anchors.tongs],[.07,anchors.tongs],[.34,anchors.grill],[.78,anchors.plate],[.94,anchors.tongs],[1,anchors.tongs]]));target.y+=.06;
    }else if(id==='flip_toast'){
      target.copy(lookPath(p,s.currentOrder.menu==='cheese'?[[0,anchors.tongs],[.07,anchors.tongs],[.16,anchors.grillLeft],[.32,anchors.grillLeft],[.62,anchors.grillRight],[.78,anchors.grillRight],[.94,anchors.tongs],[1,anchors.tongs]]:[[0,anchors.tongs],[.07,anchors.tongs],[.30,anchors.grill],[.57,anchors.grill],[.94,anchors.tongs],[1,anchors.tongs]]));target.y+=.07;
    }else if(id==='assemble_cheese'){
      target.copy(lookPath(p,[[0,anchors.toastStaging],[.18,anchors.toastStaging],[.78,anchors.plate],[1,anchors.plate]]));target.y+=.06;
    }else if(id==='serve_plate'){
      target.copy(blend(anchors.plate.clone().add(V(0,.115,0)),anchors.pass,p/.68));target.y+=.04;
    }else if(id==='slice_tomato'){
      target.copy(lookPath(p,[[0,anchors.tomato],[.12,anchors.tomato],[.30,anchors.board],[1,anchors.board]]));target.y+=.05;
    }else if(id==='garnish'){
      const finish=s.currentOrder.menu==='tomato'?[[.65,anchors.basil],[.75,anchors.plate],[1,anchors.plate]]:[[1,anchors.pepper]];
      target.copy(lookPath(p,[[0,anchors.salt],[.12,anchors.salt],[.23,anchors.plate],[.30,anchors.plate],[.37,anchors.salt],[.40,anchors.pepper],[.46,anchors.plate],[.50,anchors.plate],[.58,anchors.pepper],...finish]));target.y+=.07;
    }
    const activeWork=s.status!=='ready'&&!['arrival','accept_order','read_recipe','clip_ticket','waiting_service','closing','server_pickup','server_reroute','server_walk','customer_receive','server_return'].includes(id)&&s.status!=='complete';
    if(activeWork){
      if(id==='cleanup')target.copy(anchors.board).add(V(0,.07,0));
      // Place the eyes above the same reachable work area as the shoulders.
      // Wide lenses retain peripheral tools without stretching the arms.
      position.set(target.x,1.48,target.z+.38);fov=id==='transfer_egg'?88:74;
    }
    if(camera.aspect>1.25){fov=Math.max(35,fov-11);}else if(camera.aspect>.85){fov-=4;}
    return{position,target,fov};
  }
  function update(s,dt=1/60,{snap=false}={}){
    if(s.status==='paused'&&lastResult&&!snap&&lastRun===s.run)return lastResult;
    // Every dish keeps its original plate through the pass, the server's hands
    // and the table, even after the chef has started a different order.
    const platePoses=s.orders.map((order,index)=>{
      const serviceView=serviceStateForOrder(s,index);
      if(serviceView)return computePlatePose(serviceView,world);
      if(index===s.index)return computePlatePose(s,world);
      return{position:order.status==='delivered'?world.plateAtTable(index):vec(CAFE.plate),serverCarrying:false};
    });
    const plate=platePoses[s.index],service=activeServiceState(s),servicePlate=service?platePoses[service.index]:null,ticket=desk.update(s);
    world.update(s,dt,{platePosition:plate.position,servicePlatePosition:servicePlate?.position,serverCarrying:servicePlate?.serverCarrying||false});
    const shot=framing(s),key=`${s.run}:${s.index}:${s.phase.id}`;
    if(key!==lastPhase){cameraOrigin=camera.position.clone();targetOrigin=cameraTarget.clone();fovOrigin=camera.fov;lastPhase=key;}
    if(lastRun!==s.run||snap||s.status==='ready'||!cameraOrigin){camera.position.copy(shot.position);cameraTarget.copy(shot.target);camera.fov=shot.fov;cameraOrigin=shot.position.clone();targetOrigin=shot.target.clone();fovOrigin=shot.fov;lastRun=s.run;}
    else if(s.status!=='paused'){const transition=ease(clamp(s.phase.elapsed/Math.min(.60,s.phase.duration*.18)));camera.position.copy(cameraOrigin).lerp(shot.position,transition);cameraTarget.copy(targetOrigin).lerp(shot.target,transition);camera.fov=THREE.MathUtils.lerp(fovOrigin,shot.fov,transition);}
    camera.lookAt(cameraTarget);camera.updateProjectionMatrix();
    const motion=kitchen.update(s,dt,{platePosition:plate.position,platePoses,tablePositions:[0,1,2].map(i=>world.plateAtTable(i)),serverCarrying:plate.serverCarrying,cameraPosition:camera.position,cameraTarget,...ticket});
    if(s.status!=='ready'){
      const grips=motion.activeGrips,primary=grips.right.active?grips.right:grips.left.active?grips.left:null;
      if(primary&&!['accept_order','read_recipe','clip_ticket'].includes(s.phase.id)){
        contactTarget.copy(primary.lookAt);contactDelta.copy(contactTarget).sub(cameraTarget);
        const distance=contactDelta.length(),entry=snap?1:ease(clamp(s.phase.elapsed/.60));
        if(distance>.18)cameraTarget.addScaledVector(contactDelta,(distance-.18)/distance*entry);
      }
      fitReach(camera.position,cameraTarget,grips);
      camera.lookAt(cameraTarget);camera.updateProjectionMatrix();
      kitchen.reframeArms({cameraPosition:camera.position,cameraTarget});
    }
    scene.updateMatrixWorld(true);
    return lastResult={platePosition:plate.position,platePoses,servicePlatePosition:servicePlate?.position||null,cameraPosition:camera.position.clone(),cameraTarget:cameraTarget.clone(),serverCarrying:servicePlate?.serverCarrying||false};
  }
  function resize(width,height){camera.aspect=width/height;camera.updateProjectionMatrix();}
  function diagnostics(){return{world:world.diagnostics(),kitchen:kitchen.diagnostics(),camera:camera.position.toArray(),target:cameraTarget.toArray()};}
  return{scene,camera,world,kitchen,desk,sun,update,resize,diagnostics};
}

export class KitchenScene{
  constructor({quality='auto',onContextLost=()=>{}}={}){
    this.canvas=document.createElement('canvas');this.quality=quality;this.loaded=false;this.width=0;this.height=0;
    this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.localClippingEnabled=true;
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onContextLost();});
    this.stage=createKitchenStage();this.scene=this.stage.scene;this.camera=this.stage.camera;
    const pmrem=new THREE.PMREMGenerator(this.renderer);this.environment=pmrem.fromScene(new RoomEnvironment(),.04);this.scene.environment=this.environment.texture;this.scene.environmentIntensity=.25;pmrem.dispose();
  }
  async load(state){
    if(state)this.stage.update(state,0,{snap:true});
    // Compile hidden ingredients and hand rigs too. Their first appearance in
    // a recorded shift must not also be their first shader/buffer upload.
    await this.renderer.compileAsync(this.scene,this.camera);
    const visibility=[];let meshes=0;
    this.scene.traverse(object=>{visibility.push([object,object.visible,object.frustumCulled]);object.visible=true;object.frustumCulled=false;if(object.isMesh)meshes++;});
    try{this.renderer.render(this.scene,this.camera);}
    finally{for(const[object,visible,frustumCulled]of visibility){object.visible=visible;object.frustumCulled=frustumCulled;}}
    this.warmup={ready:true,meshes,programs:this.renderer.info.programs?.length||0};
    this.loaded=true;return this;
  }
  resize(width,height,quality=this.quality){
    const changed=this.width!==width||this.height!==height||this.quality!==quality;
    this.quality=quality;this.width=width;this.height=height;
    if(!changed)return;
    const scale=quality==='low'?.75:quality==='high'?1.25:1;
    this.renderer.setPixelRatio(1);this.renderer.setSize(Math.round(width*scale),Math.round(height*scale),false);this.stage.resize(width,height);
    this.renderer.shadowMap.enabled=quality!=='low';const shadowSize=quality==='high'?2048:1024;
    if(this.stage.sun.shadow.mapSize.x!==shadowSize){this.stage.sun.shadow.mapSize.set(shadowSize,shadowSize);if(this.stage.sun.shadow.map){this.stage.sun.shadow.map.dispose();this.stage.sun.shadow.map=null;}}
    this.stage.sun.shadow.needsUpdate=true;
  }
  render(state,dt=1/60){if(this.loaded){this.stage.update(state,dt);this.renderer.render(this.scene,this.camera);}return this.canvas;}
  diagnostics(){return{loaded:this.loaded,width:this.width,height:this.height,warmup:this.warmup||null,drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,...this.stage.diagnostics()};}
  dispose(){this.stage.kitchen.dispose?.();this.stage.world.dispose?.();this.environment.dispose();this.renderer.dispose();}
}

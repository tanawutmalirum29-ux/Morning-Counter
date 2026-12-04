import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { loadAsset } from './studio.js';

const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const ease = n => { n = clamp(n); return n * n * (3 - 2 * n); };
const v = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a.clone().lerp(b, ease(t));
const PAN = v(-.12, .968, -.274), PLATE = v(.231, .929, -.31);
const GRILL = v(-.51, .9485, -.33), PASS = v(.84, .952, -.40);
// These are table surfaces, measured from the source geometry, not prop origins.
const TABLES = [v(-.94, .747, -2.63), v(.64, .747, -2.56), v(0, .747, -2.97)];
const SEATS = [v(-.58, -.30, -2.81), v(1, -.30, -2.74), v(-.24, -.30, -3.18)];
const plateAtTable = index => TABLES[index].clone().add(v(index === 2 ? -.04 : .05, 0, .12));
const SERVER_START = v(.91, 0, -.83);
const rawName = o => o.userData.name || o.name || '';

function roundedBox(w, h, d, color, radius = .004) {
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), new THREE.MeshStandardMaterial({ color, roughness: .58 }));
}

/** Four pose families share an articulated wrist and three joints per finger. */
function createHand(side = 1) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#c28e72', roughness: .64 });
  const nail = new THREE.MeshStandardMaterial({ color: '#d7ae95', roughness: .5 });
  const linen = new THREE.MeshStandardMaterial({ color: '#e3dbbe', roughness: .96 });
  const palm = new THREE.Mesh(new RoundedBoxGeometry(.075, .028, .079, 4, .013), skin);
  palm.position.z = .029; root.add(palm);
  const wrist = new THREE.Mesh(new THREE.CapsuleGeometry(.023, .035, 4, 10), skin);
  wrist.rotation.x = Math.PI / 2; wrist.position.z = -.025; root.add(wrist);
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(.028, .043, .29, 12), linen);
  forearm.rotation.x = Math.PI / 2; forearm.position.z = -.18; root.add(forearm);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.031, .032, .025, 12), linen);
  cuff.rotation.x = Math.PI / 2; cuff.position.z = -.044; root.add(cuff);
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const lengths = [[.034,.024,.019],[.038,.026,.019],[.035,.024,.018],[.027,.02,.017]][i];
    const base = new THREE.Group(); base.position.set((-.028 + i * .018) * side, -.001, .061 - Math.abs(i - 1.3) * .004); root.add(base);
    let parent = base; const joints = [];
    lengths.forEach((length, j) => {
      const joint = new THREE.Group(); if (j) joint.position.z = lengths[j-1]; parent.add(joint);
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(.008 - i * .00045 - j * .0005, length - .012, 4, 8), skin);
      mesh.rotation.x = Math.PI / 2; mesh.position.z = length / 2; joint.add(mesh);
      if(j === 2) { const n = new THREE.Mesh(new THREE.SphereGeometry(.006, 8, 5), nail); n.scale.set(.8,.19,1.2); n.position.set(0,.007,length*.65); joint.add(n); }
      joints.push(joint); parent = joint;
    });
    fingers.push({ base, joints });
  }
  const thumb = new THREE.Group(); thumb.position.set(-.036 * side, 0, .008); thumb.rotation.y = -.82 * side; root.add(thumb);
  const thumbTip = new THREE.Group(); thumbTip.position.z = .033; thumb.add(thumbTip);
  for(const [p,len] of [[thumb,.034],[thumbTip,.026]]) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(.011,len-.015,5,9),skin); m.rotation.x=Math.PI/2;m.position.z=len/2;p.add(m); }
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  root.userData.setPose = (pose, amount = 1) => {
    const curls = pose === 'grip' ? [1.05,1.18,1.24,1.3] : pose === 'pinch' ? [.65,.30,.42,.58] : pose === 'plate' ? [.25,.35,.42,.45] : [.15,.23,.32,.4];
    fingers.forEach((f,i)=>{ f.base.rotation.y=(i-1.5)*.035*side; f.joints.forEach((j,n)=>j.rotation.x = curls[i] * amount * (n===0?.8:1.05)); });
    thumb.rotation.y = side * (pose==='grip'?-.28:pose==='pinch'?-.30:pose==='plate'?-.75:-.9);
    thumb.rotation.z = side * (pose==='plate'?-.4:pose==='pinch'?.55:.15);
    thumbTip.rotation.x = pose==='grip'?.8:pose==='pinch'?.65:.2;
  };
  root.userData.setPose('rest');
  return root;
}

function createTomatoSlice() {
  const root = new THREE.Group();
  const flesh = new THREE.MeshStandardMaterial({color:'#d9472f',roughness:.37});
  const skin = new THREE.MeshStandardMaterial({color:'#a22e20',roughness:.4});
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(.026,.027,.005,28),[skin,flesh,flesh]); root.add(disk);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,.0055,12),new THREE.MeshStandardMaterial({color:'#f3a06a',roughness:.4}));root.add(core);
  const seedMat = new THREE.MeshStandardMaterial({color:'#edbd6c',roughness:.35});
  for(let i=0;i<10;i++){const a=i/10*Math.PI*2; const s=new THREE.Mesh(new THREE.SphereGeometry(.0015,5,4),seedMat);s.scale.set(.7,.35,1.6);s.position.set(Math.cos(a)*.017,.003,Math.sin(a)*.017);s.rotation.y=-a;root.add(s);}
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});return root;
}

export class KitchenScene {
  constructor({ quality = 'auto', onContextLost = () => {} } = {}) {
    this.canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference:'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.13;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();onContextLost();});
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#dfdcc1');
    this.scene.fog = new THREE.Fog('#d9d5bc',5,12);
    this.camera = new THREE.PerspectiveCamera(58,9/16,.035,30);
    this.camera.position.set(-.04,1.52,.285);
    this.camera.lookAt(-.035,1.03,-.36);
    this.cameraTarget = v(-.035,1.03,-.36);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), .05);
    this.scene.environment = this.environment.texture; this.scene.environmentIntensity = .34; pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight('#fff1cf','#73745b',2.25));
    this.sun = new THREE.DirectionalLight('#ffdda3',3.3); this.sun.position.set(-3.1,4.5,1.1);
    this.sun.target.position.set(.12,.87,-.75); this.scene.add(this.sun,this.sun.target);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048,2048);
    Object.assign(this.sun.shadow.camera,{left:-2.2,right:2.2,top:2.8,bottom:-2.2,near:.1,far:12});
    this.sun.shadow.bias=-.00015;this.sun.shadow.normalBias=.005;this.sun.shadow.radius=3;
    const fill = new THREE.DirectionalLight('#fff4df',.65);fill.position.set(2,2.3,.1);this.scene.add(fill);
    this.flameLight = new THREE.PointLight('#f4a041',0,.55,2);this.flameLight.position.copy(PAN).add(v(0,-.025,0));this.scene.add(this.flameLight);
    this.nodes = new Map(); this.base = new Map(); this.loaded=false; this.quality=quality; this.lastRun=-1;this.lastIndex=-1;
    this.width=0;this.height=0;this.shadows=true;this.lastPhase='';this.heldDishes=[];
    this.servedOrderIds=new Set();this.serverCarry=null;this.cheeseHalves=[];
    this.generalLeft=createHand(-1);this.generalRight=createHand(1);this.scene.add(this.generalLeft,this.generalRight);this.generalLeft.visible=this.generalRight.visible=false;
    this._createAdditionalFood(); this._createParticles();
  }

  async load() {
    const bytes = await loadAsset('assets/morning-counter-scene.glb');
    const gltf = await new Promise((resolve,reject)=>new GLTFLoader().parse(bytes,'',resolve,reject));
    this.model = gltf.scene;
    this.model.traverse(o=>{
      if(rawName(o))this.nodes.set(rawName(o),o);
      if(o.isLight)o.visible=false;
      if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}
      this.base.set(o.uuid,{position:o.position.clone(),quaternion:o.quaternion.clone(),scale:o.scale.clone()});
    });
    this.scene.add(this.model);this.model.updateMatrixWorld(true);
    this.pan=this.nodes.get('PAN | 26 cm carbon steel');this.turner=this.nodes.get('TURNER | slotted, 27 cm');
    this.egg=this.nodes.get('EGG | cooked, liftable');this.plate=this.nodes.get('PLATE | olive line, 23 cm');this.toast=this.nodes.get('TOAST | browned slice');
    this.ticket=this.nodes.get('ORDER | ticket 01');this.leftHand=this.nodes.get('HAND.L | closed grip volume');this.rightHand=this.nodes.get('HAND.R | closed grip volume');
    this.server=this.nodes.get('Server | pass side');
    this.guests=[this.nodes.get('Guest 01 | queue front'),this.nodes.get('Guest 02 | queue rear')];
    if(this.guests[0]){const third=this.guests[0].clone(true);third.position.set(-1.15,0,-2.25);third.traverse(o=>{if(o.isMesh && /shirt/.test(rawName(o))){o.material=o.material.clone();o.material.color.set('#9eaa81');}});this.scene.add(third);this.guests.push(third);}
    this.guests.forEach((g,i)=>{if(g){g.userData.restQuaternion=g.quaternion.clone();this._addFace(g,i);}});
    if(this.server){this.server.userData.restQuaternion=this.server.quaternion.clone();this._addFace(this.server,3);}
    this.secondToast=this.toast.clone(true);this.secondToast.name='Second slice of sourdough';this.scene.add(this.secondToast);
    this.secondToast.visible=false;
    this.model.traverse(o=>{if(/^Timer face/.test(rawName(o)))o.visible=false;});
    this._decorateMaterials();this._createDynamicDisplays();this._createThirdTable();
    if(gltf.animations.length){this.mixer=new THREE.AnimationMixer(this.model);this.animation=this.mixer.clipAction(gltf.animations[0]);this.animation.setLoop(THREE.LoopOnce,1);this.animation.clampWhenFinished=true;this.animation.play();this.clipDuration=gltf.animations[0].duration;}
    this.loaded=true;return this;
  }

  _decorateMaterials(){
    const seen=new Set();
    this.model.traverse(o=>{if(!o.isMesh)return;const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>{
      if(seen.has(m))return;seen.add(m);
      m.envMapIntensity=.6;
      if(/carbon steel/i.test(m.name)){m.metalness=.68;m.roughness=.36;}
      if(/ivory glaze/i.test(m.name)){m.color.set('#f1e7c9');m.roughness=.27;}
      if(/albumen/i.test(m.name)){this.whiteMaterial=m;m.transparent=true;m.depthWrite=true;m.color.set('#fff4cc');}
      if(/Glossy yolk/i.test(m.name)){this.yolkMaterial=m;m.color.set('#eca223');m.roughness=.22;}
      if(/Toasted crumb/i.test(m.name))this.toastMaterial=m;
      if(/Sourdough crust/i.test(m.name))this.crustMaterial=m;
      if(/Hand study/i.test(m.name))m.color.set('#c59074');
      if(!m.map && /oak|walnut|linen|carbon steel|crumb/.test(m.name.toLowerCase())){
        const wood=/oak|walnut/.test(m.name.toLowerCase());
        m.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec3 vSurfacePosition;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvSurfacePosition=(modelMatrix*vec4(transformed,1.0)).xyz;');
          shader.fragmentShader='varying vec3 vSurfacePosition;\nfloat mcNoise(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>\nfloat grain=sin(vSurfacePosition.z*${wood?'820.0':'2400.0'}+sin(vSurfacePosition.x*34.0)*${wood?'3.0':'8.0'});float speck=mcNoise(floor(vSurfacePosition*2200.0));diffuseColor.rgb*= ${wood?'0.91+grain*0.075+speck*.09':'0.91+speck*.16'};`);
        };
        m.customProgramCacheKey=()=>wood?'mc-grain':'mc-speck';
      }
    });});
  }

  _addFace(group,index){
    const head=[...group.children].find(o=>/head/.test(rawName(o)));if(!head)return;
    group.updateMatrixWorld(true);const center=new THREE.Vector3();head.getWorldPosition(center);
    const eyes=new THREE.Group();this.scene.add(eyes);
    const material=new THREE.MeshStandardMaterial({color:'#382c22',roughness:.9});
    for(const side of [-1,1]){const e=new THREE.Mesh(new THREE.SphereGeometry(.0055,8,6),material);e.position.copy(center).add(v(side*.028,.018,.068));eyes.add(e);}
    const smile=new THREE.Mesh(new THREE.TorusGeometry(.013,.0018,4,14,Math.PI*.68),material);smile.position.copy(center).add(v(0,-.025,.073));smile.rotation.z=Math.PI*1.16;eyes.add(smile);
    group.attach(eyes);
  }

  _createAdditionalFood(){
    this.butter=roundedBox(.025,.014,.024,'#f6d778',.004);this.scene.add(this.butter);
    this.butterFilm=new THREE.Mesh(new THREE.CircleGeometry(.086,40),new THREE.MeshStandardMaterial({color:'#ddad55',transparent:true,opacity:.24,roughness:.17,metalness:.05,depthWrite:false}));this.butterFilm.rotation.x=-Math.PI/2;this.butterFilm.position.copy(PAN).add(v(0,-.0005,0));this.scene.add(this.butterFilm);
    this.shells=[-1,1].map(side=>{const m=new THREE.Mesh(new THREE.SphereGeometry(.021,18,12,0,Math.PI*2,0,Math.PI*.52),new THREE.MeshStandardMaterial({color:'#e0bea0',roughness:.8,side:THREE.DoubleSide}));m.scale.set(1,1.3,1);this.scene.add(m);return m;});
    this.wholeEgg=new THREE.Mesh(new THREE.SphereGeometry(.022,18,12),new THREE.MeshStandardMaterial({color:'#e3c5a9',roughness:.8}));this.wholeEgg.scale.y=1.35;this.scene.add(this.wholeEgg);
    this.cheese=roundedBox(.097,.005,.095,'#e7ad3c',.003);this.scene.add(this.cheese);
    this.cheeseStrings=[];for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.CylinderGeometry(.0014,.002,.06,6),new THREE.MeshStandardMaterial({color:'#f3c44f',roughness:.36}));m.rotation.z=Math.PI/2;this.cheeseStrings.push(m);this.scene.add(m);}
    this.tomatoWhole=new THREE.Mesh(new THREE.SphereGeometry(.034,20,14),new THREE.MeshStandardMaterial({color:'#c94c34',roughness:.33}));this.tomatoWhole.scale.y=.86;this.scene.add(this.tomatoWhole);
    this.tomatoSlices=Array.from({length:6},()=>{const g=createTomatoSlice();this.scene.add(g);return g;});
    this.basilLeaves=Array.from({length:3},(_,i)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),new THREE.MeshStandardMaterial({color:i%2?'#426c35':'#668243',roughness:.64}));m.scale.set(.009,.002,.018);this.scene.add(m);return m;});
    this.knife=new THREE.Group();const blade=roundedBox(.09,.028,.002,'#b9c3bc',.001);blade.position.set(-.035,.014,0);this.knife.add(blade);const handle=roundedBox(.08,.016,.019,'#74533b',.004);handle.position.set(.047,.021,0);this.knife.add(handle);this.scene.add(this.knife);
    [this.butter,this.wholeEgg,this.cheese,this.tomatoWhole,this.knife].forEach(g=>g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}}));
  }

  _createThirdTable(){
    // A small third setting fits inside the source café's far wall at z=-3.45.
    const table=new THREE.Group();table.name='Table 03 | breakfast nook';
    const wood=new THREE.MeshStandardMaterial({color:'#9b7046',roughness:.65});
    const top=new THREE.Mesh(new THREE.CylinderGeometry(.25,.25,.04,40),wood);
    top.position.copy(TABLES[2]).add(v(0,-.021,0));table.add(top);
    const stem=new THREE.Mesh(new THREE.CylinderGeometry(.045,.058,.69,16),wood);stem.position.set(0,.36,-2.97);table.add(stem);
    const foot=new THREE.Mesh(new THREE.CylinderGeometry(.19,.21,.035,24),wood);foot.position.set(0,.025,-2.97);table.add(foot);
    const seat=roundedBox(.27,.035,.25,'#9b7046',.014);seat.position.set(-.24,.458,-3.18);table.add(seat);
    for(const x of [-.35,-.13])for(const z of [-3.28,-3.08]){const leg=roundedBox(.025,.44,.025,'#805b37',.003);leg.position.set(x,.22,z);table.add(leg);}
    const back=roundedBox(.27,.10,.025,'#9b7046',.012);back.position.set(-.24,.76,-3.315);table.add(back);
    for(const x of [-.35,-.13]){const stay=roundedBox(.022,.32,.022,'#805b37',.003);stay.position.set(x,.61,-3.315);table.add(stay);}
    table.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});this.scene.add(table);
  }

  _createParticles(){
    this.steam=[];const canvas=document.createElement('canvas');canvas.width=canvas.height=64;const c=canvas.getContext('2d');const g=c.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,250,232,0.20)');g.addColorStop(.3,'rgba(255,250,232,0.09)');g.addColorStop(1,'rgba(255,250,232,0)');c.fillStyle=g;c.fillRect(0,0,64,64);const texture=new THREE.CanvasTexture(canvas);
    for(let i=0;i<14;i++){const p=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,opacity:.5}));this.scene.add(p);this.steam.push(p);}
    this.bubbles=[];const bm=new THREE.MeshStandardMaterial({color:'#d9ae56',transparent:true,opacity:.56,roughness:.1,metalness:.08});
    for(let i=0;i<24;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.0025,6,4),bm);this.scene.add(m);this.bubbles.push(m);}
    this.flame=new THREE.Mesh(new THREE.TorusGeometry(.062,.003,6,36),new THREE.MeshBasicMaterial({color:'#5eabe4',transparent:true,opacity:.8}));this.flame.rotation.x=Math.PI/2;this.flame.position.copy(PAN).add(v(0,-.027,0));this.scene.add(this.flame);
  }

  _createDynamicDisplays(){
    this.timerCanvas=document.createElement('canvas');this.timerCanvas.width=384;this.timerCanvas.height=160;this.timerTexture=new THREE.CanvasTexture(this.timerCanvas);this.timerTexture.colorSpace=THREE.SRGBColorSpace;
    this.timerPlane=new THREE.Mesh(new THREE.PlaneGeometry(.077,.0315),new THREE.MeshBasicMaterial({map:this.timerTexture}));this.timerPlane.position.set(.035,1.165,-.5195);this.scene.add(this.timerPlane);
    this.ticketCanvas=document.createElement('canvas');this.ticketCanvas.width=400;this.ticketCanvas.height=576;this.ticketTexture=new THREE.CanvasTexture(this.ticketCanvas);this.ticketTexture.colorSpace=THREE.SRGBColorSpace;this.ticketTexture.flipY=false;
    const front=this.nodes.get('Ticket | illustrated front');if(front){front.traverse(o=>{if(o.isMesh){o.material=new THREE.MeshStandardMaterial({map:this.ticketTexture,roughness:.86,side:THREE.DoubleSide});}});}
    this.recipeCanvas=document.createElement('canvas');this.recipeCanvas.width=600;this.recipeCanvas.height=864;this.recipeTexture=new THREE.CanvasTexture(this.recipeCanvas);this.recipeTexture.colorSpace=THREE.SRGBColorSpace;this.recipeTexture.flipY=false;
    const back=this.nodes.get('Ticket | recipe reverse');if(back){back.traverse(o=>{if(o.isMesh)o.material=new THREE.MeshStandardMaterial({map:this.recipeTexture,roughness:.86,side:THREE.DoubleSide});});}
    this.lastTicket='';this.lastTimer='';
  }

  _updateDisplays(s){
    const order=s.currentOrder;const seconds=Math.ceil(order?.timer??195);const value=`${Math.floor(seconds/60).toString().padStart(2,'0')}:${(seconds%60).toString().padStart(2,'0')}`;
    if(value!==this.lastTimer){const c=this.timerCanvas.getContext('2d');c.fillStyle='#315447';c.fillRect(0,0,384,160);c.fillStyle=s.timerWarning?'#f3bf61':'#fff4d9';c.font='500 95px "Noto Sans Thai"';c.textAlign='center';c.textBaseline='middle';c.fillText(value,192,88);this.timerTexture.needsUpdate=true;this.lastTimer=value;}
    const id=order?.id||'preview';if(this.lastTicket===id)return;this.lastTicket=id;
    const c=this.ticketCanvas.getContext('2d');c.fillStyle='#f4e6c5';c.fillRect(0,0,400,576);c.strokeStyle='#c9b585';c.lineWidth=2;c.strokeRect(22,22,356,532);c.textAlign='center';c.fillStyle='#677052';c.font='500 19px "Noto Sans Thai"';c.fillText('MORNING COUNTER',200,76);c.fillStyle='#394b32';c.font='500 43px "Cormorant Garamond"';c.fillText(order?.menu==='cheese'?'Grilled Cheese':order?.menu==='tomato'?'Tomato & Basil':'Egg Toast',200,145);
    c.save();c.translate(200,282);c.rotate(-.12);c.fillStyle='#b9853b';c.strokeStyle='#815d35';c.lineWidth=4;c.beginPath();c.roundRect(-100,-56,200,140,25);c.fill();c.stroke();c.fillStyle='#e6c883';c.beginPath();c.roundRect(-89,-48,178,121,21);c.fill();
    if(order?.menu==='tomato'){for(let i=0;i<3;i++){c.fillStyle='#bf5738';c.beginPath();c.arc(-48+i*48,8,34,0,Math.PI*2);c.fill();}c.fillStyle='#5d7a43';c.beginPath();c.ellipse(0,-28,13,30,.7,0,Math.PI*2);c.fill();}
    else if(order?.menu==='cheese'){c.fillStyle='#e5ae39';c.fillRect(-90,30,180,28);c.strokeStyle='#a16d36';for(let i=-65;i<=65;i+=32){c.beginPath();c.moveTo(i,-35);c.lineTo(i+25,55);c.stroke();}}
    else{c.fillStyle='#fff3cc';c.beginPath();c.ellipse(0,5,80,57,.1,0,Math.PI*2);c.fill();c.fillStyle='#e5a128';c.beginPath();c.arc(5,0,30,0,Math.PI*2);c.fill();}c.restore();c.fillStyle='#5e694e';c.font='500 24px "Noto Sans Thai"';c.fillText(`TABLE ${String(order?.table||1).padStart(2,'0')}`,200,451);c.strokeStyle='#cab98d';c.beginPath();c.moveTo(80,478);c.lineTo(320,478);c.stroke();c.font='400 17px "Noto Sans Thai"';c.fillText('made slowly, served warmly',200,516);this.ticketTexture.needsUpdate=true;
    const r=this.recipeCanvas.getContext('2d');r.fillStyle='#f4e6c5';r.fillRect(0,0,600,864);r.strokeStyle='#c9b585';r.lineWidth=3;r.strokeRect(30,30,540,804);r.fillStyle='#394b32';r.textAlign='left';r.font='600 30px "Noto Sans Thai"';
    r.fillText(order?.recipe?.name||'ขนมปังไข่ดาว',56,94);r.font='500 23px "Noto Sans Thai"';r.fillStyle='#788062';r.fillText(`สูตรประจำร้าน · โต๊ะ ${order?.table||1}`,56,137);
    r.fillStyle='#394b32';r.font='500 28px "Noto Sans Thai"';r.fillText('วัตถุดิบ',56,200);r.font='400 25px "Noto Sans Thai"';
    (order?.recipe?.ingredients||[]).forEach((line,i)=>r.fillText(line,56,245+i*41));
    r.font='500 28px "Noto Sans Thai"';r.fillText('วิธีทำ',56,447);r.font='400 26px "Noto Sans Thai"';
    const wrap=(text,x,y,maxWidth)=>{let line='';for(const char of text){if(r.measureText(line+char).width>maxWidth&&line){r.fillText(line,x,y);y+=39;line=char;}else line+=char;}if(line)r.fillText(line,x,y);return y;};
    let y=495;(order?.recipe?.steps||[]).forEach((line,i)=>{r.fillStyle='#8a6e36';r.fillText(`${i+1}.`,56,y);r.fillStyle='#394b32';y=wrap(line,94,y,444)+53;});
    this.recipeTexture.needsUpdate=true;
  }

  resize(width,height,quality=this.quality){
    const maxWidth=quality==='low'?480:quality==='high'?1080:720;
    const scale=Math.min(1,maxWidth/width,quality==='low'?854/height:quality==='high'?1920/height:1280/height);
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    if(this.width===w&&this.height===h&&quality===this.quality)return;
    this.width=w;this.height=h;this.quality=quality;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.enabled=quality!=='low';
  }

  _restore(o){if(!o)return;const b=this.base.get(o.uuid);if(b){o.position.copy(b.position);o.quaternion.copy(b.quaternion);o.scale.copy(b.scale);}}

  _setHand(hand,point,pose='rest',angle=0){hand.visible=true;hand.position.copy(point);hand.rotation.set(0,Math.PI-angle,0);hand.userData.setPose(pose);}

  _supportServerPlate(position,yaw){
    const across=v(.105,0,0).applyAxisAngle(v(0,1,0),yaw);
    for(const [hand,side] of [[this.generalLeft,-1],[this.generalRight,1]]){
      hand.visible=true;hand.position.copy(position).addScaledVector(across,side);hand.position.y-=.006;
      // Fingers point toward the dish; the sleeve extends back toward the server.
      hand.rotation.set(0,yaw-side*.48,0);hand.userData.setPose('plate');
    }
  }

  _cloneDisplayPart(source,position){
    const copy=source.clone(true),base=this.base.get(source.uuid),materials=new Map();
    copy.visible=true;copy.position.copy(position);
    if(base){copy.quaternion.copy(base.quaternion);copy.scale.copy(base.scale);}
    copy.traverse(o=>{if(o.isMesh){const clone=m=>{if(!materials.has(m)){const n=m.clone();n.onBeforeCompile=m.onBeforeCompile;n.customProgramCacheKey=m.customProgramCacheKey;materials.set(m,n);}return materials.get(m);};o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);}});
    return copy;
  }

  _removeDisplayGroup(group){
    this.scene.remove(group);const materials=new Set();
    group.traverse(o=>{if(o.isMesh)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));});
    materials.forEach(m=>m.dispose());
  }

  _retainDeliveredDishes(s){
    for(const order of s.orders){
      if(order.index===s.index||order.deliveredAt===null||this.servedOrderIds.has(order.id))continue;
      const group=new THREE.Group();group.name=`Delivered dish ${order.id}`;group.userData.orderId=order.id;group.position.copy(plateAtTable(order.index));
      const add=(source,pos)=>{const part=this._cloneDisplayPart(source,pos);group.add(part);return part;};
      add(this.plate,v(0,0,0));const toast=add(this.toast,v(0,.009,0));
      const toastDone=clamp(((order.finalFood?.toastSides?.[0]||0)+(order.finalFood?.toastSides?.[1]||0))/2);
      toast.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){if(/Toasted crumb/i.test(m.name))m.color.copy(new THREE.Color('#f3dda5')).lerp(new THREE.Color('#bc7a30'),toastDone*.7);if(/Sourdough crust/i.test(m.name))m.color.copy(new THREE.Color('#cb944a')).lerp(new THREE.Color('#824719'),toastDone*.8);}});
      if(order.menu==='egg'){
        const egg=add(this.egg,v(0,.026,0));egg.scale.set(1,1,1);
        egg.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(/albumen/i.test(m.name)){m.opacity=1;m.color.set('#fff4cc');}});
      }else if(order.menu==='cheese'){
        toast.visible=false;
        for(const side of [-1,1]){const half=this._makeCheeseHalf(side);half.position.copy(half.userData.normal).multiplyScalar(side*.016).add(v(0,.009,0));half.userData.plane.constant=-half.userData.plane.normal.dot(group.position.clone().add(half.position));group.add(half);}
      }else{
        this.tomatoSlices.forEach((slice,i)=>add(slice,v((i%2-.5)*.043,.032+Math.floor(i/2)*.0015,(Math.floor(i/2)-1)*.029)));
        this.basilLeaves.forEach((leaf,i)=>add(leaf,v((i-1)*.015,.045,Math.sin(i*2)*.015)));
      }
      this.scene.add(group);this.heldDishes.push(group);this.servedOrderIds.add(order.id);
    }
  }

  _makeCheeseHalf(side){
    const normal=v(Math.cos(.65),0,Math.sin(.65));
      const group=new THREE.Group(),plane=new THREE.Plane(normal.clone().multiplyScalar(side),0);
      for(const [source,pos] of [[this.toast,v(0,0,0)],[this.cheese,v(0,.020,0)],[this.toast,v(0,.025,0)]]){
        const copy=this._cloneDisplayPart(source,pos);copy.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material]){m.clippingPlanes=[plane];m.clipShadows=true;}});group.add(copy);
      }
      const cap=roundedBox(.001,.041,.095,'#ead298',.0004);cap.position.y=.021;cap.rotation.y=-.65;group.add(cap);
      const centerCheese=roundedBox(.0014,.006,.095,'#ecc050',.0004);centerCheese.position.y=.021;centerCheese.rotation.y=-.65;group.add(centerCheese);
      group.userData={side,plane,normal:normal.clone()};return group;
  }

  _ensureCheeseHalves(){
    if(this.cheeseHalves.length)return;
    for(const side of [-1,1]){const group=this._makeCheeseHalf(side);this.scene.add(group);this.cheeseHalves.push(group);}
  }

  _positionCheeseHalves(position,spread){
    this._ensureCheeseHalves();
    for(const half of this.cheeseHalves){
      half.visible=true;half.position.copy(position).addScaledVector(half.userData.normal,half.userData.side*spread/2);
      half.userData.plane.constant=-half.userData.plane.normal.dot(half.position);
    }
    this.toast.visible=this.secondToast.visible=this.cheese.visible=false;
  }

  _serverTransform(s){
    const id=s.phase.id,p=s.phase.progress,end=plateAtTable(s.index).add(v(0,-TABLES[s.index].y,.28));
    let position=SERVER_START.clone(),yaw=0;
    if(id==='server_pickup')position.copy(mix(v(.91,0,-1.22),SERVER_START,clamp(p/.44)));
    else if(id==='server_walk'){
      // One shared body/plate path prevents the dish crossing the server's torso.
      const via=v(1.19,0,-1.7),rerouted=s.server.route==='around-chair';
      position.copy(rerouted?(p<.4?mix(SERVER_START,via,p/.4):mix(via,end,(p-.4)/.6)):mix(SERVER_START,end,p));
      const tangent=rerouted?(p<.4?via.clone().sub(SERVER_START):end.clone().sub(via)):end.clone().sub(SERVER_START);
      yaw=Math.atan2(tangent.x,tangent.z);
      yaw*=ease(clamp(p/.12));
    }else if(['customer_receive','cleanup','closing'].includes(id)&&s.currentOrder.outcome==='success'){
      position.copy(end);const from=s.server.route==='around-chair'?v(1.19,0,-1.7):SERVER_START;const tangent=end.clone().sub(from);yaw=id==='customer_receive'?Math.atan2(tangent.x,tangent.z):Math.PI;
    }else if(id==='server_reroute')position.x+=Math.sin(p*Math.PI)*.09;
    else position.set(.91,0,-1.22);
    if(id==='customer_receive')yaw=THREE.MathUtils.lerp(yaw,Math.PI,ease(clamp(p/.32)));
    const offset=v(0,1.05,.26).applyAxisAngle(v(0,1,0),yaw);
    return {position,yaw,plate:position.clone().add(offset)};
  }

  render(s,dt=1/60){
    if(!this.loaded)return this.canvas;
    const ready=s.status==='ready',p=s.phase?.progress||0,id=s.phase?.id||'arrival',food=s.food,order=s.currentOrder,menu=order?.menu||'egg';
    const t=s.time||0;const transfer=id==='transfer_egg';
    if(s.run!==this.lastRun){this.heldDishes.forEach(o=>this._removeDisplayGroup(o));this.heldDishes=[];this.servedOrderIds.clear();this.cheeseHalves.forEach(o=>this._removeDisplayGroup(o));this.cheeseHalves=[];this.lastRun=s.run;this.lastIndex=-1;}
    if(s.index!==this.lastIndex){this.cheeseHalves.forEach(o=>this._removeDisplayGroup(o));this.cheeseHalves=[];this.lastIndex=s.index;this.lastTicket='';}
    this._retainDeliveredDishes(s);this.cheeseHalves.forEach(o=>o.visible=false);
    this._restore(this.pan);this._restore(this.plate);this._restore(this.toast);this._restore(this.ticket);
    if(this.mixer){this.animation.paused=false;this.animation.enabled=true;this.mixer.setTime(ready?1.92:transfer?Math.min(s.phase.elapsed,this.clipDuration-.0001):0);}
    this.leftHand.visible=ready||['grip_turner','grip_retry','transfer_egg','cook_front','cook_back'].includes(id);
    this.rightHand.visible=ready||['grip_turner','grip_retry','transfer_egg'].includes(id);
    this.turner.visible=ready||['grip_turner','grip_retry','transfer_egg'].includes(id);
    this.generalLeft.visible=this.generalRight.visible=false;
    this.butter.visible=false;this.shells.forEach(o=>o.visible=false);this.wholeEgg.visible=false;this.knife.visible=false;
    this.cheese.visible=false;this.cheeseStrings.forEach(o=>o.visible=false);this.secondToast.visible=false;this.tomatoWhole.visible=false;this.tomatoSlices.forEach(o=>o.visible=false);this.basilLeaves.forEach(o=>o.visible=false);
    this.plate.visible=true;this.toast.visible=ready||food.toastLocation!=='none';
    this.egg.visible=ready||(menu==='egg'&&food.eggLocation!=='none');
    const platePosition=PLATE.clone();
    this._choreographPlate(s,platePosition);
    this.plate.position.copy(platePosition);
    const platedToast=platePosition.clone().add(v(0,.009,0));
    if(food.toastLocation==='grill')this.toast.position.copy(GRILL);
    else if(food.toastLocation==='plate'||ready)this.toast.position.copy(platedToast);
    else this.toast.position.copy(platedToast);
    if(food.toastSide===1&&id!=='flip_toast')this.toast.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0,0,1),Math.PI));
    if(id==='toast_down'){this.toast.position.copy(mix(platedToast,GRILL,clamp(p/.6)));this.toast.position.y+=Math.sin(clamp(p/.6)*Math.PI)*.1;}
    if(id==='flip_toast'){const angle=Math.PI*ease(p);this.toast.position.copy(GRILL);this.toast.position.y+=Math.sin(p*Math.PI)*.09+.0085*(1-Math.cos(angle));this.toast.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0,0,1),angle));}
    if(id==='toast_plate'){this.toast.position.copy(mix(GRILL,platedToast,clamp((p-.34)/.44)));this.toast.position.y+=Math.sin(clamp((p-.34)/.44)*Math.PI)*.14;}
    if(food.toastSide===1&&id!=='flip_toast')this.toast.position.y+=.017;
    if(menu==='egg'&&!transfer&&!ready){this.egg.position.copy(food.eggLocation==='toast'?platedToast.clone().add(v(0,.017,0)):PAN);}
    const done=ready?1:clamp(food.eggDoneness);
    if(this.whiteMaterial){this.whiteMaterial.opacity=.35+.65*done;this.whiteMaterial.color.setRGB(.72+done*.28,.68+done*.25,.49+done*.23);}
    if(this.yolkMaterial)this.yolkMaterial.color.set(ready?'#efa629':food.eggDoneness>1.1?'#d58a21':'#f3aa20');
    const toastDone=ready?.86:clamp((food.toastSides[0]+food.toastSides[1])/2);
    if(this.toastMaterial)this.toastMaterial.color.copy(new THREE.Color('#f3dda5')).lerp(new THREE.Color('#bc7a30'),toastDone*.7);
    if(this.crustMaterial)this.crustMaterial.color.copy(new THREE.Color('#cb944a')).lerp(new THREE.Color('#824719'),toastDone*.8);
    this._choreographFood(s,platedToast);
    if(order?.outcome==='expired'){
      [this.egg,this.toast,this.secondToast,this.cheese,this.wholeEgg,this.butter,this.knife,this.tomatoWhole,...this.tomatoSlices,...this.basilLeaves,...this.cheeseStrings,...this.cheeseHalves].forEach(o=>o.visible=false);
      this.generalLeft.visible=this.generalRight.visible=false;
    }
    this._choreographTicket(s);
    this._choreographActors(s,dt);
    this._updateCamera(s,dt);
    this._updateDisplays(s);
    const steam=ready?.55:food.sizzle||0;
    this.butterFilm.visible=ready||food.butterFilm>.01;this.butterFilm.scale.setScalar(ready?1:Math.sqrt(clamp(food.butterFilm)));this.butterFilm.material.opacity=ready?.22:.25*clamp(food.butterFilm);
    this.flame.visible=ready||food.heat>.08;this.flame.material.opacity=.35+.25*Math.sin(t*14);this.flameLight.intensity=food.heat*.06;
    this.steam.forEach((o,i)=>{o.visible=steam>.08;const life=(t*.3+i/14)%1;const x=Math.sin(i*2.4)*.047+Math.sin(life*6+i)*.012;o.position.copy(PAN).add(v(x,.018+life*.19,Math.cos(i*2.7)*.048));o.scale.setScalar(.045+life*.065);o.material.opacity=Math.sin(life*Math.PI)*steam*.45;});
    this.bubbles.forEach((o,i)=>{o.visible=steam>.04;const a=i/24*Math.PI*2,r=.058+Math.sin(i*12.4)*.025;o.position.copy(PAN).add(v(Math.cos(a)*r,.002,Math.sin(a)*r));o.scale.setScalar(.55+(Math.sin(t*8+i*2)*.5+.5)*steam);});
    this.renderer.render(this.scene,this.camera);return this.canvas;
  }

  _choreographPlate(s,position){
    const {food,phase,currentOrder:o}=s,id=phase.id,p=phase.progress;
    const server=this._serverTransform(s);
    if(food.plateLocation==='chef'||id==='lift_plate'){
      const lift=id==='lift_plate'?ease(clamp((p-.62)/.38)):1;position.y+=lift*.075;
      this._setHand(this.generalRight,position.clone().add(v(.11,-.002,.04)),'plate',-1.45);
    }
    if(id==='serve_plate'){
      position.copy(mix(PLATE.clone().add(v(0,.075,0)),PASS,clamp(p/.68)));position.y+=Math.sin(clamp(p/.68)*Math.PI)*.025;
      if(p<.86)this._setHand(this.generalRight,position.clone().add(v(.11,-.002,.04)),'plate',-1.45);
    }
    if(['pass','server','customer'].includes(food.plateLocation))position.copy(PASS);
    if(id==='server_pickup'){position.copy(mix(PASS,server.plate,clamp((p-.76)/.24)));if(p>=.52)this._supportServerPlate(position,server.yaw);}
    if(['server_reroute','server_walk'].includes(id)){position.copy(server.plate);this._supportServerPlate(position,server.yaw);}
    if(['customer_receive','cleanup','closing'].includes(id)&&o?.outcome==='success'){
      position.copy(id==='customer_receive'?mix(server.plate,plateAtTable(s.index),clamp(p/.54)):plateAtTable(s.index));
      if(id==='customer_receive'&&p<.54)this._supportServerPlate(position,server.yaw);
    }
    if(o?.status==='expired')position.copy(PLATE);
  }

  _choreographFood(s,toastPosition){
    const {phase,food,currentOrder:o}=s,id=phase.id,p=phase.progress;const menu=o.menu;
    if(['toast_down','flip_toast','toast_plate'].includes(id))this._setHand(this.generalRight,this.toast.position.clone().add(v(.04,.055,.07)),'pinch',-.55);
    if(food.butter>.005){this.butter.visible=true;this.butter.position.copy(PAN).add(v(0,.007*food.butter,0));this.butter.scale.set(1,Math.max(.05,food.butter),1);}
    if(id==='butter_pan'){
      if(p<.58){this.butter.visible=true;this.butter.position.copy(mix(v(-.27,.96,-.50),PAN.clone().add(v(0,.007,0)),p/.58));this.butter.position.y+=Math.sin(clamp(p/.58)*Math.PI)*.12;this.butter.scale.set(1,1,1);}
      const withdrawing=ease(clamp((p-.58)/.42));this._setHand(this.generalRight,this.butter.position.clone().add(v(.014,.045+withdrawing*.07,.06+withdrawing*.09)),'pinch',-.3);
    }
    if(id==='crack_egg'){
      const origin=PAN.clone().add(v(0,.13,0));this.wholeEgg.visible=p<.32;this.wholeEgg.position.copy(origin);
      this.shells.forEach((o,i)=>{o.visible=p>=.32&&p<.91;o.position.copy(origin).add(v((i?1:-1)*ease(clamp((p-.32)/.36))*.043,0,0));o.rotation.set(0,0,(i?Math.PI:0)+(i?1:-1)*ease(clamp((p-.32)/.36))*.95);});
      this._setHand(this.generalRight,origin.clone().add(v(.045,.006,.055)),'pinch',-.5);this._setHand(this.generalLeft,origin.clone().add(v(-.045,.006,.055)),'pinch',.5);
      if(food.eggLocation==='pan'){this.egg.scale.setScalar(.4+ease(clamp((p-.66)/.2))*.6);}
    }else this.egg.scale.set(1,1,1);
    if(menu==='cheese'&&(food.cheeseAssembled||['assemble_cheese','cut_cheese'].includes(id))){
      this.cheese.visible=true;this.cheese.position.copy(this.toast.position).add(v(0,.020,0));
      this.cheese.scale.set(1+food.cheeseMelt*.045,1-food.cheeseMelt*.35,1+food.cheeseMelt*.045);
      this.secondToast.visible=true;this.secondToast.position.copy(this.toast.position).add(v(0,.025,0));this.secondToast.quaternion.copy(this.toast.quaternion);
      if(id==='assemble_cheese'){const drop=ease(clamp(p/.65));this.secondToast.position.y+=(1-drop)*.10;this._setHand(this.generalRight,this.secondToast.position.clone().add(v(.045,.03,.05)),'pinch',-.5);}
      if(id==='cut_cheese'){
        this.knife.visible=p<.62;this.knife.position.copy(toastPosition).add(v(0,.003+.07*(1-ease(clamp(p/.45))),0));this.knife.rotation.y=.7;
        this._setHand(this.generalRight,this.knife.position.clone().add(v(.1,.015,.02)),'grip',-1.3);
        const stretch=ease(clamp((p-.45)/.33)),normal=v(Math.cos(.65),0,Math.sin(.65)),tangent=v(-normal.z,0,normal.x);
        this.cheeseStrings.forEach((m,i)=>{m.visible=p>.45&&p<.87;m.position.copy(toastPosition).add(v(0,.022,0)).addScaledVector(tangent,(i-1)*.019);m.quaternion.setFromUnitVectors(v(0,1,0),normal);m.scale.y=Math.max(.005,stretch*.032/.06);});
      }
      if(food.cheeseCut){const separation=id==='cut_cheese'?.032*ease(clamp((p-.45)/.33)):.032;this._positionCheeseHalves(toastPosition,separation);}
    }
    if(menu==='tomato'){
      const cutting=id==='slice_tomato';this.tomatoWhole.visible=cutting&&food.tomatoCuts<6;this.tomatoWhole.position.set(.41,.958,-.33);this.tomatoWhole.scale.x=1-food.tomatoCuts/7;
      if(cutting){
        // The edge reaches the board at the same six .18 + i*.135 contacts as the simulation.
        const stroke=p<.18?1-clamp(p/.18):Math.abs(Math.sin((p-.18)/.135*Math.PI));
        this.knife.visible=true;this.knife.position.set(.41+food.tomatoCuts*.004,.929+stroke*.058,-.326);this.knife.rotation.y=Math.PI/2;this._setHand(this.generalRight,this.knife.position.clone().add(v(0,.028,.10)),'grip',0);this._setHand(this.generalLeft,v(.355,.972,-.29),'pinch',.3);
      }
      this.tomatoSlices.forEach((slice,i)=>{
        slice.visible=i<food.tomatoCuts;const start=v(.41,.931+i*.0055,-.31-i*.007);
        const target=toastPosition.clone().add(v((i%2-.5)*.043,.023+Math.floor(i/2)*.0015,(Math.floor(i/2)-1)*.029));
        const q=id==='assemble_tomato'?clamp((p-i*.09)/.24):food.tomatoPlated?1:0;slice.position.copy(mix(start,target,q));if(q>0&&q<1)slice.position.y+=Math.sin(q*Math.PI)*.08;
      });
      if(id==='assemble_tomato')this._setHand(this.generalRight,this.tomatoSlices[Math.min(5,Math.floor(p*6))].position.clone().add(v(.035,.04,.055)),'pinch',-.5);
    }
    this.basilLeaves.forEach((leaf,i)=>{leaf.visible=food.basilLeaves>i;leaf.position.copy(toastPosition).add(v((i-1)*.015,.036,Math.sin(i*2)*.015));leaf.rotation.y=i*1.9;});
    if(id==='garnish')this._setHand(this.generalRight,toastPosition.clone().add(v(Math.sin(p*5)*.025,.10,.03)),'pinch',-.3);
    if(id==='grip_retry'&&this.turner)this.turner.rotation.z+=Math.sin(p*Math.PI)*.13;
  }

  _choreographTicket(s){
    const id=s.phase.id,p=s.phase.progress;
    this.ticket.visible=s.status==='ready'||s.ticket.visible||['accept_order','clip_ticket'].includes(id);
    if(id==='accept_order'){
      this.ticket.position.copy(mix(v(-.38,1.32,-.72),v(-.11,1.28,-.4),p));
      this._setHand(this.generalRight,this.ticket.position.clone().add(v(.035,-.08,.05)),'pinch',-.3);
    }
    if(id==='clip_ticket'){
      this.ticket.position.copy(mix(v(-.11,1.28,-.4),v(-.067,1.228,-.53),clamp(p/.64)));
      this._setHand(this.generalRight,this.ticket.position.clone().add(v(.035,-.08,.05)),'pinch',-.3);
    }
    if(id==='read_recipe'){
      const flip=ease(clamp(p/.2))*ease(clamp((1-p)/.12));this.ticket.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),flip*Math.PI));
      this.ticket.position.z+=Math.sin(flip*Math.PI/2)*.035;
      this._setHand(this.generalRight,this.ticket.position.clone().add(v(.047,-.08,.045)),'pinch',-.5);
    }
  }

  _choreographActors(s,dt){
    const id=s.phase.id,p=s.phase.progress,t=s.time;
    this.guests.forEach((guest,i)=>{
      if(!guest)return;const status=s.customers[i]?.status||'queued';const table=TABLES[i];
      guest.visible=status!=='left'||(i===s.index&&id==='cleanup');
      let goal=v(-.78-i*.15,0,-1.09-i*.48);
      if(i===s.index && id==='arrival')goal=mix(v(-.78-i*.15,0,-1.09-i*.48),v(-.33,0,-.86),p);
      else if(i===s.index&&['accept_order','clip_ticket'].includes(id))goal=v(-.33,0,-.86);
      else if(status!=='queued')goal=SEATS[i].clone();
      if(id==='read_recipe'&&i===s.index)goal=mix(v(-.33,0,-.86),SEATS[i],p);
      if(status==='left'&&i===s.index)goal=mix(SEATS[i].clone().setY(0),v(-1.65,0,-1.1),p);
      guest.position.copy(goal);if(status==='queued'||id==='arrival')guest.position.y+=Math.sin(t*1.5+i)*.002;
      guest.quaternion.copy(guest.userData.restQuaternion);
      if((status==='seated'||status==='served')&&!(i===s.index&&['arrival','accept_order','clip_ticket','read_recipe'].includes(id))){const yaw=Math.atan2(table.x-SEATS[i].x,table.z-SEATS[i].z);guest.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),yaw));}
    });
    if(this.server){
      const transform=this._serverTransform(s);this.server.position.copy(transform.position);this.server.quaternion.copy(this.server.userData.restQuaternion);
      this.server.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0,1,0),transform.yaw));
      const supporting=(id==='server_pickup'&&p>=.52)||['server_walk','server_reroute'].includes(id)||(id==='customer_receive'&&p<.54);
      this.server.traverse(o=>{if(o.isMesh&&/\| arms|\| sleeves/.test(rawName(o)))o.visible=!supporting;});
    }
  }

  _updateCamera(s,dt){
    const id=s.phase.id,p=s.phase.progress,ready=s.status==='ready';let pos=v(-.04,1.52,.285),target=v(-.035,1.018,-.36),fov=58;
    if(['arrival','accept_order','clip_ticket'].includes(id)&&!ready){pos=v(-.18,1.51,.25);target=v(-.20,1.16,-.6);fov=62;}
    if(id==='read_recipe'&&!ready){pos=v(-.06,1.43,.12);target=v(-.05,1.17,-.51);fov=55;}
    if(['toast_down','flip_toast'].includes(id)){pos=v(-.19,1.51,.29);target=v(-.31,1.005,-.33);fov=60;}
    if(['cook_front','cook_back'].includes(id)){target.x=-.09+Math.sin(p*Math.PI)*-.065;}
    if(id==='transfer_egg'){const cam=this.nodes.get('CAM 01 | chef POV, transfer');if(cam){pos=cam.position.clone();const forward=v(0,0,-1).applyQuaternion(cam.quaternion);target=pos.clone().add(forward);}}
    if(['garnish','cut_cheese','slice_tomato','assemble_tomato','lift_plate','assemble_cheese'].includes(id)){pos=v(.16,1.48,.20);target=v(.23,1.0,-.32);fov=58;}
    if(['serve_plate','server_pickup','server_reroute'].includes(id)){pos=v(.55,1.5,.22);target=v(.76,1.07,-.52);fov=64;}
    if(['server_walk','customer_receive','cleanup'].includes(id)&&s.currentOrder.outcome!=='expired'){pos=v(.31,1.7,.55);target=TABLES[s.index].clone().add(v(0,.30,.1));fov=68;}
    if(id==='closing'||s.status==='complete'){pos=v(-.02,1.74,.64);target=v(0,1.13,-.81);fov=63;}
    if(this.camera.aspect>1.3){pos.z+=.13;fov-=9;}
    else if(this.camera.aspect>.85){pos.z+=.065;fov-=3;}
    const smooth=1-Math.exp(-Math.max(.001,dt)*4.7);
    this.camera.position.lerp(pos,smooth);this.cameraTarget.lerp(target,smooth);this.camera.fov=THREE.MathUtils.lerp(this.camera.fov,fov,smooth);this.camera.lookAt(this.cameraTarget);this.camera.updateProjectionMatrix();
  }

  diagnostics(){return{drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,width:this.width,height:this.height,loaded:this.loaded};}
  dispose(){this.renderer.dispose();this.environment.dispose();}
}
